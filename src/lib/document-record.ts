import { createDefaultVariant } from '@shared/default-variant'
import {
  parseContractOverrides,
  parseJsonContract,
  parseSerializedJsonSchema,
} from '@shared/document'
import { createDocumentDraft } from '@/lib/document-draft'
import type { JsonDocumentVariant } from '@shared/document'
import type { DocumentDraft } from '@/lib/document-draft'

/**
 * A document as `api.documents.get` returns it. Convex has already folded the
 * legacy `examples` and object-form `jsonSchema` fields into `variants` and
 * `jsonSchemaJson`; what remains is data-only records and flattened contracts.
 */
export type StoredDocument = {
  data: string
  _creationTime?: number
  variants?: Array<JsonDocumentVariant>
  contract?: unknown
  jsonSchemaJson?: string
  contractOverrides?: unknown
}

export function normalizeDocumentVariants(
  document: Pick<StoredDocument, 'data' | '_creationTime' | 'variants'>,
): Array<JsonDocumentVariant> {
  const { variants } = document
  if (variants && variants.length > 0) return variants

  return [
    createDefaultVariant(document.data, document._creationTime ?? Date.now()),
  ]
}

/**
 * Builds the editable draft for a stored document, whatever version wrote it.
 * Legacy knowledge lives here: data-only records become one default variant,
 * and a flattened contract without a schema is kept so its descriptions and
 * enumerated values migrate to overrides on the first inference.
 */
export function hydrateDocumentDraft(document: StoredDocument): DocumentDraft {
  return createDocumentDraft(normalizeDocumentVariants(document), {
    contract: document.contract
      ? parseJsonContract(document.contract)
      : undefined,
    jsonSchema: document.jsonSchemaJson
      ? parseSerializedJsonSchema(document.jsonSchemaJson)
      : undefined,
    contractOverrides: document.contractOverrides
      ? parseContractOverrides(document.contractOverrides)
      : undefined,
  })
}
