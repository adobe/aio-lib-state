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

// @ts-nocheck
const { DEFAULT_ENV, PROD_ENV, STAGE_ENV } = require('@adobe/aio-lib-env')
const { HttpExponentialBackoff } = require('@adobe/aio-lib-core-networking')
const { AdobeState } = require('../lib/AdobeState')
const querystring = require('node:querystring')
const { Buffer } = require('node:buffer')
const { ALLOWED_REGIONS, HEADER_KEY_EXPIRES, MAX_TTL_SECONDS } = require('../lib/constants')

// constants //////////////////////////////////////////////////////////

const mockExponentialBackoff = jest.fn()
HttpExponentialBackoff.mockImplementation(() => {
  return {
    exponentialBackoff: mockExponentialBackoff
  }
})

const fakeCredentials = {
  apikey: 'some-api-key',
  namespace: 'some-namespace'
}

// helpers //////////////////////////////////////////////////////////

const wrapInFetchResponse = (body, options = {}) => {
  const emptyFunc = () => {}
  const { headersGet = emptyFunc } = options

  return {
    ok: true,
    headers: {
      get: headersGet
    },
    text: async () => body,
    json: async () => JSON.parse(body)
  }
}

const wrapInFetchError = (status, body) => {
  return {
    ok: false,
    headers: {
      get: () => 'fake-req-id'
    },
    json: async () => JSON.parse(body),
    text: async () => body,
    status
  }
}

// mocks //////////////////////////////////////////////////////////

const mockCLIEnv = jest.fn()

jest.mock('@adobe/aio-lib-core-networking')

jest.mock('@adobe/aio-lib-env', () => {
  return {
    ...jest.requireActual('@adobe/aio-lib-env'),
    getCliEnv: () => mockCLIEnv()
  }
})

const mockLogDebug = jest.fn()
const mockLogError = jest.fn()
const mockLogWarn = jest.fn()
jest.mock('@adobe/aio-lib-core-logging', () => () => {
  return {
    debug: (...args) => mockLogDebug(...args),
    error: (...args) => mockLogError(...args),
    warn: (...args) => mockLogWarn(...args)
  }
})

// jest globals //////////////////////////////////////////////////////////

beforeEach(() => {
  delete process.env.AIO_STATE_ENDPOINT
  mockCLIEnv.mockReturnValue(DEFAULT_ENV)
  mockExponentialBackoff.mockReset()
  mockLogDebug.mockReset()
  mockLogError.mockReset()
})

// //////////////////////////////////////////////////////////

describe('init and constructor', () => {
  test('good credentials', async () => {
    const credentials = {
      apikey: 'some-api-key',
      namespace: 'some-namespace'
    }

    const store = await AdobeState.init(credentials)
    expect(store.apikey).toEqual(credentials.apikey)
    expect(store.namespace).toEqual(credentials.namespace)
    expect(store.endpoint).toBeDefined()
  })

  test('bad credentials (no apikey and no namespace)', async () => {
    await expect(AdobeState.init()).rejects
      .toThrow('[AdobeStateLib:ERROR_BAD_ARGUMENT] must have required properties: apikey, namespace')
  })

  test('bad credentials (no apikey)', async () => {
    const credentials = {
      namespace: 'some-namespace'
    }

    await expect(AdobeState.init(credentials)).rejects
      .toThrow('[AdobeStateLib:ERROR_BAD_ARGUMENT] must have required properties: apikey')
  })

  test('bad credentials (no namespace)', async () => {
    const credentials = {
      apikey: 'some-apikey'
    }

    await expect(AdobeState.init(credentials)).rejects
      .toThrow('[AdobeStateLib:ERROR_BAD_ARGUMENT] must have required properties: namespace')
  })
})

describe('get', () => {
  let store

  beforeEach(async () => {
    store = await AdobeState.init(fakeCredentials)
  })

  test('success', async () => {
    const key = 'valid-key'
    const fetchBody = 'foo'
    const expiryHeaderValue = '1707445350000'

    const options = {
      headersGet: (header) => {
        if (header === HEADER_KEY_EXPIRES) {
          return expiryHeaderValue
        }
      }
    }

    mockExponentialBackoff.mockResolvedValue(wrapInFetchResponse(fetchBody, options))

    const { value, expiration } = await store.get(key)
    expect(value).toEqual(fetchBody)
    expect(typeof expiration).toEqual('string')
    expect(expiration).toEqual(new Date(Number(expiryHeaderValue)).toISOString())

    expect(mockExponentialBackoff)
      .toHaveBeenCalledWith(
        'https://storage-state-amer.app-builder.adp.adobe.io/containers/some-namespace/data/valid-key',
        expect.objectContaining({ method: 'GET' })
      )
  })

  test('invalid key', async () => {
    const key = 'bad/key'

    await expect(store.get(key)).rejects.toThrow('[AdobeStateLib:ERROR_BAD_ARGUMENT] /key must match pattern "^[a-zA-Z0-9-_.]{1,1024}$"')
    expect(mockExponentialBackoff).not.toHaveBeenCalled()
  })

  test('not found', async () => {
    const key = 'not-found-key'

    mockExponentialBackoff.mockResolvedValue(wrapInFetchError(404))

    const value = await store.get(key)
    expect(value).toEqual(undefined)
  })
})

