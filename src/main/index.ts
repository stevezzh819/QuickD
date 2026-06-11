import { app, shell, BrowserWindow, ipcMain, dialog, protocol } from 'electron'
import { basename, extname, join, parse } from 'path'
import { homedir, tmpdir } from 'os'
import { FSWatcher, watch } from 'fs'
import { readdir, stat } from 'fs/promises'
import { access, copyFile, mkdir, readFile, unlink } from 'fs/promises'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { is } from '@electron-toolkit/utils'
import { listCullableImagePaths } from './imageList'
import {
  exportAiDataset,
  getAiDatasetStats,
  openAiDatasetProject,
  saveAiDatasetPredictions,
  undoAiDatasetLabel,
  updateAiDatasetLabel,
  type AiDatasetExportOptions,
  type AiDatasetLabelPatch,
  type AiDatasetPrediction,
} from './aiDataset'
import { scoreIqaImage, shutdownIqaWorker } from './iqaWorker'

const execFileAsync = promisify(execFile)
const isMac = process.platform === 'darwin'

type ImportBucket = 'jpeg' | 'raw' | 'video'

interface ImportableFile {
  sourcePath: string
  bucket: ImportBucket
}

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

let volumeWatcher: FSWatcher | null = null
let volumeWatchTimer: NodeJS.Timeout | null = null

// Must be called before app is ready
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'local-file',
    privileges: { secure: true, standard: true, stream: true, supportFetchAPI: true }
  }
])

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    show: false,
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    backgroundColor: '#0c0c0e',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true
    }
  })

  win.on('ready-to-show', () => { win.show() })

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  if (is.dev && process.env.ELECTRON_RENDERER_URL) {
    win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return win
}

// ── MIME types for standard image formats ──────────────────────────────────────

const MIME: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg',
  png: 'image/png', gif: 'image/gif',
  heic: 'image/heic', webp: 'image/webp', tif: 'image/tiff', tiff: 'image/tiff',
}

// ── JPEG memory cache ─────────────────────────────────────────────────────────
// Avoids re-reading the same file from disk on every request (preload + display
// both hit the same path). 20 entries ≈ up to ~400 MB for typical camera JPEGs.
// In-flight map deduplicates concurrent requests for the same file (e.g. when
// the summary grid loads 20+ images simultaneously).

const JPEG_CACHE = new Map<string, Buffer>()
const JPEG_CACHE_MAX = 20
const JPEG_IN_FLIGHT = new Map<string, Promise<Buffer>>()
const THUMB_MAX_EDGE = 420

function bufferToArrayBuffer(buffer: Buffer): ArrayBuffer {
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer
}

async function getJpegBuffer(filePath: string): Promise<Buffer> {
  // 1. Cache hit
  const cached = JPEG_CACHE.get(filePath)
  if (cached) return cached

  // 2. Read already in-flight — share the promise
  const pending = JPEG_IN_FLIGHT.get(filePath)
  if (pending) return pending

  // 3. Start a fresh read
  const promise = (async (): Promise<Buffer> => {
    try {
      const buf = await readFile(filePath)
      if (JPEG_CACHE.size >= JPEG_CACHE_MAX) {
        JPEG_CACHE.delete(JPEG_CACHE.keys().next().value as string)
      }
      JPEG_CACHE.set(filePath, buf)
      return buf
    } finally {
      JPEG_IN_FLIGHT.delete(filePath)
    }
  })()

  JPEG_IN_FLIGHT.set(filePath, promise)
  return promise
}

// ── RAW format support ─────────────────────────────────────────────────────────

const RAW_EXTENSIONS = new Set([
  'cr2', 'cr3',           // Canon
  'nef', 'nrw',           // Nikon
  'arw', 'srf', 'sr2',   // Sony
  'raf',                  // Fujifilm
  'rwl', 'raw',           // Leica
  '3fr', 'fff',           // Hasselblad
  'rw2',                  // Lumix / Panasonic
  'pef', 'ptx',           // Ricoh / Pentax
  'orf',                  // Olympus / OM System
  'srw',                  // Samsung
  'iiq',                  // Phase One
  'dng',                  // Adobe DNG (universal — Leica Q, Ricoh GR, etc.)
  'x3f',                  // Sigma
  'erf',                  // Epson
  'mef',                  // Mamiya
  'mos',                  // Leaf / Capture One
])

