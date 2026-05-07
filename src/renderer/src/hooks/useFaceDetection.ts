import { useState, useCallback, useRef } from 'react'
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision'
import { toLocalSrc } from '../utils'

// Pin CDN WASM version to match installed npm package
const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm'
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'

const DB_NAME  = 'quickd-ai-cache'
const DB_STORE = 'models'
const MODEL_KEY = 'face_landmarker_v1'

export type ScanSensitivity = 'low' | 'medium' | 'high'

export type ScanStatus =
  | 'idle'
  | 'downloading-model'
  | 'loading-model'
  | 'scanning'
  | 'done'
  | 'cancelled'
  | 'error'

export interface ScanResult {
  flagged:      string[]  // image paths where ≥1 eye is closed/half-open
  noFaceCount:  number    // images skipped (no face detected)
  total:        number    // images processed
  cancelled:    boolean
}

// Blink score thresholds (0 = fully open, 1 = fully closed)
const THRESHOLD: Record<ScanSensitivity, number> = {
  low:    0.25,  // only clearly closed eyes
  medium: 0.35,  // closed + most half-open  ← recommended
  high:   0.48,  // even slightly drooping
}

// ── IndexedDB model cache ──────────────────────────────────────────────────────

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(DB_STORE)
    req.onsuccess  = () => resolve(req.result)
    req.onerror    = () => reject(req.error)
  })
}

async function getCachedModel(): Promise<ArrayBuffer | null> {
  try {
    const db = await openDb()
    return new Promise(resolve => {
      const req = db.transaction(DB_STORE, 'readonly').objectStore(DB_STORE).get(MODEL_KEY)
      req.onsuccess = () => resolve((req.result as ArrayBuffer) ?? null)
      req.onerror   = () => resolve(null)
    })
  } catch { return null }
}

async function cacheModel(buf: ArrayBuffer): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readwrite')
      tx.objectStore(DB_STORE).put(buf, MODEL_KEY)
      tx.oncomplete = () => resolve()
      tx.onerror    = () => reject(tx.error)
    })
  } catch (e) {
    // Non-fatal — model will be re-downloaded next session
    console.warn('[AI cache] IndexedDB write failed — model will re-download next launch:', e)
  }
}

// ── Per-image analysis ─────────────────────────────────────────────────────────

async function analyzeImage(
  landmarker: FaceLandmarker,
  imagePath:  string,
  threshold:  number
): Promise<boolean | null> {
  // Load the image through the existing local-file:// protocol handler
  const img = new Image()
  img.src = toLocalSrc(imagePath)

  await new Promise<void>((resolve, reject) => {
    // 10 s is plenty for any local file; 30 s was unnecessarily long and
    // could stall scans of large folders if timeouts fired repeatedly.
    const t = setTimeout(() => reject(new Error('timeout')), 10_000)
    img.onload  = () => { clearTimeout(t); resolve() }
    img.onerror = () => { clearTimeout(t); reject(new Error('load failed')) }
  })

  // Downscale to max 640 px — sufficient for face detection and much faster
  const MAX   = 640
  const scale = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight, 1))
  const w     = Math.max(1, Math.round(img.naturalWidth  * scale))
  const h     = Math.max(1, Math.round(img.naturalHeight * scale))

  const bitmap = await createImageBitmap(img, { resizeWidth: w, resizeHeight: h })

  try {
    const result = landmarker.detect(bitmap)

    // No face detected → skip (do not flag)
    if (result.faceLandmarks.length === 0) return null

    // Check blend shapes for every detected face
    for (const shapes of result.faceBlendshapes) {
      const left  = shapes.categories.find(c => c.categoryName === 'eyeBlinkLeft')?.score  ?? 0
      const right = shapes.categories.find(c => c.categoryName === 'eyeBlinkRight')?.score ?? 0
      if (left > threshold || right > threshold) return true   // blink detected
    }

    return false  // faces found, all eyes open
  } finally {
    bitmap.close()
  }
}

// ── Hook ───────────────────────────────────────────────────────────────────────

