# Adobe I/O Lib State E2E tests

## Requirements

**NOTE**: running the e2e tests will delete all keys in the provided namespaces, use with care!

- To run the test you'll need two OpenWhisk namespaces. Please set the credentials for those in the following env
  variables in an .env file:
  - `TEST_NAMESPACE_1, TEST_AUTH_1, TEST_NAMESPACE_2, TEST_AUTH_2`
  - Make sure to use namespaces that are prefixed with `development-*` for non-prod environments

Copy the `.env.example` to your own `.env` in this folder.

For local testing, add the environment variable:

```sh
AIO_STATE_ENDPOINT='http://127.0.0.1:8080'
```

Substitute the host with `host.docker.internal` if you are testing with the Dockerized version of the e2e tests.

## Canary Testing

You might have to connect to internal servers for your e2e testing.

```sh
AIO_STATE_ENDPOINT=https://my-server-here.com
```

## Local Run

`npm run e2e`

## Docker Run

```sh
# build the Docker image
# multi-arch build: see https://docs.docker.com/build/building/multi-platform/#building-multi-platform-images
docker buildx create --name mybuilder --bootstrap --use
docker buildx build -f e2e.Dockerfile --platform linux/arm/v7,linux/arm64/v8,linux/amd64 -t aio-lib-state-e2e --load .
# create and run a container based off the Docker image, pass in the environment file
docker run --env-file e2e/.env -t aio-lib-state-e2e
```

## Test overview

Here is a quick overview of what is tested in [e2e.js](./e2e.js):

- init using bad credentials, auth is valid but namespace is not
  - `expect to throw ERROR_BAD_CREDENTIALS`
- key-value test, value is a string, uses 1 namespace
  - init using valid
  - test getting a non existing key:
    - `get(k) => expect undefined`
  - test getting an existing key:
    - `put(k,v)`
    - `get(k) => expect objectContaining({ value: v})`
  - test getting a deleted key:
    - `delete(k)`
    - `get(k) => expect undefined`
- key-value test, value is a multi layer object, uses 1 namespace
  - same assertions as above but with an object as value
- time-to-live test, value is an object, uses 1 namespace
  - init using valid credentials
  - test default ttl is set (86000s):
    - `put(k,v) ttl=undefined`
    - `get(k) => expect objectContaining({ expiration: Date + 86000s })`
  - test infinite ttl is set:
    - `put(k,v) ttl=-1`
    - `get(k) => expect objectContaining({ expiration: null })`
  - test object deletion after ttl:
    - `put(k,v) ttl=2s`
    - `get(k) => expect !undefined`
    - `waitFor(3s)`
    - `get => expect undefined`
- isolation test, uses two namespaces
  - init for ns1
  - init for ns2
  - test that ns2 cannot get state in ns1:
    - `put(k,v1) in ns1`
    - `get(k) in ns2 => expect undefined`
  - test that ns2 cannot update state in ns1:
    - `put(k,v2) in ns2`
    - `get(k) in ns1 => expect objectContaining({ value: v1 })`
  - test that ns1 cannot delete state in ns2:
    - `delete(k) in ns1`
    - `get(k) in ns2 => expect objectContaining({ value: v2 })`
  - cleanup:
  - `delete(k) in ns2`
- payload too large test, uses 1 namespace
  - test value > 2MB:
    - `put(k, bigValue) => expect to throw ERROR_PAYLOAD_TOO_LARGE`

## v3 to v5 migration tests

The legacy v3 storage (Cosmos DB) only accepts connections from I/O Runtime, so the migration is tested with an
action: [runtime/migration-check.js](./runtime/migration-check.js). It seeds data with the real
`@adobe/aio-lib-state` v3 (the `aio-lib-state-v3` dev dependency), checks migration on read (`migrateFromV3: true`),
delete on both stores and the bulk `migrateFromV3()` (dry run, run, re-run), cleans up, and returns one result per check.

1. Create a project in the stage Developer Console, add I/O Runtime, and put its namespace and auth in `e2e/.env`
   (`TEST_NAMESPACE_1`, `TEST_AUTH_1`). Use a dedicated namespace: `migrateFromV3()` migrates the whole namespace.
2. Bundle and deploy the action (the OpenWhisk API is used directly, `aio rt action create` requires a workspace
   configured through the Developer Console):

```sh
set -a; . e2e/.env; set +a
B="https://adobeioruntime.net/api/v1/namespaces/$TEST_NAMESPACE_1"
rm -rf /tmp/mig-action && mkdir /tmp/mig-action
TGZ=$(npm pack --pack-destination /tmp/mig-action | tail -1)
cp e2e/runtime/migration-check.js /tmp/mig-action/index.js
cd /tmp/mig-action
echo "{\"main\":\"index.js\",\"dependencies\":{\"@adobe/aio-lib-state\":\"file:./$TGZ\",\"aio-lib-state-v3\":\"npm:@adobe/aio-lib-state@^3\"}}" > package.json
npm install --omit=dev && zip -qr ../mig-action.zip . && cd -
python3 -c "import base64,json; json.dump({'exec':{'kind':'nodejs:20','binary':True,'code':base64.b64encode(open('/tmp/mig-action.zip','rb').read()).decode()},'limits':{'timeout':300000,'memory':512}}, open('/tmp/mig-action.json','w'))"
curl -u "$TEST_AUTH_1" -X PUT -H 'Content-Type: application/json' --data-binary @/tmp/mig-action.json "$B/actions/state-migration-check?overwrite=true"
```

3. Invoke it (takes ~40s, `env` is `stage` or `prod`) and read the result:

```sh
ID=$(curl -s -u "$TEST_AUTH_1" -X POST -H 'Content-Type: application/json' -d '{"env":"stage"}' "$B/actions/state-migration-check" | jq -r .activationId)
sleep 60; curl -s -u "$TEST_AUTH_1" "$B/activations/$ID" | jq .response.result
```

4. Delete it: `curl -u "$TEST_AUTH_1" -X DELETE "$B/actions/state-migration-check"`
