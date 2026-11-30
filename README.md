<!--
Copyright 2024 Adobe. All rights reserved.
This file is licensed to you under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License. You may obtain a copy
of the License at http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software distributed under
the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
OF ANY KIND, either express or implied. See the License for the specific language
governing permissions and limitations under the License.
-->

# Adobe I/O Lib State

[![Version](https://img.shields.io/npm/v/@adobe/aio-lib-state.svg)](https://npmjs.org/package/@adobe/aio-lib-state)
[![Downloads/week](https://img.shields.io/npm/dw/@adobe/aio-lib-state.svg)](https://npmjs.org/package/@adobe/aio-lib-state)
![Node.js CI](https://github.com/adobe/aio-lib-state/workflows/Node.js%20CI/badge.svg)
[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)
[![Codecov Coverage](https://img.shields.io/codecov/c/github/adobe/aio-lib-state/main.svg?style=flat-square)](https://codecov.io/gh/adobe/aio-lib-state/) 

## Getting started

Please read the [App Builder State documentation](https://developer.adobe.com/app-builder/docs/guides/app_builder_guides/storage/application-state#state).

## Upgrading from v3 (migrating data from the legacy State store)

Versions 3 and below stored data in a different (legacy) store, which is not visible to newer versions. There are two
ways to move that data, which can be combined:

- **Migrate on read:** initialize with `migrateFromV3: true` (or set the `AIO_STATE_MIGRATE_FROM_V3=true` environment
  variable). `get` then moves keys that are only found in the legacy store, and `delete` also deletes legacy keys.

  ```js
  const state = await stateLib.init({ migrateFromV3: true })
  ```

- **Migrate everything at once:** `await state.migrateFromV3()` moves all legacy keys of the namespace and returns a
  report. Use `{ dryRun: true }` to preview. Running it again is safe. For large namespaces, pass `maxDurationMs` to
  stay within the action time limit, then call it again with `report.continuationToken` until `report.done` is true.
  From a terminal, `aio app state migrate` (`@adobe/aio-cli-plugin-app-storage`) does this for you.

The legacy store only accepts connections from I/O Runtime: both options must run inside an action.

Things to know:

- Upgrade all actions of the namespace before migrating: v3 actions still running would not see migrated keys.
- Values are strings in this version: other values are JSON serialized (`JSON.parse` them after `get`).
- Keys keep their remaining time-to-live. Keys that never expired now expire after one year (`MAX_TTL`).
- Keys that are not valid in this version (allowed characters: `a-zA-Z0-9-_.`), empty values and values larger than
  1MB are not migrated and stay in the legacy store; they are listed in the `migrateFromV3()` report.
- Keys that already exist in this version are never overwritten by legacy values.

## Contributing

Contributions are welcomed! Read the [Contributing Guide](./.github/CONTRIBUTING.md) for more information.

## Licensing

This project is licensed under the Apache V2 License. See [LICENSE](LICENSE) for more information.
