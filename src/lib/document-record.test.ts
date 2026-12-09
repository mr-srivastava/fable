import { describe, expect, it } from 'vitest'
import { serializeJsonSchema } from '@shared/document'
import { applyDraftInference } from '@/lib/document-draft'
import {
  hydrateDocumentDraft,
  normalizeDocumentVariants,
} from '@/lib/document-record'
import type { JsonSchema } from '@shared/document'

const variant = {
  id: 'one',
  name: 'Success',
  data: '{"ok":true}',
  createdAt: 1,
}

describe('normalizeDocumentVariants', () => {
  it('preserves variants on current documents', () => {
    const variants = [variant]

    expect(normalizeDocumentVariants({ data: '{}', variants })).toBe(variants)
  })

  it('normalizes legacy data into one default variant', () => {
    expect(
      normalizeDocumentVariants({ data: '{"legacy":true}', _creationTime: 7 }),
    ).toEqual([
      {
        id: 'default',
        name: 'Variant',
        data: '{"legacy":true}',
        createdAt: 7,
      },
    ])
  })
})

describe('hydrateDocumentDraft', () => {
  it('builds a data-only record into a single default variant draft', () => {
    const draft = hydrateDocumentDraft({
      data: '{"id":"a"}',
      _creationTime: 5,
    })

    expect(draft.variants).toHaveLength(1)
    expect(draft.activeVariantId).toBe('default')
    expect(draft.jsonSchema).toBeUndefined()
  })

  it('restores the schema and authored overrides of a current record', () => {
    const jsonSchema: JsonSchema = {
      type: 'object',
      properties: { ok: { type: 'boolean' } },
      required: ['ok'],
    }
    const draft = hydrateDocumentDraft({
      data: '{"ok":true}',
      variants: [variant],
      jsonSchemaJson: serializeJsonSchema(jsonSchema),
      contractOverrides: [{ pointer: '/ok', description: 'Whether it worked' }],
    })

    expect(draft.jsonSchema).toBeDefined()
    expect(draft.contractOverrides).toEqual([
      { pointer: '/ok', description: 'Whether it worked' },
    ])
    expect(
      draft.contract?.fields.find((field) => field.path === 'ok')?.description,
    ).toBe('Whether it worked')
  })

  it('migrates legacy contract annotations to overrides on first inference', () => {
    const draft = hydrateDocumentDraft({
      data: '{"status":"ok"}',
      variants: [{ ...variant, data: '{"status":"ok"}' }],
      contract: {
        version: 1,
        fields: [
          {
            path: 'status',
            type: 'string',
            required: true,
            nullable: false,
            description: 'Outcome',
            enumValues: ['ok', 'error'],
          },
        ],
      },
    })
    expect(draft.jsonSchema).toBeUndefined()

    const inferred = applyDraftInference(draft, {
      type: 'object',
      properties: { status: { type: 'string' } },
      required: ['status'],
    })

    expect(inferred.contractOverrides).toEqual([
      {
        pointer: '/status',
        description: 'Outcome',
        enumValues: ['ok', 'error'],
      },
    ])
  })

  it('migrates legacy annotations on keys that contain dots', () => {
    const draft = hydrateDocumentDraft({
      data: '{"a.b":1}',
      variants: [{ ...variant, data: '{"a.b":1}' }],
      contract: {
        version: 1,
        fields: [
          {
            path: 'a.b',
            type: 'number',
            required: true,
            nullable: false,
            description: 'Dotted',
          },
        ],
      },
    })

    const inferred = applyDraftInference(draft, {
      type: 'object',
      properties: { 'a.b': { type: 'number' } },
      required: ['a.b'],
    })

    expect(inferred.contractOverrides).toEqual([
      { pointer: '/a.b', description: 'Dotted', enumValues: undefined },
    ])
  })
})
