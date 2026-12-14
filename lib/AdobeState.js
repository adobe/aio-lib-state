/*
Copyright 2024 Adobe. All rights reserved.
This file is licensed to you under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License. You may obtain a copy
of the License at http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software distributed under
the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
OF ANY KIND, either express or implied. See the License for the specific language
governing permissions and limitations under the License.
*/
/* eslint-disable jsdoc/no-undefined-types */
const cloneDeep = require('lodash.clonedeep')
const logger = require('@adobe/aio-lib-core-logging')('@adobe/aio-lib-state', { provider: 'debug' })
const { HttpExponentialBackoff } = require('@adobe/aio-lib-core-networking')
const url = require('node:url')
const { getCliEnv } = require('@adobe/aio-lib-env')
const Ajv = require('ajv')

const { codes, logAndThrow } = require('./StateError')
const { validateV2Key, validateV2Put } = require('./typed-value')
const utils = require('./utils')
const {
  REGEX_PATTERN_STORE_KEY,
  HEADER_KEY_EXPIRES,
  CUSTOM_ENDPOINT,
  ENDPOINTS,
  ALLOWED_REGIONS,
  REQUEST_ID_HEADER,
  REGEX_PATTERN_MATCH_KEY,
  MAX_TTL_SECONDS,
  ALLOWED_STAGE_REGION
} = require('./constants')

/* *********************************** typedefs *********************************** */

/**
 * AdobeStateCredentials
 *
 * @typedef AdobeStateCredentials
 * @type {object}
 * @property {string} namespace the state store namespace
 * @property {string} apikey the state store api key
 * @property {('amer'|'apac'|'emea'|'aus')} region the region for the Adobe State Store. defaults to 'amer'
 */

/**
 * AdobeState put options
 *
 * @typedef AdobeStatePutOptions
 * @type {object}
 * @property {number} ttl Time-To-Live for key-value pair in seconds. When not
 *   defined or set to 0, defaults to 24 hours (86400s). Max TTL is one year
 *   (31536000s), `require('@adobe/aio-lib-state').MAX_TTL`. A TTL of 0 defaults
 *   to 24 hours.
 * @property {boolean} [ifNotExists] Only write the key if it does not already
 *   exist. Mutually exclusive with ifExists. If the key already exists, put()
 *   resolves to `null` and does not overwrite the existing value.
 * @property {boolean} [ifExists] Only write the key if it already exists.
 *   Mutually exclusive with ifNotExists. If the key does not exist, put() resolves
 *   to `null` and nothing is written.
 */

/**
 * AdobeState get return object
 *
 * @typedef AdobeStateGetReturnValue
 * @type {object}
 * @property {string} expiration the ISO-8601 date string of the expiration time for the key-value pair
 * @property {string} value the value set by put
 */

/**
 * Atomic comparison against a complete string.
 *
 * @typedef {object} AdobeStateV2StringMatch
 * @property {'valueEquals'} kind comparison kind
 * @property {string} expectedValue complete expected string
 */

/**
 * Atomic comparison against a complete hash.
 *
 * @typedef {object} AdobeStateV2HashMatch
 * @property {'valueEquals'} kind comparison kind
 * @property {Record<string, string>} expectedValue complete expected hash
 */

/**
 * Atomic comparison against selected hash fields.
 *
 * @typedef {object} AdobeStateV2FieldsMatch
 * @property {'fieldsEqual'} kind comparison kind
 * @property {Record<string, string>} expectedFields expected hash field values
 */

/**
 * Hash comparison condition.
 *
 * @typedef {(AdobeStateV2HashMatch|AdobeStateV2FieldsMatch)} AdobeStateV2HashCondition
 */

/**
 * V2 string replacement and optional write condition.
 *
 * @typedef {object} AdobeStatePutV2StringInput
 * @property {'string'} type stored value type
 * @property {string} value nonempty Unicode text
 * @property {number} [ttl] TTL in seconds; omitted or zero defaults to 24 hours
 * @property {boolean} [ifExists] write only if the key exists
 * @property {boolean} [ifNotExists] write only if the key does not exist
 * @property {AdobeStateV2StringMatch} [ifMatches] compare the complete string
 */

