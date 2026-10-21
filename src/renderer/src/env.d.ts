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

interface DeleteFileResult {
  path: string
  ok: boolean
  skipped?: boolean
  error?: string
}

interface Window {
  api: {
    selectFolder: () => Promise<string | null>
    selectImportDestination: (defaultPath?: string) => Promise<string | null>
    getImages: (folderPath: string) => Promise<string[]>
    readImageBytes: (filePath: string, maxEdge?: number) => Promise<ArrayBuffer>
    deleteFiles: (paths: string[]) => Promise<DeleteFileResult[]>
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
