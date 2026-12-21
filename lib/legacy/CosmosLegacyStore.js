/*
Copyright 2026 Adobe. All rights reserved.
This file is licensed to you under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License. You may obtain a copy
of the License at http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software distributed under
the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
OF ANY KIND, either express or implied. See the License for the specific language
governing permissions and limitations under the License.
*/

const logger = require('@adobe/aio-lib-core-logging')('@adobe/aio-lib-state:legacy', { provider: 'debug' })

const { codes, logAndThrow } = require('../StateError')
const { LEGACY_QUERY_PAGE_SIZE } = require('../constants')

// optional peer dependencies, only needed to migrate v3 data: loaded on first use
const LEGACY_DEPENDENCIES = ['@azure/cosmos@^4.9.2', '@adobe/aio-lib-core-tvm@^4']
let CosmosClient, TvmClient

/** @private */
function loadLegacyDependencies () {
  if (CosmosClient) {
    return
  }
  try {
    const cosmos = require('@azure/cosmos')
    TvmClient = require('@adobe/aio-lib-core-tvm')
    CosmosClient = cosmos.CosmosClient
  } catch (e) {
    logAndThrow(new codes.ERROR_LEGACY_STORE({
      messageValues: [`migrating v3 data requires additional dependencies, please install them: npm install ${LEGACY_DEPENDENCIES.join(' ')}`],
      sdkDetails: { op: 'load legacy dependencies', _internal: e }
    }))
  }
}

// "value" is a reserved word in the Cosmos query language, hence c["value"]
const QUERY_ALL_ITEMS = 'SELECT c.id, c["value"], c.ttl, c._ts, c._etag FROM c'

/**
 * A v3 state item as stored in Cosmos DB.
 *
 * @private
 * @typedef LegacyItem
 * @type {object}
 * @property {string} id the state key
 * @property {any} value the state value
 * @property {number} [ttl] ttl in seconds, < 0 means no expiry
 * @property {number} [_ts] last write time in seconds since epoch
 * @property {string} [_etag] item version
 */

/** @private */
function statusOf (e) {
  // Cosmos errors have a numeric `code` or `statusCode`, TVM errors have the http status in `sdkDetails.status`
  return e.sdkDetails?.status || e.statusCode || e.code
}

/** @private */
function throwLegacyError (op, e, details = {}) {
  const status = statusOf(e)
  const sdkDetails = { op, status, ...details, _internal: e }
  if (status === 429) {
    logAndThrow(new codes.ERROR_REQUEST_RATE_TOO_HIGH({ sdkDetails }))
  }
  // the v3 Cosmos DB only accepts connections from I/O Runtime
  const hint = /firewall/i.test(e.message) ? ' (the legacy v3 State storage can only be accessed from an I/O Runtime action)' : ''
  logAndThrow(new codes.ERROR_LEGACY_STORE({
    messageValues: [`${op} failed${status ? ` with status ${status}` : ''}: ${e.message}${hint}`],
    sdkDetails
  }))
}

/**
 * Read-and-delete access to the v3 (Cosmos DB) state data of one namespace.
 * Credentials are obtained from the token vending machine (TVM) with the namespace's Runtime credentials,
 * exactly like aio-lib-state v3 did.
 *
 * @private
 */
class CosmosLegacyStore {
  /**
   * @param {object} config config
   * @param {string} config.namespace Runtime namespace
   * @param {string} config.apikey Runtime auth
   * @param {object} [config.tvm] optional TVM options: `apiUrl`, `cacheFile`
   */
  constructor ({ namespace, apikey, tvm = {} }) {
    this.namespace = namespace
    this.apikey = apikey
    this.tvmOptions = tvm
    this.tvmClient = null
    this.client = null
    this.clientTarget = null
    this.container = null
    this.partitionKey = null
    this.resourceToken = null
  }

  /**
   * Returns a Cosmos container client, renewing the TVM credentials when needed.
   * TvmClient caches credentials and requests new ones before they expire.
   *
   * @private
   * @returns {Promise<object>} the container client
   */
  async getContainer () {
    loadLegacyDependencies()
    let creds
    try {
      if (!this.tvmClient) {
        this.tvmClient = await TvmClient.init({ ...this.tvmOptions, ow: { namespace: this.namespace, auth: this.apikey } })
      }
      creds = await this.tvmClient.getAzureCosmosCredentials()
    } catch (e) {
      throwLegacyError('get legacy credentials', e)
    }

    // renewed credentials only change the token: keep one client, it reads the latest token on every request
    this.resourceToken = creds.resourceToken
    this.partitionKey = creds.partitionKey
    const target = `${creds.endpoint}|${creds.databaseId}|${creds.containerId}`
    if (target !== this.clientTarget) {
      logger.debug(`using legacy container ${creds.databaseId}/${creds.containerId}`)
      // dispose only stops the old client's background timers, requests in progress are not affected
      this.client?.dispose()
      this.client = new CosmosClient({ endpoint: creds.endpoint, tokenProvider: async () => this.resourceToken })
      this.container = this.client.database(creds.databaseId).container(creds.containerId)
      this.clientTarget = target
    }
    return this.container
  }

  /**
   * @param {string} key state key
   * @returns {Promise<LegacyItem|null>} the item or null if it does not exist
   */
  async read (key) {
    const container = await this.getContainer()
    let response
    try {
      // the Cosmos SDK does not throw on 404 for reads
      response = await container.item(key, this.partitionKey).read()
    } catch (e) {
      throwLegacyError('read', e, { key })
    }
    if (!response.resource) {
      return null
    }
    const { id, value, ttl, _ts: ts, _etag: etag } = response.resource
    return { id, value, ttl, _ts: ts, _etag: etag }
  }

  /**
   * @param {string} key state key
   * @param {object} [options] options
   * @param {string} [options.etag] only delete if the item was not modified since this version
   * @returns {Promise<boolean>} true if deleted, false if the item does not exist or was modified
   */
  async delete (key, { etag } = {}) {
    const container = await this.getContainer()
    const options = etag ? { accessCondition: { type: 'IfMatch', condition: etag } } : {}
    try {
      await container.item(key, this.partitionKey).delete(options)
      return true
    } catch (e) {
      const status = statusOf(e)
      if (status === 404 || status === 412) {
        logger.debug(`legacy delete of '${key}' skipped, status ${status}`)
        return false
      }
      throwLegacyError('delete', e, { key })
    }
  }

  /**
   * Reads one page of items of the namespace's partition.
   *
   * @param {object} [options] options
   * @param {string} [options.continuationToken] token returned by the previous page
   * @param {number} [options.pageSize] max items per page
   * @returns {Promise<{ items: Array<LegacyItem>, continuationToken: string|undefined }>} items and the token for
   *   the next page, `continuationToken` is undefined on the last page
   */
  async queryPage ({ continuationToken, pageSize = LEGACY_QUERY_PAGE_SIZE } = {}) {
    const container = await this.getContainer()
    try {
      const response = await container.items.query(QUERY_ALL_ITEMS, {
        partitionKey: this.partitionKey,
        maxItemCount: pageSize,
        continuationToken
      }).fetchNext()
      return {
        items: response.resources,
        continuationToken: response.hasMoreResults ? response.continuationToken : undefined
      }
    } catch (e) {
      throwLegacyError('query', e)
    }
  }
}

module.exports = { CosmosLegacyStore, QUERY_ALL_ITEMS, LEGACY_DEPENDENCIES }
