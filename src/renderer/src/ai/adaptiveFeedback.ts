import type { AdaptiveCalibration, AiFeedbackRecord, AiFinding, AiImageAnalysis, AiIssue, AiIssueType, HumanAiCategory, ScanSensitivity } from './types'

const DB_NAME = 'quickd-ai-feedback'
const DB_VERSION = 1
const FEEDBACK_STORE = 'feedback'
const CALIBRATION_STORE = 'calibration'
const CALIBRATION_KEY = 'local-v2'
const APP_VERSION = '1.1.0'
const MIN_SAMPLES_PER_ISSUE = 6
const OFFSET_STEP = 0.035
const OFFSET_LIMIT = 0.22

function canUseIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined'
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(FEEDBACK_STORE)) {
        db.createObjectStore(FEEDBACK_STORE, { keyPath: 'id', autoIncrement: true })
      }
      if (!db.objectStoreNames.contains(CALIBRATION_STORE)) {
        db.createObjectStore(CALIBRATION_STORE)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function sha256(text: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(text)
    const digest = await crypto.subtle.digest('SHA-256', data)
    return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('')
  }

  let hash = 2166136261
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return `fnv-${(hash >>> 0).toString(16)}`
}

function emptyCalibration(): AdaptiveCalibration {
  return {
    thresholdOffsets: {},
    sampleCounts: {},
    updatedAt: Date.now(),
  }
}

export interface AiLearningDebugSnapshot {
  feedback: AiFeedbackRecord[]
  calibration: AdaptiveCalibration
  databaseName: string
  feedbackStore: string
  calibrationStore: string
  calibrationKey: string
}

export interface TrainingDatasetExport {
  datasetVersion: string
  exportedAt: number
  records: AiFeedbackRecord[]
  summary: {
    total: number
    pass: number
    fail: number
    categories: Record<string, number>
  }
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n))
}

function issueScores(issue: AiIssue): Record<string, number | string | boolean> {
  const scores: Record<string, number | string | boolean> = {}
  if (!issue.metrics) return scores
  for (const [key, value] of Object.entries(issue.metrics)) {
    scores[key] = value
  }
  return scores
}

export function flattenFindingScores(finding: AiFinding): Record<string, number | string | boolean> {
  const scores: Record<string, number | string | boolean> = {}
  for (const issue of finding.issues) {
    for (const [key, value] of Object.entries(issueScores(issue))) {
      scores[`${issue.type}.${key}`] = value
    }
    scores[`${issue.type}.confidence`] = Number(issue.confidence.toFixed(4))
  }
  return scores
}

export async function loadAdaptiveCalibration(): Promise<AdaptiveCalibration> {
  if (!canUseIndexedDb()) return emptyCalibration()

  try {
    const db = await openDb()
    return await new Promise(resolve => {
      const req = db.transaction(CALIBRATION_STORE, 'readonly').objectStore(CALIBRATION_STORE).get(CALIBRATION_KEY)
      req.onsuccess = () => resolve((req.result as AdaptiveCalibration | undefined) ?? emptyCalibration())
      req.onerror = () => resolve(emptyCalibration())
    })
  } catch {
    return emptyCalibration()
  }
}

function readAllFeedback(db: IDBDatabase): Promise<AiFeedbackRecord[]> {
  return new Promise(resolve => {
    const req = db.transaction(FEEDBACK_STORE, 'readonly').objectStore(FEEDBACK_STORE).getAll()
    req.onsuccess = () => resolve((req.result as AiFeedbackRecord[]) ?? [])
    req.onerror = () => resolve([])
  })
}

