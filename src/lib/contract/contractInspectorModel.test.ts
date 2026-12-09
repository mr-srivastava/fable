import { describe, expect, it } from 'vitest'
import { projectJsonSchemaToContract } from '@shared/json-schema'
import { buildContractInspectorState } from './contractInspectorModel'
import type { JsonContractField } from '@shared/document'

const fields: Array<JsonContractField> = [
  {
    path: 'data',
    type: 'object',
    required: true,
    nullable: false,
    schemaPointer: '/data',
  },
  {
    path: 'data.id',
    type: 'string',
    required: true,
    nullable: false,
    schemaPointer: '/data/id',
  },
  {
    path: 'data.name',
    type: 'string',
    required: true,
    nullable: false,
    schemaPointer: '/data/name',
  },
  {
    path: 'status',
    type: 'string',
    required: true,
    nullable: false,
    schemaPointer: '/status',
  },
]

describe('buildContractInspectorState', () => {
  it('marks nested rows invisible when their container is collapsed', () => {
    const state = buildContractInspectorState(fields, {
      expandedKeys: new Set(['/status']),
    })

    expect(
      state.rows.map((row) => ({
        path: row.field.path,
        visible: row.visible,
        childCount: row.childCount,
        depth: row.depth,
        label: row.label,
      })),
    ).toEqual([
      {
        path: 'data',
        visible: true,
        childCount: 2,
        depth: 0,
        label: 'data',
      },
      {
        path: 'data.id',
        visible: false,
        childCount: 0,
        depth: 1,
        label: 'id',
      },
      {
        path: 'data.name',
        visible: false,
        childCount: 0,
        depth: 1,
        label: 'name',
      },
      {
        path: 'status',
        visible: true,
        childCount: 0,
        depth: 0,
        label: 'status',
      },
    ])
  })

  it('attaches diagnostics to matching schema pointers', () => {
    const state = buildContractInspectorState(fields, {
      expandedKeys: new Set(['/data']),
      schemaDiagnostics: [
        {
          variantId: 'one',
          instancePointer: '/data/id',
          fieldPointer: '/data/id',
          rulePointer: '#/properties/data/properties/id/type',
          message: 'Expected string.',
          code: 'typeMismatch',
          expected: 'string',
        },
      ],
    })

    expect(
      state.rows.find((row) => row.field.path === 'data.id')?.diagnostics,
    ).toEqual([
      expect.objectContaining({
        fieldPointer: '/data/id',
      }),
    ])
    expect(
      state.rows.find((row) => row.field.path === 'status')?.diagnostics,
    ).toEqual([])
  })

  it('nests rows by structure, not by dots in key names', () => {
    const dotted = projectJsonSchemaToContract({
      type: 'object',
      properties: {
        'a.b': { type: 'number' },
        a: { type: 'object', properties: { b: { type: 'number' } } },
      },
    })

    const state = buildContractInspectorState(dotted.fields, {
      expandedKeys: new Set(['/a']),
    })
    const rows = Object.fromEntries(
      state.rows.map((row) => [row.field.schemaPointer, row]),
    )

    expect(rows['/a.b']).toMatchObject({
      depth: 0,
      label: 'a.b',
      visible: true,
    })
    expect(rows['/a/b']).toMatchObject({ depth: 1, label: 'b', visible: true })
    expect(rows['/a'].childCount).toBe(1)

    const collapsed = buildContractInspectorState(dotted.fields, {
      expandedKeys: new Set(),
    })
    const collapsedRows = Object.fromEntries(
      collapsed.rows.map((row) => [row.field.schemaPointer, row]),
    )
    expect(collapsedRows['/a.b'].visible).toBe(true)
    expect(collapsedRows['/a/b'].visible).toBe(false)
  })

  it('keeps array item fields under their array property', () => {
    const arrays = projectJsonSchemaToContract({
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: { type: 'object', properties: { id: { type: 'string' } } },
        },
      },
    })

    const state = buildContractInspectorState(arrays.fields, {
      expandedKeys: new Set(['/items/*']),
    })

    expect(
      state.rows.map((row) => [row.label, row.depth, row.visible]),
    ).toEqual([
      ['items', 0, true],
      ['items[]', 0, true],
      ['id', 1, true],
    ])
  })
})