describe('put', () => {
  let store

  beforeEach(async () => {
    store = await AdobeState.init(fakeCredentials)
  })

  test('success (string value) no ttl', async () => {
    const key = 'valid-key'
    const value = 'some-value'
    const fetchResponseJson = {}

    mockExponentialBackoff.mockResolvedValue(wrapInFetchResponse(fetchResponseJson))

    const returnKey = await store.put(key, value)
    expect(returnKey).toEqual(key)
    expect(mockExponentialBackoff)
      .toHaveBeenCalledWith(
        'https://storage-state-amer.app-builder.adp.adobe.io/containers/some-namespace/data/valid-key',
        expect.objectContaining({ method: 'PUT' })
      )
  })

  test('success (string value) ttl = 0', async () => {
    const key = 'valid-key'
    const value = 'some-value'
    const fetchResponseJson = {}

    mockExponentialBackoff.mockResolvedValue(wrapInFetchResponse(fetchResponseJson))

    const returnKey = await store.put(key, value, { ttl: 0 })
    expect(returnKey).toEqual(key)
    expect(mockExponentialBackoff)
      .toHaveBeenCalledWith(
        'https://storage-state-amer.app-builder.adp.adobe.io/containers/some-namespace/data/valid-key?ttl=0',
        expect.any(Object)
      )
  })

  test('success (string value) with ttl', async () => {
    const key = 'valid.for-those_chars'
    const value = 'some-value'
    const fetchResponseJson = {}

    mockExponentialBackoff.mockResolvedValue(wrapInFetchResponse(fetchResponseJson))

    const returnKey = await store.put(key, value, { ttl: 999 })
    expect(returnKey).toEqual(key)
    expect(mockExponentialBackoff)
      .toHaveBeenCalledWith(
        'https://storage-state-amer.app-builder.adp.adobe.io/containers/some-namespace/data/valid.for-those_chars?ttl=999',
        expect.any(Object)
      )
  })

  test('success ifNotExists (key does not exist yet)', async () => {
    const key = 'valid-key'
    const value = 'some-value'

    mockExponentialBackoff.mockResolvedValue(wrapInFetchResponse({}))

    const returnKey = await store.put(key, value, { ifNotExists: true })
    expect(returnKey).toEqual(key)
    expect(mockExponentialBackoff)
      .toHaveBeenCalledWith(
        'https://storage-state-amer.app-builder.adp.adobe.io/containers/some-namespace/data/valid-key?ifNotExists=true',
        expect.any(Object)
      )
  })

  test('ifNotExists condition not met (key already exists) returns null and does not throw', async () => {
    const key = 'valid-key'
    const value = 'some-value'

    mockExponentialBackoff.mockResolvedValue(wrapInFetchError(409, '{}'))

    const returnKey = await store.put(key, value, { ifNotExists: true })
    expect(returnKey).toBeNull()
  })

  test('success ifExists (key already exists)', async () => {
    const key = 'valid-key'
    const value = 'some-value'

    mockExponentialBackoff.mockResolvedValue(wrapInFetchResponse({}))

    const returnKey = await store.put(key, value, { ifExists: true })
    expect(returnKey).toEqual(key)
    expect(mockExponentialBackoff)
      .toHaveBeenCalledWith(
        'https://storage-state-amer.app-builder.adp.adobe.io/containers/some-namespace/data/valid-key?ifExists=true',
        expect.any(Object)
      )
  })

  test('ifExists condition not met (key does not exist) returns null and does not throw', async () => {
    const key = 'valid-key'
    const value = 'some-value'

    mockExponentialBackoff.mockResolvedValue(wrapInFetchError(404, '{}'))

    const returnKey = await store.put(key, value, { ifExists: true })
    expect(returnKey).toBeNull()
  })

  test('a plain 404 (unrelated to ifExists) also returns the key unaffected since no condition was requested', async () => {
    const key = 'valid-key'
    const value = 'some-value'

    mockExponentialBackoff.mockResolvedValue(wrapInFetchError(404, '{}'))

    const returnKey = await store.put(key, value)
    expect(returnKey).toEqual(key)
  })

  test('failure (ifNotExists and ifExists both set)', async () => {
    const key = 'valid-key'
    const value = 'some-value'

    await expect(store.put(key, value, { ifNotExists: true, ifExists: true })).rejects.toThrow(
      '[AdobeStateLib:ERROR_BAD_ARGUMENT] ifNotExists and ifExists are mutually exclusive.'
    )
    expect(mockExponentialBackoff).not.toHaveBeenCalled()
  })

  test('failure (invalid key)', async () => {
    const key = 'invalid/key'
    const value = 'some-value'

    await expect(store.put(key, value)).rejects.toThrow('[AdobeStateLib:ERROR_BAD_ARGUMENT] /key must match pattern "^[a-zA-Z0-9-_.]{1,1024}$"')
    expect(mockExponentialBackoff).not.toHaveBeenCalled()
  })

  test('failure (invalid ttl)', async () => {
    const key = 'key'
    const value = 'some-value'

    await expect(store.put(key, value, { ttl: 'string' })).rejects.toThrow('[AdobeStateLib:ERROR_BAD_ARGUMENT] /ttl must be integer')
    await expect(store.put(key, value, { ttl: 1.1 })).rejects.toThrow('[AdobeStateLib:ERROR_BAD_ARGUMENT] /ttl must be integer')

    await expect(store.put(key, value, { ttl: MAX_TTL_SECONDS + 1 })).rejects.toThrow('ttl must be <= 365 days (31536000s). Infinite TTLs (< 0) are not supported.')
    await expect(store.put(key, value, { ttl: -1 })).rejects.toThrow('ttl must be <= 365 days (31536000s). Infinite TTLs (< 0) are not supported.')

    expect(mockExponentialBackoff).not.toHaveBeenCalled()
  })

  test('failure (binary value)', async () => {
    const key = 'valid-key'
    const value = Buffer.from([0x61, 0x72, 0x65, 0x26, 0x35, 0x55, 0xff])
    // NOTE: the server supports binary values, so way want to revisit this eventually
    await expect(store.put(key, value)).rejects.toThrow('[AdobeStateLib:ERROR_BAD_ARGUMENT] /value must be string')

    expect(mockExponentialBackoff).not.toHaveBeenCalled()
  })

  test('coverage: 401 error', async () => {
    const key = 'some-key'
    const value = 'some-value'

    mockExponentialBackoff.mockResolvedValue(wrapInFetchError(401))
    await expect(store.put(key, value)).rejects.toThrow(
      expect.objectContaining({
        sdkDetails: expect.objectContaining({
          requestId: 'fake-req-id'
        }),
        message: '[AdobeStateLib:ERROR_UNAUTHORIZED] you are not authorized to access State service'
      }))
  })

  test('coverage: 403 error', async () => {
    const key = 'some-key'
    const value = 'some-value'

    mockExponentialBackoff.mockResolvedValue(wrapInFetchError(403))
    await expect(store.put(key, value)).rejects.toThrow(
      expect.objectContaining({
        sdkDetails: expect.objectContaining({
          requestId: 'fake-req-id'
        }),
        message: '[AdobeStateLib:ERROR_BAD_CREDENTIALS] cannot access State service, make sure your credentials are valid'
      }))
  })

  test('coverage: 413 error', async () => {
    const key = 'some-key'
    const value = 'some-value'

    mockExponentialBackoff.mockResolvedValue(wrapInFetchError(413))
    await expect(store.put(key, value)).rejects.toThrow(
      expect.objectContaining({
        sdkDetails: expect.objectContaining({
          requestId: 'fake-req-id'
        }),
        message: '[AdobeStateLib:ERROR_PAYLOAD_TOO_LARGE] key, value or request payload is too large State service'
      }))
  })

  test('coverage: 429 error', async () => {
    const key = 'some-key'
    const value = 'some-value'

    mockExponentialBackoff.mockResolvedValue(wrapInFetchError(429))
    await expect(store.put(key, value)).rejects.toThrow(
      expect.objectContaining({
        sdkDetails: expect.objectContaining({
          requestId: 'fake-req-id'
        }),
        message: '[AdobeStateLib:ERROR_REQUEST_RATE_TOO_HIGH] Request rate too high. Please retry after sometime.'
      }))
  })

  test('coverage: unknown server error', async () => {
    const key = 'some-key'
    const value = 'some-value'
    const responseBody = 'error: this is the response body'

    mockExponentialBackoff.mockResolvedValue(wrapInFetchError(500, responseBody))
    await expect(store.put(key, value)).rejects.toThrow(
      expect.objectContaining({
        sdkDetails: expect.objectContaining({
          requestId: 'fake-req-id'
        }),
        message: `[AdobeStateLib:ERROR_INTERNAL] unexpected response from State service with status: 500 body: ${responseBody}`
      }))
  })

  test('coverage: unknown error (fetch network failure)', async () => {
    const key = 'some-key'
    const value = 'some-value'

    const error = new Error('some network error')
    mockExponentialBackoff.mockRejectedValue(error)
    await expect(store.put(key, value)).rejects.toThrow(error.message)
  })
})

