## Classes

<dl>
<dt><a href="#AdobeState">AdobeState</a></dt>
<dd><p>Cloud State Management</p>
</dd>
</dl>

## Members

<dl>
<dt><a href="#MAX_TTL">MAX_TTL</a> : <code>number</code></dt>
<dd><p>Max supported TTL, 365 days in seconds</p>
</dd>
</dl>

## Functions

<dl>
<dt><a href="#init">init([config])</a> ⇒ <code><a href="#AdobeState">Promise.&lt;AdobeState&gt;</a></code></dt>
<dd><p>Initializes and returns the key-value-store SDK.</p>
<p>To use the SDK you must either provide your
<a href="#OpenWhiskCredentials">OpenWhisk credentials</a> in
<code>config.ow</code> or your own</p>
<p>OpenWhisk credentials can also be read from environment variables <code>__OW_NAMESPACE</code> and <code>__OW_API_KEY</code>.</p>
</dd>
</dl>

## Typedefs

<dl>
<dt><a href="#AdobeStateCredentials">AdobeStateCredentials</a> : <code>object</code></dt>
<dd><p>AdobeStateCredentials</p>
</dd>
<dt><a href="#AdobeStatePutOptions">AdobeStatePutOptions</a> : <code>object</code></dt>
<dd><p>AdobeState put options</p>
</dd>
<dt><a href="#AdobeStateGetReturnValue">AdobeStateGetReturnValue</a> : <code>object</code></dt>
<dd><p>AdobeState get return object</p>
</dd>
<dt><a href="#OpenWhiskCredentials">OpenWhiskCredentials</a> : <code>object</code></dt>
<dd><p>An object holding the OpenWhisk credentials</p>
</dd>
<dt><a href="#AdobeStateMigrationReport">AdobeStateMigrationReport</a> : <code>object</code></dt>
<dd><p>Report of a bulk v3 to v5 migration.</p>
</dd>
<dt><a href="#AdobeStateLibError">AdobeStateLibError</a> : <code>object</code></dt>
<dd></dd>
<dt><a href="#AdobeStateLibErrors">AdobeStateLibErrors</a> : <code>object</code></dt>
<dd><p>Adobe State lib custom errors.
<code>e.sdkDetails</code> provides additional context for each error (e.g. function parameter)</p>
</dd>
</dl>

<a name="AdobeState"></a>

## *AdobeState*
Cloud State Management

**Kind**: global abstract class  

