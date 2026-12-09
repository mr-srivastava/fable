import { analyzeContractCompatibility } from './analyzeContractCompatibility'
import type {
  JsonContract,
  JsonContractField,
  JsonDocumentVariant,
  JsonFieldType,
} from '@shared/document'
import type { ContractDiagnostics } from './analyzeContractCompatibility'

export type {
  ContractDiagnostics,
  ContractVariantGroup,
  ContractWarningSeverity,
} from './analyzeContractCompatibility'

type VariantFieldAccumulator = {
  path: string
  type: JsonFieldType
  nullable: boolean
  seenInVariants: Set<number>
}

export type ContractAnalysis = {
  contract: JsonContract
  diagnostics: ContractDiagnostics
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function getValueType(value: unknown): JsonFieldType {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  if (isPlainObject(value)) return 'object'

  const valueType = typeof value
  if (valueType === 'string') return 'string'
  if (valueType === 'number') return 'number'
  if (valueType === 'boolean') return 'boolean'
  return 'unknown'
}

function combineTypes(
  current: JsonFieldType,
  next: JsonFieldType,
): JsonFieldType {
  if (current === next) return current
  if (current === 'null') return next
  if (next === 'null') return current
  return 'unknown'
}

function upsertVariantField(
  fields: Map<string, VariantFieldAccumulator>,
  path: string,
  value: unknown,
  variantIndex: number,
) {
  const nextType = getValueType(value)
  const existing = fields.get(path)

  if (!existing) {
    fields.set(path, {
      path,
      type: nextType,
      nullable: value === null,
      seenInVariants: new Set([variantIndex]),
    })
    return
  }

  existing.type = combineTypes(existing.type, nextType)
  existing.nullable = existing.nullable || value === null
  existing.seenInVariants.add(variantIndex)
}

function walkVariantValue(
  value: unknown,
  path: string,
  fields: Map<string, VariantFieldAccumulator>,
  variantIndex: number,
) {
  if (path) {
    upsertVariantField(fields, path, value, variantIndex)
  }

  if (Array.isArray(value)) {
    walkVariantArray(value, path, fields, variantIndex)
    return
  }

  if (isPlainObject(value)) {
    for (const [key, childValue] of Object.entries(value)) {
      walkVariantValue(
        childValue,
        path ? `${path}.${key}` : key,
        fields,
        variantIndex,
      )
    }
  }
}

function walkVariantArray(
  items: Array<unknown>,
  arrayPath: string,
  fields: Map<string, VariantFieldAccumulator>,
  variantIndex: number,
) {
  if (items.length === 0) return

  const itemPath = `${arrayPath}[]`
  const objectItems = items.filter(isPlainObject)

  if (objectItems.length > 0) {
    const keys = new Set(objectItems.flatMap((item) => Object.keys(item)))
    for (const key of keys) {
      for (const item of objectItems) {
        if (Object.prototype.hasOwnProperty.call(item, key)) {
          walkVariantValue(
            item[key],
            `${itemPath}.${key}`,
            fields,
            variantIndex,
          )
        }
      }
    }
  } else {
    for (const item of items) {
      walkVariantValue(item, itemPath, fields, variantIndex)
    }
  }
}

export function analyzeVariantsForContract(
  variants: Array<JsonDocumentVariant>,
): ContractAnalysis {
  const contract = inferContractFromVariants(variants)

  return {
    contract,
    diagnostics: analyzeContractCompatibility(variants, contract),
  }
}

export function inferContractFromVariants(
  variants: Array<JsonDocumentVariant>,
): JsonContract {
  const fields = new Map<string, VariantFieldAccumulator>()

  variants.forEach((variant, index) => {
    walkVariantValue(JSON.parse(variant.data), '', fields, index)
  })

  const contractFields: Array<JsonContractField> = Array.from(
    fields.values(),
  ).map(({ path, type, nullable, seenInVariants }) => ({
    path,
    type,
    required: seenInVariants.size === variants.length,
    nullable,
  }))

  return {
    version: 1,
    fields: contractFields.sort((a, b) => a.path.localeCompare(b.path)),
  }
}
