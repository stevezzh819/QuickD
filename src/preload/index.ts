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

interface DeleteFileResult {
  path: string
  ok: boolean
  skipped?: boolean
  error?: string
}

const api = {
  selectFolder: (): Promise<string | null> => ipcRenderer.invoke('dialog:select-folder'),

  selectImportDestination: (defaultPath?: string): Promise<string | null> =>
    ipcRenderer.invoke('dialog:select-import-destination', defaultPath),

  getImages: (folderPath: string): Promise<string[]> =>
    ipcRenderer.invoke('fs:get-images', folderPath),

  readImageBytes: (filePath: string, maxEdge?: number): Promise<ArrayBuffer> =>
    ipcRenderer.invoke('fs:read-image-bytes', filePath, maxEdge),

  deleteFiles: (paths: string[]): Promise<DeleteFileResult[]> =>
    ipcRenderer.invoke('fs:delete-files', paths),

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