/**
 * V2 hash replacement and optional write condition.
 *
 * @typedef {object} AdobeStatePutV2HashInput
 * @property {'hash'} type stored value type
 * @property {Record<string, string>} value flat hash of string fields and values
 * @property {number} [ttl] TTL in seconds; omitted or zero defaults to 24 hours
 * @property {boolean} [ifExists] write only if the key exists
 * @property {boolean} [ifNotExists] write only if the key does not exist
 * @property {AdobeStateV2HashCondition} [ifMatches] compare the complete hash or selected fields
 */

/**
 * V2 replacement value and write options. Only one of ifExists, ifNotExists,
 * or ifMatches may be supplied, even when a boolean option is false.
 *
 * @typedef {(AdobeStatePutV2StringInput|AdobeStatePutV2HashInput)} AdobeStatePutV2Input
 */

/**
 * V2 string read result.
 *
 * @typedef {object} AdobeStateGetV2StringReturnValue
 * @property {'string'} type stored value type
 * @property {string} value stored string
 * @property {string} expiration ISO-8601 expiration time
 */

/**
 * V2 hash read result.
 *
 * @typedef {object} AdobeStateGetV2HashReturnValue
 * @property {'hash'} type stored value type
 * @property {Record<string, string>} value stored hash fields and values
 * @property {string} expiration ISO-8601 expiration time
 */

/**
 * V2 read result including an ISO-8601 expiration time.
 *
 * @typedef {(AdobeStateGetV2StringReturnValue|AdobeStateGetV2HashReturnValue)} AdobeStateGetV2ReturnValue
 */

/* *********************************** helpers *********************************** */

/**
 * Validates json according to a schema.
 *
 * @param {object} schema the AJV schema
 * @param {object} data the json data to test
 * @returns {object} the result
 * @private
 */
function validate (schema, data) {
  const ajv = new Ajv({ allErrors: true })
  const validate = ajv.compile(schema)
  const valid = validate(data)

  return { valid, errors: validate.errors }
}

/** @private */
async function _wrap (promise, params, responseHandler = handleResponse) {
  let response
  try {
    response = await promise
    logger.debug('response', response)
  } catch (e) {
    logAndThrow(e)
  }

  return responseHandler(response, params)
}

/** @private */
async function handleV2Response (response, params) {
  if (response.ok || (response.status === 404 && params.operation === 'getV2')) {
    return response
  }
  if (![400, 403, 404, 409, 415, 422].includes(response.status)) {
    return handleResponse(response, params)
  }
  let error
  try {
    error = await response.json()
  } catch {
    error = {}
  }
  const serviceCode = error?.code
  if (response.status === 409 && serviceCode === 'CONDITION_NOT_MET' && params.conditional) {
    return response
  }
  const sdkDetails = { ...params, serviceCode, requestId: response.headers.get(REQUEST_ID_HEADER) }
  let code = 'ERROR_BAD_REQUEST'
  if (response.status === 409 && serviceCode === 'TYPE_MISMATCH') {
    code = 'ERROR_TYPE_MISMATCH'
  } else if (response.status === 403) {
    code = ['OUT_OF_MEMORY', 'OUT_OF_KEYS'].includes(serviceCode) ? 'ERROR_QUOTA_EXCEEDED' : 'ERROR_BAD_CREDENTIALS'
  }
  logAndThrow(new codes[code]({
    messageValues: [`State service rejected ${params.operation} with status: ${response.status}`],
    sdkDetails
  }))
}

/**
 * Handle a network response.
 *
 * @param {Response} response a fetch Response
 * @param {object} params the params to the network call
 * @returns {void}
 * @private
 */
async function handleResponse (response, params) {
  if (response.ok) {
    return response
  }

  const copyParams = cloneDeep(params)
  copyParams.requestId = response.headers.get(REQUEST_ID_HEADER)

  switch (response.status) {
    case 404:
      return response
    case 409: {
      const error = await response.json().catch(() => null)
      if (error?.code === 'TYPE_MISMATCH') {
        return logAndThrow(new codes.ERROR_TYPE_MISMATCH({ sdkDetails: copyParams }))
      }
      return response
    }
    case 401:
      return logAndThrow(new codes.ERROR_UNAUTHORIZED({ messageValues: ['State service'], sdkDetails: copyParams }))
    case 403:
      return logAndThrow(new codes.ERROR_BAD_CREDENTIALS({ messageValues: ['State service'], sdkDetails: copyParams }))
    case 413:
      return logAndThrow(new codes.ERROR_PAYLOAD_TOO_LARGE({ messageValues: ['State service'], sdkDetails: copyParams }))
    case 429:
      return logAndThrow(new codes.ERROR_REQUEST_RATE_TOO_HIGH({ sdkDetails: copyParams }))
    default: // 500 errors
      return logAndThrow(new codes.ERROR_INTERNAL({ messageValues: [`unexpected response from State service with status: ${response.status} body: ${await response.text()}`], sdkDetails: copyParams }))
  }
}

