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

const { REGEX_PATTERN_STORE_KEY, MAX_KEY_SIZE, MAX_VALUE_SIZE, MAX_TTL_SECONDS } = require('../constants')

const keyRegex = new RegExp(REGEX_PATTERN_STORE_KEY)

/**
 * Result statuses of {@link convertLegacyItem}.
 *
 * @private
 */
const CONVERT_STATUS = {
  OK: 'ok',
  EXPIRED: 'expired',
  INVALID_KEY: 'invalid_key',
  INVALID_VALUE: 'invalid_value',
  TOO_LARGE: 'too_large'
}

/**
 * @private
 * @param {string} key a v3 key
 * @returns {boolean} true if the key is accepted by v5
 */
function isValidV5Key (key) {
  return typeof key === 'string' && keyRegex.test(key)
}

/**
 * v3 accepted any JSON value, v5 only accepts strings.
 *
 * @private
 * @param {any} value a v3 value
 * @returns {string|undefined} the v5 string value, undefined if the value cannot be represented
 */
function toV5Value (value) {
  if (typeof value === 'string') {
    return value
  }
  return JSON.stringify(value)
}

/**
 * Computes the v5 ttl of a v3 Cosmos item.
 * A v3 ttl < 0 means the item never expires: v5 does not support this, it is mapped to `maxTtlSeconds`.
 * Items without a ttl get the Cosmos container default, which this code cannot read. They are treated like items that
 * never expire, so that they are migrated rather than deleted. aio-lib-state v3 always sets a ttl.
 *
 * @private
 * @param {object} item Cosmos item with `ttl` (seconds, < 0 or missing: never expires) and `_ts` (last write time in seconds)
 * @param {number} nowMs current time in ms
 * @param {number} maxTtlSeconds max ttl supported by v5
 * @returns {{ ttl: number, expired: boolean, infinite: boolean }} remaining ttl in seconds
 */
function remainingTtlSeconds (item, nowMs, maxTtlSeconds) {
  if (typeof item.ttl !== 'number' || item.ttl < 0) {
    return { ttl: maxTtlSeconds, expired: false, infinite: true }
  }
  let remaining = Math.ceil(item.ttl)
  if (typeof item._ts === 'number') {
    remaining = Math.ceil(((item._ts + item.ttl) * 1000 - nowMs) / 1000)
  }
  if (remaining <= 0) {
    return { ttl: 0, expired: true, infinite: false }
  }
  return { ttl: Math.min(remaining, maxTtlSeconds), expired: false, infinite: false }
}

/**
 * Converts a v3 Cosmos item to a v5 key-value.
 *
 * @private
 * @param {object} item the Cosmos item: `id`, `value`, `ttl`, `_ts`
 * @param {object} [options] options
 * @param {number} [options.nowMs] current time in ms, defaults to Date.now()
 * @param {number} [options.maxTtlSeconds] max v5 ttl, also used for items that never expire
 * @returns {object} the conversion result: `status` (see CONVERT_STATUS) and `key`, plus `value`, `ttl`,
 *  `infiniteTtl` and `bytes` when ok, `reason` or `bytes` otherwise. Only `status === 'ok'` can be written to v5
 */
function convertLegacyItem (item, { nowMs = Date.now(), maxTtlSeconds = MAX_TTL_SECONDS } = {}) {
  const key = item.id

  const { ttl, expired, infinite } = remainingTtlSeconds(item, nowMs, maxTtlSeconds)
  if (expired) {
    return { status: CONVERT_STATUS.EXPIRED, key }
  }

  if (!isValidV5Key(key)) {
    return { status: CONVERT_STATUS.INVALID_KEY, key, reason: `key must match /[a-zA-Z0-9-_.]{1,${MAX_KEY_SIZE}}/` }
  }

  const value = toV5Value(item.value)
  if (value === undefined || value === '') {
    return { status: CONVERT_STATUS.INVALID_VALUE, key, reason: 'value is empty or cannot be converted to a string' }
  }

  const bytes = Buffer.byteLength(value, 'utf8')
  if (bytes > MAX_VALUE_SIZE) {
    return { status: CONVERT_STATUS.TOO_LARGE, key, bytes }
  }

  return { status: CONVERT_STATUS.OK, key, value, ttl, infiniteTtl: infinite, bytes }
}

module.exports = {
  CONVERT_STATUS,
  isValidV5Key,
  toV5Value,
  remainingTtlSeconds,
  convertLegacyItem
}
