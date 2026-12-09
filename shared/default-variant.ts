import type { JsonDocumentVariant } from './document'

export const DEFAULT_VARIANT_ID = 'default'
export const DEFAULT_VARIANT_NAME = 'Variant'

/**
 * The single variant that represents a document with only legacy `data`,
 * whether it is read from an old record or created over the public HTTP API.
 */
export function createDefaultVariant(
  data: string,
  createdAt: number,
): JsonDocumentVariant {
  return {
    id: DEFAULT_VARIANT_ID,
    name: DEFAULT_VARIANT_NAME,
    data,
    createdAt,
  }
}