export function useFaceDetection() {
  const [status,       setStatus]       = useState<ScanStatus>('idle')
  const [progress,     setProgress]     = useState(0)           // 0–1
  const [scannedCount, setScannedCount] = useState(0)
  const [currentFile,  setCurrentFile]  = useState<string | null>(null)
  const [result,       setResult]       = useState<ScanResult | null>(null)
  const [errorMsg,     setErrorMsg]     = useState<string | null>(null)

  const cancelRef     = useRef(false)
  const landmarkerRef = useRef<FaceLandmarker | null>(null)

  const scan = useCallback(async (
    images:      string[],
    sensitivity: ScanSensitivity = 'medium'
  ) => {
    cancelRef.current = false
    setStatus('idle')
    setProgress(0)
    setScannedCount(0)
    setResult(null)
    setErrorMsg(null)

    const threshold = THRESHOLD[sensitivity]

    try {
      // ── Initialise landmarker (once per app session) ───────────────────────
      if (!landmarkerRef.current) {
        // 1. Try model from IndexedDB cache
        let modelBuf = await getCachedModel()

        if (!modelBuf) {
          // 2. Download from Google (one-time, ~30 MB)
          setStatus('downloading-model')
          const res = await fetch(MODEL_URL)
          if (!res.ok) throw new Error(`Model download failed (HTTP ${res.status})`)
          modelBuf = await res.arrayBuffer()
          cacheModel(modelBuf)  // save for offline use — fire & forget
        }

        setStatus('loading-model')

        const vision       = await FilesetResolver.forVisionTasks(WASM_URL)
        const modelBlob    = new Blob([modelBuf], { type: 'application/octet-stream' })
        const modelBlobUrl = URL.createObjectURL(modelBlob)

        const opts = {
          baseOptions:         { modelAssetPath: modelBlobUrl },
          outputFaceBlendshapes: true,
          runningMode:          'IMAGE' as const,
          numFaces:             5,
        }

        try {
          // Prefer GPU for speed
          landmarkerRef.current = await FaceLandmarker.createFromOptions(vision, {
            ...opts, baseOptions: { ...opts.baseOptions, delegate: 'GPU' },
          })
        } catch {
          // Fall back to CPU (some Electron GPU configurations block WebGL compute)
          landmarkerRef.current = await FaceLandmarker.createFromOptions(vision, {
            ...opts, baseOptions: { ...opts.baseOptions, delegate: 'CPU' },
          })
        } finally {
          URL.revokeObjectURL(modelBlobUrl)
        }
      }

      // ── Scan each image ────────────────────────────────────────────────────
      setStatus('scanning')

      const flagged: string[] = []
      let noFaceCount = 0
      let i = 0  // local counter — used for result.total so we don't capture stale state

      for (; i < images.length; i++) {
        if (cancelRef.current) break

        const path = images[i]
        setCurrentFile(path)
        setProgress(i / images.length)
        setScannedCount(i)

        try {
          const hit = await analyzeImage(landmarkerRef.current, path, threshold)
          if (hit === null) noFaceCount++
          else if (hit)     flagged.push(path)
        } catch (e) {
          console.warn('[FaceDetect] skipping image:', path, e)
        }

        // Yield to React so the UI can update between images
        await new Promise(r => setTimeout(r, 0))
      }

      const cancelled = cancelRef.current
      const scanResult: ScanResult = {
        flagged,
        noFaceCount,
        // Use local `i` — scannedCount is a React state variable whose closure
        // value is always 0 here (state updates are async; the scan started with
        // scannedCount=0 and the closure never sees later updates).
        total:     cancelled ? i : images.length,
        cancelled,
      }

      setResult(scanResult)
      setStatus(cancelled ? 'cancelled' : 'done')
      setProgress(1)
      setScannedCount(images.length)
      setCurrentFile(null)

    } catch (e: unknown) {
      console.error('[FaceDetect] fatal error:', e)
      setStatus('error')
      setErrorMsg(e instanceof Error ? e.message : 'Unknown error')
    }
  }, [])  // no state deps — scan uses local variables to track progress

  const cancel = useCallback(() => { cancelRef.current = true }, [])

  const reset = useCallback(() => {
    setStatus('idle')
    setProgress(0)
    setScannedCount(0)
    setCurrentFile(null)
    setResult(null)
    setErrorMsg(null)
    cancelRef.current = false
  }, [])

  return { status, progress, scannedCount, currentFile, result, errorMsg, scan, cancel, reset }
}
