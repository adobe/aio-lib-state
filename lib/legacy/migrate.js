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
const { LEGACY_MIGRATION_CONCURRENCY, LEGACY_QUERY_PAGE_SIZE } = require('../constants')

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

/**
 * Runs `fn` on all items, with at most `concurrency` calls in flight.
 *
 * @private
 * @param {Array} items items
 * @param {number} concurrency max parallel calls
 * @param {Function} fn async function called with each item
 * @returns {Promise<void>} resolves when all calls are done, rejects on the first error
 */
async function forEachWithConcurrency (items, concurrency, fn) {
  let next = 0
  let stopped = false
  const worker = async () => {
    // after an error, workers finish their current item but don't pick new ones
    while (!stopped && next < items.length) {
      const item = items[next++]
      try {
        await fn(item)
      } catch (e) {
        stopped = true
        throw e
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker))
}

/**
 * Errors after which every following write would fail too: wrong credentials, or v5 storage limits reached.
 *
 * @private
 * @param {Error} e error
 * @returns {boolean} true if the migration should stop
 */
function isFatalError (e) {
  if (e.code === 'ERROR_UNAUTHORIZED' || e.code === 'ERROR_BAD_CREDENTIALS') {
    return true
  }
  return e.code === 'ERROR_LEGACY_STORE' && [401, 403].includes(e.sdkDetails?.status)
}

/**
 * Report of a bulk v3 to v5 migration.
 *
 * @typedef AdobeStateMigrationReport
 * @type {object}
 * @property {boolean} dryRun true if nothing was written or deleted
 * @property {number} scanned number of v3 keys processed
 * @property {number} migrated keys moved to v5 (in a dry run: keys that would be moved)
 * @property {number} skippedNewerInV5 keys that already existed in v5, the v3 copy was deleted
 * @property {number} expired expired v3 keys, deleted
 * @property {number} infiniteTtlCapped migrated keys that never expired in v3 and now expire after the max ttl
 * @property {Array<{key: string, reason: string}>} invalidKeys keys not valid in v5, left in v3
 * @property {Array<{key: string, reason: string}>} invalidValues empty values, left in v3
 * @property {Array<{key: string, bytes: number}>} tooLarge values larger than 1MB, left in v3
 * @property {Array<{key: string, code: string, message: string}>} failed keys that failed, left in v3, safe to retry
 * @property {boolean} done true if all v3 keys were processed, false if the run stopped because of `maxDurationMs`
 * @property {string} [continuationToken] set when `done` is false: pass it to the next run to continue from there
 */

/**
 * @private
 * @param {boolean} dryRun dry run
 * @returns {AdobeStateMigrationReport} an empty report
 */
function newReport (dryRun) {
  return {
    dryRun,
    scanned: 0,
    migrated: 0,
    skippedNewerInV5: 0,
    expired: 0,
    infiniteTtlCapped: 0,
    invalidKeys: [],
    invalidValues: [],
    tooLarge: [],
    failed: [],
    done: false
  }
}

/** @private */
function addToReport (report, result) {
  switch (result.status) {
    case MIGRATE_STATUS.MIGRATED:
      report.migrated++
      if (result.infiniteTtl) {
        report.infiniteTtlCapped++
      }
      break
    case MIGRATE_STATUS.SKIPPED_NEWER_IN_V5:
      report.skippedNewerInV5++
      break
    case MIGRATE_STATUS.EXPIRED:
      report.expired++
      break
    case MIGRATE_STATUS.INVALID_KEY:
      report.invalidKeys.push({ key: result.key, reason: result.reason })
      break
    case MIGRATE_STATUS.INVALID_VALUE:
      report.invalidValues.push({ key: result.key, reason: result.reason })
      break
    case MIGRATE_STATUS.TOO_LARGE:
      report.tooLarge.push({ key: result.key, bytes: result.bytes })
      break
  }
}

/**
 * Moves all v3 items of the namespace to v5, see {@link migrateItem}.
 * Running it again is safe: moved items are gone from v3, and existing v5 keys are never overwritten.
 *
 * @private
 * @param {object} state the v5 state store
 * @param {object} legacyStore the v3 store
 * @param {object} [options] options
 * @param {boolean} [options.dryRun] only report what would happen
 * @param {number} [options.concurrency] max keys migrated in parallel
 * @param {number} [options.pageSize] v3 items read per page
 * @param {Function} [options.onProgress] called with the report after each page
 * @param {number} [options.maxDurationMs] stop after the page during which this time is reached, see report `done`
 * @param {string} [options.continuationToken] continue a run that stopped because of `maxDurationMs`
 * @returns {Promise<AdobeStateMigrationReport>} the report. On a fatal error, the error is thrown with the report so
 *   far in `e.migrationReport`.
 */
async function migrateAll (state, legacyStore, {
  dryRun = false,
  concurrency = LEGACY_MIGRATION_CONCURRENCY,
  pageSize = LEGACY_QUERY_PAGE_SIZE,
  onProgress,
  maxDurationMs,
  continuationToken
} = {}) {
  const report = newReport(dryRun)
  const startMs = Date.now()
  try {
    do {
      const page = await legacyStore.queryPage({ continuationToken, pageSize })
      continuationToken = page.continuationToken

      await forEachWithConcurrency(page.items, concurrency, async (item) => {
        report.scanned++
        try {
          addToReport(report, await migrateItem(state, legacyStore, item, { dryRun }))
        } catch (e) {
          if (isFatalError(e)) {
            throw e
          }
          report.failed.push({ key: item.id, code: e.code, message: e.message })
        }
      })

      if (onProgress) {
        onProgress(report)
      }
      // only stop between pages, so the continuation token never skips unprocessed items
      if (continuationToken && maxDurationMs && Date.now() - startMs >= maxDurationMs) {
        report.continuationToken = continuationToken
        return report
      }
    } while (continuationToken)
    report.done = true
  } catch (e) {
    e.migrationReport = report
    throw e
  }
  return report
}

module.exports = {
  MIGRATE_STATUS,
  migrateItem,
  migrateKey,
  migrateAll
}
