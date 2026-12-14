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

const Ajv = require('ajv')
const { codes, logAndThrow } = require('./StateError')
const { MAX_TTL_SECONDS, REGEX_PATTERN_STORE_KEY } = require('./constants')

const MAX_VALUE_BYTES = 1024 * 1024
const MAX_FIELD_BYTES = 256
const hashSchema = {
  type: 'object',
  minProperties: 1,
  maxProperties: 100,
  propertyNames: { minLength: 1, maxLength: MAX_FIELD_BYTES },
  additionalProperties: { type: 'string' }
}
const stringSchema = { type: 'string', minLength: 1 }
const ajv = new Ajv({ ownProperties: true })
const validateKey = ajv.compile({
  type: 'string',
  pattern: REGEX_PATTERN_STORE_KEY
})
const validateInput = ajv.compile({
  type: 'object',
  required: ['type', 'value'],
  additionalProperties: false,
  properties: {
    type: { enum: ['string', 'hash'] },
    value: { anyOf: [stringSchema, hashSchema] },
    ttl: { type: 'integer', minimum: 0, maximum: MAX_TTL_SECONDS },
    ifExists: { type: 'boolean' },
    ifNotExists: { type: 'boolean' },
    ifMatches: {
      oneOf: [
        {
          type: 'object',
          required: ['kind', 'expectedValue'],
          additionalProperties: false,
          properties: {
            kind: { const: 'valueEquals' },
            expectedValue: { anyOf: [stringSchema, hashSchema] }
          }
        },
        {
          type: 'object',
          required: ['kind', 'expectedFields'],
          additionalProperties: false,
          properties: {
            kind: { const: 'fieldsEqual' },
            expectedFields: hashSchema
          }
        }
      ]
    }
  },
  allOf: [
    { not: { required: ['ifExists', 'ifNotExists'] } },
    { not: { required: ['ifExists', 'ifMatches'] } },
    { not: { required: ['ifNotExists', 'ifMatches'] } }
  ]
})

/** @private */
function badArgument (key) {
  logAndThrow(new codes.ERROR_BAD_ARGUMENT({
    messageValues: 'Invalid V2 key, type, value, options, or comparison.',
    sdkDetails: { key }
  }))
}

/** @private */
function validateV2Key (key) {
  if (!validateKey(key)) badArgument(key)
}

/** @private */
function validateValue (key, type, value) {
  if ((type === 'string') !== (typeof value === 'string')) badArgument(key)
  const entries = type === 'string' ? [['', value]] : Object.entries(value)
  let bytes = 0
  for (const [field, content] of entries) {
    if (!field.isWellFormed() || !content.isWellFormed() || Buffer.byteLength(field) > MAX_FIELD_BYTES) {
      badArgument(key)
    }
    bytes += Buffer.byteLength(field) + Buffer.byteLength(content)
  }
  if (bytes > MAX_VALUE_BYTES) {
    logAndThrow(new codes.ERROR_PAYLOAD_TOO_LARGE({ sdkDetails: { key } }))
  }
}

/** @private */
function validateV2Put (key, input) {
  validateV2Key(key)
  if (!validateInput(input)) badArgument(key)
  validateValue(key, input.type, input.value)
  if (input.ifMatches !== undefined) {
    const { kind, expectedValue, expectedFields } = input.ifMatches
    if (kind === 'fieldsEqual' && input.type !== 'hash') badArgument(key)
    validateValue(key, input.type, kind === 'fieldsEqual' ? expectedFields : expectedValue)
  }
}

module.exports = { validateV2Key, validateV2Put }
