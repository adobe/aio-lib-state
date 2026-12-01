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

/* ************* v3 to v5 migration check, runs as an I/O Runtime action *************
 * The v3 Cosmos DB only accepts connections from I/O Runtime, so the v3 to v5 migration can't be tested from a laptop.
 * This action seeds data with the real v3 library, checks migration on read and the bulk migration, and returns one
 * result per check.
 * See e2e.md for how to deploy and invoke it.
 */

const { randomInt } = require('node:crypto')

const waitFor = (ms) => new Promise(resolve => setTimeout(resolve, ms))

/**
 * @param {object} params action params
 * @param {string} [params.env] 'stage' or 'prod', defaults to 'stage'
 * @returns {Promise<{ ok: boolean, checks: Array<object> }>} results
 */
async function main (params) {
  process.env.AIO_CLI_ENV = params.env || 'stage'
  const stateLib = require('@adobe/aio-lib-state')
  const stateLibV3 = require('aio-lib-state-v3')

  const prefix = `${Date.now()}.${randomInt(100)}.mig`
  const key = (name) => `${prefix}.${name}`
  const INVALID_V5_KEY = `${prefix}:invalid`
  const LARGE_VALUE = 'a'.repeat(1.5 * 1024 * 1024)

  const checks = []
  const check = (name, ok, details) => checks.push({ name, ok: !!ok, ...(ok ? {} : { details }) })
  const step = async (name, fn) => {
    try {
      await fn()
    } catch (e) {
      checks.push({ name, ok: false, error: `${e.code || ''} ${e.message}`.trim() })
    }
  }

  const v3 = await stateLibV3.init()
  const v5 = await stateLib.init()
  const v5Migrating = await stateLib.init({ migrateFromV3: true })

  await step('migration on read', async () => {
    const k = key('onread')
    await v3.put(k, { nested: [1, 'two'] }, { ttl: 3600 })
    check('on read: not visible in v5 without migration', (await v5.get(k)) === undefined)
    const res = await v5Migrating.get(k)
    check('on read: value returned and JSON serialized', res?.value === '{"nested":[1,"two"]}', res)
    check('on read: remaining ttl kept', new Date(res?.expiration).getTime() > Date.now() + 3500 * 1000, res?.expiration)
    check('on read: now stored in v5', (await v5.get(k))?.value === '{"nested":[1,"two"]}')
    check('on read: removed from v3', (await v3.get(k)) === undefined)
  })

  await step('key in both stores', async () => {
    const k = key('both')
    await v3.put(k, 'old', { ttl: 3600 })
    await v5.put(k, 'new', { ttl: 3600 })
    check('both: v5 value served', (await v5Migrating.get(k))?.value === 'new')
    check('both: v3 copy untouched by get', (await v3.get(k))?.value === 'old')
    await v3.delete(k)
  })

  await step('delete on both stores', async () => {
    const k = key('delete')
    await v3.put(k, 'in-v3', { ttl: 3600 })
    await v5.put(k, 'in-v5', { ttl: 3600 })
    check('delete: returns the key', (await v5Migrating.delete(k)) === k)
    check('delete: gone from v5', (await v5.get(k)) === undefined)
    check('delete: gone from v3', (await v3.get(k)) === undefined)
  })

  await step('too large for v5', async () => {
    const k = key('large')
    await v3.put(k, LARGE_VALUE, { ttl: 3600 })
    check('large: not migrated on read', (await v5Migrating.get(k)) === undefined)
    check('large: still in v3', (await v3.get(k))?.value === LARGE_VALUE)
  })

  const b = {
    string: key('bulk.string'),
    object: key('bulk.object'),
    infinite: key('bulk.infinite'),
    expiring: key('bulk.expiring'),
    newer: key('bulk.newer')
  }
  await step('bulk migration', async () => {
    await Promise.all([
      v3.put(b.string, 'hello', { ttl: 3600 }),
      v3.put(b.object, { a: 1 }, { ttl: 3600 }),
      v3.put(b.infinite, 'forever', { ttl: -1 }),
      v3.put(b.expiring, 'soon gone', { ttl: 2 }),
      v3.put(b.newer, 'old', { ttl: 3600 }),
      v3.put(INVALID_V5_KEY, 'v', { ttl: 3600 }),
      v5.put(b.newer, 'new', { ttl: 3600 })
    ])
    await waitFor(3000)

    const dry = await v5.migrateFromV3({ dryRun: true })
    check('bulk dry run: reports keys to migrate', dry.dryRun && dry.migrated >= 4, dry)
    check('bulk dry run: reports the invalid key', dry.invalidKeys.some(x => x.key === INVALID_V5_KEY), dry.invalidKeys)
    check('bulk dry run: reports the large value', dry.tooLarge.some(x => x.key === key('large')), dry.tooLarge)
    check('bulk dry run: nothing written', (await v5.get(b.string)) === undefined)
    check('bulk dry run: nothing deleted', (await v3.get(b.string))?.value === 'hello')

    // time limit + resume: 1 ms and small pages stop after every page, continuing must cover the same keys
    const first = await v5.migrateFromV3({ dryRun: true, pageSize: 2, maxDurationMs: 1 })
    check('bulk resume: stops after the time limit', first.done === false && typeof first.continuationToken === 'string' && first.scanned === 2, first)
    let resumed = first.scanned
    let rounds = 1
    for (let token = first.continuationToken; token; rounds++) {
      const next = await v5.migrateFromV3({ dryRun: true, pageSize: 2, maxDurationMs: 1, continuationToken: token })
      resumed += next.scanned
      token = next.done ? undefined : next.continuationToken
    }
    check('bulk resume: continuing covers all keys', rounds > 1 && resumed === dry.scanned, { rounds, resumed, scanned: dry.scanned })

    const pages = []
    const report = await v5.migrateFromV3({ onProgress: r => pages.push(r.scanned) })
    check('bulk: no failures', report.failed.length === 0, report.failed)
    check('bulk: progress reported', pages.length >= 1)
    check('bulk: counts', report.migrated >= 3 && report.infiniteTtlCapped >= 1 && report.skippedNewerInV5 >= 1, report)
    check('bulk: string migrated', (await v5.get(b.string))?.value === 'hello')
    check('bulk: object migrated as JSON', (await v5.get(b.object))?.value === '{"a":1}')
    check('bulk: newer v5 value kept', (await v5.get(b.newer))?.value === 'new')
    check('bulk: expired key not migrated', (await v5.get(b.expiring)) === undefined)
    const infinite = await v5.get(b.infinite)
    check('bulk: infinite ttl capped to ~365 days', infinite?.value === 'forever' &&
      new Date(infinite.expiration).getTime() > Date.now() + 364 * 24 * 3600 * 1000, infinite)
    const leftInV3 = await Promise.all([b.string, b.object, b.infinite, b.newer].map(k => v3.get(k)))
    check('bulk: migrated keys removed from v3', leftInV3.every(x => x === undefined), leftInV3)
    check('bulk: invalid key left in v3', (await v3.get(INVALID_V5_KEY))?.value === 'v')

    const again = await v5.migrateFromV3()
    check('bulk re-run: nothing left to migrate', again.migrated === 0 && again.skippedNewerInV5 === 0 && again.failed.length === 0, again)
  })

  await step('cleanup', async () => {
    await v5.deleteAll({ match: `${prefix}*` })
    await Promise.all([INVALID_V5_KEY, key('large')].map(k => v3.delete(k)))
  })

  return { ok: checks.every(c => c.ok), passed: checks.filter(c => c.ok).length, total: checks.length, checks }
}

exports.main = main
