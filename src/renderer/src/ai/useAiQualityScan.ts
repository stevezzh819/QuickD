import { useCallback, useRef, useState } from 'react'
import { createResizedBitmap, imageDataFromImageElement, loadImageElement } from './imageData'
import { FaceQualityDetector } from './faceQualityDetector'
import { loadAdaptiveCalibration } from './adaptiveFeedback'
import { buildAiScoreModules, flattenModuleScores } from './aiScoring'
import { AI_DETECTOR_VERSION, exposureDetector } from './detectors'
import { calculateExposureMetrics } from './exposureDetector'
import { calculateLightingMetrics, lightingDetector } from './lightingDetector'
import { scoreIqaImage } from './iqaRuntime'
import { mergeModelIssues, modelPredictionToIssues } from './modelPrediction'
import { loadOnnxQualityModel } from './onnxQualityModel'
import { calculateSharpnessMetrics, sharpnessDetector } from './sharpnessDetector'
import type { AiFinding, AiImageAnalysis, AiIssue, AiModelPrediction, AiScanResult, FaceRegion, ScanSensitivity, ScanStatus } from './types'

function issueScores(issues: AiIssue[]): Record<string, number | string | boolean> {
  const scores: Record<string, number | string | boolean> = {}
  for (const issue of issues) {
    scores[`${issue.type}.confidence`] = Number(issue.confidence.toFixed(4))
    for (const [key, value] of Object.entries(issue.metrics ?? {})) {
      scores[`${issue.type}.${key}`] = value
    }
  }
  return scores
}

function imageScores(
  imageData: { data: Uint8ClampedArray; width: number; height: number },
  faces: FaceRegion[],
  issues: AiIssue[],
  modelPrediction?: AiModelPrediction
): Record<string, number | string | boolean> {
  const exposure = calculateExposureMetrics(imageData)
  const sharpness = calculateSharpnessMetrics(imageData, faces)
  const lighting = calculateLightingMetrics(imageData, faces)

  return {
    mean: Number(exposure.mean.toFixed(2)),
    stdev: Number(exposure.stdev.toFixed(2)),
    shadowRatio: Number(exposure.shadowRatio.toFixed(4)),
    highlightRatio: Number(exposure.highlightRatio.toFixed(4)),
    blackRatio: Number(exposure.blackRatio.toFixed(4)),
    whiteRatio: Number(exposure.whiteRatio.toFixed(4)),
    laplacianVariance: Number(sharpness.laplacianVariance.toFixed(3)),
    edgeEnergy: Number(sharpness.edgeEnergy.toFixed(3)),
    frameSharpness: Number(sharpness.frameSharpness.toFixed(3)),
    centerSharpness: Number(sharpness.centerSharpness.toFixed(3)),
    faceSharpness: sharpness.faceSharpness === undefined ? '' : Number(sharpness.faceSharpness.toFixed(3)),
    faceArea: sharpness.faceArea === undefined ? '' : Number(sharpness.faceArea.toFixed(4)),
    subjectLuminance: Number(lighting.subjectLuminance.toFixed(2)),
    backgroundLuminance: Number(lighting.backgroundLuminance.toFixed(2)),
    subjectContrast: Number(lighting.subjectContrast.toFixed(2)),
    faceCount: faces.length,
    ...(modelPrediction
      ? {
        rejectProbability: Number(modelPrediction.rejectProbability.toFixed(4)),
        modelVersion: modelPrediction.modelVersion,
        ...Object.fromEntries(
          Object.entries(modelPrediction.categories)
            .map(([category, value]) => [`model.${category}`, Number((value ?? 0).toFixed(4))])
        ),
      }
      : {}),
    ...issueScores(issues),
  }
}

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
      const qualityModel = await loadOnnxQualityModel()
      const findings: AiFinding[] = []
      const analyses: AiImageAnalysis[] = []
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
          let issues = exposureDetector.detect({ image: imageData, sensitivity, calibration })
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
          const modelPrediction = qualityModel ? await qualityModel.predict(imageData) : null
          if (qualityModel && modelPrediction) {
            issues = mergeModelIssues(issues, modelPredictionToIssues(modelPrediction, qualityModel.manifest))
          }
          const iqaScore = await scoreIqaImage(path)
          const moduleScores = buildAiScoreModules({ image: imageData, faces, issues, modelPrediction, iqaScore })

          const analysis: AiImageAnalysis = {
            path,
            issues,
            scores: {
              ...imageScores(imageData, faces, issues, modelPrediction ?? undefined),
              ...flattenModuleScores(moduleScores),
            },
            moduleScores,
            modelPrediction: modelPrediction ?? undefined,
            detectorVersion: AI_DETECTOR_VERSION,
            modelVersion: modelPrediction?.modelVersion ?? 'face_landmarker_float16_v1',
            sensitivity,
          }
          analyses.push(analysis)

          if (issues.length > 0) {
            findings.push({
              path,
              issues,
              detectorVersion: AI_DETECTOR_VERSION,
              modelVersion: modelPrediction?.modelVersion ?? 'face_landmarker_float16_v1',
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
        analyses,
        noFaceCount,
        total: cancelled ? i : images.length,
        cancelled,
        sensitivity,
        detectorVersion: AI_DETECTOR_VERSION,
        modelVersion: qualityModel?.manifest.modelVersion,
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
