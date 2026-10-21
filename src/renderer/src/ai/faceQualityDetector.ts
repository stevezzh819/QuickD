import { FaceLandmarker, FilesetResolver, type NormalizedLandmark } from '@mediapipe/tasks-vision'
import type { AiIssue, FaceRegion, ScanSensitivity } from './types'

const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm'
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'

const DB_NAME = 'quickd-ai-cache'
const DB_STORE = 'models'
const MODEL_KEY = 'face_landmarker_v1'

const BLINK_THRESHOLD: Record<ScanSensitivity, number> = {
  low: 0.24,
  medium: 0.14,
  high: 0.1,
}

export interface FaceAnalysisResult {
  issues: AiIssue[]
  hasFace: boolean
  faces: FaceRegion[]
}

type ModelStatus = 'downloading-model' | 'loading-model'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(DB_STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function getCachedModel(): Promise<ArrayBuffer | null> {
  try {
    const db = await openDb()
    return new Promise(resolve => {
      const req = db.transaction(DB_STORE, 'readonly').objectStore(DB_STORE).get(MODEL_KEY)
      req.onsuccess = () => resolve((req.result as ArrayBuffer) ?? null)
      req.onerror = () => resolve(null)
    })
  } catch {
    return null
  }
}

async function cacheModel(buf: ArrayBuffer): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readwrite')
      tx.objectStore(DB_STORE).put(buf, MODEL_KEY)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch (e) {
    console.warn('[AI cache] IndexedDB write failed; model will re-download next launch:', e)
  }
}

function faceBox(landmarks: NormalizedLandmark[]): FaceRegion {
  let minX = 1
  let minY = 1
  let maxX = 0
  let maxY = 0

  for (const point of landmarks) {
    minX = Math.min(minX, point.x)
    minY = Math.min(minY, point.y)
    maxX = Math.max(maxX, point.x)
    maxY = Math.max(maxY, point.y)
  }

  const width = Math.max(0, maxX - minX)
  const height = Math.max(0, maxY - minY)
  return {
    minX,
    minY,
    maxX,
    maxY,
    width,
    height,
    area: width * height,
    centerX: minX + width / 2,
    centerY: minY + height / 2,
  }
}

export function detectCompositionIssuesFromFaces(
  faces: NormalizedLandmark[][],
  _sensitivity: ScanSensitivity
): AiIssue[] {
  if (faces.length === 0) return []

  const boxes = faces.map(faceBox)
  const largest = boxes.reduce((best, box) => (box.area > best.area ? box : best), boxes[0])
  const issues: AiIssue[] = []

  const edgeMargin = 0.006
  const halfCropCenterMargin = 0.1
  const likelyHalfCropped =
    (largest.minX <= edgeMargin && largest.centerX <= halfCropCenterMargin) ||
    (largest.maxX >= 1 - edgeMargin && largest.centerX >= 1 - halfCropCenterMargin) ||
    (largest.minY <= edgeMargin && largest.centerY <= halfCropCenterMargin) ||
    (largest.maxY >= 1 - edgeMargin && largest.centerY >= 1 - halfCropCenterMargin)

  if (likelyHalfCropped && largest.area >= 0.018) {
    issues.push({
      type: 'weird_composition',
      severity: 'medium',
      confidence: 0.78,
      message: 'A detected face appears heavily cropped by the frame edge.',
      metrics: {
        reason: 'edge_crop',
        faceArea: Number(largest.area.toFixed(4)),
        minX: Number(largest.minX.toFixed(4)),
        minY: Number(largest.minY.toFixed(4)),
        maxX: Number(largest.maxX.toFixed(4)),
        maxY: Number(largest.maxY.toFixed(4)),
      },
    })
  }

  return issues
}

export class FaceQualityDetector {
  private landmarker: FaceLandmarker | null = null

  async init(onStatus: (status: ModelStatus) => void): Promise<void> {
    if (this.landmarker) return

    let modelBuf = await getCachedModel()

    if (!modelBuf) {
      onStatus('downloading-model')
      const res = await fetch(MODEL_URL)
      if (!res.ok) throw new Error(`Model download failed (HTTP ${res.status})`)
      modelBuf = await res.arrayBuffer()
      cacheModel(modelBuf)
    }

    onStatus('loading-model')
    const vision = await FilesetResolver.forVisionTasks(WASM_URL)
    const modelBlob = new Blob([modelBuf], { type: 'application/octet-stream' })
    const modelBlobUrl = URL.createObjectURL(modelBlob)

    const opts = {
      baseOptions: { modelAssetPath: modelBlobUrl },
      outputFaceBlendshapes: true,
      runningMode: 'IMAGE' as const,
      numFaces: 5,
    }

    try {
      this.landmarker = await FaceLandmarker.createFromOptions(vision, {
        ...opts,
        baseOptions: { ...opts.baseOptions, delegate: 'GPU' },
      })
    } catch {
      this.landmarker = await FaceLandmarker.createFromOptions(vision, {
        ...opts,
        baseOptions: { ...opts.baseOptions, delegate: 'CPU' },
      })
    } finally {
      URL.revokeObjectURL(modelBlobUrl)
    }
  }

  analyze(bitmap: ImageBitmap, sensitivity: ScanSensitivity): FaceAnalysisResult {
    if (!this.landmarker) throw new Error('Face detector is not initialized')

    const result = this.landmarker.detect(bitmap)
    const issues: AiIssue[] = []
    const threshold = BLINK_THRESHOLD[sensitivity]

    for (const shapes of result.faceBlendshapes) {
      const left = shapes.categories.find(c => c.categoryName === 'eyeBlinkLeft')?.score ?? 0
      const right = shapes.categories.find(c => c.categoryName === 'eyeBlinkRight')?.score ?? 0
      const blinkScore = Math.max(left, right)

      if (blinkScore > threshold) {
        issues.push({
          type: 'closed_eyes',
          severity: blinkScore > 0.65 ? 'high' : 'medium',
          confidence: Math.min(0.99, blinkScore),
          message: 'One or more detected eyes appear closed or half-open.',
          metrics: {
            leftBlink: Number(left.toFixed(4)),
            rightBlink: Number(right.toFixed(4)),
          },
        })
      }
    }

    issues.push(...detectCompositionIssuesFromFaces(result.faceLandmarks, sensitivity))

    return {
      issues,
      hasFace: result.faceLandmarks.length > 0,
      faces: result.faceLandmarks.map(faceBox),
    }
  }
}
