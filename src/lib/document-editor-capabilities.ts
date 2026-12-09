import { getDraftWriteBlock } from '@/lib/document-draft'
import type { DraftWriteBlock } from '@/lib/document-draft'
import type {
  AnalysisStateName,
  documentEditorMachine,
} from '@/lib/document-editor-machine'

export type DocumentEditorSnapshot = ReturnType<
  typeof documentEditorMachine.getInitialSnapshot
>

export type DocumentEditorBlockReason =
  'invalidJson' | 'inferring' | 'contractViolations' | 'invalidContract'

export type DocumentEditorCapabilities = {
  canSubmit: boolean
  canExport: boolean
  contractFreshness?: 'current' | 'retained'
  blockReason?: DocumentEditorBlockReason
}

/** How the analysis region reads to everything outside the machine. */
export type AnalysisStatus =
  'inferring' | 'invalidJson' | 'violations' | 'failed' | 'ready'

/**
 * Exhaustive over the machine's analysis states: adding a state fails to
 * compile here until it is given a status.
 */
const ANALYSIS_STATUS_BY_STATE: Record<AnalysisStateName, AnalysisStatus> = {
  checking: 'inferring',
  debouncing: 'inferring',
  inferring: 'inferring',
  contractChecking: 'inferring',
  invalidJson: 'invalidJson',
  violations: 'violations',
  failed: 'failed',
  ready: 'ready',
}

export function getAnalysisStatus(
  snapshot: DocumentEditorSnapshot,
): AnalysisStatus {
  return ANALYSIS_STATUS_BY_STATE[snapshot.value.analysis]
}

const BLOCK_REASON_BY_STATUS: Record<
  Exclude<AnalysisStatus, 'ready'>,
  DocumentEditorBlockReason
> = {
  inferring: 'inferring',
  invalidJson: 'invalidJson',
  violations: 'contractViolations',
  failed: 'invalidContract',
}

/** Why a draft that finished analysis still cannot be saved or exported. */
const BLOCK_REASON_BY_WRITE_BLOCK: Record<
  DraftWriteBlock,
  DocumentEditorBlockReason
> = {
  invalidJson: 'invalidJson',
  missingContract: 'invalidContract',
  contractViolations: 'contractViolations',
}

export function deriveDocumentEditorCapabilities(
  snapshot: DocumentEditorSnapshot,
): DocumentEditorCapabilities {
  const { draft } = snapshot.context
  const status = getAnalysisStatus(snapshot)
  const contractFreshness = draft.contract
    ? status === 'ready' || status === 'violations'
      ? 'current'
      : 'retained'
    : undefined

  const blocked = (
    blockReason: DocumentEditorBlockReason,
  ): DocumentEditorCapabilities => ({
    canSubmit: false,
    canExport: false,
    contractFreshness,
    blockReason,
  })

  if (status !== 'ready') return blocked(BLOCK_REASON_BY_STATUS[status])

  const writeBlock = getDraftWriteBlock(draft)
  if (writeBlock) return blocked(BLOCK_REASON_BY_WRITE_BLOCK[writeBlock])
  return { canSubmit: true, canExport: true, contractFreshness }
}