/** @private */
function logDebug (op, url, reqOptions) {
  logger.debug(`${op} ${JSON.stringify({ url, ...utils.withHiddenFields(reqOptions, ['headers.Authorization']) })}`)
}

/**
 * @abstract
 * @class AdobeState
 * @classdesc Cloud State Management
 * @hideconstructor
 */
class AdobeState {
  /**
   * Creates an instance of AdobeState.
   *
   * @memberof AdobeState
   * @private
   * @param {string} namespace the namespace for the Adobe State Store
   * @param {string} apikey the apikey for the Adobe State Store
   * @param {string} env the Adobe environment (AIO_CLI_ENV)
   * @param {('amer'|'apac'|'emea'|'aus')} [region] the region for the Adobe State Store. defaults to 'amer'
   * @param {string} [logLevel] the log level for the HttpExponentialBackoff instance
   * @param {number} [logRetryAfterSeconds] if the request has to retry because of a 429, it will log the retry attempt as a warning if the Retry-After value is greater than this number. Set to 0 to disable.
   */
  constructor (namespace, apikey, env, region, logLevel, logRetryAfterSeconds) {
    /** @private */
    this.namespace = namespace
    /** @private */
    this.apikey = apikey
    /** @private */
    this.basicAuthHeader = `Basic ${Buffer.from(apikey).toString('base64')}`
    /** @private */
    this.region = region
    /** @private */
    this.endpoint = this.getRegionalEndpoint(ENDPOINTS[env], region)
    /** @private */
    this.fetchRetry = new HttpExponentialBackoff({ logLevel, logRetryAfterSeconds })
  }

  /**
   * Gets the regional endpoint for an endpoint.
   *
   * @param {string} endpoint the endpoint to test
   * @param {string} region the region to set
   * @returns {string} the endpoint, with the correct region
   */
  getRegionalEndpoint (endpoint, region) {
    if (CUSTOM_ENDPOINT) {
      return CUSTOM_ENDPOINT
    }

    return endpoint.replaceAll(/<region>/gi, region)
  }

  /**
   * Creates a request url.
   *
   * @private
   * @param {string} containerURLPath defaults to '' to hit the container
   *   endpoint, add /data/key to hit the key endpoint
   * @param {object} queryObject the query variables to send
   * @param {string} version API version prefix, e.g. '/v2'; empty uses legacy endpoints
   * @returns {string} the constructed request url
   */
  createRequestUrl (containerURLPath = '', queryObject = {}, version = '') {
    const urlString = `${this.endpoint}${version}/containers/${this.namespace}${containerURLPath}`

    const requestUrl = new url.URL(urlString)
    // add the query params
    requestUrl.search = (new url.URLSearchParams(queryObject)).toString()
    return requestUrl.toString()
  }

  /**
   * Get Authorization headers.
   *
   * @private
   * @returns {string} the authorization headers
   */
  getAuthorizationHeaders () {
    return {
      Authorization: this.basicAuthHeader
    }
  }

  /**
   * Instantiates and returns a new AdobeState object
   *
   * @static
   * @param {AdobeStateCredentials} credentials the credential object
   * @returns {Promise<AdobeState>} a new AdobeState instance
   * @memberof AdobeState
   * @override
   * @private
   */
  static async init (credentials = {}) {
    // include ow environment vars to credentials
    if (!credentials.namespace && !credentials.apikey) {
      credentials.namespace = process.env.__OW_NAMESPACE
      credentials.apikey = process.env.__OW_API_KEY
    }

    const cloned = utils.withHiddenFields(credentials, ['apikey'])
    logger.debug(`init AdobeState with ${JSON.stringify(cloned, null, 2)}`)

    const env = getCliEnv()

    if (env === 'stage' &&
      credentials.region && credentials.region !== ALLOWED_STAGE_REGION) {
      logAndThrow(new codes.ERROR_BAD_ARGUMENT({
        messageValues: `AIO_CLI_ENV=stage only supports the ${ALLOWED_STAGE_REGION} region.`,
        sdkDetails: cloned
      }))
    }

    if (!credentials.region) {
      credentials.region = ALLOWED_REGIONS.at(0) // first item is the default
    }

    const schema = {
      type: 'object',
      properties: {
        region: {
          type: 'string',
          enum: ALLOWED_REGIONS
        },
        apikey: { type: 'string' },
        namespace: { type: 'string' }
      },
      required: ['apikey', 'namespace']
    }

    const { valid, errors } = validate(schema, credentials)
    if (!valid) {
      logAndThrow(new codes.ERROR_BAD_ARGUMENT({
        messageValues: utils.formatAjvErrors(errors),
        sdkDetails: cloned
      }))
    }

    return new AdobeState(
      credentials.namespace,
      credentials.apikey,
      env,
      credentials.region,
      credentials.logLevel,
      credentials.logRetryAfterSeconds
    )
  }

