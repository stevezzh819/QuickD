import { createHash } from 'crypto'
import { basename, dirname, extname, join, relative } from 'path'
import { copyFile, mkdir, readFile, readdir, stat, writeFile } from 'fs/promises'
import { listCullableImagePaths, RAW_EXTENSIONS } from './imageList'

export type AiDatasetDecision = 'pass' | 'fail' | 'maybe' | 'unlabelled'

export type AiDatasetFailureReason =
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

export interface AiDatasetPredictionReason {
  label: AiDatasetFailureReason
  confidence: number
}

export interface AiDatasetPrediction {
  image_id: string
  relative_path: string
  decision: Exclude<AiDatasetDecision, 'unlabelled'> | null
  decision_confidence: number | null
  failure_reasons: AiDatasetPredictionReason[]
  technical_scores: Record<string, number | string | boolean>
  model_version: string | null
  predicted_at: string | null
}

export interface AiDatasetImageRecord {
  id: string
  file_path: string
  relative_path: string
  filename: string
  extension: string
  file_size: number
  width: number | null
  height: number | null
  created_at: string
  decision: AiDatasetDecision
  failure_reasons: AiDatasetFailureReason[]
  notes: string
  reviewed: boolean
  labelled_by: 'manual' | 'manual_correction' | 'ai_accepted' | null
  labelled_at: string | null
  missing?: boolean
  ai_prediction: Omit<AiDatasetPrediction, 'image_id' | 'relative_path'> | null
}

export interface AiDatasetProject {
  project_name: string
  folder_path: string
  created_at: string
  updated_at: string
  quickd_version: string
  schema_version: '1.0'
  total_images: number
  supported_extensions: string[]
  images: AiDatasetImageRecord[]
  stats: AiDatasetStats
}

export interface AiDatasetLabelPatch {
  decision?: AiDatasetDecision
  failure_reasons?: AiDatasetFailureReason[]
  notes?: string
  labelled_by?: 'manual' | 'manual_correction' | 'ai_accepted'
}

export interface AiDatasetHistoryEntry {
  timestamp: string
  image_id: string
  previous_state: AiDatasetLabelState
  new_state: AiDatasetLabelState
  action: 'manual_label_update' | 'ai_label_accept'
  undone?: boolean
}

export interface AiDatasetLabelState {
  decision: AiDatasetDecision
  failure_reasons: AiDatasetFailureReason[]
  notes: string
  reviewed: boolean
  labelled_by: AiDatasetImageRecord['labelled_by']
  labelled_at: string | null
}

export interface AiDatasetStats {
  total: number
  labelled: number
  unlabelled: number
  pass: number
  fail: number
  maybe: number
  reasons: Record<AiDatasetFailureReason, number>
  warnings: string[]
}

export interface AiDatasetExportOptions {
  includeMaybe?: boolean
  copyImages?: boolean
  seed?: number
}

export interface AiDatasetExportResult {
  exportPath: string
  total_exported: number
  train: number
  val: number
  test: number
}

const QUICKD_DIR = '.quickd'
const PROJECT_FILE = 'project.json'
const LABELS_FILE = 'labels.json'
const LABELS_CSV = 'labels.csv'
const PREDICTIONS_FILE = 'ai_predictions.json'
const HISTORY_FILE = 'history.json'
const EXPORT_DIR = 'dataset_export'
const APP_VERSION = 'dev'

export const FAILURE_REASONS: AiDatasetFailureReason[] = [
  'blurred',
  'out_of_focus',
  'underexposed',
  'overexposed',
  'blinked_subject',
  'no_subject',
  'bad_composition',
  'missing_flash',
  'duplicate',
  'bad_expression',
  'motion_blur',
  'high_noise',
  'harsh_flash',
  'highlight_clipped',
  'shadow_crushed',
  'subject_cut_off',
  'face_blocked',
  'weird_crop',
  'unclear_subject',
]

const SUPPORTED_EXTENSIONS = [
  '.jpg',
  '.jpeg',
  '.png',
  '.heic',
  '.tif',
  '.tiff',
  '.webp',
  ...[...RAW_EXTENSIONS].map(ext => `.${ext}`),
]

