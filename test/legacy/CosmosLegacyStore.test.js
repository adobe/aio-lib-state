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

const { CosmosClient } = require('@azure/cosmos')
const TvmClient = require('@adobe/aio-lib-core-tvm')
const { CosmosLegacyStore, QUERY_ALL_ITEMS } = require('../../lib/legacy/CosmosLegacyStore')

jest.mock('@azure/cosmos')
jest.mock('@adobe/aio-lib-core-tvm')

const creds = (expiration = '2030-01-01T00:00:00.000Z', resourceToken = 'token', endpoint = 'https://cosmos.example') => ({
  endpoint,
  resourceToken,
  databaseId: 'db',
  containerId: 'container',
  partitionKey: 'ns-partition',
  expiration
})

let mockItem, mockItemRef, mockQuery, mockContainer, mockGetCreds

beforeEach(() => {
  jest.clearAllMocks()
  mockItem = { read: jest.fn(), delete: jest.fn() }
  mockItemRef = jest.fn(() => mockItem)
  mockQuery = { fetchNext: jest.fn() }
  mockContainer = { item: mockItemRef, items: { query: jest.fn(() => mockQuery) } }
  CosmosClient.mockImplementation(() => ({ database: () => ({ container: () => mockContainer }), dispose: jest.fn() }))
  mockGetCreds = jest.fn().mockResolvedValue(creds())
  TvmClient.init.mockResolvedValue({ getAzureCosmosCredentials: mockGetCreds })
})

const newStore = (tvm) => new CosmosLegacyStore({ namespace: 'ns', apikey: 'auth', tvm })

const cosmosError = (code, message = 'cosmos error') => Object.assign(new Error(message), { code })

describe('credentials', () => {
  test('uses the Runtime credentials and TVM options', async () => {
    mockItem.read.mockResolvedValue({ resource: undefined })
    await newStore({ apiUrl: 'https://tvm.example' }).read('k')
    expect(TvmClient.init).toHaveBeenCalledWith({ apiUrl: 'https://tvm.example', ow: { namespace: 'ns', auth: 'auth' } })
    expect(CosmosClient).toHaveBeenCalledWith({ endpoint: 'https://cosmos.example', tokenProvider: expect.any(Function) })
    await expect(CosmosClient.mock.calls[0][0].tokenProvider()).resolves.toBe('token')
    expect(mockItemRef).toHaveBeenCalledWith('k', 'ns-partition')
  })

  test('renewed credentials only update the token, the same client is reused', async () => {
    mockItem.read.mockResolvedValue({ resource: undefined })
    const store = newStore()
    await store.read('a')
    await store.read('b')
    expect(TvmClient.init).toHaveBeenCalledTimes(1)
    expect(CosmosClient).toHaveBeenCalledTimes(1)
    const { tokenProvider } = CosmosClient.mock.calls[0][0]

    mockGetCreds.mockResolvedValue(creds('2031-01-01T00:00:00.000Z', 'renewed-token'))
    await store.read('c')
    expect(CosmosClient).toHaveBeenCalledTimes(1)
    await expect(tokenProvider()).resolves.toBe('renewed-token')
    expect(CosmosClient.mock.results[0].value.dispose).not.toHaveBeenCalled()
  })

  test('a different endpoint creates a new client and disposes the old one', async () => {
    mockItem.read.mockResolvedValue({ resource: undefined })
    const store = newStore()
    await store.read('a')
    mockGetCreds.mockResolvedValue(creds(undefined, 'token', 'https://other.example'))
    await store.read('b')
    expect(CosmosClient).toHaveBeenCalledTimes(2)
    expect(CosmosClient.mock.calls[1][0].endpoint).toBe('https://other.example')
    expect(CosmosClient.mock.results[0].value.dispose).toHaveBeenCalledTimes(1)
    expect(CosmosClient.mock.results[1].value.dispose).not.toHaveBeenCalled()
  })

  test('TVM errors are wrapped with their http status', async () => {
    mockGetCreds.mockRejectedValue(Object.assign(new Error('tvm forbidden'), { code: 'ERROR_RESPONSE', sdkDetails: { status: 403 } }))
    await expect(newStore().read('k')).rejects.toMatchObject({
      code: 'ERROR_LEGACY_STORE',
      message: expect.stringContaining('get legacy credentials failed with status 403'),
      sdkDetails: expect.objectContaining({ op: 'get legacy credentials', status: 403 })
    })
  })
})

