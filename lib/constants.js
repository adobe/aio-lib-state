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

const { PROD_ENV, STAGE_ENV } = require('@adobe/aio-lib-env')
const { isInternalToAdobeRuntime } = require('./utils')

// Default endpoints with protocol
// the endpoints must have the region encoded as '-<region>'
const ENDPOINT_PROD = 'https://storage-state-<region>.app-builder.adp.adobe.io'
const ENDPOINT_PROD_INTERNAL = 'https://storage-state-<region>.app-builder.int.adp.adobe.io'
/// we always use the stage public endpoint, as Runtime Prod doesn't have access to State Stage internal
/// see https://jira.corp.adobe.com/browse/ACNA-2699
const ENDPOINT_STAGE = 'https://storage-state-<region>.stg.app-builder.adp.adobe.io'
const ENDPOINT_STAGE_INTERNAL = 'https://storage-state-<region>.stg.app-builder.adp.adobe.io'

// prod
const ALLOWED_REGIONS = [ // first region is the default region
  'amer',
  'emea',
  'apac',
  'aus'
]
const ALLOWED_STAGE_REGION = 'amer' // STAGE only supports one region

// can be overwritten by env
const {
  // needs protocol
  AIO_STATE_ENDPOINT: CUSTOM_ENDPOINT = null // make sure users can point to any instance (e.g. for testing)
} = process.env

const ENDPOINTS = {
  [PROD_ENV]: isInternalToAdobeRuntime() ? ENDPOINT_PROD_INTERNAL : ENDPOINT_PROD,
  [STAGE_ENV]: isInternalToAdobeRuntime() ? ENDPOINT_STAGE_INTERNAL : ENDPOINT_STAGE
}

const MAX_KEY_SIZE = 1024 * 1 // 1KB
const MAX_VALUE_SIZE = 1024 * 1024 // 1MB, enforced by the State service
const MAX_TTL_SECONDS = 60 * 60 * 24 * 365 // 365 days
const HEADER_KEY_EXPIRES = 'x-key-expires-ms'

// v3 (Cosmos DB) to v5 migration
const ENV_MIGRATE_FROM_V3 = 'AIO_STATE_MIGRATE_FROM_V3'
const LEGACY_QUERY_PAGE_SIZE = 100
const LEGACY_MIGRATION_CONCURRENCY = 10

const REGEX_PATTERN_STORE_NAMESPACE = '^(development-)?([0-9]{3,10})-([a-z0-9]{1,20})(-([a-z0-9]{1,20}))?$'
// The regex for keys, allowed chars are alphanumerical with _ - .
const REGEX_PATTERN_STORE_KEY = `^[a-zA-Z0-9-_.]{1,${MAX_KEY_SIZE}}$`
// Same as REGEX_PATTERN_STORE_KEY with an added * to support glob-style matching
const REGEX_PATTERN_MATCH_KEY = `^[a-zA-Z0-9-_.*]{1,${MAX_KEY_SIZE}}$`
const REQUEST_ID_HEADER = 'x-request-id'

module.exports = {
  ALLOWED_REGIONS,
  ALLOWED_STAGE_REGION,
  ENDPOINTS,
  CUSTOM_ENDPOINT,
  MAX_KEY_SIZE,
  MAX_VALUE_SIZE,
  MAX_TTL_SECONDS,
  ENV_MIGRATE_FROM_V3,
  LEGACY_QUERY_PAGE_SIZE,
  LEGACY_MIGRATION_CONCURRENCY,
  REGEX_PATTERN_STORE_NAMESPACE,
  REGEX_PATTERN_STORE_KEY,
  HEADER_KEY_EXPIRES,
  REGEX_PATTERN_MATCH_KEY,
  REQUEST_ID_HEADER,
  // for testing only
  ENDPOINT_PROD,
  ENDPOINT_PROD_INTERNAL,
  ENDPOINT_STAGE,
  ENDPOINT_STAGE_INTERNAL
}