describe('V2 typed values', () => {
  let store
  const expiry = '1707445350000'
  const endpoint = 'https://storage-state-amer.app-builder.adp.adobe.io/v2/containers/some-namespace/data/account'

  beforeEach(async () => {
    store = await AdobeState.init(fakeCredentials)
  })

  test.each([
    { type: 'string', value: 'hello 🌍' },
    { type: 'string', value: '' },
    { type: 'hash', value: JSON.parse('{"__proto__":"safe","constructor":"","name":"Alice"}') }
  ])('getV2 preserves the typed response: $type', async body => {
    mockExponentialBackoff.mockResolvedValue(wrapInFetchResponse(JSON.stringify(body), {
      headersGet: () => expiry
    }))
    await expect(store.getV2('account')).resolves.toEqual({
      ...body,
      expiration: new Date(Number(expiry)).toISOString()
    })
    expect(mockExponentialBackoff).toHaveBeenCalledWith(endpoint, {
      method: 'GET',
      headers: { Authorization: store.basicAuthHeader }
    })
  })

  test('getV2 returns undefined for missing keys', async () => {
    mockExponentialBackoff.mockResolvedValue(wrapInFetchError(404, '{}'))
    await expect(store.getV2('missing')).resolves.toBeUndefined()
  })

  test.each([undefined, null, 123, '', 'bad/key', 'x'.repeat(1025)])('getV2 rejects invalid key %p before a request', async key => {
    await expect(store.getV2(key)).rejects.toMatchObject({ code: 'ERROR_BAD_ARGUMENT' })
    expect(mockExponentialBackoff).not.toHaveBeenCalled()
  })

  test.each([
    { type: 'string', value: 'hello' },
    { type: 'string', value: '\n'.repeat(1024 * 1024), ttl: 0 },
    { type: 'hash', value: { balance: '100', empty: '' }, ttl: MAX_TTL_SECONDS },
    { type: 'hash', value: { ['é'.repeat(128)]: '✓' }, ttl: 60 },
    { type: 'hash', value: JSON.parse('{"__proto__":"safe","constructor":"value"}') },
    { type: 'string', value: 'new', ifExists: true },
    { type: 'string', value: 'new', ifNotExists: true },
    { type: 'string', value: 'new', ifExists: false },
    { type: 'string', value: 'new', ifNotExists: false },
    { type: 'string', value: 'new', ifMatches: { kind: 'valueEquals', expectedValue: 'old' } },
    { type: 'hash', value: { a: 'new' }, ifMatches: { kind: 'valueEquals', expectedValue: { a: 'old', b: '' } } },
    { type: 'hash', value: { a: 'new' }, ifMatches: { kind: 'fieldsEqual', expectedFields: { a: 'old' } } }
  ])('putV2 sends a JSON replacement with options in the body %#', async input => {
    mockExponentialBackoff.mockResolvedValue(wrapInFetchResponse(''))
    await expect(store.putV2('account', input)).resolves.toBe('account')
    expect(mockExponentialBackoff).toHaveBeenCalledWith(endpoint, {
      method: 'PUT',
      headers: { Authorization: store.basicAuthHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify(input)
    })
  })

  test.each([
    undefined, null, [], {},
    { type: 'unknown', value: 'x' },
    { type: 'string' },
    { type: 'string', value: '' },
    { type: 'string', value: 1 },
    { type: 'string', value: { a: '1' } },
    { type: 'hash', value: 'text' },
    { type: 'hash', value: {} },
    { type: 'hash', value: [] },
    { type: 'hash', value: null },
    { type: 'hash', value: { a: 1 } },
    { type: 'hash', value: { a: { b: 'nested' } } },
    { type: 'hash', value: { a: undefined } },
    { type: 'hash', value: { '': 'empty field' } },
    { type: 'hash', value: { ['a'.repeat(257)]: 'too long' } },
    { type: 'hash', value: { ['é'.repeat(129)]: 'too many bytes' } },
    { type: 'hash', value: Object.fromEntries(Array.from({ length: 101 }, (_, i) => [`f${i}`, 'x'])) },
    { type: 'string', value: '\ud800' },
    { type: 'hash', value: { '\udc00': 'invalid name' } },
    { type: 'hash', value: { a: '\ud800' } },
    { type: 'string', value: 'x', ttl: -1 },
    { type: 'string', value: 'x', ttl: MAX_TTL_SECONDS + 1 },
    { type: 'string', value: 'x', ttl: 1.5 },
    { type: 'string', value: 'x', ttl: '60' },
    { type: 'string', value: 'x', ifExists: 'true' },
    { type: 'string', value: 'x', ifExists: false, ifNotExists: false },
    { type: 'string', value: 'x', ifExists: true, ifNotExists: true },
    { type: 'string', value: 'x', extra: true },
    { type: 'string', value: 'x', ifMatches: null },
    { type: 'string', value: 'x', ifMatches: {} },
    { type: 'string', value: 'x', ifMatches: { kind: 'unknown', expectedValue: 'x' } },
    { type: 'string', value: 'x', ifMatches: { kind: 'valueEquals', expectedValue: '' } },
    { type: 'string', value: 'x', ifMatches: { kind: 'valueEquals', expectedValue: {} } },
    { type: 'string', value: 'x', ifMatches: { kind: 'valueEquals', expectedValue: { a: 'x' } } },
    { type: 'string', value: 'x', ifMatches: { kind: 'fieldsEqual', expectedFields: { a: 'x' } } },
    { type: 'hash', value: { a: 'x' }, ifMatches: { kind: 'valueEquals', expectedValue: 'x' } },
    { type: 'hash', value: { a: 'x' }, ifMatches: { kind: 'fieldsEqual', expectedFields: {} } },
    { type: 'hash', value: { a: 'x' }, ifMatches: { kind: 'fieldsEqual', expectedFields: { a: 1 } } },
    { type: 'string', value: 'x', ifMatches: { kind: 'valueEquals', expectedValue: 'x', extra: true } },
    { type: 'string', value: 'x', ifExists: false, ifMatches: { kind: 'valueEquals', expectedValue: 'x' } },
    { type: 'string', value: 'x', ifNotExists: true, ifMatches: { kind: 'valueEquals', expectedValue: 'x' } },
    { type: 'string', value: 'x', ifMatches: { kind: 'valueEquals', expectedValue: '\ud800' } }
  ])('putV2 rejects invalid input without coercion %#', async input => {
    await expect(store.putV2('account', input)).rejects.toMatchObject({ code: 'ERROR_BAD_ARGUMENT' })
    expect(mockExponentialBackoff).not.toHaveBeenCalled()
  })

  test.each([
    { type: 'string', value: 'é'.repeat(512 * 1024 + 1) },
    { type: 'hash', value: { a: 'x'.repeat(1024 * 1024) } },
    { type: 'string', value: 'x', ifMatches: { kind: 'valueEquals', expectedValue: 'x'.repeat(1024 * 1024 + 1) } },
    { type: 'hash', value: { a: 'x' }, ifMatches: { kind: 'fieldsEqual', expectedFields: { a: 'x'.repeat(1024 * 1024) } } }
  ])('putV2 enforces logical UTF-8 byte limits for values and comparisons %#', async input => {
    await expect(store.putV2('account', input)).rejects.toMatchObject({ code: 'ERROR_PAYLOAD_TOO_LARGE' })
    expect(mockExponentialBackoff).not.toHaveBeenCalled()
  })

  test.each([
    { ifExists: true },
    { ifNotExists: true },
    { ifMatches: { kind: 'valueEquals', expectedValue: 'old' } }
  ])('putV2 returns null only for an unmet write condition: %p', async condition => {
    mockExponentialBackoff.mockResolvedValue(wrapInFetchError(409, '{"code":"CONDITION_NOT_MET"}'))
    await expect(store.putV2('account', { type: 'string', value: 'new', ...condition })).resolves.toBeNull()
  })

  test.each([
    [400, '{"code":"INVALID_TYPED_VALUE"}', 'ERROR_BAD_REQUEST'],
    [401, '{}', 'ERROR_UNAUTHORIZED'],
    [403, '{"code":"OUT_OF_MEMORY"}', 'ERROR_QUOTA_EXCEEDED'],
    [403, '{"code":"OUT_OF_KEYS"}', 'ERROR_QUOTA_EXCEEDED'],
    [403, '{}', 'ERROR_BAD_CREDENTIALS'],
    [404, '{}', 'ERROR_BAD_REQUEST'],
    [409, '{"code":"TYPE_MISMATCH"}', 'ERROR_TYPE_MISMATCH'],
    [409, '{"code":"CONDITION_NOT_MET"}', 'ERROR_BAD_REQUEST'],
    [409, '{"code":"UNKNOWN_CONFLICT"}', 'ERROR_BAD_REQUEST'],
    [409, 'not JSON', 'ERROR_BAD_REQUEST'],
    [409, 'null', 'ERROR_BAD_REQUEST'],
    [413, '{}', 'ERROR_PAYLOAD_TOO_LARGE'],
    [415, '{}', 'ERROR_BAD_REQUEST'],
    [422, '{}', 'ERROR_BAD_REQUEST'],
    [429, '{}', 'ERROR_REQUEST_RATE_TOO_HIGH'],
    [500, 'backend failed', 'ERROR_INTERNAL']
  ])('putV2 surfaces HTTP %i with body %s as %s, never false success', async (status, body, code) => {
    mockExponentialBackoff.mockResolvedValue(wrapInFetchError(status, body))
    await expect(store.putV2('account', { type: 'string', value: 'private value' })).rejects.toMatchObject({
      code,
      sdkDetails: expect.objectContaining({ requestId: 'fake-req-id' })
    })
    expect(JSON.stringify(mockLogError.mock.calls)).not.toContain('private value')
  })

  test('putV2 does not hide a type mismatch behind an existence condition', async () => {
    mockExponentialBackoff.mockResolvedValue(wrapInFetchError(409, '{"code":"TYPE_MISMATCH"}'))
    await expect(store.putV2('account', { type: 'string', value: 'x', ifNotExists: true })).rejects.toMatchObject({
      code: 'ERROR_TYPE_MISMATCH',
      sdkDetails: expect.objectContaining({ serviceCode: 'TYPE_MISMATCH' })
    })
  })

  test('getV2 throws on incompatible stored types', async () => {
    mockExponentialBackoff.mockResolvedValue(wrapInFetchError(409, '{"code":"TYPE_MISMATCH"}'))
    await expect(store.getV2('account')).rejects.toMatchObject({ code: 'ERROR_TYPE_MISMATCH' })
  })

  test.each(['get', 'put'])('legacy %s reports hashes as incompatible instead of returning missing or success', async operation => {
    mockExponentialBackoff.mockResolvedValue(wrapInFetchError(409, '{"code":"TYPE_MISMATCH"}'))
    await expect(store[operation]('account', 'replacement')).rejects.toMatchObject({ code: 'ERROR_TYPE_MISMATCH' })
  })

  test('legacy existence conditions still handle a conflict without a JSON body', async () => {
    mockExponentialBackoff.mockResolvedValue(wrapInFetchError(409, ''))
    await expect(store.put('account', 'value', { ifNotExists: true })).resolves.toBeNull()
  })

  test('V2 uses the configured regional endpoint and path prefix', async () => {
    store = await AdobeState.init({ ...fakeCredentials, region: 'emea' })
    mockExponentialBackoff.mockResolvedValue(wrapInFetchResponse(''))
    await store.putV2('account', { type: 'string', value: 'x' })
    expect(mockExponentialBackoff.mock.calls[0][0]).toBe(endpoint.replace('-amer.', '-emea.'))
    store.endpoint = 'http://localhost:3000/prefix'
    await store.putV2('account', { type: 'string', value: 'x' })
    expect(mockExponentialBackoff.mock.calls[1][0]).toBe('http://localhost:3000/prefix/v2/containers/some-namespace/data/account')
  })

  test('putV2 does not log customer values or comparison values', async () => {
    mockExponentialBackoff.mockResolvedValue(wrapInFetchResponse(''))
    await store.putV2('account', {
      type: 'hash',
      value: { name: 'private replacement' },
      ifMatches: { kind: 'valueEquals', expectedValue: { name: 'private comparison' } }
    })
    const logs = JSON.stringify(mockLogDebug.mock.calls)
    expect(logs).not.toContain('private replacement')
    expect(logs).not.toContain('private comparison')
    expect(logs).not.toContain(store.basicAuthHeader)
  })

  test('V2 propagates network errors through the existing retry wrapper', async () => {
    mockExponentialBackoff.mockRejectedValue(new Error('network unavailable'))
    await expect(store.putV2('account', { type: 'string', value: 'x' })).rejects.toThrow('network unavailable')
  })
})

describe('delete', () => {
  let store

  beforeEach(async () => {
    store = await AdobeState.init(fakeCredentials)
  })

  test('failure (invalid key)', async () => {
    const key = 'invalid/key'
    const value = 'some-value'

    await expect(store.delete(key, value)).rejects.toThrow('[AdobeStateLib:ERROR_BAD_ARGUMENT] /key must match pattern "^[a-zA-Z0-9-_.]{1,1024}$"')
    expect(mockExponentialBackoff).not.toHaveBeenCalled()
  })

  test('success', async () => {
    const key = 'valid-key'
    const fetchResponseJson = {}

    mockExponentialBackoff.mockResolvedValue(wrapInFetchResponse(fetchResponseJson))

    const returnKey = await store.delete(key)
    expect(returnKey).toEqual(key)

    expect(mockExponentialBackoff)
      .toHaveBeenCalledWith(
        'https://storage-state-amer.app-builder.adp.adobe.io/containers/some-namespace/data/valid-key',
        expect.objectContaining({ method: 'DELETE' })
      )
  })

  test('not found', async () => {
    const key = 'not-found-key'

    mockExponentialBackoff.mockResolvedValue(wrapInFetchError(404))

    const value = await store.delete(key)
    expect(value).toEqual(null)
  })
})

describe('deleteAll', () => {
  let store

  beforeEach(async () => {
    store = await AdobeState.init(fakeCredentials)
  })

  test('safeguard: match option is required', async () => {
    await expect(store.deleteAll()).rejects.toThrow('must have required properties: match')
  })

  test('invalid match option', async () => {
    await expect(store.deleteAll({ match: ':isaninvalidchar' })).rejects.toThrow('/match must match pattern')
    await expect(store.deleteAll({ match: '{isaninvalidchar' })).rejects.toThrow('/match must match pattern')
    await expect(store.deleteAll({ match: '}isaninvalidchar' })).rejects.toThrow('/match must match pattern')
  })

  test('success', async () => {
    const fetchResponseJson = JSON.stringify({ keys: 10 })
    mockExponentialBackoff.mockResolvedValue(wrapInFetchResponse(fetchResponseJson))

    const value = await store.deleteAll({ match: '*' })
    expect(value).toEqual({ keys: 10 })

    expect(mockExponentialBackoff)
      .toHaveBeenCalledWith(
        'https://storage-state-amer.app-builder.adp.adobe.io/containers/some-namespace?matchData=*',
        expect.objectContaining({ method: 'DELETE' })
      )
  })

  test('not found', async () => {
    mockExponentialBackoff.mockResolvedValue(wrapInFetchError(404))

    const value = await store.deleteAll({ match: '*' })
    expect(value).toEqual({ keys: 0 })
  })
})

describe('stats()', () => {
  let store

  beforeEach(async () => {
    store = await AdobeState.init(fakeCredentials)
  })

  test('success', async () => {
    const fetchResponseJson = JSON.stringify({})
    mockExponentialBackoff.mockResolvedValue(wrapInFetchResponse(fetchResponseJson))

    const value = await store.stats()
    expect(value).toEqual({})

    expect(mockExponentialBackoff)
      .toHaveBeenCalledWith(
        'https://storage-state-amer.app-builder.adp.adobe.io/containers/some-namespace',
        expect.objectContaining({ method: 'GET' })
      )
  })

  test('not found', async () => {
    mockExponentialBackoff.mockResolvedValue(wrapInFetchError(404))

    const value = await store.stats()
    expect(value).toEqual({ keys: 0, bytesValues: 0, bytesKeys: 0 })
  })
})

describe('list()', () => {
  let store

  beforeEach(async () => {
    store = await AdobeState.init(fakeCredentials)
  })

  test('validation', async () => {
    expect(() => store.list({ match: 'illegalchar*!"' })).toThrow('must match')
  })

  test('countHint option logs warning', async () => {
    const fetchResponseJson = JSON.stringify({
      keys: ['a', 'b', 'c'],
      cursor: 0
    })
    mockExponentialBackoff.mockResolvedValue(wrapInFetchResponse(fetchResponseJson))

    const allKeys = []
    for await (const { keys } of store.list({ countHint: 100 })) {
      allKeys.push(...keys)
    }
    expect(allKeys).toEqual(['a', 'b', 'c'])
    expect(mockLogWarn).toHaveBeenCalledWith("The 'countHint' option has been removed and is ignored.")

    // countHint should not be in the URL
    expect(mockExponentialBackoff).toHaveBeenCalledWith(
      'https://storage-state-amer.app-builder.adp.adobe.io/containers/some-namespace/data?cursor=0',
      expect.objectContaining({ method: 'GET' })
    )
  })

  test('not found', async () => {
    mockExponentialBackoff.mockResolvedValue(wrapInFetchError(404))

    const it = store.list()
    expect(await it.next()).toEqual({ done: false, value: { keys: [] } })
    expect(await it.next()).toEqual({ done: true, value: undefined })

    let iters = 0
    for await (const { keys } of store.list()) {
      ++iters
      expect(keys).toStrictEqual([])
    }
    expect(iters).toBe(1)
  })

  test('1 iteration', async () => {
    const fetchResponseJson = JSON.stringify({
      keys: ['a', 'b', 'c'],
      cursor: 0
    })
    mockExponentialBackoff.mockResolvedValue(wrapInFetchResponse(fetchResponseJson))

    const it = store.list()
    expect(await it.next()).toEqual({ done: false, value: { keys: ['a', 'b', 'c'] } })
    expect(await it.next()).toEqual({ done: true, value: undefined })

    expect(mockExponentialBackoff).toHaveBeenCalledTimes(1)
    expect(mockExponentialBackoff)
      .toHaveBeenCalledWith(
        'https://storage-state-amer.app-builder.adp.adobe.io/containers/some-namespace/data?cursor=0',
        expect.objectContaining({ method: 'GET' })
      )

    mockExponentialBackoff.mockClear()
    let iters = 0
    for await (const { keys } of store.list()) {
      ++iters
      expect(keys).toStrictEqual(['a', 'b', 'c'])
    }
    expect(iters).toBe(1)

    expect(mockExponentialBackoff).toHaveBeenCalledTimes(1)
    expect(mockExponentialBackoff)
      .toHaveBeenCalledWith(
        'https://storage-state-amer.app-builder.adp.adobe.io/containers/some-namespace/data?cursor=0',
        expect.objectContaining({ method: 'GET' })
      )
  })

  test('list 3 iterations', async () => {
    const fetchResponseJson = JSON.stringify({
      keys: ['a', 'b', 'c'],
      cursor: 1
    })
    const fetchResponseJson2 = JSON.stringify({
      keys: ['d', 'e'],
      cursor: 2
    })
    const fetchResponseJson3 = JSON.stringify({
      keys: ['f'],
      cursor: 0
    })
    mockExponentialBackoff.mockResolvedValueOnce(wrapInFetchResponse(fetchResponseJson))
    mockExponentialBackoff.mockResolvedValueOnce(wrapInFetchResponse(fetchResponseJson2))
    mockExponentialBackoff.mockResolvedValueOnce(wrapInFetchResponse(fetchResponseJson3))

    const allKeys = []
    for await (const { keys } of store.list()) {
      allKeys.push(...keys)
    }
    expect(allKeys).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])

    expect(mockExponentialBackoff).toHaveBeenCalledTimes(3)
    expect(mockExponentialBackoff)
      .toHaveBeenCalledWith(
        'https://storage-state-amer.app-builder.adp.adobe.io/containers/some-namespace/data?cursor=0',
        expect.objectContaining({ method: 'GET' })
      )
    expect(mockExponentialBackoff)
      .toHaveBeenCalledWith(
        'https://storage-state-amer.app-builder.adp.adobe.io/containers/some-namespace/data?cursor=2',
        expect.objectContaining({ method: 'GET' })
      )
  })

  test('list 3 iterations with pattern', async () => {
    const fetchResponseJson = JSON.stringify({
      keys: ['a', 'b', 'c'],
      cursor: 1
    })
    const fetchResponseJson2 = JSON.stringify({
      keys: ['d', 'e'],
      cursor: 2
    })
    const fetchResponseJson3 = JSON.stringify({
      keys: ['f'],
      cursor: 0
    })
    mockExponentialBackoff.mockResolvedValueOnce(wrapInFetchResponse(fetchResponseJson))
    mockExponentialBackoff.mockResolvedValueOnce(wrapInFetchResponse(fetchResponseJson2))
    mockExponentialBackoff.mockResolvedValueOnce(wrapInFetchResponse(fetchResponseJson3))

    const allKeys = []
    // no pattern matching is happening on the client, we just check that the pattern is in a valid format
    for await (const { keys } of store.list({ match: 'valid*' })) {
      allKeys.push(...keys)
    }
    expect(allKeys).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])

    expect(mockExponentialBackoff).toHaveBeenCalledTimes(3)
    expect(mockExponentialBackoff)
      .toHaveBeenCalledWith(
        'https://storage-state-amer.app-builder.adp.adobe.io/containers/some-namespace/data?match=valid*&cursor=0',
        expect.objectContaining({ method: 'GET' })
      )
    expect(mockExponentialBackoff)
      .toHaveBeenCalledWith(
        'https://storage-state-amer.app-builder.adp.adobe.io/containers/some-namespace/data?match=valid*&cursor=2',
        expect.objectContaining({ method: 'GET' })
      )
  })
})