export async function loadAiLearningDebugSnapshot(): Promise<AiLearningDebugSnapshot> {
  if (!canUseIndexedDb()) {
    return {
      feedback: [],
      calibration: emptyCalibration(),
      databaseName: DB_NAME,
      feedbackStore: FEEDBACK_STORE,
      calibrationStore: CALIBRATION_STORE,
      calibrationKey: CALIBRATION_KEY,
    }
  }

  try {
    const db = await openDb()
    const [feedback, calibration] = await Promise.all([
      readAllFeedback(db),
      loadAdaptiveCalibration(),
    ])
    return {
      feedback,
      calibration,
      databaseName: DB_NAME,
      feedbackStore: FEEDBACK_STORE,
      calibrationStore: CALIBRATION_STORE,
      calibrationKey: CALIBRATION_KEY,
    }
  } catch {
    return {
      feedback: [],
      calibration: emptyCalibration(),
      databaseName: DB_NAME,
      feedbackStore: FEEDBACK_STORE,
      calibrationStore: CALIBRATION_STORE,
      calibrationKey: CALIBRATION_KEY,
    }
  }
}

export async function exportTrainingDataset(datasetVersion = `quickd-dataset-${Date.now()}`): Promise<TrainingDatasetExport> {
  const snapshot = await loadAiLearningDebugSnapshot()
  const categories: Record<string, number> = {}
  let pass = 0
  let fail = 0

  for (const record of snapshot.feedback) {
    if (record.humanVerdict === 'pass' || record.userAction === 'manual_keep' || record.userAction === 'cleared') pass++
    if (record.humanVerdict === 'fail' || record.userAction === 'manual_delete' || record.userAction === 'confirmed_delete') fail++
    const category = record.humanCategory ?? 'unlabeled'
    categories[category] = (categories[category] ?? 0) + 1
  }

  return {
    datasetVersion,
    exportedAt: Date.now(),
    records: snapshot.feedback,
    summary: {
      total: snapshot.feedback.length,
      pass,
      fail,
      categories,
    },
  }
}

export async function clearAiLearningFeedback(): Promise<void> {
  if (!canUseIndexedDb()) return

  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(FEEDBACK_STORE, 'readwrite')
      tx.objectStore(FEEDBACK_STORE).clear()
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch (e) {
    console.warn('[AI feedback] Failed to clear feedback:', e)
  }
}

export async function resetAiLearningCalibration(): Promise<void> {
  if (!canUseIndexedDb()) return

  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CALIBRATION_STORE, 'readwrite')
      tx.objectStore(CALIBRATION_STORE).put(emptyCalibration(), CALIBRATION_KEY)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch (e) {
    console.warn('[AI feedback] Failed to reset calibration:', e)
  }
}

async function saveCalibration(calibration: AdaptiveCalibration): Promise<void> {
  if (!canUseIndexedDb()) return

  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CALIBRATION_STORE, 'readwrite')
      tx.objectStore(CALIBRATION_STORE).put(calibration, CALIBRATION_KEY)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch (e) {
    console.warn('[AI feedback] Failed to save calibration:', e)
  }
}

async function appendFeedback(records: AiFeedbackRecord[]): Promise<void> {
  if (!canUseIndexedDb() || records.length === 0) return

  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(FEEDBACK_STORE, 'readwrite')
      const store = tx.objectStore(FEEDBACK_STORE)
      for (const record of records) store.add(record)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch (e) {
    console.warn('[AI feedback] Failed to store feedback:', e)
  }
}

async function updateCalibration(records: AiFeedbackRecord[]): Promise<void> {
  const relevant = records.filter(record => record.issueTypes.length > 0)
  if (relevant.length === 0) return

  const calibration = await loadAdaptiveCalibration()
  let changed = false

  for (const record of relevant) {
    for (const type of record.issueTypes) {
      if (type !== 'blurred' && type !== 'out_of_focus') continue

      const nextCount = (calibration.sampleCounts[type] ?? 0) + 1
      calibration.sampleCounts[type] = nextCount
      if (nextCount < MIN_SAMPLES_PER_ISSUE) continue

      const current = calibration.thresholdOffsets[type] ?? 0
      if (record.userAction === 'cleared') {
        calibration.thresholdOffsets[type] = clamp(current - OFFSET_STEP, -OFFSET_LIMIT, OFFSET_LIMIT)
        changed = true
      } else if (record.userAction === 'confirmed_delete') {
        calibration.thresholdOffsets[type] = clamp(current + OFFSET_STEP / 2, -OFFSET_LIMIT, OFFSET_LIMIT)
        changed = true
      }
    }
  }

  if (changed) {
    calibration.updatedAt = Date.now()
    await saveCalibration(calibration)
  }
}

