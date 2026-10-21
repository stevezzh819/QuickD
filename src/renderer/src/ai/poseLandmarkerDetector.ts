import { FilesetResolver, PoseLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision'
import type { FaceRegion } from './types'

const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm'
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'

const DB_NAME = 'quickd-ai-cache'
const DB_STORE = 'models'
const MODEL_KEY = 'pose_landmarker_lite_v1'

type ModelStatus = 'downloading-model' | 'loading-model'

export interface PoseAnalysisResult {
  hasPose: boolean
  poses: FaceRegion[]
  visibleLandmarks: number
  largestPoseArea: number
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(DB_STORE)) req.result.createObjectStore(DB_STORE)
    }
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
    console.warn('[AI cache] Pose model IndexedDB write failed; model will re-download next launch:', e)
  }
}

function landmarkVisible(point: NormalizedLandmark): boolean {
  return point.visibility === undefined || point.visibility >= 0.45
}

function poseBox(landmarks: NormalizedLandmark[]): { region: FaceRegion; visibleCount: number } | null {
  const visible = landmarks.filter(landmarkVisible)
  if (visible.length < 6) return null

  let minX = 1
  let minY = 1
  let maxX = 0
  let maxY = 0

  for (const point of visible) {
    minX = Math.min(minX, point.x)
    minY = Math.min(minY, point.y)
    maxX = Math.max(maxX, point.x)
    maxY = Math.max(maxY, point.y)
  }

  const width = Math.max(0, maxX - minX)
  const height = Math.max(0, maxY - minY)
  const region: FaceRegion = {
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

  return { region, visibleCount: visible.length }
}

export class PoseLandmarkerDetector {
  private landmarker: PoseLandmarker | null = null

  async init(onStatus: (status: ModelStatus) => void): Promise<void> {
    if (this.landmarker) return

    let modelBuf = await getCachedModel()

    if (!modelBuf) {
      onStatus('downloading-model')
      const res = await fetch(MODEL_URL)
      if (!res.ok) throw new Error(`Pose model download failed (HTTP ${res.status})`)
      modelBuf = await res.arrayBuffer()
      cacheModel(modelBuf)
    }

    onStatus('loading-model')
    const vision = await FilesetResolver.forVisionTasks(WASM_URL)
    const modelBlob = new Blob([modelBuf], { type: 'application/octet-stream' })
    const modelBlobUrl = URL.createObjectURL(modelBlob)

    const opts = {
      baseOptions: { modelAssetPath: modelBlobUrl },
      runningMode: 'IMAGE' as const,
      numPoses: 4,
      minPoseDetectionConfidence: 0.45,
      minPosePresenceConfidence: 0.45,
      minTrackingConfidence: 0.45,
    }

    try {
      this.landmarker = await PoseLandmarker.createFromOptions(vision, {
        ...opts,
        baseOptions: { ...opts.baseOptions, delegate: 'GPU' },
      })
    } catch {
      this.landmarker = await PoseLandmarker.createFromOptions(vision, {
        ...opts,
        baseOptions: { ...opts.baseOptions, delegate: 'CPU' },
      })
    } finally {
      URL.revokeObjectURL(modelBlobUrl)
    }
  }

  analyze(bitmap: ImageBitmap): PoseAnalysisResult {
    if (!this.landmarker) throw new Error('Pose detector is not initialized')

    const result = this.landmarker.detect(bitmap)
    const poseBoxes = result.landmarks
      .map(poseBox)
      .filter((box): box is { region: FaceRegion; visibleCount: number } => Boolean(box))

    const poses = poseBoxes.map(box => box.region)
    const visibleLandmarks = Math.max(0, ...poseBoxes.map(box => box.visibleCount))
    const largestPoseArea = Math.max(0, ...poses.map(pose => pose.area))

    return {
      hasPose: largestPoseArea >= 0.015 && visibleLandmarks >= 8,
      poses,
      visibleLandmarks,
      largestPoseArea,
    }
  }
}
