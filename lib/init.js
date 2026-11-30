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

const logger = require('@adobe/aio-lib-core-logging')('@adobe/aio-lib-state', { provider: 'debug' })

const utils = require('./utils')
const { AdobeState } = require('./AdobeState')
const { ENV_MIGRATE_FROM_V3 } = require('./constants')
const DEFAULT_LOG_RETRY_AFTER_SECONDS = 10

/* *********************************** typedefs *********************************** */
/**
 * An object holding the OpenWhisk credentials
 *
 * @typedef OpenWhiskCredentials
 * @type {object}
 * @property {string} namespace user namespace
 * @property {string} auth auth key
 */

/* *********************************** helpers & init() *********************************** */

/**
 * Initializes and returns the key-value-store SDK.
 *
 * To use the SDK you must either provide your
 * [OpenWhisk credentials]{@link OpenWhiskCredentials} in
 * `config.ow` or your own
 *
 * OpenWhisk credentials can also be read from environment variables `__OW_NAMESPACE` and `__OW_API_KEY`.
 *
 * @param {object} [config] used to init the sdk
 * @param {OpenWhiskCredentials} [config.ow]
 * {@link OpenWhiskCredentials}. Set those if you want
 * to use ootb credentials to access the state management service. OpenWhisk
 * namespace and auth can also be passed through environment variables:
 * `__OW_NAMESPACE` and `__OW_API_KEY`
 * @param {string} [config.region] optional region to use, accepted values: `amer` (default), `emea`, `apac`, `aus`
 * @param {string} [config.logLevel] optional log level for the HttpExponentialBackoff instance
 * @param {number} [config.logRetryAfterSeconds] Defaults to 10. if the request has to retry because of a 429, it will log the retry attempt as a warning if the Retry-After value is greater than this number. Set to 0 to disable.
 * @param {boolean} [config.migrateFromV3] Defaults to false, or to true if the `AIO_STATE_MIGRATE_FROM_V3` environment
 * variable is set to `true`. When enabled, `get` moves keys that are only found in the legacy v3 store (Cosmos DB) to
 * this store, and `delete` also deletes keys in the legacy v3 store.
 * @returns {Promise<AdobeState>} An AdobeState instance
 */
async function init (config = {}) {
  const logConfig = utils.withHiddenFields(config, ['ow.auth'])
  logger.debug(`init with config: ${JSON.stringify(logConfig, null, 2)}`)

  const { auth: apikey, namespace } = (config.ow ?? {})
  const {
    region,
    logLevel,
    logRetryAfterSeconds = DEFAULT_LOG_RETRY_AFTER_SECONDS,
    migrateFromV3 = process.env[ENV_MIGRATE_FROM_V3] === 'true'
  } = config

  return AdobeState.init({
    apikey,
    namespace,
    region,
    logLevel,
    logRetryAfterSeconds,
    migrateFromV3
  })
}

module.exports = { init }
