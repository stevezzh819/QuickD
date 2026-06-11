import { useCallback, useRef, useState } from 'react'
import { createResizedBitmap, imageDataFromImageElement, loadImageElement } from './imageData'
import { FaceQualityDetector } from './faceQualityDetector'
import { loadAdaptiveCalibration } from './adaptiveFeedback'
import { AI_DETECTOR_VERSION, exposureDetector } from './detectors'
import { lightingDetector } from './lightingDetector'
import { sharpnessDetector } from './sharpnessDetector'
import type { AiFinding, AiScanResult, FaceRegion, ScanSensitivity, ScanStatus } from './types'

export function useAiQualityScan() {
  const [status, setStatus] = useState<ScanStatus>('idle')
  const [progress, setProgress] = useState(0)
  const [scannedCount, setScannedCount] = useState(0)
  const [currentFile, setCurrentFile] = useState<string | null>(null)
  const [result, setResult] = useState<AiScanResult | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const cancelRef = useRef(false)
  const faceDetectorRef = useRef<FaceQualityDetector | null>(null)

  const scan = useCallback(async (
    images: string[],
    sensitivity: ScanSensitivity = 'medium'
  ) => {
    cancelRef.current = false
    setStatus('idle')
    setProgress(0)
    setScannedCount(0)
    setCurrentFile(null)
    setResult(null)
    setErrorMsg(null)

    try {
      if (!faceDetectorRef.current) {
        faceDetectorRef.current = new FaceQualityDetector()
      }

      await faceDetectorRef.current.init(setStatus)
      setStatus('scanning')

      const calibration = await loadAdaptiveCalibration()
      const findings: AiFinding[] = []
      let noFaceCount = 0
      let i = 0

      for (; i < images.length; i++) {
        if (cancelRef.current) break

        const path = images[i]
        setCurrentFile(path)
        setProgress(images.length === 0 ? 1 : i / images.length)
        setScannedCount(i)

        try {
          const img = await loadImageElement(path)
          const imageData = await imageDataFromImageElement(img, 512)
          const issues = exposureDetector.detect({ image: imageData, sensitivity, calibration })
          const bitmap = await createResizedBitmap(img, 640)
          let faces: FaceRegion[] = []

          try {
            const faceAnalysis = faceDetectorRef.current.analyze(bitmap, sensitivity)
            if (!faceAnalysis.hasFace) noFaceCount++
            faces = faceAnalysis.faces
            issues.push(...faceAnalysis.issues)
          } finally {
            bitmap.close()
          }

          issues.push(...sharpnessDetector.detect({ image: imageData, sensitivity, calibration, faces }))
          issues.push(...lightingDetector.detect({ image: imageData, sensitivity, calibration, faces }))

          if (issues.length > 0) {
            findings.push({
              path,
              issues,
              detectorVersion: AI_DETECTOR_VERSION,
              modelVersion: 'face_landmarker_float16_v1',
              sensitivity,
            })
          }
        } catch (e) {
          console.warn('[AI Quality Scan] skipping image:', path, e)
        }

        await new Promise(resolve => setTimeout(resolve, 0))
      }

      const cancelled = cancelRef.current
      setResult({
        findings,
        noFaceCount,
        total: cancelled ? i : images.length,
        cancelled,
        sensitivity,
        detectorVersion: AI_DETECTOR_VERSION,
      })
      setStatus(cancelled ? 'cancelled' : 'done')
      setProgress(1)
      setScannedCount(cancelled ? i : images.length)
      setCurrentFile(null)
    } catch (e: unknown) {
      console.error('[AI Quality Scan] fatal error:', e)
      setStatus('error')
      setErrorMsg(e instanceof Error ? e.message : 'Unknown error')
    }
  }, [])

  const cancel = useCallback(() => {
    cancelRef.current = true
  }, [])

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
