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
<dt><a href="#AdobeStateV2StringMatch">AdobeStateV2StringMatch</a> : <code>object</code></dt>
<dd><p>Atomic comparison against a complete string.</p>
</dd>
<dt><a href="#AdobeStateV2HashMatch">AdobeStateV2HashMatch</a> : <code>object</code></dt>
<dd><p>Atomic comparison against a complete hash.</p>
</dd>
<dt><a href="#AdobeStateV2FieldsMatch">AdobeStateV2FieldsMatch</a> : <code>object</code></dt>
<dd><p>Atomic comparison against selected hash fields.</p>
</dd>
<dt><a href="#AdobeStateV2HashCondition">AdobeStateV2HashCondition</a> : <code><a href="#AdobeStateV2HashMatch">AdobeStateV2HashMatch</a></code> | <code><a href="#AdobeStateV2FieldsMatch">AdobeStateV2FieldsMatch</a></code></dt>
<dd><p>Hash comparison condition.</p>
</dd>
<dt><a href="#AdobeStatePutV2StringInput">AdobeStatePutV2StringInput</a> : <code>object</code></dt>
<dd><p>V2 string replacement and optional write condition.</p>
</dd>
<dt><a href="#AdobeStatePutV2HashInput">AdobeStatePutV2HashInput</a> : <code>object</code></dt>
<dd><p>V2 hash replacement and optional write condition.</p>
</dd>
<dt><a href="#AdobeStatePutV2Input">AdobeStatePutV2Input</a> : <code><a href="#AdobeStatePutV2StringInput">AdobeStatePutV2StringInput</a></code> | <code><a href="#AdobeStatePutV2HashInput">AdobeStatePutV2HashInput</a></code></dt>
<dd><p>V2 replacement value and write options. Only one of ifExists, ifNotExists,
or ifMatches may be supplied, even when a boolean option is false.</p>
</dd>
<dt><a href="#AdobeStateGetV2StringReturnValue">AdobeStateGetV2StringReturnValue</a> : <code>object</code></dt>
<dd><p>V2 string read result.</p>
</dd>
<dt><a href="#AdobeStateGetV2HashReturnValue">AdobeStateGetV2HashReturnValue</a> : <code>object</code></dt>
<dd><p>V2 hash read result.</p>
</dd>
<dt><a href="#AdobeStateGetV2ReturnValue">AdobeStateGetV2ReturnValue</a> : <code><a href="#AdobeStateGetV2StringReturnValue">AdobeStateGetV2StringReturnValue</a></code> | <code><a href="#AdobeStateGetV2HashReturnValue">AdobeStateGetV2HashReturnValue</a></code></dt>
<dd><p>V2 read result including an ISO-8601 expiration time.</p>
</dd>
<dt><a href="#OpenWhiskCredentials">OpenWhiskCredentials</a> : <code>object</code></dt>
<dd><p>An object holding the OpenWhisk credentials</p>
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
    * *[.getV2(key)](#AdobeState+getV2) ⇒ <code>Promise.&lt;(AdobeStateGetV2ReturnValue\|undefined)&gt;</code>*
    * *[.putV2(key, input)](#AdobeState+putV2) ⇒ <code>Promise.&lt;(string\|null)&gt;</code>*
    * *[.delete(key)](#AdobeState+delete) ⇒ <code>Promise.&lt;(string\|null)&gt;</code>*
    * *[.deleteAll(options)](#AdobeState+deleteAll) ⇒ <code>Promise.&lt;{keys: number}&gt;</code>*
    * *[.any()](#AdobeState+any) ⇒ <code>Promise.&lt;boolean&gt;</code>*
    * *[.stats()](#AdobeState+stats) ⇒ <code>Promise.&lt;{bytesKeys: number, bytesValues: number, keys: number}&gt;</code>*
    * *[.list(options)](#AdobeState+list) ⇒ <code>AsyncGenerator.&lt;{keys: Array.&lt;string&gt;}&gt;</code>*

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

<a name="AdobeState+getV2"></a>

### *adobeState.getV2(key) ⇒ <code>Promise.&lt;(AdobeStateGetV2ReturnValue\|undefined)&gt;</code>*
Retrieves a string or hash using the V2 API.
Returns undefined if the key does not exist. Requires a V2-capable service.

**Kind**: instance method of [<code>AdobeState</code>](#AdobeState)  
**Returns**: <code>Promise.&lt;(AdobeStateGetV2ReturnValue\|undefined)&gt;</code> - typed value and expiration  

| Param | Type | Description |
| --- | --- | --- |
| key | <code>string</code> | state key identifier |

<a name="AdobeState+putV2"></a>

### *adobeState.putV2(key, input) ⇒ <code>Promise.&lt;(string\|null)&gt;</code>*
Replaces an entire string or hash using the V2 API.
Strings must be nonempty valid Unicode. Hashes contain 1-100 string fields;
field names are 1-256 UTF-8 bytes. The value (including hash field names)
and each comparison are limited to 1 MiB of UTF-8 text.
TTL defaults to 24 hours when omitted or zero; maximum is MAX_TTL.
ifMatches supports whole-value equality or selected hash-field equality,
but a successful write always replaces the entire value, never merges it.
Requires a V2-capable service; existing keys cannot change type.

**Kind**: instance method of [<code>AdobeState</code>](#AdobeState)  
**Returns**: <code>Promise.&lt;(string\|null)&gt;</code> - key on success, or null when the write condition is not met  

| Param | Type | Description |
| --- | --- | --- |
| key | <code>string</code> | state key identifier |
| input | [<code>AdobeStatePutV2Input</code>](#AdobeStatePutV2Input) | typed value and optional TTL/write condition |

<a name="AdobeState+delete"></a>

### *adobeState.delete(key) ⇒ <code>Promise.&lt;(string\|null)&gt;</code>*
Deletes a state key-value pair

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

<a name="AdobeStateV2StringMatch"></a>

## AdobeStateV2StringMatch : <code>object</code>
Atomic comparison against a complete string.

**Kind**: global typedef  
**Properties**

| Name | Type | Description |
| --- | --- | --- |
| kind | <code>&#x27;valueEquals&#x27;</code> | comparison kind |
| expectedValue | <code>string</code> | complete expected string |

<a name="AdobeStateV2HashMatch"></a>

## AdobeStateV2HashMatch : <code>object</code>
Atomic comparison against a complete hash.

**Kind**: global typedef  
**Properties**

| Name | Type | Description |
| --- | --- | --- |
| kind | <code>&#x27;valueEquals&#x27;</code> | comparison kind |
| expectedValue | <code>Record.&lt;string, string&gt;</code> | complete expected hash |

<a name="AdobeStateV2FieldsMatch"></a>

## AdobeStateV2FieldsMatch : <code>object</code>
Atomic comparison against selected hash fields.

**Kind**: global typedef  
**Properties**

| Name | Type | Description |
| --- | --- | --- |
| kind | <code>&#x27;fieldsEqual&#x27;</code> | comparison kind |
| expectedFields | <code>Record.&lt;string, string&gt;</code> | expected hash field values |

<a name="AdobeStateV2HashCondition"></a>

## AdobeStateV2HashCondition : [<code>AdobeStateV2HashMatch</code>](#AdobeStateV2HashMatch) \| [<code>AdobeStateV2FieldsMatch</code>](#AdobeStateV2FieldsMatch)
Hash comparison condition.

**Kind**: global typedef  
<a name="AdobeStatePutV2StringInput"></a>

## AdobeStatePutV2StringInput : <code>object</code>
V2 string replacement and optional write condition.

**Kind**: global typedef  
**Properties**

| Name | Type | Description |
| --- | --- | --- |
| type | <code>&#x27;string&#x27;</code> | stored value type |
| value | <code>string</code> | nonempty Unicode text |
| [ttl] | <code>number</code> | TTL in seconds; omitted or zero defaults to 24 hours |
| [ifExists] | <code>boolean</code> | write only if the key exists |
| [ifNotExists] | <code>boolean</code> | write only if the key does not exist |
| [ifMatches] | [<code>AdobeStateV2StringMatch</code>](#AdobeStateV2StringMatch) | compare the complete string |

<a name="AdobeStatePutV2HashInput"></a>

## AdobeStatePutV2HashInput : <code>object</code>
V2 hash replacement and optional write condition.

**Kind**: global typedef  
**Properties**

| Name | Type | Description |
| --- | --- | --- |
| type | <code>&#x27;hash&#x27;</code> | stored value type |
| value | <code>Record.&lt;string, string&gt;</code> | flat hash of string fields and values |
| [ttl] | <code>number</code> | TTL in seconds; omitted or zero defaults to 24 hours |
| [ifExists] | <code>boolean</code> | write only if the key exists |
| [ifNotExists] | <code>boolean</code> | write only if the key does not exist |
| [ifMatches] | [<code>AdobeStateV2HashCondition</code>](#AdobeStateV2HashCondition) | compare the complete hash or selected fields |

<a name="AdobeStatePutV2Input"></a>

## AdobeStatePutV2Input : [<code>AdobeStatePutV2StringInput</code>](#AdobeStatePutV2StringInput) \| [<code>AdobeStatePutV2HashInput</code>](#AdobeStatePutV2HashInput)
V2 replacement value and write options. Only one of ifExists, ifNotExists,
or ifMatches may be supplied, even when a boolean option is false.

**Kind**: global typedef  
<a name="AdobeStateGetV2StringReturnValue"></a>

## AdobeStateGetV2StringReturnValue : <code>object</code>
V2 string read result.

**Kind**: global typedef  
**Properties**

| Name | Type | Description |
| --- | --- | --- |
| type | <code>&#x27;string&#x27;</code> | stored value type |
| value | <code>string</code> | stored string |
| expiration | <code>string</code> | ISO-8601 expiration time |

<a name="AdobeStateGetV2HashReturnValue"></a>

## AdobeStateGetV2HashReturnValue : <code>object</code>
V2 hash read result.

**Kind**: global typedef  
**Properties**

| Name | Type | Description |
| --- | --- | --- |
| type | <code>&#x27;hash&#x27;</code> | stored value type |
| value | <code>Record.&lt;string, string&gt;</code> | stored hash fields and values |
| expiration | <code>string</code> | ISO-8601 expiration time |

<a name="AdobeStateGetV2ReturnValue"></a>

## AdobeStateGetV2ReturnValue : [<code>AdobeStateGetV2StringReturnValue</code>](#AdobeStateGetV2StringReturnValue) \| [<code>AdobeStateGetV2HashReturnValue</code>](#AdobeStateGetV2HashReturnValue)
V2 read result including an ISO-8601 expiration time.

**Kind**: global typedef  
<a name="OpenWhiskCredentials"></a>

## OpenWhiskCredentials : <code>object</code>
An object holding the OpenWhisk credentials

**Kind**: global typedef  
**Properties**

| Name | Type | Description |
| --- | --- | --- |
| namespace | <code>string</code> | user namespace |
| auth | <code>string</code> | auth key |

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
| ERROR_TYPE_MISMATCH | [<code>AdobeStateLibError</code>](#AdobeStateLibError) | this error is thrown when a V2 operation encounters an incompatible stored value type. |
| ERROR_QUOTA_EXCEEDED | [<code>AdobeStateLibError</code>](#AdobeStateLibError) | this error is thrown when a V2 write exceeds the storage byte or key quota. |

