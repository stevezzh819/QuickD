/// <reference types="vite/client" />

type ImportBucket = 'jpeg' | 'raw' | 'video'

interface SdCardCandidate {
  id: string
  name: string
  volumePath: string
  dcimPath: string
  counts: Record<ImportBucket, number>
  total: number
}

interface ImportProgress {
  importId: string
  copied: number
  total: number
  currentFile?: string
  counts: Record<ImportBucket, number>
}

interface ImportResult {
  workingFolder: string
  jpegFolder: string
  counts: Record<ImportBucket, number>
  total: number
}

type AiDatasetDecision = 'pass' | 'fail' | 'maybe' | 'unlabelled'
type AiDatasetFailureReason =
  | 'blurred'
  | 'out_of_focus'
  | 'underexposed'
  | 'overexposed'
  | 'blinked_subject'
  | 'no_subject'
  | 'bad_composition'
  | 'missing_flash'
  | 'duplicate'
  | 'bad_expression'
  | 'motion_blur'
  | 'high_noise'
  | 'harsh_flash'
  | 'highlight_clipped'
  | 'shadow_crushed'
  | 'subject_cut_off'
  | 'face_blocked'
  | 'weird_crop'
  | 'unclear_subject'

interface AiDatasetLabelPatch {
  decision?: AiDatasetDecision
  failure_reasons?: AiDatasetFailureReason[]
  notes?: string
  labelled_by?: 'manual' | 'manual_correction' | 'ai_accepted'
}

interface AiDatasetExportOptions {
  includeMaybe?: boolean
  copyImages?: boolean
  seed?: number
}

interface Window {
  api: {
    selectFolder: () => Promise<string | null>
    selectImportDestination: (defaultPath?: string) => Promise<string | null>
    getImages: (folderPath: string) => Promise<string[]>
    deleteFiles: (
      paths: string[]
    ) => Promise<Array<{ path: string; ok: boolean; error?: string }>>
    openAiDatasetProject: (folderPath: string) => Promise<unknown>
    updateAiDatasetLabel: (
      folderPath: string,
      imageId: string,
      patch: AiDatasetLabelPatch
    ) => Promise<unknown>
    undoAiDatasetLabel: (folderPath: string) => Promise<unknown>
    saveAiDatasetPredictions: (folderPath: string, predictions: unknown[]) => Promise<unknown>
    exportAiDataset: (folderPath: string, options?: AiDatasetExportOptions) => Promise<unknown>
    getAiDatasetStats: (folderPath: string) => Promise<unknown>
    scoreIqaImage: (filePath: string) => Promise<unknown>
    openExternal: (url: string) => Promise<void>
    getDefaultImportDestination: () => Promise<string>
    detectSdCards: () => Promise<SdCardCandidate[]>
    importFromSdCard: (args: {
      importId: string
      cardId: string
      destinationPath: string
      eventName: string
    }) => Promise<ImportResult>
    onImportProgress: (callback: (progress: ImportProgress) => void) => () => void
    onSdCardDetected: (callback: (candidates: SdCardCandidate[]) => void) => () => void
  }
}