function nowIso(): string {
  return new Date().toISOString()
}

function quickdPath(folderPath: string, fileName = ''): string {
  return fileName ? join(folderPath, QUICKD_DIR, fileName) : join(folderPath, QUICKD_DIR)
}

function stableId(relativePath: string): string {
  return createHash('sha256').update(relativePath.replace(/\\/g, '/').toLowerCase()).digest('hex').slice(0, 24)
}

async function readJson<T>(path: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as T
  } catch {
    return fallback
  }
}

async function writeJson(path: string, value: unknown): Promise<void> {
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

function csvEscape(value: string): string {
  if (!/[",\n\r]/.test(value)) return value
  return `"${value.replace(/"/g, '""')}"`
}

function labelsCsv(images: AiDatasetImageRecord[]): string {
  const headers = [
    'filename',
    'relative_path',
    'decision',
    'pass',
    'fail',
    'maybe',
    ...FAILURE_REASONS,
    'notes',
  ]
  const rows = images.map(image => {
    const decision = image.decision
    const reasonSet = new Set(image.failure_reasons)
    return [
      image.filename,
      image.relative_path,
      decision,
      decision === 'pass' ? '1' : '0',
      decision === 'fail' ? '1' : '0',
      decision === 'maybe' ? '1' : '0',
      ...FAILURE_REASONS.map(reason => reasonSet.has(reason) ? '1' : '0'),
      image.notes ?? '',
    ].map(csvEscape).join(',')
  })
  return `${headers.join(',')}\n${rows.join('\n')}\n`
}

async function writeLabels(folderPath: string, images: AiDatasetImageRecord[]): Promise<void> {
  await mkdir(quickdPath(folderPath), { recursive: true })
  await writeJson(quickdPath(folderPath, LABELS_FILE), { images })
  await writeFile(quickdPath(folderPath, LABELS_CSV), labelsCsv(images), 'utf8')
}

async function writeProject(folderPath: string, images: AiDatasetImageRecord[], createdAt?: string): Promise<void> {
  const timestamp = nowIso()
  await writeJson(quickdPath(folderPath, PROJECT_FILE), {
    project_name: 'QuickD AI Labelling Project',
    folder_path: folderPath,
    created_at: createdAt ?? timestamp,
    updated_at: timestamp,
    quickd_version: APP_VERSION,
    schema_version: '1.0',
    total_images: images.length,
    supported_extensions: SUPPORTED_EXTENSIONS,
  })
}

async function scanDatasetImages(folderPath: string): Promise<string[]> {
  const paths: string[] = []

  async function walk(currentFolder: string): Promise<void> {
    let entries: Awaited<ReturnType<typeof readdir>>
    try {
      entries = await readdir(currentFolder, { withFileTypes: true })
    } catch {
      return
    }

    const fileNames = entries.filter(entry => entry.isFile()).map(entry => entry.name)
    paths.push(...listCullableImagePaths(fileNames, currentFolder))

    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      if (entry.name.startsWith('.') || entry.name === QUICKD_DIR) continue
      await walk(join(currentFolder, entry.name))
    }
  }

  await walk(folderPath)
  return paths.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
}

function labelState(image: AiDatasetImageRecord): AiDatasetLabelState {
  return {
    decision: image.decision,
    failure_reasons: [...image.failure_reasons],
    notes: image.notes,
    reviewed: image.reviewed,
    labelled_by: image.labelled_by,
    labelled_at: image.labelled_at,
  }
}

function applyLabelState(image: AiDatasetImageRecord, state: AiDatasetLabelState): AiDatasetImageRecord {
  return {
    ...image,
    decision: state.decision,
    failure_reasons: [...state.failure_reasons],
    notes: state.notes,
    reviewed: state.reviewed,
    labelled_by: state.labelled_by,
    labelled_at: state.labelled_at,
  }
}

function normalizeReasons(reasons: AiDatasetFailureReason[], decision: AiDatasetDecision): AiDatasetFailureReason[] {
  if (decision === 'pass' || decision === 'unlabelled') return []
  return [...new Set(reasons)].filter(reason => FAILURE_REASONS.includes(reason))
}

function applyPatch(image: AiDatasetImageRecord, patch: AiDatasetLabelPatch): AiDatasetImageRecord {
  let decision = patch.decision ?? image.decision
  let reasons = patch.failure_reasons ?? image.failure_reasons
  if (patch.failure_reasons && patch.failure_reasons.length > 0 && !patch.decision && (decision === 'pass' || decision === 'unlabelled')) {
    decision = 'fail'
  }
  if (decision === 'pass') reasons = []
  if (decision === 'unlabelled') reasons = []
  if (decision === 'unlabelled' && (patch.notes ?? image.notes)) decision = 'maybe'
  reasons = normalizeReasons(reasons, decision)
  if (reasons.length > 0 && decision === 'unlabelled') decision = 'fail'

  return {
    ...image,
    decision,
    failure_reasons: normalizeReasons(reasons, decision),
    notes: patch.notes ?? image.notes,
    reviewed: decision !== 'unlabelled',
    labelled_by: decision === 'unlabelled' ? null : patch.labelled_by ?? 'manual',
    labelled_at: decision === 'unlabelled' ? null : nowIso(),
  }
}

function emptyReasonCounts(): Record<AiDatasetFailureReason, number> {
  return Object.fromEntries(FAILURE_REASONS.map(reason => [reason, 0])) as Record<AiDatasetFailureReason, number>
}

export function computeAiDatasetStats(images: AiDatasetImageRecord[]): AiDatasetStats {
  const reasons = emptyReasonCounts()
  let pass = 0
  let fail = 0
  let maybe = 0
  let labelled = 0

  for (const image of images) {
    if (image.decision !== 'unlabelled') labelled++
    if (image.decision === 'pass') pass++
    if (image.decision === 'fail') fail++
    if (image.decision === 'maybe') maybe++
    for (const reason of image.failure_reasons) reasons[reason]++
  }

  const warnings: string[] = []
  const total = images.length
  const unlabelled = total - labelled
  if (fail < 50) warnings.push('Fail examples are still low for training.')
  if (labelled > 0 && (pass / labelled > 0.85 || fail / labelled > 0.85)) warnings.push('Pass/fail labels are heavily imbalanced.')
  for (const reason of FAILURE_REASONS) {
    if (reasons[reason] > 0 && reasons[reason] < 50) warnings.push(`${reason} has fewer than 50 examples.`)
  }
  if (total > 0 && unlabelled / total > 0.5) warnings.push('Most images are still unlabelled.')

  return { total, labelled, unlabelled, pass, fail, maybe, reasons, warnings }
}

export async function openAiDatasetProject(folderPath: string): Promise<AiDatasetProject> {
  await mkdir(quickdPath(folderPath), { recursive: true })
  await mkdir(join(quickdPath(folderPath), 'thumbnails'), { recursive: true })
  await mkdir(join(quickdPath(folderPath), EXPORT_DIR), { recursive: true })
  await mkdir(join(quickdPath(folderPath), 'embeddings'), { recursive: true })

  const projectMeta = await readJson<{ created_at?: string }>(quickdPath(folderPath, PROJECT_FILE), {})
  const existing = await readJson<{ images?: AiDatasetImageRecord[] }>(quickdPath(folderPath, LABELS_FILE), { images: [] })
  const existingById = new Map((existing.images ?? []).map(image => [image.id, image]))
  const existingByRelative = new Map((existing.images ?? []).map(image => [image.relative_path, image]))
  const imagePaths = await scanDatasetImages(folderPath)
  const timestamp = nowIso()

  const images: AiDatasetImageRecord[] = []
  for (const filePath of imagePaths) {
    const relativePath = relative(folderPath, filePath)
    const id = stableId(relativePath)
    const found = existingById.get(id) ?? existingByRelative.get(relativePath)
    const fileStat = await stat(filePath)
    if (found) {
      images.push({
        ...found,
        id,
        file_path: filePath,
        relative_path: relativePath,
        filename: basename(filePath),
        extension: extname(filePath).toLowerCase(),
        file_size: fileStat.size,
        missing: false,
      })
      continue
    }

    images.push({
      id,
      file_path: filePath,
      relative_path: relativePath,
      filename: basename(filePath),
      extension: extname(filePath).toLowerCase(),
      file_size: fileStat.size,
      width: null,
      height: null,
      created_at: timestamp,
      decision: 'unlabelled',
      failure_reasons: [],
      notes: '',
      reviewed: false,
      labelled_by: null,
      labelled_at: null,
      ai_prediction: null,
    })
  }

  await writeProject(folderPath, images, projectMeta.created_at)
  await writeLabels(folderPath, images)
  const history = await readJson<{ history?: AiDatasetHistoryEntry[] }>(quickdPath(folderPath, HISTORY_FILE), { history: [] })
  if (!history.history) await writeJson(quickdPath(folderPath, HISTORY_FILE), { history: [] })

  return {
    project_name: 'QuickD AI Labelling Project',
    folder_path: folderPath,
    created_at: projectMeta.created_at ?? timestamp,
    updated_at: timestamp,
    quickd_version: APP_VERSION,
    schema_version: '1.0',
    total_images: images.length,
    supported_extensions: SUPPORTED_EXTENSIONS,
    images,
    stats: computeAiDatasetStats(images),
  }
}

async function loadImages(folderPath: string): Promise<AiDatasetImageRecord[]> {
  const labels = await readJson<{ images?: AiDatasetImageRecord[] }>(quickdPath(folderPath, LABELS_FILE), { images: [] })
  return labels.images ?? []
}

async function appendHistory(folderPath: string, entry: AiDatasetHistoryEntry): Promise<void> {
  const data = await readJson<{ history?: AiDatasetHistoryEntry[] }>(quickdPath(folderPath, HISTORY_FILE), { history: [] })
  const history = data.history ?? []
  history.push(entry)
  await writeJson(quickdPath(folderPath, HISTORY_FILE), { history })
}

export async function updateAiDatasetLabel(folderPath: string, imageId: string, patch: AiDatasetLabelPatch): Promise<AiDatasetProject> {
  const images = await loadImages(folderPath)
  const index = images.findIndex(image => image.id === imageId)
  if (index < 0) throw new Error('Image is not part of this QuickD AI dataset.')

  const previous = labelState(images[index])
  const nextImage = applyPatch(images[index], patch)
  images[index] = nextImage
  const next = labelState(nextImage)

  await writeLabels(folderPath, images)
  await writeProject(folderPath, images)
  await appendHistory(folderPath, {
    timestamp: nowIso(),
    image_id: imageId,
    previous_state: previous,
    new_state: next,
    action: patch.labelled_by === 'ai_accepted' ? 'ai_label_accept' : 'manual_label_update',
  })

  return openAiDatasetProject(folderPath)
}

export async function undoAiDatasetLabel(folderPath: string): Promise<AiDatasetProject> {
  const historyData = await readJson<{ history?: AiDatasetHistoryEntry[] }>(quickdPath(folderPath, HISTORY_FILE), { history: [] })
  const history = historyData.history ?? []
  const entryIndex = [...history].reverse().findIndex(entry => !entry.undone)
  if (entryIndex < 0) return openAiDatasetProject(folderPath)

  const actualIndex = history.length - 1 - entryIndex
  const entry = history[actualIndex]
  const images = await loadImages(folderPath)
  const imageIndex = images.findIndex(image => image.id === entry.image_id)
  if (imageIndex >= 0) {
    images[imageIndex] = applyLabelState(images[imageIndex], entry.previous_state)
    await writeLabels(folderPath, images)
    await writeProject(folderPath, images)
  }
  history[actualIndex] = { ...entry, undone: true }
  await writeJson(quickdPath(folderPath, HISTORY_FILE), { history })
  return openAiDatasetProject(folderPath)
}

export async function saveAiDatasetPredictions(folderPath: string, predictions: AiDatasetPrediction[]): Promise<AiDatasetProject> {
  const predictedAt = nowIso()
  const modelVersion = predictions.find(prediction => prediction.model_version)?.model_version ?? 'quickd-ai-dev'
  await writeJson(quickdPath(folderPath, PREDICTIONS_FILE), {
    model_version: modelVersion,
    predicted_at: predictedAt,
    predictions,
  })

  const byId = new Map(predictions.map(prediction => [prediction.image_id, prediction]))
  const images = (await loadImages(folderPath)).map(image => {
    const prediction = byId.get(image.id)
    if (!prediction) return image
    return {
      ...image,
      ai_prediction: {
        decision: prediction.decision,
        decision_confidence: prediction.decision_confidence,
        failure_reasons: prediction.failure_reasons,
        technical_scores: prediction.technical_scores,
        model_version: prediction.model_version,
        predicted_at: prediction.predicted_at ?? predictedAt,
      },
    }
  })

  await writeLabels(folderPath, images)
  await writeProject(folderPath, images)
  return openAiDatasetProject(folderPath)
}

function seededRandom(seed: number): () => number {
  let value = seed >>> 0
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0
    return value / 0x100000000
  }
}

function splitRows<T extends { id: string }>(rows: T[], seed: number): { train: T[]; val: T[]; test: T[] } {
  const rand = seededRandom(seed)
  const shuffled = [...rows]
    .map(row => ({ row, key: rand() }))
    .sort((a, b) => a.key - b.key || a.row.id.localeCompare(b.row.id))
    .map(item => item.row)
  const trainEnd = Math.round(shuffled.length * 0.7)
  const valEnd = trainEnd + Math.round(shuffled.length * 0.15)
  return {
    train: shuffled.slice(0, trainEnd),
    val: shuffled.slice(trainEnd, valEnd),
    test: shuffled.slice(valEnd),
  }
}

export async function exportAiDataset(folderPath: string, options: AiDatasetExportOptions = {}): Promise<AiDatasetExportResult> {
  const includeMaybe = options.includeMaybe ?? true
  const copyImages = options.copyImages ?? true
  const seed = options.seed ?? 42
  const exportPath = join(quickdPath(folderPath), EXPORT_DIR)
  const imagesPath = join(exportPath, 'images')
  await mkdir(exportPath, { recursive: true })
  if (copyImages) await mkdir(imagesPath, { recursive: true })

  const allImages = await loadImages(folderPath)
  const exported = allImages.filter(image => {
    if (!image.reviewed) return false
    if (image.decision === 'unlabelled') return false
    if (!includeMaybe && image.decision === 'maybe') return false
    return true
  })
  const splits = splitRows(exported, seed)

  if (copyImages) {
    for (const image of exported) {
      const destination = join(imagesPath, image.relative_path)
      await mkdir(dirname(destination), { recursive: true })
      await copyFile(image.file_path, destination)
    }
  }

  await writeJson(join(exportPath, LABELS_FILE), { images: exported })
  await writeFile(join(exportPath, LABELS_CSV), labelsCsv(exported), 'utf8')
  await writeFile(join(exportPath, 'train.csv'), labelsCsv(splits.train), 'utf8')
  await writeFile(join(exportPath, 'val.csv'), labelsCsv(splits.val), 'utf8')
  await writeFile(join(exportPath, 'test.csv'), labelsCsv(splits.test), 'utf8')

  const stats = computeAiDatasetStats(exported)
  await writeJson(join(exportPath, 'dataset_summary.json'), {
    total_exported: exported.length,
    train: splits.train.length,
    val: splits.val.length,
    test: splits.test.length,
    pass: stats.pass,
    fail: stats.fail,
    maybe: stats.maybe,
    label_counts: stats.reasons,
    created_at: nowIso(),
  })

  return {
    exportPath,
    total_exported: exported.length,
    train: splits.train.length,
    val: splits.val.length,
    test: splits.test.length,
  }
}

export async function getAiDatasetStats(folderPath: string): Promise<AiDatasetStats> {
  return computeAiDatasetStats(await loadImages(folderPath))
}