* *[AdobeState](#AdobeState)*
    * *[.getRegionalEndpoint(endpoint, region)](#AdobeState+getRegionalEndpoint) ⇒ <code>string</code>*
    * *[.get(key)](#AdobeState+get) ⇒ [<code>Promise.&lt;AdobeStateGetReturnValue&gt;</code>](#AdobeStateGetReturnValue)*
    * *[.put(key, value, [options])](#AdobeState+put) ⇒ <code>Promise.&lt;(string\|null)&gt;</code>*
    * *[.delete(key)](#AdobeState+delete) ⇒ <code>Promise.&lt;(string\|null)&gt;</code>*
    * *[.deleteAll(options)](#AdobeState+deleteAll) ⇒ <code>Promise.&lt;{keys: number}&gt;</code>*
    * *[.any()](#AdobeState+any) ⇒ <code>Promise.&lt;boolean&gt;</code>*
    * *[.stats()](#AdobeState+stats) ⇒ <code>Promise.&lt;{bytesKeys: number, bytesValues: number, keys: number}&gt;</code>*
    * *[.list(options)](#AdobeState+list) ⇒ <code>AsyncGenerator.&lt;{keys: Array.&lt;string&gt;}&gt;</code>*
    * *[.migrateFromV3([options])](#AdobeState+migrateFromV3) ⇒ [<code>Promise.&lt;AdobeStateMigrationReport&gt;</code>](#AdobeStateMigrationReport)*

<a name="AdobeState+getRegionalEndpoint"></a>

### *adobeState.getRegionalEndpoint(endpoint, region) ⇒ <code>string</code>*
Gets the regional endpoint for an endpoint.

**Kind**: instance method of [<code>AdobeState</code>](#AdobeState)  
**Returns**: <code>string</code> - the endpoint, with the correct region  

| Param | Type | Description |
| --- | --- | --- |
| endpoint | <code>string</code> | the endpoint to test |
| region | <code>string</code> | the region to set |

<a name="AdobeState+get"></a>

### *adobeState.get(key) ⇒ [<code>Promise.&lt;AdobeStateGetReturnValue&gt;</code>](#AdobeStateGetReturnValue)*
Retrieves the state value for given key.
If the key doesn't exist returns undefined.

When initialized with `migrateFromV3: true`, a key that doesn't exist is looked up in the legacy v3 store
(Cosmos DB). If found there, it is moved to this store and returned.

**Kind**: instance method of [<code>AdobeState</code>](#AdobeState)  
**Returns**: [<code>Promise.&lt;AdobeStateGetReturnValue&gt;</code>](#AdobeStateGetReturnValue) - get response holding value and additional info  

| Param | Type | Description |
| --- | --- | --- |
| key | <code>string</code> | state key identifier |

<a name="AdobeState+put"></a>

### *adobeState.put(key, value, [options]) ⇒ <code>Promise.&lt;(string\|null)&gt;</code>*
Creates or updates a state key-value pair

**Kind**: instance method of [<code>AdobeState</code>](#AdobeState)  
**Returns**: <code>Promise.&lt;(string\|null)&gt;</code> - key, or `null` if a specified ifNotExists/ifExists
  condition was not met and the value was not written.  

| Param | Type | Description |
| --- | --- | --- |
| key | <code>string</code> | state key identifier |
| value | <code>string</code> | state value |
| [options] | [<code>AdobeStatePutOptions</code>](#AdobeStatePutOptions) | put options |

<a name="AdobeState+delete"></a>

### *adobeState.delete(key) ⇒ <code>Promise.&lt;(string\|null)&gt;</code>*
Deletes a state key-value pair

When initialized with `migrateFromV3: true`, the key is also deleted from the legacy v3 store (Cosmos DB).

**Kind**: instance method of [<code>AdobeState</code>](#AdobeState)  
**Returns**: <code>Promise.&lt;(string\|null)&gt;</code> - key of deleted state or `null` if state does not exist  

| Param | Type | Description |
| --- | --- | --- |
| key | <code>string</code> | state key identifier |

<a name="AdobeState+deleteAll"></a>

### *adobeState.deleteAll(options) ⇒ <code>Promise.&lt;{keys: number}&gt;</code>*
Deletes multiple key-values. The match option is required as a safeguard.
CAUTION: use `{ match: '*' }` to delete all key-values.

**Kind**: instance method of [<code>AdobeState</code>](#AdobeState)  
**Returns**: <code>Promise.&lt;{keys: number}&gt;</code> - returns an object with the number of deleted keys.  

| Param | Type | Description |
| --- | --- | --- |
| options | <code>object</code> | deleteAll options. |
| options.match | <code>string</code> | REQUIRED, a glob pattern to specify which keys to delete. |

**Example**  
```js
await state.deleteAll({ match: 'abc*' })
```
<a name="AdobeState+any"></a>

### *adobeState.any() ⇒ <code>Promise.&lt;boolean&gt;</code>*
There exists key-values in the region.

**Kind**: instance method of [<code>AdobeState</code>](#AdobeState)  
**Returns**: <code>Promise.&lt;boolean&gt;</code> - true if exists, false if not  
<a name="AdobeState+stats"></a>

### *adobeState.stats() ⇒ <code>Promise.&lt;{bytesKeys: number, bytesValues: number, keys: number}&gt;</code>*
Get stats.

**Kind**: instance method of [<code>AdobeState</code>](#AdobeState)  
**Returns**: <code>Promise.&lt;{bytesKeys: number, bytesValues: number, keys: number}&gt;</code> - State container stats.  
<a name="AdobeState+list"></a>

### *adobeState.list(options) ⇒ <code>AsyncGenerator.&lt;{keys: Array.&lt;string&gt;}&gt;</code>*
List keys, returns an iterator. Every call scans 1000 keys.

**Kind**: instance method of [<code>AdobeState</code>](#AdobeState)  
**Returns**: <code>AsyncGenerator.&lt;{keys: Array.&lt;string&gt;}&gt;</code> - an async generator which yields a
  { keys } object at every iteration.  

| Param | Type | Description |
| --- | --- | --- |
| options | <code>object</code> | list options |
| options.match | <code>string</code> | a glob pattern that supports '*' to filter   keys. |

**Example**  
```js
for await (const { keys } of state.list({ match: 'abc*' })) {
   console.log(keys)
 }
```
<a name="AdobeState+migrateFromV3"></a>

### *adobeState.migrateFromV3([options]) ⇒ [<code>Promise.&lt;AdobeStateMigrationReport&gt;</code>](#AdobeStateMigrationReport)*
Moves all keys of this namespace from the legacy v3 store (Cosmos DB, aio-lib-state v3 and below) to this store.

- Values that are not strings are JSON serialized, as this store only supports string values.
- The remaining time-to-live is kept. Keys that never expired in v3 now expire after the max TTL (365 days).
- Keys that are not valid in this store, empty values and values larger than 1MB are reported and left in v3.
- Existing keys in this store are never overwritten: they are newer than their v3 copy, which gets deleted.

Running it again is safe and continues where a previous run stopped. For namespaces too large for one action run,
set `maxDurationMs`: the run stops in time with `report.done === false`, then call it again with
`report.continuationToken` until `done` is true.
Does not require `migrateFromV3: true` in `init`. Must run in an I/O Runtime action: the legacy store only accepts
connections from I/O Runtime.

**Kind**: instance method of [<code>AdobeState</code>](#AdobeState)  
**Returns**: [<code>Promise.&lt;AdobeStateMigrationReport&gt;</code>](#AdobeStateMigrationReport) - the migration report. If the migration stops on an error (e.g.
  invalid credentials or storage limit reached), the error is thrown with the report so far in
  `e.migrationReport`.  

| Param | Type | Description |
| --- | --- | --- |
| [options] | <code>object</code> | options |
| [options.dryRun] | <code>boolean</code> | defaults to false. If true, only reports what would be migrated, nothing is   written or deleted. |
| [options.concurrency] | <code>number</code> | defaults to 10. Max number of keys migrated in parallel, 1 to 50. |
| [options.pageSize] | <code>number</code> | defaults to 100. Number of v3 keys read at once, 1 to 1000. |
| [options.onProgress] | <code>function</code> | called with the report after each page of v3 keys |
| [options.maxDurationMs] | <code>number</code> | stop after the page of v3 keys during which this time (in ms) is reached.   Without it, the run continues until all keys are processed. |
| [options.continuationToken] | <code>string</code> | the `continuationToken` of a previous report, to continue that run |

**Example**  
```js
const report = await state.migrateFromV3({ onProgress: r => console.log(r.scanned) })
```
<a name="MAX_TTL"></a>

## MAX\_TTL : <code>number</code>
Max supported TTL, 365 days in seconds

**Kind**: global variable  
<a name="init"></a>

## init([config]) ⇒ [<code>Promise.&lt;AdobeState&gt;</code>](#AdobeState)
Initializes and returns the key-value-store SDK.

To use the SDK you must either provide your
[OpenWhisk credentials](#OpenWhiskCredentials) in
`config.ow` or your own

OpenWhisk credentials can also be read from environment variables `__OW_NAMESPACE` and `__OW_API_KEY`.

**Kind**: global function  
**Returns**: [<code>Promise.&lt;AdobeState&gt;</code>](#AdobeState) - An AdobeState instance  

| Param | Type | Description |
| --- | --- | --- |
| [config] | <code>object</code> | used to init the sdk |
| [config.ow] | [<code>OpenWhiskCredentials</code>](#OpenWhiskCredentials) | [OpenWhiskCredentials](#OpenWhiskCredentials). Set those if you want to use ootb credentials to access the state management service. OpenWhisk namespace and auth can also be passed through environment variables: `__OW_NAMESPACE` and `__OW_API_KEY` |
| [config.region] | <code>string</code> | optional region to use, accepted values: `amer` (default), `emea`, `apac`, `aus` |
| [config.logLevel] | <code>string</code> | optional log level for the HttpExponentialBackoff instance |
| [config.logRetryAfterSeconds] | <code>number</code> | Defaults to 10. if the request has to retry because of a 429, it will log the retry attempt as a warning if the Retry-After value is greater than this number. Set to 0 to disable. |
| [config.migrateFromV3] | <code>boolean</code> | Defaults to false, or to true if the `AIO_STATE_MIGRATE_FROM_V3` environment variable is set to `true`. When enabled, `get` moves keys that are only found in the legacy v3 store (Cosmos DB) to this store, and `delete` also deletes keys in the legacy v3 store. |

<a name="AdobeStateCredentials"></a>

## AdobeStateCredentials : <code>object</code>
AdobeStateCredentials

**Kind**: global typedef  
**Properties**

| Name | Type | Description |
| --- | --- | --- |
| namespace | <code>string</code> | the state store namespace |
| apikey | <code>string</code> | the state store api key |
| region | <code>&#x27;amer&#x27;</code> \| <code>&#x27;apac&#x27;</code> \| <code>&#x27;emea&#x27;</code> \| <code>&#x27;aus&#x27;</code> | the region for the Adobe State Store. defaults to 'amer' |

<a name="AdobeStatePutOptions"></a>

## AdobeStatePutOptions : <code>object</code>
AdobeState put options

**Kind**: global typedef  
**Properties**

| Name | Type | Description |
| --- | --- | --- |
| ttl | <code>number</code> | Time-To-Live for key-value pair in seconds. When not   defined or set to 0, defaults to 24 hours (86400s). Max TTL is one year   (31536000s), `require('@adobe/aio-lib-state').MAX_TTL`. A TTL of 0 defaults   to 24 hours. |
| [ifNotExists] | <code>boolean</code> | Only write the key if it does not already   exist. Mutually exclusive with ifExists. If the key already exists, put()   resolves to `null` and does not overwrite the existing value. |
| [ifExists] | <code>boolean</code> | Only write the key if it already exists.   Mutually exclusive with ifNotExists. If the key does not exist, put() resolves   to `null` and nothing is written. |

<a name="AdobeStateGetReturnValue"></a>

## AdobeStateGetReturnValue : <code>object</code>
AdobeState get return object

**Kind**: global typedef  
**Properties**

| Name | Type | Description |
| --- | --- | --- |
| expiration | <code>string</code> | the ISO-8601 date string of the expiration time for the key-value pair |
| value | <code>string</code> | the value set by put |

<a name="OpenWhiskCredentials"></a>

## OpenWhiskCredentials : <code>object</code>
An object holding the OpenWhisk credentials

**Kind**: global typedef  
**Properties**

| Name | Type | Description |
| --- | --- | --- |
| namespace | <code>string</code> | user namespace |
| auth | <code>string</code> | auth key |

<a name="AdobeStateMigrationReport"></a>

## AdobeStateMigrationReport : <code>object</code>
Report of a bulk v3 to v5 migration.

**Kind**: global typedef  
**Properties**

| Name | Type | Description |
| --- | --- | --- |
| dryRun | <code>boolean</code> | true if nothing was written or deleted |
| scanned | <code>number</code> | number of v3 keys processed |
| migrated | <code>number</code> | keys moved to v5 (in a dry run: keys that would be moved) |
| skippedNewerInV5 | <code>number</code> | keys that already existed in v5, the v3 copy was deleted |
| expired | <code>number</code> | expired v3 keys, deleted |
| infiniteTtlCapped | <code>number</code> | migrated keys that never expired in v3 and now expire after the max ttl |
| invalidKeys | <code>Array.&lt;{key: string, reason: string}&gt;</code> | keys not valid in v5, left in v3 |
| invalidValues | <code>Array.&lt;{key: string, reason: string}&gt;</code> | empty values, left in v3 |
| tooLarge | <code>Array.&lt;{key: string, bytes: number}&gt;</code> | values larger than 1MB, left in v3 |
| failed | <code>Array.&lt;{key: string, code: string, message: string}&gt;</code> | keys that failed, left in v3, safe to retry |
| done | <code>boolean</code> | true if all v3 keys were processed, false if the run stopped because of `maxDurationMs` |
| [continuationToken] | <code>string</code> | set when `done` is false: pass it to the next run to continue from there |

<a name="AdobeStateLibError"></a>

## AdobeStateLibError : <code>object</code>
**Kind**: global typedef  
**Properties**

| Name | Type | Description |
| --- | --- | --- |
| message | <code>string</code> | The message for the Error |
| code | <code>string</code> | The code for the Error |
| sdk | <code>string</code> | The SDK associated with the Error |
| sdkDetails | <code>object</code> | The SDK details associated with the Error |

<a name="AdobeStateLibErrors"></a>

## AdobeStateLibErrors : <code>object</code>
Adobe State lib custom errors.
`e.sdkDetails` provides additional context for each error (e.g. function parameter)

**Kind**: global typedef  
**Properties**

| Name | Type | Description |
| --- | --- | --- |
| ERROR_BAD_ARGUMENT | [<code>AdobeStateLibError</code>](#AdobeStateLibError) | this error is thrown when an argument is missing, has invalid type, or includes invalid characters. |
| ERROR_BAD_REQUEST | [<code>AdobeStateLibError</code>](#AdobeStateLibError) | this error is thrown when an argument has an illegal value. |
| ERROR_PAYLOAD_TOO_LARGE | [<code>AdobeStateLibError</code>](#AdobeStateLibError) | this error is thrown when the state key, state value or underlying request payload size exceeds the specified limitations. |
| ERROR_BAD_CREDENTIALS | [<code>AdobeStateLibError</code>](#AdobeStateLibError) | this error is thrown when the supplied init credentials are invalid. |
| ERROR_UNAUTHORIZED | [<code>AdobeStateLibError</code>](#AdobeStateLibError) | this error is thrown when the credentials are unauthorized to access the resource |
| ERROR_INTERNAL | [<code>AdobeStateLibError</code>](#AdobeStateLibError) | this error is thrown when an unknown error is thrown by the underlying DB provider or TVM server for credential exchange. More details can be found in `e.sdkDetails._internal`. |
| ERROR_REQUEST_RATE_TOO_HIGH | [<code>AdobeStateLibError</code>](#AdobeStateLibError) | this error is thrown when the request rate for accessing state is too high. |
| ERROR_LEGACY_STORE | [<code>AdobeStateLibError</code>](#AdobeStateLibError) | this error is thrown when the legacy v3 store (Cosmos DB) or its credential service fails during a v3 to v5 migration. More details can be found in `e.sdkDetails._internal`. |