describe('any', () => {
  let store

  beforeEach(async () => {
    store = await AdobeState.init(fakeCredentials)
  })

  test('success', async () => {
    const fetchResponseJson = {}
    mockExponentialBackoff.mockResolvedValue(wrapInFetchResponse(fetchResponseJson))

    const value = await store.any()
    expect(value).toEqual(true)

    expect(mockExponentialBackoff)
      .toHaveBeenCalledWith(
        'https://storage-state-amer.app-builder.adp.adobe.io/containers/some-namespace',
        expect.objectContaining({ method: 'HEAD' })
      )
  })

  test('not found', async () => {
    mockExponentialBackoff.mockResolvedValue(wrapInFetchError(404))

    const value = await store.any()
    expect(value).toEqual(false)
  })
})

describe('private methods', () => {
  const DEFAULT_REGION = ALLOWED_REGIONS.at(0)

  test('getAuthorizationHeaders (private)', async () => {
    const expectedHeaders = {
      Authorization: `Basic ${Buffer.from(fakeCredentials.apikey).toString('base64')}`
    }
    const store = await AdobeState.init(fakeCredentials)

    expect(store.getAuthorizationHeaders()).toEqual(expectedHeaders)
  })

  describe('createRequestUrl (private)', () => {
    test('no params', async () => {
      const env = PROD_ENV
      mockCLIEnv.mockReturnValue(env)

      // need to instantiate a new store, when env changes
      const store = await AdobeState.init(fakeCredentials)

      const url = store.createRequestUrl()
      expect(url).toEqual(`https://storage-state-${DEFAULT_REGION}.app-builder.adp.adobe.io/containers/${fakeCredentials.namespace}`)
    })

    test('no params, custom endpoint', async () => {
      const env = PROD_ENV
      mockCLIEnv.mockReturnValue(env)

      // need to instantiate a new store, when env changes
      const store = await AdobeState.init(fakeCredentials)
      store.endpoint = 'http://localhost'

      const url = store.createRequestUrl()
      expect(url).toEqual(`${store.endpoint}/containers/${fakeCredentials.namespace}`)
    })

    test('key set, no query params', async () => {
      const key = '/data/some-key'
      const env = STAGE_ENV
      mockCLIEnv.mockReturnValue(env)

      // need to instantiate a new store, when env changes
      const store = await AdobeState.init(fakeCredentials)

      const url = store.createRequestUrl(key)
      expect(url).toEqual(`https://storage-state-${DEFAULT_REGION}.stg.app-builder.adp.adobe.io/containers/${fakeCredentials.namespace}${key}`)
    })

    test('key set, some query params', async () => {
      const queryParams = {
        foo: 'bar',
        cat: 'bat'
      }
      const key = '/data/some-key'
      const env = STAGE_ENV
      mockCLIEnv.mockReturnValue(env)

      // need to instantiate a new store, when env changes
      const store = await AdobeState.init(fakeCredentials)

      const url = store.createRequestUrl(key, queryParams)
      expect(url).toEqual(`https://storage-state-${DEFAULT_REGION}.stg.app-builder.adp.adobe.io/containers/${fakeCredentials.namespace}${key}?${querystring.stringify(queryParams)}`)
    })

    test('no params, region set', async () => {
      const region = 'emea'
      const env = PROD_ENV
      mockCLIEnv.mockReturnValue(env)

      // need to instantiate a new store, when env changes
      const store = await AdobeState.init({ ...fakeCredentials, region })

      const url = store.createRequestUrl()
      expect(url).toEqual(`https://storage-state-${region}.app-builder.adp.adobe.io/containers/${fakeCredentials.namespace}`)
    })

    test('no params, region invalid', async () => {
      const region = 'some-invalid-region'
      const env = PROD_ENV
      mockCLIEnv.mockReturnValue(env)

      await expect(AdobeState.init({ ...fakeCredentials, region })).rejects
        .toThrow(new Error('[AdobeStateLib:ERROR_BAD_ARGUMENT] /region must be equal to one of the allowed values: amer, emea, apac, aus'))
    })
  })

  test('default env and region', async () => {
    jest.resetModules()
    const env = PROD_ENV
    mockCLIEnv.mockReturnValue(env)

    // need to instantiate a new store, when env changes
    const customAdobeState = require('../lib/AdobeState').AdobeState
    const store = await customAdobeState.init({ ...fakeCredentials })
    const url = store.createRequestUrl()
    expect(url).toEqual(`https://storage-state-amer.app-builder.adp.adobe.io/containers/${fakeCredentials.namespace}`)
  })

  test('env=stage', async () => {
    jest.resetModules()
    const env = STAGE_ENV
    mockCLIEnv.mockReturnValue(env)

    // need to instantiate a new store, when env changes
    const customAdobeState = require('../lib/AdobeState').AdobeState
    const store = await customAdobeState.init({ ...fakeCredentials })
    const url = store.createRequestUrl()
    expect(url).toEqual(`https://storage-state-amer.stg.app-builder.adp.adobe.io/containers/${fakeCredentials.namespace}`)
  })

  test('env=stage && region!=amer', async () => {
    jest.resetModules()
    const env = STAGE_ENV
    mockCLIEnv.mockReturnValue(env)

    // need to instantiate a new store, when env changes
    const customAdobeState = require('../lib/AdobeState').AdobeState
    await expect(customAdobeState.init({ ...fakeCredentials, region: 'emea' })).rejects.toThrow('[AdobeStateLib:ERROR_BAD_ARGUMENT] AIO_CLI_ENV=stage only supports the amer region.')
    await expect(customAdobeState.init({ ...fakeCredentials, region: 'apac' })).rejects.toThrow('[AdobeStateLib:ERROR_BAD_ARGUMENT] AIO_CLI_ENV=stage only supports the amer region.')
    await expect(customAdobeState.init({ ...fakeCredentials, region: 'aus' })).rejects.toThrow('[AdobeStateLib:ERROR_BAD_ARGUMENT] AIO_CLI_ENV=stage only supports the amer region.')
    await expect(customAdobeState.init({ ...fakeCredentials, region: 'amerr' })).rejects.toThrow('[AdobeStateLib:ERROR_BAD_ARGUMENT] AIO_CLI_ENV=stage only supports the amer region.')
  })

  test('region=amer', async () => {
    jest.resetModules()
    const region = 'amer'

    // need to instantiate a new store, when env changes
    const customAdobeState = require('../lib/AdobeState').AdobeState
    const store = await customAdobeState.init({ ...fakeCredentials, region })
    const url = store.createRequestUrl()
    expect(url).toEqual(`https://storage-state-${region}.app-builder.adp.adobe.io/containers/${fakeCredentials.namespace}`)
  })

  test('region=emea', async () => {
    jest.resetModules()
    const region = 'emea'

    // need to instantiate a new store, when env changes
    const customAdobeState = require('../lib/AdobeState').AdobeState
    const store = await customAdobeState.init({ ...fakeCredentials, region })
    const url = store.createRequestUrl()
    expect(url).toEqual(`https://storage-state-${region}.app-builder.adp.adobe.io/containers/${fakeCredentials.namespace}`)
  })

  test('region=apac', async () => {
    jest.resetModules()
    const region = 'apac'

    // need to instantiate a new store, when env changes
    const customAdobeState = require('../lib/AdobeState').AdobeState
    const store = await customAdobeState.init({ ...fakeCredentials, region })
    const url = store.createRequestUrl()
    expect(url).toEqual(`https://storage-state-${region}.app-builder.adp.adobe.io/containers/${fakeCredentials.namespace}`)
  })

  test('region=aus', async () => {
    jest.resetModules()
    const region = 'aus'

    // need to instantiate a new store, when env changes
    const customAdobeState = require('../lib/AdobeState').AdobeState
    const store = await customAdobeState.init({ ...fakeCredentials, region })
    const url = store.createRequestUrl()
    expect(url).toEqual(`https://storage-state-${region}.app-builder.adp.adobe.io/containers/${fakeCredentials.namespace}`)
  })

  test('custom AIO_STATE_ENDPOINT', async () => {
    jest.resetModules()
    process.env.AIO_STATE_ENDPOINT = 'https://custom.abc.com'

    // need to instantiate a new store, when env changes
    const customAdobeState = require('../lib/AdobeState').AdobeState
    const store = await customAdobeState.init({ ...fakeCredentials })
    const url = store.createRequestUrl()
    expect(url).toEqual(`https://custom.abc.com/containers/${fakeCredentials.namespace}`)
  })

  test('custom AIO_STATE_ENDPOINT, env and region should have no effect', async () => {
    jest.resetModules()
    process.env.AIO_STATE_ENDPOINT = 'https://custom.abc.com'
    const env = STAGE_ENV
    const region = 'amer'
    mockCLIEnv.mockReturnValue(env)

    // need to instantiate a new store, when env changes
    const customAdobeState = require('../lib/AdobeState').AdobeState
    const store = await customAdobeState.init({ ...fakeCredentials, region })
    const url = store.createRequestUrl()
    expect(url).toEqual(`https://custom.abc.com/containers/${fakeCredentials.namespace}`)
  })
})

test('log debug hides authorization header', async () => {
  const store = await AdobeState.init(fakeCredentials)

  // get
  const expiryHeaderValue = '1707445350000'
  const options = {
    headersGet: (header) => {
      if (header === HEADER_KEY_EXPIRES) {
        return expiryHeaderValue
      }
    }
  }
  mockExponentialBackoff.mockResolvedValue(wrapInFetchResponse('value', options))

  await store.get('a')
  await store.put('a', '1')
  await store.delete('a')
  await store.any()

  mockExponentialBackoff.mockResolvedValue(wrapInFetchResponse(JSON.stringify({ keys: 1 })))
  await store.list().next
  await store.deleteAll({ match: 'a' })
  await store.stats()

  expect(mockLogDebug).not.toHaveBeenCalledWith(expect.stringContaining(fakeCredentials.apikey))
})