export async function recordAiReviewFeedback(args: {
  findings: AiFinding[]
  confirmedFindings: AiFinding[]
  sensitivity: ScanSensitivity
  detectorVersion: string
}): Promise<void> {
  const confirmed = new Set(args.confirmedFindings.map(finding => finding.path))
  const timestamp = Date.now()
  const records: AiFeedbackRecord[] = []

  for (const finding of args.findings) {
    records.push({
      pathHash: await sha256(finding.path),
      issueTypes: finding.issues.map(issue => issue.type),
      scores: flattenFindingScores(finding),
      aiAction: 'flagged',
      userAction: confirmed.has(finding.path) ? 'confirmed_delete' : 'cleared',
      humanVerdict: confirmed.has(finding.path) ? 'fail' : 'pass',
      labelSource: 'ai_review',
      sensitivity: args.sensitivity,
      timestamp,
      appVersion: APP_VERSION,
      detectorVersion: args.detectorVersion,
    })
  }

  await appendFeedback(records)
  await updateCalibration(records)
}

export async function recordCullingFeedback(args: {
  decisions: Array<{ path: string; type: 'keep' | 'delete' }>
  aiFindings: AiFinding[]
  sensitivity: ScanSensitivity
  detectorVersion: string
}): Promise<void> {
  const aiPaths = new Set(args.aiFindings.map(finding => finding.path))
  const timestamp = Date.now()
  const records: AiFeedbackRecord[] = []

  for (const decision of args.decisions) {
    records.push({
      pathHash: await sha256(decision.path),
      issueTypes: [],
      scores: {},
      aiAction: aiPaths.has(decision.path) ? 'flagged' : 'none',
      userAction: decision.type === 'delete' ? 'manual_delete' : 'manual_keep',
      humanVerdict: decision.type === 'delete' ? 'fail' : 'pass',
      labelSource: 'culling',
      sensitivity: args.sensitivity,
      timestamp,
      appVersion: APP_VERSION,
      detectorVersion: args.detectorVersion,
    })
  }

  await appendFeedback(records)
}

export async function recordDebugLabelFeedback(args: {
  analyses: AiImageAnalysis[]
  labels: Record<string, { verdict: 'pass' | 'fail'; category: HumanAiCategory }>
  sensitivity: ScanSensitivity
  detectorVersion: string
}): Promise<void> {
  const timestamp = Date.now()
  const records: AiFeedbackRecord[] = []

  for (const analysis of args.analyses) {
    const label = args.labels[analysis.path]
    if (!label) continue

    const flagged = analysis.issues.length > 0
    records.push({
      pathHash: await sha256(analysis.path),
      issueTypes: analysis.issues.map(issue => issue.type),
      humanCategory: label.category,
      humanVerdict: label.verdict,
      modelPredictions: analysis.modelPrediction?.categories,
      rejectProbability: analysis.modelPrediction?.rejectProbability,
      modelVersion: analysis.modelPrediction?.modelVersion,
      trainingDatasetVersion: 'local-debug-lab',
      labelSource: 'debug_lab',
      sourcePath: analysis.path,
      scores: analysis.scores,
      aiAction: flagged ? 'flagged' : 'none',
      userAction: flagged
        ? label.verdict === 'fail' ? 'confirmed_delete' : 'cleared'
        : label.verdict === 'fail' ? 'manual_delete' : 'manual_keep',
      sensitivity: args.sensitivity,
      timestamp,
      appVersion: APP_VERSION,
      detectorVersion: args.detectorVersion,
    })
  }

  await appendFeedback(records)
  await updateCalibration(records)
}
