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

const { MIGRATE_STATUS, migrateItem, migrateKey } = require('../../lib/legacy/migrate')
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
