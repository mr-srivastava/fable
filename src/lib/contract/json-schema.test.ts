import { describe, expect, it } from 'vitest'
import {
  applyContractOverrides,
  escapeJsonPointerSegment,
  getSchemaFieldPointer,
  normalizeJsonSchema,
  projectJsonSchemaToContract,
  validateVariantsAgainstSchema,
} from '@shared/json-schema'
import type { JsonDocumentVariant, JsonSchema } from '@shared/document'

const schema: JsonSchema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  $ref: '#/definitions/Specimen',
  definitions: {
    Specimen: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        'a/b~c': { type: ['string', 'null'] },
      },
      required: ['id'],
    },
  },
}

function example(id: string, value: unknown): JsonDocumentVariant {
  return { id, name: id, data: JSON.stringify(value), createdAt: 1 }
}

describe('JSON Schema adapter', () => {
  it('projects local references and escaped field pointers', () => {
    const contract = projectJsonSchemaToContract(schema)
    expect(contract.fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'id',
          schemaPointer: '/id',
          required: true,
        }),
        expect.objectContaining({
          path: 'a/b~c',
          schemaPointer: '/a~1b~0c',
          nullable: true,
        }),
      ]),
    )
    expect(escapeJsonPointerSegment('a/b~c')).toBe('a~1b~0c')
  })

  it('applies authored constraints and drops missing targets', () => {
    const result = applyContractOverrides(schema, [
      {
        pointer: '/id',
        required: false,
        enumValues: ['known'],
        description: 'ID',
      },
      { pointer: '/missing', nullable: true },
    ])
    expect(result.overrides).toHaveLength(1)
    expect(
      projectJsonSchemaToContract(result.jsonSchema).fields[1],
    ).toMatchObject({
      path: 'id',
      required: false,
      enumValues: ['known'],
      description: 'ID',
    })
  })

  it('reports stable per-example Ajv diagnostics', () => {
    const diagnostics = validateVariantsAgainstSchema(
      [example('bad', { id: 1 })],
      schema,
    )
    expect(diagnostics[0]).toMatchObject({
      variantId: 'bad',
      instancePointer: '/id',
      code: 'typeMismatch',
      expected: 'string',
      message: 'Expected string.',
    })
  })

  it('preserves allowed values for editor quick fixes', () => {
    const diagnostics = validateVariantsAgainstSchema(
      [example('bad', { id: 'unknown' })],
      {
        type: 'object',
        properties: { id: { enum: ['known'] } },
      },
    )

    expect(diagnostics[0]).toMatchObject({
      code: 'enumMismatch',
      allowedValues: ['known'],
      message: 'Use one of the allowed values.',
    })
  })

  it('normalizes required and unexpected-property diagnostics', () => {
    const diagnostics = validateVariantsAgainstSchema(
      [example('bad', { extra: true })],
      {
        type: 'object',
        properties: { id: { type: 'string' } },
        required: ['id'],
        additionalProperties: false,
      },
    )

    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'missingProperty',
          fieldPointer: '/id',
          missingProperty: 'id',
          message: 'Missing required property "id".',
        }),
        expect.objectContaining({
          code: 'unexpectedProperty',
          instancePointer: '/extra',
          unexpectedProperty: 'extra',
          message: 'Property "extra" is not allowed.',
        }),
      ]),
    )
  })

  it('rejects remote references and malformed schemas', () => {
    expect(() =>
      normalizeJsonSchema({ $ref: 'https://example.com/schema' }),
    ).toThrow('Unsupported remote JSON Schema reference')
    expect(() => normalizeJsonSchema({ type: 'not-a-type' })).toThrow()
  })

  it('resolves display paths to pointers without guessing', () => {
    const dotted: JsonSchema = {
      type: 'object',
      properties: { 'a.b': { type: 'number' }, c: { type: 'string' } },
    }
    const ambiguous: JsonSchema = {
      type: 'object',
      properties: {
        'a.b': { type: 'number' },
        a: { type: 'object', properties: { b: { type: 'number' } } },
      },
    }

    expect(getSchemaFieldPointer(dotted, 'a.b')).toBe('/a.b')
    expect(getSchemaFieldPointer(dotted, 'c')).toBe('/c')
    expect(getSchemaFieldPointer(dotted, 'missing')).toBeUndefined()
    expect(getSchemaFieldPointer(ambiguous, 'a.b')).toBeUndefined()
    expect(getSchemaFieldPointer(ambiguous, 'a')).toBe('/a')
  })
})
