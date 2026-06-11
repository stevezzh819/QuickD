import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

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

const api = {
  selectFolder: (): Promise<string | null> => ipcRenderer.invoke('dialog:select-folder'),

  selectImportDestination: (defaultPath?: string): Promise<string | null> =>
    ipcRenderer.invoke('dialog:select-import-destination', defaultPath),

  getImages: (folderPath: string): Promise<string[]> =>
    ipcRenderer.invoke('fs:get-images', folderPath),

  deleteFiles: (
    paths: string[]
  ): Promise<Array<{ path: string; ok: boolean; error?: string }>> =>
    ipcRenderer.invoke('fs:delete-files', paths),

  openAiDatasetProject: (folderPath: string): Promise<unknown> =>
    ipcRenderer.invoke('aiDataset:openProject', folderPath),

  updateAiDatasetLabel: (
    folderPath: string,
    imageId: string,
    patch: AiDatasetLabelPatch
  ): Promise<unknown> =>
    ipcRenderer.invoke('aiDataset:updateLabel', folderPath, imageId, patch),

  undoAiDatasetLabel: (folderPath: string): Promise<unknown> =>
    ipcRenderer.invoke('aiDataset:undo', folderPath),

  saveAiDatasetPredictions: (folderPath: string, predictions: unknown[]): Promise<unknown> =>
    ipcRenderer.invoke('aiDataset:savePredictions', folderPath, predictions),

  exportAiDataset: (folderPath: string, options?: AiDatasetExportOptions): Promise<unknown> =>
    ipcRenderer.invoke('aiDataset:export', folderPath, options),

  getAiDatasetStats: (folderPath: string): Promise<unknown> =>
    ipcRenderer.invoke('aiDataset:getStats', folderPath),

  scoreIqaImage: (filePath: string): Promise<unknown> =>
    ipcRenderer.invoke('iqa:score-image', filePath),

  openExternal: (url: string): Promise<void> =>
    ipcRenderer.invoke('shell:open-external', url),

  getDefaultImportDestination: (): Promise<string> =>
    ipcRenderer.invoke('import:get-default-destination'),

  detectSdCards: (): Promise<SdCardCandidate[]> =>
    ipcRenderer.invoke('import:detect-sd-cards'),

  importFromSdCard: (args: {
    importId: string
    cardId: string
    destinationPath: string
    eventName: string
  }): Promise<ImportResult> =>
    ipcRenderer.invoke('import:from-sd-card', args),

  onImportProgress: (callback: (progress: ImportProgress) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: ImportProgress): void => {
      callback(progress)
    }
    ipcRenderer.on('import:progress', listener)
    return () => ipcRenderer.removeListener('import:progress', listener)
  },

  onSdCardDetected: (callback: (candidates: SdCardCandidate[]) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, candidates: SdCardCandidate[]): void => {
      callback(candidates)
    }
    ipcRenderer.on('import:sd-card-detected', listener)
    return () => ipcRenderer.removeListener('import:sd-card-detected', listener)
  },
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (e) {
    console.error(e)
  }
} else {
  // @ts-ignore
  window.electron = electronAPI
  // @ts-ignore
  window.api = api
}
