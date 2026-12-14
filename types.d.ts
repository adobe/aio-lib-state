/**
 * AdobeStateCredentials
 * @property namespace - the state store namespace
 * @property apikey - the state store api key
 * @property region - the region for the Adobe State Store. defaults to 'amer'
 */
export type AdobeStateCredentials = {
    namespace: string;
    apikey: string;
    region: 'amer' | 'apac' | 'emea' | 'aus';
};

/**
 * AdobeState put options
 * @property ttl - Time-To-Live for key-value pair in seconds. When not
 *   defined or set to 0, defaults to 24 hours (86400s). Max TTL is one year
 *   (31536000s), `require('@adobe/aio-lib-state').MAX_TTL`. A TTL of 0 defaults
 *   to 24 hours.
 * @property [ifNotExists] - Only write the key if it does not already
 *   exist. Mutually exclusive with ifExists. If the key already exists, put()
 *   resolves to `null` and does not overwrite the existing value.
 * @property [ifExists] - Only write the key if it already exists.
 *   Mutually exclusive with ifNotExists. If the key does not exist, put() resolves
 *   to `null` and nothing is written.
 */
export type AdobeStatePutOptions = {
    ttl: number;
    ifNotExists?: boolean;
    ifExists?: boolean;
};

/**
 * AdobeState get return object
 * @property expiration - the ISO-8601 date string of the expiration time for the key-value pair
 * @property value - the value set by put
 */
export type AdobeStateGetReturnValue = {
    expiration: string;
    value: string;
};

/**
 * Atomic comparison against a complete string.
 * @property kind - comparison kind
 * @property expectedValue - complete expected string
 */
export type AdobeStateV2StringMatch = {
    kind: 'valueEquals';
    expectedValue: string;
};

/**
 * Atomic comparison against a complete hash.
 * @property kind - comparison kind
 * @property expectedValue - complete expected hash
 */
export type AdobeStateV2HashMatch = {
    kind: 'valueEquals';
    expectedValue: Record<string, string>;
};

/**
 * Atomic comparison against selected hash fields.
 * @property kind - comparison kind
 * @property expectedFields - expected hash field values
 */
export type AdobeStateV2FieldsMatch = {
    kind: 'fieldsEqual';
    expectedFields: Record<string, string>;
};

/**
 * Hash comparison condition.
 */
export type AdobeStateV2HashCondition = AdobeStateV2HashMatch | AdobeStateV2FieldsMatch;

/**
 * V2 string replacement and optional write condition.
 * @property type - stored value type
 * @property value - nonempty Unicode text
 * @property [ttl] - TTL in seconds; omitted or zero defaults to 24 hours
 * @property [ifExists] - write only if the key exists
 * @property [ifNotExists] - write only if the key does not exist
 * @property [ifMatches] - compare the complete string
 */
export type AdobeStatePutV2StringInput = {
    type: 'string';
    value: string;
    ttl?: number;
    ifExists?: boolean;
    ifNotExists?: boolean;
    ifMatches?: AdobeStateV2StringMatch;
};

/**
 * V2 hash replacement and optional write condition.
 * @property type - stored value type
 * @property value - flat hash of string fields and values
 * @property [ttl] - TTL in seconds; omitted or zero defaults to 24 hours
 * @property [ifExists] - write only if the key exists
 * @property [ifNotExists] - write only if the key does not exist
 * @property [ifMatches] - compare the complete hash or selected fields
 */
export type AdobeStatePutV2HashInput = {
    type: 'hash';
    value: Record<string, string>;
    ttl?: number;
    ifExists?: boolean;
    ifNotExists?: boolean;
    ifMatches?: AdobeStateV2HashCondition;
};

/**
 * V2 replacement value and write options. Only one of ifExists, ifNotExists,
 * or ifMatches may be supplied, even when a boolean option is false.
 */
export type AdobeStatePutV2Input = AdobeStatePutV2StringInput | AdobeStatePutV2HashInput;

