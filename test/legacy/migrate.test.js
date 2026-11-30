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

const { MIGRATE_STATUS, migrateItem, migrateKey, migrateAll } = require('../../lib/legacy/migrate')
const { MAX_TTL_SECONDS } = require('../../lib/constants')

const NOW_MS = 1_700_000_000_000
const NOW_S = NOW_MS / 1000

let state, legacyStore

beforeEach(() => {
  state = { put: jest.fn(async (key) => key) }
  legacyStore = { read: jest.fn(), delete: jest.fn(async () => true) }
})

const item = (fields = {}) => ({ id: 'k', value: 'v', ttl: 3600, _ts: NOW_S, _etag: '"e1"', ...fields })

describe('migrateItem', () => {
  test('writes to v5 with ifNotExists, then deletes the v3 item with its etag', async () => {
    const res = await migrateItem(state, legacyStore, item(), { nowMs: NOW_MS })

    expect(res).toEqual({
      status: MIGRATE_STATUS.MIGRATED,
      key: 'k',
      value: 'v',
      expiration: new Date(NOW_MS + 3600 * 1000).toISOString(),
      infiniteTtl: false,
      bytes: 1
    })
    expect(state.put).toHaveBeenCalledWith('k', 'v', { ttl: 3600, ifNotExists: true })
    expect(legacyStore.delete).toHaveBeenCalledWith('k', { etag: '"e1"' })
    expect(state.put.mock.invocationCallOrder[0]).toBeLessThan(legacyStore.delete.mock.invocationCallOrder[0])
  })

  test('converts values and infinite ttls', async () => {
    const res = await migrateItem(state, legacyStore, item({ value: { a: 1 }, ttl: -1 }), { nowMs: NOW_MS })
    expect(res).toEqual(expect.objectContaining({ status: MIGRATE_STATUS.MIGRATED, value: '{"a":1}', infiniteTtl: true }))
    expect(state.put).toHaveBeenCalledWith('k', '{"a":1}', { ttl: MAX_TTL_SECONDS, ifNotExists: true })
  })

  test('keeps a newer v5 value and deletes the v3 copy', async () => {
    state.put.mockResolvedValue(null)
    const res = await migrateItem(state, legacyStore, item(), { nowMs: NOW_MS })
    expect(res).toEqual({ status: MIGRATE_STATUS.SKIPPED_NEWER_IN_V5, key: 'k' })
    expect(legacyStore.delete).toHaveBeenCalledWith('k', { etag: '"e1"' })
  })

  test('a failed v5 write leaves the v3 item untouched', async () => {
    state.put.mockRejectedValue(new Error('v5 down'))
    await expect(migrateItem(state, legacyStore, item(), { nowMs: NOW_MS })).rejects.toThrow('v5 down')
    expect(legacyStore.delete).not.toHaveBeenCalled()
  })

  test('expired items are deleted from v3 and not written', async () => {
    const res = await migrateItem(state, legacyStore, item({ ttl: 1, _ts: NOW_S - 10 }), { nowMs: NOW_MS })
    expect(res).toEqual({ status: MIGRATE_STATUS.EXPIRED, key: 'k' })
    expect(state.put).not.toHaveBeenCalled()
    expect(legacyStore.delete).toHaveBeenCalledWith('k', { etag: '"e1"' })
  })

  test.each([
    [MIGRATE_STATUS.INVALID_KEY, { id: 'a:b' }],
    [MIGRATE_STATUS.INVALID_VALUE, { value: '' }],
    [MIGRATE_STATUS.TOO_LARGE, { value: 'a'.repeat(1024 * 1024 + 1) }]
  ])('%s items are left in v3', async (status, fields) => {
    const res = await migrateItem(state, legacyStore, item(fields), { nowMs: NOW_MS })
    expect(res.status).toBe(status)
    expect(state.put).not.toHaveBeenCalled()
    expect(legacyStore.delete).not.toHaveBeenCalled()
  })

  test('dry run writes and deletes nothing', async () => {
    const migrated = await migrateItem(state, legacyStore, item(), { nowMs: NOW_MS, dryRun: true })
    const expired = await migrateItem(state, legacyStore, item({ ttl: 1, _ts: NOW_S - 10 }), { nowMs: NOW_MS, dryRun: true })
    expect(migrated.status).toBe(MIGRATE_STATUS.MIGRATED)
    expect(expired.status).toBe(MIGRATE_STATUS.EXPIRED)
    expect(state.put).not.toHaveBeenCalled()
    expect(legacyStore.delete).not.toHaveBeenCalled()
  })

  test('defaults to the current time', async () => {
    const res = await migrateItem(state, legacyStore, item({ ttl: -1 }))
    expect(res.status).toBe(MIGRATE_STATUS.MIGRATED)
  })
})

