import {
  buildContractDisplayRows,
  getContainerKeys,
  isContractRowVisible,
} from '@/lib/contract/contractTree'
import type { JsonContractField } from '@shared/document'
import type { SchemaValidationDiagnostic } from '@shared/json-schema'
import type { ContractDisplayRow } from '@/lib/contract/contractTree'

export type ContractInspectorRow = ContractDisplayRow & {
  visible: boolean
  childCount: number
  diagnostics: Array<SchemaValidationDiagnostic>
}

export type ContractInspectorState = {
  rows: Array<ContractInspectorRow>
  containerKeys: ReadonlySet<string>
}

export function buildContractInspectorState(
  fields: Array<JsonContractField>,
  options: {
    expandedKeys: ReadonlySet<string>
    schemaDiagnostics?: Array<SchemaValidationDiagnostic>
  },
): ContractInspectorState {
  const schemaDiagnostics = options.schemaDiagnostics ?? []
  const containerKeys = new Set(getContainerKeys(fields))
  const displayRows = buildContractDisplayRows(fields)
  const childCounts = new Map<string, number>()
  for (const { parentKey } of displayRows) {
    if (parentKey)
      childCounts.set(parentKey, (childCounts.get(parentKey) ?? 0) + 1)
  }
  const rows = displayRows.map((row) => ({
    ...row,
    visible: isContractRowVisible(
      row.field,
      options.expandedKeys,
      containerKeys,
    ),
    childCount: row.isContainer ? (childCounts.get(row.key) ?? 0) : 0,
    diagnostics: schemaDiagnostics.filter(
      (diagnostic) => diagnostic.fieldPointer === row.field.schemaPointer,
    ),
  }))

  return { rows, containerKeys }
}