/**
 * V2 string read result.
 * @property type - stored value type
 * @property value - stored string
 * @property expiration - ISO-8601 expiration time
 */
export type AdobeStateGetV2StringReturnValue = {
    type: 'string';
    value: string;
    expiration: string;
};

/**
 * V2 hash read result.
 * @property type - stored value type
 * @property value - stored hash fields and values
 * @property expiration - ISO-8601 expiration time
 */
export type AdobeStateGetV2HashReturnValue = {
    type: 'hash';
    value: Record<string, string>;
    expiration: string;
};

/**
 * V2 read result including an ISO-8601 expiration time.
 */
export type AdobeStateGetV2ReturnValue = AdobeStateGetV2StringReturnValue | AdobeStateGetV2HashReturnValue;

/**
 * Cloud State Management
 */
export class AdobeState {
    /**
     * Gets the regional endpoint for an endpoint.
     * @param endpoint - the endpoint to test
     * @param region - the region to set
     * @returns the endpoint, with the correct region
     */
    getRegionalEndpoint(endpoint: string, region: string): string;
    /**
     * Retrieves the state value for given key.
     * If the key doesn't exist returns undefined.
     * @param key - state key identifier
     * @returns get response holding value and additional info
     */
    get(key: string): Promise<AdobeStateGetReturnValue>;
    /**
     * Creates or updates a state key-value pair
     * @param key - state key identifier
     * @param value - state value
     * @param [options] - put options
     * @returns key, or `null` if a specified ifNotExists/ifExists
     *   condition was not met and the value was not written.
     */
    put(key: string, value: string, options?: AdobeStatePutOptions): Promise<string | null>;
    /**
     * Retrieves a string or hash using the V2 API.
     * Returns undefined if the key does not exist. Requires a V2-capable service.
     * @param key - state key identifier
     * @returns typed value and expiration
     */
    getV2(key: string): Promise<AdobeStateGetV2ReturnValue | undefined>;
    /**
     * Replaces an entire string or hash using the V2 API.
     * Strings must be nonempty valid Unicode. Hashes contain 1-100 string fields;
     * field names are 1-256 UTF-8 bytes. The value (including hash field names)
     * and each comparison are limited to 1 MiB of UTF-8 text.
     * TTL defaults to 24 hours when omitted or zero; maximum is MAX_TTL.
     * ifMatches supports whole-value equality or selected hash-field equality,
     * but a successful write always replaces the entire value, never merges it.
     * Requires a V2-capable service; existing keys cannot change type.
     * @param key - state key identifier
     * @param input - typed value and optional TTL/write condition
     * @returns key on success, or null when the write condition is not met
     */
    putV2(key: string, input: AdobeStatePutV2Input): Promise<string | null>;
    /**
     * Deletes a state key-value pair
     * @param key - state key identifier
     * @returns key of deleted state or `null` if state does not exist
     */
    delete(key: string): Promise<string | null>;
    /**
     * Deletes multiple key-values. The match option is required as a safeguard.
     * CAUTION: use `{ match: '*' }` to delete all key-values.
     * @example
     * await state.deleteAll({ match: 'abc*' })
     * @param options - deleteAll options.
     * @param options.match - REQUIRED, a glob pattern to specify which keys to delete.
     * @returns returns an object with the number of deleted keys.
     */
    deleteAll(options: {
        match: string;
    }): Promise<{ keys: number; }>;
    /**
     * There exists key-values in the region.
     * @returns true if exists, false if not
     */
    any(): Promise<boolean>;
    /**
     * Get stats.
     * @returns State container stats.
     */
    stats(): Promise<{ bytesKeys: number; bytesValues: number; keys: number; }>;
    /**
     * List keys, returns an iterator. Every call scans 1000 keys.
     * @example
     * for await (const { keys } of state.list({ match: 'abc*' })) {
     *    console.log(keys)
     *  }
     * @param options - list options
     * @param options.match - a glob pattern that supports '*' to filter
     *   keys.
     * @returns an async generator which yields a
     *   { keys } object at every iteration.
     */
    list(options: {
        match: string;
    }): AsyncGenerator<{ keys: string[]; }>;
}