describe('migrateKey', () => {
  test('reads the v3 item and migrates it', async () => {
    legacyStore.read.mockResolvedValue(item())
    const res = await migrateKey(state, legacyStore, 'k', { nowMs: NOW_MS })
    expect(legacyStore.read).toHaveBeenCalledWith('k')
    expect(res.status).toBe(MIGRATE_STATUS.MIGRATED)
  })

  test('not found in v3', async () => {
    legacyStore.read.mockResolvedValue(null)
    await expect(migrateKey(state, legacyStore, 'k')).resolves.toEqual({ status: MIGRATE_STATUS.NOT_FOUND, key: 'k' })
    expect(state.put).not.toHaveBeenCalled()
  })
})

describe('migrateAll', () => {
  // migrateAll uses the real clock
  const liveItem = (fields = {}) => item({ _ts: Math.floor(Date.now() / 1000), ...fields })

  const pages = (...itemPages) => {
    itemPages.forEach((items, i) => {
      legacyStore.queryPage.mockResolvedValueOnce({ items, continuationToken: i < itemPages.length - 1 ? `t${i + 1}` : undefined })
    })
  }

  beforeEach(() => {
    legacyStore.queryPage = jest.fn()
  })

  test('pages through all items and builds the report', async () => {
    pages(
      [liveItem({ id: 'a' }), liveItem({ id: 'b', ttl: -1 }), liveItem({ id: 'bad:key' })],
      [liveItem({ id: 'c', ttl: 1, _ts: 1 }), liveItem({ id: 'd', value: '' }), liveItem({ id: 'e', value: 'a'.repeat(1024 * 1024 + 1) })],
      [liveItem({ id: 'f' })]
    )
    state.put.mockImplementation(async (key) => key === 'f' ? null : key)
    const onProgress = jest.fn()

    const report = await migrateAll(state, legacyStore, { pageSize: 3, onProgress })

    expect(legacyStore.queryPage.mock.calls).toEqual([
      [{ continuationToken: undefined, pageSize: 3 }],
      [{ continuationToken: 't1', pageSize: 3 }],
      [{ continuationToken: 't2', pageSize: 3 }]
    ])
    expect(report).toEqual({
      dryRun: false,
      scanned: 7,
      migrated: 2,
      skippedNewerInV5: 1,
      expired: 1,
      infiniteTtlCapped: 1,
      invalidKeys: [{ key: 'bad:key', reason: expect.any(String) }],
      invalidValues: [{ key: 'd', reason: expect.any(String) }],
      tooLarge: [{ key: 'e', bytes: 1024 * 1024 + 1 }],
      failed: [],
      done: true
    })
    expect(onProgress).toHaveBeenCalledTimes(3)
    expect(state.put).toHaveBeenCalledTimes(3)
  })

  test('defaults: page size 100, no progress callback', async () => {
    pages([liveItem()])
    const report = await migrateAll(state, legacyStore)
    expect(legacyStore.queryPage).toHaveBeenCalledWith({ continuationToken: undefined, pageSize: 100 })
    expect(report.migrated).toBe(1)
  })

  test('maxDurationMs: stops between pages and returns a continuation token', async () => {
    pages([liveItem({ id: 'a' })], [liveItem({ id: 'b' })], [liveItem({ id: 'c' })])
    const start = Date.now()
    // time is up once the second page was read
    const now = jest.spyOn(Date, 'now').mockImplementation(() => start + (legacyStore.queryPage.mock.calls.length >= 2 ? 1000 : 0))

    const report = await migrateAll(state, legacyStore, { maxDurationMs: 1000 })
    now.mockRestore()

    expect(report).toEqual(expect.objectContaining({ scanned: 2, migrated: 2, done: false, continuationToken: 't2' }))
    expect(legacyStore.queryPage).toHaveBeenCalledTimes(2)
  })

  test('maxDurationMs reached on the last page: done', async () => {
    pages([liveItem({ id: 'a' })])
    const report = await migrateAll(state, legacyStore, { maxDurationMs: 1 })
    expect(report.done).toBe(true)
    expect(report.continuationToken).toBeUndefined()
  })

  test('continues from a continuation token', async () => {
    legacyStore.queryPage.mockResolvedValueOnce({ items: [liveItem({ id: 'c' })] })
    const report = await migrateAll(state, legacyStore, { continuationToken: 't2', maxDurationMs: 60000 })
    expect(legacyStore.queryPage).toHaveBeenCalledWith({ continuationToken: 't2', pageSize: 100 })
    expect(report).toEqual(expect.objectContaining({ scanned: 1, migrated: 1, done: true }))
  })

  test('empty v3 store', async () => {
    pages([])
    const report = await migrateAll(state, legacyStore)
    expect(report).toEqual(expect.objectContaining({ scanned: 0, migrated: 0 }))
  })

  test('dry run', async () => {
    pages([liveItem({ id: 'a' }), liveItem({ id: 'b', ttl: 1, _ts: 1 })])
    const report = await migrateAll(state, legacyStore, { dryRun: true })
    expect(report).toEqual(expect.objectContaining({ dryRun: true, scanned: 2, migrated: 1, expired: 1 }))
    expect(state.put).not.toHaveBeenCalled()
    expect(legacyStore.delete).not.toHaveBeenCalled()
  })

  test('runs at most `concurrency` keys in parallel', async () => {
    pages(Array.from({ length: 10 }, (_, i) => liveItem({ id: `k${i}` })))
    let inFlight = 0
    let maxInFlight = 0
    state.put.mockImplementation(async (key) => {
      inFlight++
      maxInFlight = Math.max(maxInFlight, inFlight)
      await new Promise(resolve => setImmediate(resolve))
      inFlight--
      return key
    })
    const report = await migrateAll(state, legacyStore, { concurrency: 3 })
    expect(report.migrated).toBe(10)
    expect(maxInFlight).toBe(3)
  })

  test('failed keys are reported and the migration continues', async () => {
    pages([liveItem({ id: 'a' }), liveItem({ id: 'b' })])
    state.put.mockImplementation(async (key) => {
      if (key === 'a') {
        throw Object.assign(new Error('rate limited'), { code: 'ERROR_REQUEST_RATE_TOO_HIGH' })
      }
      return key
    })
    const report = await migrateAll(state, legacyStore)
    expect(report.failed).toEqual([{ key: 'a', code: 'ERROR_REQUEST_RATE_TOO_HIGH', message: 'rate limited' }])
    expect(report.migrated).toBe(1)
  })

  test.each([
    ['v5 unauthorized', { code: 'ERROR_UNAUTHORIZED' }],
    ['v5 forbidden or storage full', { code: 'ERROR_BAD_CREDENTIALS' }],
    ['v3 forbidden', { code: 'ERROR_LEGACY_STORE', sdkDetails: { status: 403 } }],
    ['v3 unauthorized', { code: 'ERROR_LEGACY_STORE', sdkDetails: { status: 401 } }]
  ])('stops on fatal errors: %s', async (_, fields) => {
    pages([liveItem({ id: 'a' })], [liveItem({ id: 'b' })])
    state.put.mockRejectedValue(Object.assign(new Error('fatal'), fields))
    const err = await migrateAll(state, legacyStore, { concurrency: 1 }).catch(e => e)
    expect(err.message).toBe('fatal')
    expect(err.migrationReport).toEqual(expect.objectContaining({ scanned: 1, migrated: 0 }))
    expect(legacyStore.queryPage).toHaveBeenCalledTimes(1)
  })

  test('after a fatal error, parallel workers stop picking new keys', async () => {
    pages(Array.from({ length: 10 }, (_, i) => liveItem({ id: `k${i}` })))
    state.put.mockImplementation(async (key) => {
      await new Promise(resolve => setImmediate(resolve))
      if (key === 'k0') {
        throw Object.assign(new Error('fatal'), { code: 'ERROR_UNAUTHORIZED' })
      }
      return key
    })
    const err = await migrateAll(state, legacyStore, { concurrency: 3 }).catch(e => e)
    expect(err.message).toBe('fatal')
    // k0, k1, k2 started together; no new key is started after k0 fails
    await new Promise(resolve => setImmediate(resolve))
    expect(state.put).toHaveBeenCalledTimes(3)
  })

  test('other legacy store errors are not fatal', async () => {
    pages([liveItem({ id: 'a' })])
    legacyStore.delete.mockRejectedValue(Object.assign(new Error('cosmos 500'), { code: 'ERROR_LEGACY_STORE', sdkDetails: { status: 500 } }))
    const report = await migrateAll(state, legacyStore)
    expect(report.failed).toEqual([{ key: 'a', code: 'ERROR_LEGACY_STORE', message: 'cosmos 500' }])
  })

  test('a failing query stops the migration with the report so far', async () => {
    legacyStore.queryPage
      .mockResolvedValueOnce({ items: [liveItem({ id: 'a' })], continuationToken: 't1' })
      .mockRejectedValueOnce(Object.assign(new Error('query failed'), { code: 'ERROR_LEGACY_STORE' }))
    const err = await migrateAll(state, legacyStore).catch(e => e)
    expect(err.message).toBe('query failed')
    expect(err.migrationReport.migrated).toBe(1)
  })
})
