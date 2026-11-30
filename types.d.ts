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
     *
     * When initialized with `migrateFromV3: true`, a key that doesn't exist is looked up in the legacy v3 store
     * (Cosmos DB). If found there, it is moved to this store and returned.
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
     * Deletes a state key-value pair
     *
     * When initialized with `migrateFromV3: true`, the key is also deleted from the legacy v3 store (Cosmos DB).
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
    /**
     * Moves all keys of this namespace from the legacy v3 store (Cosmos DB, aio-lib-state v3 and below) to this store.
     *
     * - Values that are not strings are JSON serialized, as this store only supports string values.
     * - The remaining time-to-live is kept. Keys that never expired in v3 now expire after the max TTL (365 days).
     * - Keys that are not valid in this store, empty values and values larger than 1MB are reported and left in v3.
     * - Existing keys in this store are never overwritten: they are newer than their v3 copy, which gets deleted.
     *
     * Running it again is safe and continues where a previous run stopped. For namespaces too large for one action run,
     * set `maxDurationMs`: the run stops in time with `report.done === false`, then call it again with
     * `report.continuationToken` until `done` is true.
     * Does not require `migrateFromV3: true` in `init`. Must run in an I/O Runtime action: the legacy store only accepts
     * connections from I/O Runtime.
     * @example
     * const report = await state.migrateFromV3({ onProgress: r => console.log(r.scanned) })
     * @param [options] - options
     * @param [options.dryRun] - defaults to false. If true, only reports what would be migrated, nothing is
     *   written or deleted.
     * @param [options.concurrency] - defaults to 10. Max number of keys migrated in parallel, 1 to 50.
     * @param [options.pageSize] - defaults to 100. Number of v3 keys read at once, 1 to 1000.
     * @param [options.onProgress] - called with the report after each page of v3 keys
     * @param [options.maxDurationMs] - stop after the page of v3 keys during which this time (in ms) is reached.
     *   Without it, the run continues until all keys are processed.
     * @param [options.continuationToken] - the `continuationToken` of a previous report, to continue that run
     * @returns the migration report. If the migration stops on an error (e.g.
     *   invalid credentials or storage limit reached), the error is thrown with the report so far in
     *   `e.migrationReport`.
     */
    migrateFromV3(options?: {
        dryRun?: boolean;
        concurrency?: number;
        pageSize?: number;
        onProgress?: (...params: any[]) => any;
        maxDurationMs?: number;
        continuationToken?: string;
    }): Promise<AdobeStateMigrationReport>;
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
 * @property ERROR_LEGACY_STORE - this error is thrown when the legacy v3 store (Cosmos DB) or its
 * credential service fails during a v3 to v5 migration. More details can be found in `e.sdkDetails._internal`.
 */
export type AdobeStateLibErrors = {
    ERROR_BAD_ARGUMENT: AdobeStateLibError;
    ERROR_BAD_REQUEST: AdobeStateLibError;
    ERROR_PAYLOAD_TOO_LARGE: AdobeStateLibError;
    ERROR_BAD_CREDENTIALS: AdobeStateLibError;
    ERROR_UNAUTHORIZED: AdobeStateLibError;
    ERROR_INTERNAL: AdobeStateLibError;
    ERROR_REQUEST_RATE_TOO_HIGH: AdobeStateLibError;
    ERROR_LEGACY_STORE: AdobeStateLibError;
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
 * @param [config.migrateFromV3] - Defaults to false, or to true if the `AIO_STATE_MIGRATE_FROM_V3` environment
 * variable is set to `true`. When enabled, `get` moves keys that are only found in the legacy v3 store (Cosmos DB) to
 * this store, and `delete` also deletes keys in the legacy v3 store.
 * @returns An AdobeState instance
 */
export function init(config?: {
    ow?: OpenWhiskCredentials;
    region?: string;
    logLevel?: string;
    logRetryAfterSeconds?: number;
    migrateFromV3?: boolean;
}): Promise<AdobeState>;

/**
 * Report of a bulk v3 to v5 migration.
 * @property dryRun - true if nothing was written or deleted
 * @property scanned - number of v3 keys processed
 * @property migrated - keys moved to v5 (in a dry run: keys that would be moved)
 * @property skippedNewerInV5 - keys that already existed in v5, the v3 copy was deleted
 * @property expired - expired v3 keys, deleted
 * @property infiniteTtlCapped - migrated keys that never expired in v3 and now expire after the max ttl
 * @property invalidKeys - keys not valid in v5, left in v3
 * @property invalidValues - empty values, left in v3
 * @property tooLarge - values larger than 1MB, left in v3
 * @property failed - keys that failed, left in v3, safe to retry
 * @property done - true if all v3 keys were processed, false if the run stopped because of `maxDurationMs`
 * @property [continuationToken] - set when `done` is false: pass it to the next run to continue from there
 */
export type AdobeStateMigrationReport = {
    dryRun: boolean;
    scanned: number;
    migrated: number;
    skippedNewerInV5: number;
    expired: number;
    infiniteTtlCapped: number;
    invalidKeys: { key: string; reason: string; }[];
    invalidValues: { key: string; reason: string; }[];
    tooLarge: { key: string; bytes: number; }[];
    failed: { key: string; code: string; message: string; }[];
    done: boolean;
    continuationToken?: string;
};

