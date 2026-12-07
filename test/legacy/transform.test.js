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

const {
  CONVERT_STATUS,
  isValidV5Key,
  toV5Value,
  remainingTtlSeconds,
  convertLegacyItem
} = require('../../lib/legacy/transform')
const { MAX_KEY_SIZE, MAX_TTL_SECONDS, MAX_VALUE_SIZE } = require('../../lib/constants')

const NOW_MS = 1_700_000_000_000
const NOW_S = NOW_MS / 1000

describe('isValidV5Key', () => {
  test.each(['a', 'user.42', 'a-b_c.d', 'A'.repeat(MAX_KEY_SIZE)])('valid: %s', (key) => {
    expect(isValidV5Key(key)).toBe(true)
  })
  test.each(['', 'has space', 'a:b', 'a@b', 'a/b', 'A'.repeat(MAX_KEY_SIZE + 1), undefined, 42])('invalid: %s', (key) => {
    expect(isValidV5Key(key)).toBe(false)
  })
})

describe('toV5Value', () => {
  test('strings are kept as-is, including JSON-looking strings', () => {
    expect(toV5Value('hello')).toBe('hello')
    expect(toV5Value('{"a":1}')).toBe('{"a":1}')
  })
  test('non-strings are JSON serialized', () => {
    expect(toV5Value({ a: [1, 'b'] })).toBe('{"a":[1,"b"]}')
    expect(toV5Value([1, 2])).toBe('[1,2]')
    expect(toV5Value(42)).toBe('42')
    expect(toV5Value(false)).toBe('false')
    expect(toV5Value(null)).toBe('null')
  })
  test('undefined cannot be represented', () => {
    expect(toV5Value(undefined)).toBeUndefined()
  })
})

describe('remainingTtlSeconds', () => {
  test('ttl < 0 or missing never expired in v3, mapped to the max ttl', () => {
    expect(remainingTtlSeconds({ ttl: -1, _ts: NOW_S }, NOW_MS, 100)).toEqual({ ttl: 100, expired: false, infinite: true })
    expect(remainingTtlSeconds({ _ts: NOW_S }, NOW_MS, 100)).toEqual({ ttl: 100, expired: false, infinite: true })
  })
  test('remaining time is computed from the last write time', () => {
    // written 1h ago with a 24h ttl
    expect(remainingTtlSeconds({ ttl: 86400, _ts: NOW_S - 3600 }, NOW_MS, MAX_TTL_SECONDS))
      .toEqual({ ttl: 86400 - 3600, expired: false, infinite: false })
  })
  test('partial seconds are rounded up', () => {
    expect(remainingTtlSeconds({ ttl: 10, _ts: NOW_S }, NOW_MS - 500, MAX_TTL_SECONDS).ttl).toBe(11)
  })
  test('expired items', () => {
    expect(remainingTtlSeconds({ ttl: 60, _ts: NOW_S - 60 }, NOW_MS, MAX_TTL_SECONDS)).toEqual({ ttl: 0, expired: true, infinite: false })
    expect(remainingTtlSeconds({ ttl: 60, _ts: NOW_S - 600 }, NOW_MS, MAX_TTL_SECONDS).expired).toBe(true)
  })
  test('ttl longer than the max is capped', () => {
    expect(remainingTtlSeconds({ ttl: MAX_TTL_SECONDS * 10, _ts: NOW_S }, NOW_MS, MAX_TTL_SECONDS))
      .toEqual({ ttl: MAX_TTL_SECONDS, expired: false, infinite: false })
  })
  test('without a write time, the ttl is used as-is (whole seconds)', () => {
    expect(remainingTtlSeconds({ ttl: 300 }, NOW_MS, MAX_TTL_SECONDS)).toEqual({ ttl: 300, expired: false, infinite: false })
    expect(remainingTtlSeconds({ ttl: 299.2 }, NOW_MS, MAX_TTL_SECONDS).ttl).toBe(300)
  })
})

describe('convertLegacyItem', () => {
  const opts = { nowMs: NOW_MS }

  test('ok: string value', () => {
    expect(convertLegacyItem({ id: 'k', value: 'v', ttl: 3600, _ts: NOW_S }, opts))
      .toEqual({ status: CONVERT_STATUS.OK, key: 'k', value: 'v', ttl: 3600, infiniteTtl: false, bytes: 1 })
  })

  test('ok: object value and infinite ttl', () => {
    expect(convertLegacyItem({ id: 'k', value: { a: 1 }, ttl: -1, _ts: NOW_S }, opts))
      .toEqual({ status: CONVERT_STATUS.OK, key: 'k', value: '{"a":1}', ttl: MAX_TTL_SECONDS, infiniteTtl: true, bytes: 7 })
  })

  test('bytes are utf8 bytes, not characters', () => {
    expect(convertLegacyItem({ id: 'k', value: 'é', ttl: -1 }, opts).bytes).toBe(2)
  })

  test('expired items are reported as expired, even with an invalid key', () => {
    expect(convertLegacyItem({ id: 'bad key', value: 'v', ttl: 1, _ts: NOW_S - 10 }, opts))
      .toEqual({ status: CONVERT_STATUS.EXPIRED, key: 'bad key' })
  })

  test('invalid key', () => {
    expect(convertLegacyItem({ id: 'a:b', value: 'v', ttl: -1 }, opts))
      .toEqual(expect.objectContaining({ status: CONVERT_STATUS.INVALID_KEY, key: 'a:b', reason: expect.any(String) }))
  })

  test.each([undefined, ''])('invalid value: %p', (value) => {
    expect(convertLegacyItem({ id: 'k', value, ttl: -1 }, opts))
      .toEqual(expect.objectContaining({ status: CONVERT_STATUS.INVALID_VALUE, key: 'k', reason: expect.any(String) }))
  })

  test('value too large (limit applies to the converted string)', () => {
    expect(convertLegacyItem({ id: 'k', value: 'a'.repeat(MAX_VALUE_SIZE), ttl: -1 }, opts).status).toBe(CONVERT_STATUS.OK)
    expect(convertLegacyItem({ id: 'k', value: 'a'.repeat(MAX_VALUE_SIZE + 1), ttl: -1 }, opts))
      .toEqual({ status: CONVERT_STATUS.TOO_LARGE, key: 'k', bytes: MAX_VALUE_SIZE + 1 })
    // JSON serialization adds quotes and brackets: a value just under 1MB can become too large
    expect(convertLegacyItem({ id: 'k', value: ['a'.repeat(MAX_VALUE_SIZE - 3)], ttl: -1 }, opts).status).toBe(CONVERT_STATUS.TOO_LARGE)
  })

  test('defaults to the current time and the v5 max ttl', () => {
    const res = convertLegacyItem({ id: 'k', value: 'v', ttl: -1 })
    expect(res.ttl).toBe(MAX_TTL_SECONDS)
  })
})