const JPEG_EXTENSIONS = new Set(['jpg', 'jpeg'])
const VIDEO_EXTENSIONS = new Set(['mov', 'mp4'])
const IMPORT_SUBFOLDERS = ['DELIVERED', 'EDITED', 'JPEG', 'RAW', 'SELECTS', 'VIDEO'] as const

function emptyImportCounts(): Record<ImportBucket, number> {
  return { jpeg: 0, raw: 0, video: 0 }
}

function getImportBucket(filePath: string): ImportBucket | null {
  const ext = extname(filePath).slice(1).toLowerCase()
  if (JPEG_EXTENSIONS.has(ext)) return 'jpeg'
  if (RAW_EXTENSIONS.has(ext)) return 'raw'
  if (VIDEO_EXTENSIONS.has(ext)) return 'video'
  return null
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

async function scanImportableFiles(rootPath: string): Promise<ImportableFile[]> {
  const files: ImportableFile[] = []

  async function walk(folderPath: string): Promise<void> {
    let entries: Awaited<ReturnType<typeof readdir>>
    try {
      entries = await readdir(folderPath, { withFileTypes: true })
    } catch {
      return
    }

    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue
      const entryPath = join(folderPath, entry.name)
      if (entry.isDirectory()) {
        await walk(entryPath)
        continue
      }
      if (!entry.isFile()) continue
      const bucket = getImportBucket(entryPath)
      if (bucket) files.push({ sourcePath: entryPath, bucket })
    }
  }

  await walk(rootPath)
  return files
}

function summarizeImportableFiles(files: ImportableFile[]): Record<ImportBucket, number> {
  const counts = emptyImportCounts()
  for (const file of files) counts[file.bucket]++
  return counts
}

function sanitizeEventName(eventName: string): string {
  return eventName
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
}