/**
 * @property message - The message for the Error
 * @property code - The code for the Error
 * @property sdk - The SDK associated with the Error
 * @property sdkDetails - The SDK details associated with the Error
 */
export type AdobeStateLibError = {
    message: string;
    code: string;
    sdk: string;
    sdkDetails: any;
};

/**
 * Adobe State lib custom errors.
 * `e.sdkDetails` provides additional context for each error (e.g. function parameter)
 * @property ERROR_BAD_ARGUMENT - this error is thrown when an argument is missing, has invalid type, or includes invalid characters.
 * @property ERROR_BAD_REQUEST - this error is thrown when an argument has an illegal value.
 * @property ERROR_PAYLOAD_TOO_LARGE - this error is thrown when the state key, state value or underlying request payload size
 * exceeds the specified limitations.
 * @property ERROR_BAD_CREDENTIALS - this error is thrown when the supplied init credentials are invalid.
 * @property ERROR_UNAUTHORIZED - this error is thrown when the credentials are unauthorized to access the resource
 * @property ERROR_INTERNAL - this error is thrown when an unknown error is thrown by the underlying
 * DB provider or TVM server for credential exchange. More details can be found in `e.sdkDetails._internal`.
 * @property ERROR_REQUEST_RATE_TOO_HIGH - this error is thrown when the request rate for accessing state is too high.
 * @property ERROR_TYPE_MISMATCH - this error is thrown when a V2 operation encounters an incompatible stored value type.
 * @property ERROR_QUOTA_EXCEEDED - this error is thrown when a V2 write exceeds the storage byte or key quota.
 */
export type AdobeStateLibErrors = {
    ERROR_BAD_ARGUMENT: AdobeStateLibError;
    ERROR_BAD_REQUEST: AdobeStateLibError;
    ERROR_PAYLOAD_TOO_LARGE: AdobeStateLibError;
    ERROR_BAD_CREDENTIALS: AdobeStateLibError;
    ERROR_UNAUTHORIZED: AdobeStateLibError;
    ERROR_INTERNAL: AdobeStateLibError;
    ERROR_REQUEST_RATE_TOO_HIGH: AdobeStateLibError;
    ERROR_TYPE_MISMATCH: AdobeStateLibError;
    ERROR_QUOTA_EXCEEDED: AdobeStateLibError;
};

/**
 * An object holding the OpenWhisk credentials
 * @property namespace - user namespace
 * @property auth - auth key
 */
export type OpenWhiskCredentials = {
    namespace: string;
    auth: string;
};

/**
 * Initializes and returns the key-value-store SDK.
 *
 * To use the SDK you must either provide your
 * [OpenWhisk credentials]{@link OpenWhiskCredentials} in
 * `config.ow` or your own
 *
 * OpenWhisk credentials can also be read from environment variables `__OW_NAMESPACE` and `__OW_API_KEY`.
 * @param [config] - used to init the sdk
 * @param [config.ow] - {@link OpenWhiskCredentials}. Set those if you want
 * to use ootb credentials to access the state management service. OpenWhisk
 * namespace and auth can also be passed through environment variables:
 * `__OW_NAMESPACE` and `__OW_API_KEY`
 * @param [config.region] - optional region to use, accepted values: `amer` (default), `emea`, `apac`, `aus`
 * @param [config.logLevel] - optional log level for the HttpExponentialBackoff instance
 * @param [config.logRetryAfterSeconds] - Defaults to 10. if the request has to retry because of a 429, it will log the retry attempt as a warning if the Retry-After value is greater than this number. Set to 0 to disable.
 * @returns An AdobeState instance
 */
export function init(config?: {
    ow?: OpenWhiskCredentials;
    region?: string;
    logLevel?: string;
    logRetryAfterSeconds?: number;
}): Promise<AdobeState>;