  /* **************************** ADOBE STATE STORE OPERATORS ***************************** */

  /**
   * Retrieves the state value for given key.
   * If the key doesn't exist returns undefined.
   *
   * @param {string} key state key identifier
   * @returns {Promise<AdobeStateGetReturnValue>} get response holding value and additional info
   * @memberof AdobeState
   */
  async get (key) {
    const schema = {
      type: 'object',
      properties: {
        key: {
          type: 'string',
          pattern: REGEX_PATTERN_STORE_KEY
        }
      }
    }

    const { valid, errors } = validate(schema, { key })
    if (!valid) {
      logAndThrow(new codes.ERROR_BAD_ARGUMENT({
        messageValues: utils.formatAjvErrors(errors),
        sdkDetails: { key, errors }
      }))
    }

    const requestOptions = {
      method: 'GET',
      headers: {
        ...this.getAuthorizationHeaders()
      }
    }

    const url = this.createRequestUrl(`/data/${key}`)
    logDebug('get', url, requestOptions)

    const promise = this.fetchRetry.exponentialBackoff(url, requestOptions)
    const response = await _wrap(promise, { key })
    if (response.ok) {
      // we only expect string values
      const value = await response.text()
      const expiration = new Date(Number(response.headers.get(HEADER_KEY_EXPIRES))).toISOString()

      return { value, expiration }
    }
  }

  /**
   * Creates or updates a state key-value pair
   *
   * @param {string} key state key identifier
   * @param {string} value state value
   * @param {AdobeStatePutOptions} [options] put options
   * @returns {Promise<string|null>} key, or `null` if a specified ifNotExists/ifExists
   *   condition was not met and the value was not written.
   * @memberof AdobeState
   */
  async put (key, value, options = {}) {
    logger.debug(`put '${key}' with options ${JSON.stringify(options)}`)

    const schema = {
      type: 'object',
      properties: {
        key: {
          type: 'string',
          pattern: REGEX_PATTERN_STORE_KEY
        },
        value: {
          type: 'string'
        },
        ttl: {
          type: 'integer'
        },
        ifNotExists: {
          type: 'boolean'
        },
        ifExists: {
          type: 'boolean'
        }
      }
    }

    // validation
    const { ttl, ifNotExists, ifExists } = options
    const { valid, errors } = validate(schema, { key, value, ttl, ifNotExists, ifExists })
    if (!valid) {
      logAndThrow(new codes.ERROR_BAD_ARGUMENT({
        messageValues: utils.formatAjvErrors(errors),
        sdkDetails: { key, valueLength: value.length, options, errors }
      }))
    }
    if (ttl !== undefined && (ttl < 0 || ttl > MAX_TTL_SECONDS)) {
      // error message is nicer like this than for
      logAndThrow(new codes.ERROR_BAD_ARGUMENT({
        messageValues: 'ttl must be <= 365 days (31536000s). Infinite TTLs (< 0) are not supported.',
        sdkDetails: { key, valueLength: value.length, options }
      }))
    }
    if (ifNotExists && ifExists) {
      logAndThrow(new codes.ERROR_BAD_ARGUMENT({
        messageValues: 'ifNotExists and ifExists are mutually exclusive.',
        sdkDetails: { key, valueLength: value.length, options }
      }))
    }

    const queryParams = {
      ...(ttl !== undefined ? { ttl } : {}),
      ...(ifNotExists ? { ifNotExists } : {}),
      ...(ifExists ? { ifExists } : {})
    }
    const requestOptions = {
      method: 'PUT',
      headers: {
        ...this.getAuthorizationHeaders(),
        'Content-Type': 'application/octet-stream'
      },
      body: value
    }

    const url = this.createRequestUrl(`/data/${key}`, queryParams)

    logDebug('put', url, requestOptions)
    const promise = this.fetchRetry.exponentialBackoff(
      url,
      requestOptions
    )
    const response = await _wrap(promise, { key, value, ...options })
    if ((ifNotExists && response.status === 409) || (ifExists && response.status === 404)) {
      // the requested condition was not met, nothing was written
      return null
    }
    return key
  }