function dateStamp(date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}${month}${day}`
}

async function uniqueFolderPath(parentPath: string, folderName: string): Promise<string> {
  let candidate = join(parentPath, folderName)
  let suffix = 2
  while (await pathExists(candidate)) {
    candidate = join(parentPath, `${folderName}_${suffix}`)
    suffix++
  }
  return candidate
}

async function uniqueFilePath(folderPath: string, originalName: string): Promise<string> {
  const parsed = parse(originalName)
  let candidate = join(folderPath, originalName)
  let suffix = 2
  while (await pathExists(candidate)) {
    candidate = join(folderPath, `${parsed.name}_${suffix}${parsed.ext}`)
    suffix++
  }
  return candidate
}

function bucketFolder(bucket: ImportBucket): 'JPEG' | 'RAW' | 'VIDEO' {
  if (bucket === 'jpeg') return 'JPEG'
  if (bucket === 'raw') return 'RAW'
  return 'VIDEO'
}

async function findRawPairsForJpeg(jpegPath: string): Promise<string[]> {
  const parsed = parse(jpegPath)
  if (basename(parsed.dir).toLowerCase() !== 'jpeg') return []

  const rawFolder = join(parsed.dir, '..', 'RAW')
  try {
    const rawStats = await stat(rawFolder)
    if (!rawStats.isDirectory()) return []
  } catch {
    return []
  }

  const expectedStem = parsed.name.toLowerCase()
  try {
    const entries = await readdir(rawFolder, { withFileTypes: true })
    return entries
      .filter(entry => {
        if (!entry.isFile()) return false
        const rawParsed = parse(entry.name)
        return rawParsed.name.toLowerCase() === expectedStem
          && RAW_EXTENSIONS.has(rawParsed.ext.slice(1).toLowerCase())
      })
      .map(entry => join(rawFolder, entry.name))
  } catch {
    return []
  }
}

async function findSdCardCandidates(): Promise<SdCardCandidate[]> {
  if (!isMac) return []

  let volumes: Awaited<ReturnType<typeof readdir>>
  try {
    volumes = await readdir('/Volumes', { withFileTypes: true })
  } catch {
    return []
  }

  const candidates: SdCardCandidate[] = []
  for (const volume of volumes) {
    if (!volume.isDirectory()) continue
    const volumePath = join('/Volumes', volume.name)
    const dcimPath = join(volumePath, 'DCIM')

    try {
      const dcimStats = await stat(dcimPath)
      if (!dcimStats.isDirectory()) continue
    } catch {
      continue
    }

    const files = await scanImportableFiles(dcimPath)
    if (files.length === 0) continue

    candidates.push({
      id: volumePath,
      name: volume.name,
      volumePath,
      dcimPath,
      counts: summarizeImportableFiles(files),
      total: files.length,
    })
  }

  return candidates
}

function broadcastSdCardCandidates(candidates: SdCardCandidate[]): void {
  if (candidates.length === 0) return
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('import:sd-card-detected', candidates)
    }
  }
}

function scheduleSdCardDetection(delayMs = 300): void {
  if (volumeWatchTimer) clearTimeout(volumeWatchTimer)
  volumeWatchTimer = setTimeout(() => {
    volumeWatchTimer = null
    findSdCardCandidates()
      .then(broadcastSdCardCandidates)
      .catch(() => {})
  }, delayMs)
}

function startVolumeWatcher(): void {
  if (!isMac || volumeWatcher) return
  try {
    volumeWatcher = watch('/Volumes', () => {
      scheduleSdCardDetection()
    })
    volumeWatcher.on('error', () => {
      volumeWatcher?.close()
      volumeWatcher = null
    })
  } catch {
    volumeWatcher = null
  }
}

// LRU cache — max 40 converted JPEGs (~60–120 MB RAM)
const RAW_CACHE = new Map<string, Buffer>()
const RAW_CACHE_MAX = 40

function rawCacheSet(key: string, val: Buffer): void {
  if (RAW_CACHE.size >= RAW_CACHE_MAX) {
    // Evict oldest entry (Maps preserve insertion order)
    RAW_CACHE.delete(RAW_CACHE.keys().next().value as string)
  }
  RAW_CACHE.set(key, val)
}

// Concurrency limiter — max 2 simultaneous sips processes
let activeConversions = 0
const MAX_CONCURRENT = 2
const conversionQueue: Array<() => void> = []

function acquireSlot(): Promise<void> {
  if (activeConversions < MAX_CONCURRENT) {
    activeConversions++
    return Promise.resolve()
  }
  return new Promise<void>(resolve => conversionQueue.push(resolve))
}

function releaseSlot(): void {
  const next = conversionQueue.shift()
  if (next) { next() } else { activeConversions-- }
}

// In-flight conversion promises — multiple requests for the same file share one conversion
const rawInFlight = new Map<string, Promise<Buffer>>()

async function convertRawWithSips(filePath: string, maxEdge = 2560): Promise<Buffer> {
  const tmpPath = join(tmpdir(), `quickd-${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`)
  try {
    // -Z: resize longest edge during decode (shrink-on-load = much faster)
    // -s formatOptions 88: JPEG quality 88
    await execFileAsync('/usr/bin/sips', [
      '-s', 'format', 'jpeg',
      '-s', 'formatOptions', '88',
      '-Z', String(maxEdge),
      filePath,
      '--out', tmpPath,
    ])
    return await readFile(tmpPath)
  } finally {
    unlink(tmpPath).catch(() => {})
  }
}

async function getOrConvertRaw(filePath: string, maxEdge = 2560): Promise<Buffer> {
  const cacheKey = maxEdge === 2560 ? filePath : `${filePath}:${maxEdge}`

  // 1. Completed cache hit
  const cached = RAW_CACHE.get(cacheKey)
  if (cached) return cached

  // 2. Conversion already in-flight — share the promise
  const pending = rawInFlight.get(cacheKey)
  if (pending) return pending

  // 3. Start a new conversion
  const promise = (async (): Promise<Buffer> => {
    await acquireSlot()
    try {
      // Re-check cache after acquiring slot (another request may have finished)
      const cached2 = RAW_CACHE.get(cacheKey)
      if (cached2) return cached2
      const buffer = await convertRawWithSips(filePath, maxEdge)
      rawCacheSet(cacheKey, buffer)
      return buffer
    } finally {
      releaseSlot()
      rawInFlight.delete(cacheKey)
    }
  })()

  rawInFlight.set(cacheKey, promise)
  return promise
}

// ── App bootstrap ──────────────────────────────────────────────────────────────

app.whenReady().then(() => {
  protocol.handle('local-file', async (request) => {
    const url = new URL(request.url)
    const filePath = url.searchParams.get('p') ?? ''
    const thumbnail = url.searchParams.get('thumb') === '1'
    const ext = filePath.split('.').pop()?.toLowerCase() ?? ''

    // RAW file — convert with sips (macOS only)
    if (RAW_EXTENSIONS.has(ext)) {
      if (!isMac) {
        return new Response('RAW conversion requires macOS (sips not available on this platform)', { status: 415 })
      }
      try {
        const buffer = await getOrConvertRaw(filePath, thumbnail ? THUMB_MAX_EDGE : 2560)
        return new Response(bufferToArrayBuffer(buffer), {
          status: 200,
          headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' },
        })
      } catch (e) {
        console.error('[local-file] RAW conversion failed:', filePath, e)
        return new Response('Conversion failed', { status: 500 })
      }
    }

    // Standard image file — serve from memory cache so preload and
    // display requests for the same file return instantly on second hit
    const mimeType = MIME[ext] ?? 'application/octet-stream'
    try {
      const data = await getJpegBuffer(filePath)
      return new Response(bufferToArrayBuffer(data), {
        status: 200,
        headers: {
          'Content-Type': mimeType,
          'Cache-Control': 'max-age=31536000, immutable',
        },
      })
    } catch (e) {
      console.error('[local-file] cannot read:', filePath, e)
      return new Response('Not found', { status: 404 })
    }
  })

  createWindow()
  startVolumeWatcher()
  scheduleSdCardDetection(0)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
      scheduleSdCardDetection(0)
    }
  })
})

app.on('window-all-closed', () => { app.quit() })

app.on('before-quit', () => {
  shutdownIqaWorker()
  if (volumeWatchTimer) {
    clearTimeout(volumeWatchTimer)
    volumeWatchTimer = null
  }
  if (volumeWatcher) {
    volumeWatcher.close()
    volumeWatcher = null
  }
})

// ── IPC Handlers ──────────────────────────────────────────────────────────────

ipcMain.handle('shell:open-external', async (_event, url: string) => {
  // Only allow HTTPS — prevents renderer from opening arbitrary protocols
  // (file://, ftp://, javascript:, custom schemes, etc.)
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:') return
  } catch {
    return  // malformed URL
  }
  await shell.openExternal(url)
})

ipcMain.handle('dialog:select-folder', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    properties: ['openDirectory'],
    title: 'Select folder with images',
    buttonLabel: 'Select Folder'
  })
  return canceled ? null : filePaths[0]
})

ipcMain.handle('dialog:select-import-destination', async (_event, defaultPath?: string) => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    properties: ['openDirectory', 'createDirectory'],
    title: 'Choose where QuickD should create the working folder',
    buttonLabel: 'Choose Location',
    defaultPath: defaultPath || join(homedir(), 'Desktop'),
  })
  return canceled ? null : filePaths[0]
})

ipcMain.handle('import:get-default-destination', async () => {
  return join(homedir(), 'Desktop')
})

ipcMain.handle('import:detect-sd-cards', async () => {
  return findSdCardCandidates()
})

ipcMain.handle(
  'import:from-sd-card',
  async (
    event,
    args: { importId: string; cardId: string; destinationPath: string; eventName: string }
  ): Promise<ImportResult> => {
    const sanitizedName = sanitizeEventName(args.eventName)
    if (!sanitizedName) {
      throw new Error('Event name is required.')
    }

    const candidate = (await findSdCardCandidates()).find(card => card.id === args.cardId)
    if (!candidate) {
      throw new Error('SD card is no longer available.')
    }

    const importableFiles = await scanImportableFiles(candidate.dcimPath)
    if (importableFiles.length === 0) {
      throw new Error('No supported files were found in the SD card DCIM folder.')
    }

    const folderName = `${dateStamp()}_${sanitizedName}`
    const workingFolder = await uniqueFolderPath(args.destinationPath, folderName)
    await mkdir(workingFolder, { recursive: true })
    for (const folder of IMPORT_SUBFOLDERS) {
      await mkdir(join(workingFolder, folder), { recursive: true })
    }

    const counts = emptyImportCounts()
    const total = importableFiles.length
    let copied = 0

    const sendProgress = (currentFile?: string): void => {
      const progress: ImportProgress = {
        importId: args.importId,
        copied,
        total,
        currentFile,
        counts: { ...counts },
      }
      event.sender.send('import:progress', progress)
    }

    sendProgress()

    for (const file of importableFiles) {
      const destinationFolder = join(workingFolder, bucketFolder(file.bucket))
      const destinationPath = await uniqueFilePath(destinationFolder, basename(file.sourcePath))
      await copyFile(file.sourcePath, destinationPath)
      copied++
      counts[file.bucket]++
      sendProgress(basename(file.sourcePath))
    }

    return {
      workingFolder,
      jpegFolder: join(workingFolder, 'JPEG'),
      counts,
      total,
    }
  }
)

ipcMain.handle('fs:get-images', async (_event, folderPath: string) => {
  try {
    // Use async readdir — readdirSync blocks the main-process event loop,
    // which can freeze the UI on large folders or slow network drives.
    const entries = await readdir(folderPath)
    const paths = listCullableImagePaths(entries, folderPath)

    // Background-warm the first 12 JPEG images while the user sees the
    // transition animation — by the time they reach image 0 everything
    // is already in the memory cache
    const WARMUP = 12
    const jpegExts = new Set(['jpg', 'jpeg'])
    const toWarm = paths
      .filter(p => jpegExts.has(p.split('.').pop()?.toLowerCase() ?? ''))
      .slice(0, WARMUP)
    // Fire-and-forget — don't block the IPC response
    Promise.all(toWarm.map(p => getJpegBuffer(p))).catch(() => {})

    return paths
  } catch {
    return []
  }
})

ipcMain.handle('fs:delete-files', async (_event, paths: string[]) => {
  const results: Array<{ path: string; ok: boolean; error?: string }> = []
  const pathsToTrash = new Set<string>()

  for (const p of paths) {
    pathsToTrash.add(p)
    const rawPairs = await findRawPairsForJpeg(p)
    rawPairs.forEach(rawPath => pathsToTrash.add(rawPath))
  }

  for (const p of pathsToTrash) {
    try {
      await shell.trashItem(p)
      // Evict from both caches
      RAW_CACHE.delete(p)
      JPEG_CACHE.delete(p)
      results.push({ path: p, ok: true })
    } catch (e) {
      results.push({ path: p, ok: false, error: String(e) })
    }
  }
  return results
})

ipcMain.handle('aiDataset:openProject', async (_event, folderPath: string) => {
  return openAiDatasetProject(folderPath)
})

ipcMain.handle('aiDataset:updateLabel', async (
  _event,
  folderPath: string,
  imageId: string,
  patch: AiDatasetLabelPatch
) => {
  return updateAiDatasetLabel(folderPath, imageId, patch)
})

ipcMain.handle('aiDataset:undo', async (_event, folderPath: string) => {
  return undoAiDatasetLabel(folderPath)
})

ipcMain.handle('aiDataset:savePredictions', async (
  _event,
  folderPath: string,
  predictions: AiDatasetPrediction[]
) => {
  return saveAiDatasetPredictions(folderPath, predictions)
})

ipcMain.handle('aiDataset:export', async (
  _event,
  folderPath: string,
  options?: AiDatasetExportOptions
) => {
  return exportAiDataset(folderPath, options)
})

ipcMain.handle('aiDataset:getStats', async (_event, folderPath: string) => {
  return getAiDatasetStats(folderPath)
})

ipcMain.handle('iqa:score-image', async (_event, filePath: string) => {
  return scoreIqaImage(filePath)
})
