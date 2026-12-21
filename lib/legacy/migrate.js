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

const { CONVERT_STATUS, convertLegacyItem } = require('./transform')

/**
 * Result statuses of a key migration.
 *
 * @private
 */
const MIGRATE_STATUS = {
  NOT_FOUND: 'not_found',
  MIGRATED: 'migrated',
  SKIPPED_NEWER_IN_V5: 'skipped_newer_in_v5',
  EXPIRED: CONVERT_STATUS.EXPIRED,
  INVALID_KEY: CONVERT_STATUS.INVALID_KEY,
  INVALID_VALUE: CONVERT_STATUS.INVALID_VALUE,
  TOO_LARGE: CONVERT_STATUS.TOO_LARGE
}

/**
 * Moves one v3 item to v5.
 *
 * The v5 write always happens before the v3 delete: a failure in between leaves the key in both stores, it is never
 * lost. `ifNotExists` keeps a newer v5 value, and the etag condition never deletes a v3 item that changed meanwhile.
 * Items that cannot be represented in v5 (invalid key or value, too large) are left in v3.
 *
 * @private
 * @param {object} state the v5 state store
 * @param {object} legacyStore the v3 store
 * @param {LegacyItem} item the v3 item
 * @param {object} [options] options
 * @param {boolean} [options.dryRun] only report what would happen, nothing is written or deleted
 * @param {number} [options.nowMs] current time in ms
 * @returns {Promise<object>} the result: `status` (see MIGRATE_STATUS) and `key`, plus `value`, `expiration`,
 *   `infiniteTtl` and `bytes` when migrated, `reason` or `bytes` when the item cannot be migrated
 */
async function migrateItem (state, legacyStore, item, { dryRun = false, nowMs = Date.now() } = {}) {
  const converted = convertLegacyItem(item, { nowMs })
  const { key } = converted
  const etag = item._etag

  if (converted.status === CONVERT_STATUS.EXPIRED) {
    if (!dryRun) {
      await legacyStore.delete(key, { etag })
    }
    return { status: MIGRATE_STATUS.EXPIRED, key }
  }
  if (converted.status !== CONVERT_STATUS.OK) {
    return converted
  }

  const { value, ttl, infiniteTtl, bytes } = converted
  const migrated = {
    status: MIGRATE_STATUS.MIGRATED,
    key,
    value,
    expiration: new Date(nowMs + ttl * 1000).toISOString(),
    infiniteTtl,
    bytes
  }
  if (dryRun) {
    return migrated
  }

  const written = await state.put(key, value, { ttl, ifNotExists: true })
  await legacyStore.delete(key, { etag })
  if (written === null) {
    return { status: MIGRATE_STATUS.SKIPPED_NEWER_IN_V5, key }
  }
  return migrated
}

/**
 * Moves one v3 key to v5, see {@link migrateItem}.
 *
 * @private
 * @param {object} state the v5 state store
 * @param {object} legacyStore the v3 store
 * @param {string} key the key
 * @param {object} [options] see migrateItem
 * @returns {Promise<object>} the result, status is `not_found` if the key is not in v3
 */
async function migrateKey (state, legacyStore, key, options) {
  const item = await legacyStore.read(key)
  if (!item) {
    return { status: MIGRATE_STATUS.NOT_FOUND, key }
  }
  return migrateItem(state, legacyStore, item, options)
}

module.exports = {
  MIGRATE_STATUS,
  migrateItem,
  migrateKey
}