describe('read', () => {
  test('returns the item fields', async () => {
    mockItem.read.mockResolvedValue({
      resource: { id: 'k', value: { a: 1 }, ttl: -1, _ts: 100, _etag: '"e1"', partitionKey: 'ns-partition', _rid: 'x' }
    })
    await expect(newStore().read('k')).resolves.toEqual({ id: 'k', value: { a: 1 }, ttl: -1, _ts: 100, _etag: '"e1"' })
  })

  test('returns null when the item does not exist', async () => {
    mockItem.read.mockResolvedValue({ statusCode: 404, resource: undefined })
    await expect(newStore().read('k')).resolves.toBeNull()
  })

  test('429 maps to ERROR_REQUEST_RATE_TOO_HIGH', async () => {
    mockItem.read.mockRejectedValue(cosmosError(429))
    await expect(newStore().read('k')).rejects.toMatchObject({ code: 'ERROR_REQUEST_RATE_TOO_HIGH' })
  })

  test('other errors map to ERROR_LEGACY_STORE with the status', async () => {
    mockItem.read.mockRejectedValue(Object.assign(new Error('forbidden'), { statusCode: 403 }))
    await expect(newStore().read('k')).rejects.toMatchObject({
      code: 'ERROR_LEGACY_STORE',
      message: expect.stringContaining('read failed with status 403: forbidden'),
      sdkDetails: expect.objectContaining({ op: 'read', key: 'k', status: 403 })
    })
  })

  test('errors without a status', async () => {
    mockItem.read.mockRejectedValue(new Error('network'))
    await expect(newStore().read('k')).rejects.toMatchObject({
      code: 'ERROR_LEGACY_STORE',
      message: expect.stringContaining('read failed: network')
    })
  })

  test('firewall errors explain that only I/O Runtime can reach the legacy store', async () => {
    mockQuery.fetchNext.mockRejectedValue(cosmosError(403, 'Request originated from IP 1.2.3.4 through public internet. This is blocked by your Cosmos DB account firewall settings.'))
    await expect(newStore().queryPage()).rejects.toMatchObject({
      code: 'ERROR_LEGACY_STORE',
      message: expect.stringContaining('can only be accessed from an I/O Runtime action')
    })
  })
})

describe('delete', () => {
  test('deletes with an etag condition', async () => {
    mockItem.delete.mockResolvedValue({})
    await expect(newStore().delete('k', { etag: '"e1"' })).resolves.toBe(true)
    expect(mockItem.delete).toHaveBeenCalledWith({ accessCondition: { type: 'IfMatch', condition: '"e1"' } })
  })

  test('deletes without a condition', async () => {
    mockItem.delete.mockResolvedValue({})
    await expect(newStore().delete('k')).resolves.toBe(true)
    expect(mockItem.delete).toHaveBeenCalledWith({})
  })

  test.each([404, 412])('returns false on %s', async (code) => {
    mockItem.delete.mockRejectedValue(cosmosError(code))
    await expect(newStore().delete('k', { etag: '"e1"' })).resolves.toBe(false)
  })

  test('other errors are thrown', async () => {
    mockItem.delete.mockRejectedValue(cosmosError(500))
    await expect(newStore().delete('k')).rejects.toMatchObject({
      code: 'ERROR_LEGACY_STORE',
      sdkDetails: expect.objectContaining({ op: 'delete', key: 'k', status: 500 })
    })
  })
})

describe('queryPage', () => {
  test('queries the namespace partition with default page size', async () => {
    mockQuery.fetchNext.mockResolvedValue({ resources: [{ id: 'a' }], hasMoreResults: true, continuationToken: 'next' })
    await expect(newStore().queryPage()).resolves.toEqual({ items: [{ id: 'a' }], continuationToken: 'next' })
    expect(mockContainer.items.query).toHaveBeenCalledWith(QUERY_ALL_ITEMS, {
      partitionKey: 'ns-partition',
      maxItemCount: 100,
      continuationToken: undefined
    })
  })

  test('passes the continuation token and page size, no token on the last page', async () => {
    mockQuery.fetchNext.mockResolvedValue({ resources: [], hasMoreResults: false, continuationToken: 'ignored' })
    await expect(newStore().queryPage({ continuationToken: 'prev', pageSize: 5 }))
      .resolves.toEqual({ items: [], continuationToken: undefined })
    expect(mockContainer.items.query).toHaveBeenCalledWith(QUERY_ALL_ITEMS, {
      partitionKey: 'ns-partition',
      maxItemCount: 5,
      continuationToken: 'prev'
    })
  })

  test('errors are wrapped', async () => {
    mockQuery.fetchNext.mockRejectedValue(cosmosError(403, 'query not allowed'))
    await expect(newStore().queryPage()).rejects.toMatchObject({
      code: 'ERROR_LEGACY_STORE',
      sdkDetails: expect.objectContaining({ op: 'query', status: 403 })
    })
  })
})