  /**
   * Retrieves a string or hash using the V2 API.
   * Returns undefined if the key does not exist. Requires a V2-capable service.
   *
   * @param {string} key state key identifier
   * @returns {Promise<AdobeStateGetV2ReturnValue|undefined>} typed value and expiration
   * @memberof AdobeState
   */
  async getV2 (key) {
    validateV2Key(key)
    const requestOptions = {
      method: 'GET',
      headers: this.getAuthorizationHeaders()
    }
    const url = this.createRequestUrl(`/data/${key}`, {}, '/v2')
    logDebug('getV2', url, requestOptions)
    const response = await _wrap(
      this.fetchRetry.exponentialBackoff(url, requestOptions),
      { key, operation: 'getV2' },
      handleV2Response
    )
    if (response.status === 404) return undefined
    const { type, value } = await response.json()
    const expiration = new Date(Number(response.headers.get(HEADER_KEY_EXPIRES))).toISOString()
    return { type, value, expiration }
  }

  /**
   * Replaces an entire string or hash using the V2 API.
   * Strings must be nonempty valid Unicode. Hashes contain 1-100 string fields;
   * field names are 1-256 UTF-8 bytes. The value (including hash field names)
   * and each comparison are limited to 1 MiB of UTF-8 text.
   * TTL defaults to 24 hours when omitted or zero; maximum is MAX_TTL.
   * ifMatches supports whole-value equality or selected hash-field equality,
   * but a successful write always replaces the entire value, never merges it.
   * Requires a V2-capable service; existing keys cannot change type.
   *
   * @param {string} key state key identifier
   * @param {AdobeStatePutV2Input} input typed value and optional TTL/write condition
   * @returns {Promise<string|null>} key on success, or null when the write condition is not met
   * @memberof AdobeState
   */
  async putV2 (key, input) {
    validateV2Put(key, input)
    const requestOptions = {
      method: 'PUT',
      headers: {
        ...this.getAuthorizationHeaders(),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(input)
    }
    const url = this.createRequestUrl(`/data/${key}`, {}, '/v2')
    logDebug('putV2', url, { ...requestOptions, body: '<hidden>' })
    const response = await _wrap(
      this.fetchRetry.exponentialBackoff(url, requestOptions),
      { key, operation: 'putV2', conditional: !!(input.ifExists || input.ifNotExists || input.ifMatches) },
      handleV2Response
    )
    return response.status === 409 ? null : key
  }

  /**
   * Deletes a state key-value pair
   *
   * @param {string} key state key identifier
   * @returns {Promise<string|null>} key of deleted state or `null` if state does not exist
   * @memberof AdobeState
   */
  async delete (key) {
    logger.debug(`delete '${key}'`)

    const requestOptions = {
      method: 'DELETE',
      headers: {
        ...this.getAuthorizationHeaders()
      }
    }

    const schema = {
      type: 'object',
      properties: {
        key: {
          type: 'string',
          pattern: REGEX_PATTERN_STORE_KEY
        }
      }
    }
    const { valid, errors } = validate(schema, { key })
    if (!valid) {
      logAndThrow(new codes.ERROR_BAD_ARGUMENT({
        messageValues: utils.formatAjvErrors(errors),
        sdkDetails: { key, errors }
      }))
    }

    const url = this.createRequestUrl(`/data/${key}`)

    logDebug('delete', url, requestOptions)
    const promise = this.fetchRetry.exponentialBackoff(url, requestOptions)
    const response = await _wrap(promise, { key })
    if (response.status === 404) {
      return null
    } else {
      return key
    }
  }

  /**
   * Deletes multiple key-values. The match option is required as a safeguard.
   * CAUTION: use `{ match: '*' }` to delete all key-values.
   * @example
   *  await state.deleteAll({ match: 'abc*' })
   * @param {object} options deleteAll options.
   * @param {string} options.match REQUIRED, a glob pattern to specify which keys to delete.
   * @returns {Promise<{ keys: number }>} returns an object with the number of deleted keys.
   * @memberof AdobeState
   */
  async deleteAll (options = {}) {
    const requestOptions = {
      method: 'DELETE',
      headers: {
        ...this.getAuthorizationHeaders()
      }
    }

    const schema = {
      type: 'object',
      properties: {
        match: { type: 'string', pattern: REGEX_PATTERN_MATCH_KEY }
      },
      required: ['match'] // safeguard, you cannot call deleteAll without matching specific keys!
    }
    const { valid, errors } = validate(schema, options)
    if (!valid) {
      logAndThrow(new codes.ERROR_BAD_ARGUMENT({
        messageValues: utils.formatAjvErrors(errors),
        sdkDetails: { options, errors }
      }))
    }

    const queryParams = { matchData: options.match }
    const url = this.createRequestUrl('', queryParams)

    logDebug('deleteAll', url, requestOptions)

    // ! be extra cautious, if the `matchData` param is not specified the whole container will be deleted
    const promise = this.fetchRetry.exponentialBackoff(url, requestOptions)
    const response = await _wrap(promise, {})

    if (response.status === 404) {
      return { keys: 0 }
    } else {
      const { keys } = await response.json()
      return { keys }
    }
  }

  /**
   * There exists key-values in the region.
   *
   * @returns {Promise<boolean>} true if exists, false if not
   * @memberof AdobeState
   */
  async any () {
    const requestOptions = {
      method: 'HEAD',
      headers: {
        ...this.getAuthorizationHeaders()
      }
    }

    const url = this.createRequestUrl()
    logDebug('any', url, requestOptions)

    const promise = this.fetchRetry.exponentialBackoff(url, requestOptions)
    const response = await _wrap(promise, {})
    return (response.status !== 404)
  }

  /**
   * Get stats.
   *
   * @returns {Promise<{ bytesKeys: number, bytesValues: number, keys: number }>} State container stats.
   * @memberof AdobeState
   */
  async stats () {
    const requestOptions = {
      method: 'GET',
      headers: {
        ...this.getAuthorizationHeaders()
      }
    }

    const url = this.createRequestUrl()
    logDebug('stats', url, requestOptions)

    const promise = this.fetchRetry.exponentialBackoff(url, requestOptions)
    const response = await _wrap(promise, {})
    if (response.status === 404) {
      return { keys: 0, bytesKeys: 0, bytesValues: 0 }
    } else {
      const { keys, bytesKeys, bytesValues } = await response.json()
      return { keys, bytesKeys, bytesValues }
    }
  }

  /**
   * List keys, returns an iterator. Every call scans 1000 keys.
   * @example
   *  for await (const { keys } of state.list({ match: 'abc*' })) {
   *    console.log(keys)
   *  }
   * @param {object} options list options
   * @param {string} options.match a glob pattern that supports '*' to filter
   *   keys.
   * @returns {AsyncGenerator<{ keys: string[] }>} an async generator which yields a
   *   { keys } object at every iteration.
   * @memberof AdobeState
   */
  list (options = {}) {
    logger.debug('list', options)

    // Warn if countHint is passed - it has no effect
    if (options.countHint !== undefined) {
      logger.warn('The \'countHint\' option has been removed and is ignored.')
    }

    const requestOptions = {
      method: 'GET',
      headers: {
        ...this.getAuthorizationHeaders()
      }
    }

    const queryParams = {}
    if (options.match) {
      queryParams.match = options.match
    }

    const schema = {
      type: 'object',
      properties: {
        match: { type: 'string', pattern: REGEX_PATTERN_MATCH_KEY }
      }
    }

    const { valid, errors } = validate(schema, queryParams)
    if (!valid) {
      logAndThrow(new codes.ERROR_BAD_ARGUMENT({
        messageValues: utils.formatAjvErrors(errors),
        sdkDetails: { queryParams, errors }
      }))
    }

    const stateInstance = this
    return (async function * iter () {
      let cursor = 0

      do {
        const url = stateInstance.createRequestUrl('/data', { ...queryParams, cursor })
        logDebug('list', url, requestOptions)

        const promise = stateInstance.fetchRetry.exponentialBackoff(
          url,
          requestOptions
        )
        const response = await _wrap(promise, { ...queryParams, cursor })
        if (response.status === 404) {
          yield { keys: [] }
          return
        }
        const res = await response.json()
        cursor = res.cursor

        yield { keys: res.keys }
      } while (cursor !== 0)
    }())
  }
}

module.exports = { AdobeState }
