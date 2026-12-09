import { unescapeJsonPointerSegment } from '@shared/json-schema'
import type { JsonContractField } from '@shared/document'

export type ContractDisplayRow = {
  field: JsonContractField
  depth: number
  label: string
  isContainer: boolean
  /** Identity of this row; stable across keys that contain dots. */
  key: string
  /** Identity of the nearest ancestor row, if any. */
  parentKey?: string
}

type LineageEntry = { key: string; label: string }

/**
 * Hierarchy comes from the JSON Pointer, which escapes keys, so a property
 * named `a.b` is never confused with `a` containing `b`. Array item markers
 * (`*`) belong to the property they follow, matching the `items[]` display.
 * Fields without a pointer (legacy flattened contracts) fall back to their
 * dot-separated display path.
 */
function getFieldLineage(field: JsonContractField): Array<LineageEntry> {
  if (field.schemaPointer === undefined) return getPathLineage(field.path)

  const lineage: Array<LineageEntry> = []
  let key = ''
  for (const segment of field.schemaPointer.split('/').slice(1)) {
    key += `/${segment}`
    if (segment === '*' && lineage.length > 0) {
      lineage[lineage.length - 1] = {
        key,
        label: `${lineage[lineage.length - 1].label}[]`,
      }
    } else {
      lineage.push({ key, label: unescapeJsonPointerSegment(segment) })
    }
  }
  return lineage
}

function getPathLineage(path: string): Array<LineageEntry> {
  const lineage: Array<LineageEntry> = []
  let key = ''
  for (const segment of path.split('.').filter(Boolean)) {
    key = key ? `${key}.${segment}` : segment
    lineage.push({ key, label: segment })
  }
  return lineage
}

function getFieldKey(field: JsonContractField): string {
  return field.schemaPointer ?? field.path
}

function isContainerField(field: JsonContractField) {
  return field.type === 'object' || field.type === 'array'
}

export function formatFieldPathDisplay(
  path: string,
  label: string,
): string | null {
  if (path === label) return null
  return `$.${path}`
}

export function getContainerKeys(
  fields: Array<JsonContractField>,
): Array<string> {
  return fields.filter(isContainerField).map(getFieldKey)
}

export function isContractRowVisible(
  field: JsonContractField,
  expandedKeys: ReadonlySet<string>,
  containerKeys: ReadonlySet<string> = new Set(),
): boolean {
  return getFieldLineage(field)
    .slice(0, -1)
    .every(({ key }) => !containerKeys.has(key) || expandedKeys.has(key))
}

function compareLineages(
  left: Array<LineageEntry>,
  right: Array<LineageEntry>,
): number {
  const shared = Math.min(left.length, right.length)
  for (let index = 0; index < shared; index += 1) {
    const order = left[index].label.localeCompare(right[index].label)
    if (order !== 0) return order
  }
  return left.length - right.length
}

export function buildContractDisplayRows(
  fields: Array<JsonContractField>,
): Array<ContractDisplayRow> {
  return fields
    .map((field) => ({ field, lineage: getFieldLineage(field) }))
    .sort((left, right) => compareLineages(left.lineage, right.lineage))
    .map(({ field, lineage }) => ({
      field,
      depth: Math.max(lineage.length - 1, 0),
      label: lineage.at(-1)?.label ?? field.path,
      isContainer: isContainerField(field),
      key: getFieldKey(field),
      parentKey: lineage.at(-2)?.key,
    }))
}
