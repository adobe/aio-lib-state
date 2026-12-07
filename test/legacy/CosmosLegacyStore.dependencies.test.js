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

// @azure/cosmos and @adobe/aio-lib-core-tvm are optional peer dependencies. Separate file: they must not be loaded
// before each test sets up its own mocks.

const tvmMock = {
  init: async () => ({
    getAzureCosmosCredentials: async () => ({ endpoint: 'https://cosmos.example', resourceToken: 't', databaseId: 'db', containerId: 'c', partitionKey: 'p', expiration: 'e' })
  })
}
const cosmosMock = {
  CosmosClient: function () {
    return { database: () => ({ container: () => ({ item: () => ({ read: async () => ({ resource: undefined }) }) }) }) }
  }
}

const withStore = (mockFactories, fn) => jest.isolateModulesAsync(async () => {
  jest.doMock('@azure/cosmos', mockFactories.cosmos)
  jest.doMock('@adobe/aio-lib-core-tvm', mockFactories.tvm)
  const { CosmosLegacyStore } = require('../../lib/legacy/CosmosLegacyStore')
  await fn(new CosmosLegacyStore({ namespace: 'ns', apikey: 'auth' }))
})

test('are only loaded when the legacy store is used', async () => {
  const loaded = jest.fn()
  await withStore({ cosmos: () => { loaded(); return cosmosMock }, tvm: () => tvmMock }, async (store) => {
    expect(loaded).not.toHaveBeenCalled()
    await store.read('a')
    await store.read('b')
    expect(loaded).toHaveBeenCalledTimes(1)
  })
})

test('missing dependencies: tells how to install them', async () => {
  const cosmos = () => { throw new Error("Cannot find module '@azure/cosmos'") }
  await withStore({ cosmos, tvm: () => tvmMock }, async (store) => {
    await expect(store.read('k')).rejects.toMatchObject({
      code: 'ERROR_LEGACY_STORE',
      message: expect.stringContaining('npm install @azure/cosmos@^4.9.2 @adobe/aio-lib-core-tvm@^4'),
      sdkDetails: expect.objectContaining({ op: 'load legacy dependencies' })
    })
  })
})
