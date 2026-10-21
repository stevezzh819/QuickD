import { useCallback, useRef, useState } from 'react'
import { createResizedBitmapFromBlob, imageDataFromBlob, loadImageBlob } from './imageData'
import { FaceQualityDetector } from './faceQualityDetector'
import { PoseLandmarkerDetector, type PoseAnalysisResult } from './poseLandmarkerDetector'
import { buildAiScoreModules, flattenModuleScores } from './aiScoring'
import { AI_DETECTOR_VERSION, exposureDetector } from './detectors'
import { calculateExposureMetrics } from './exposureDetector'
import { calculateLightingMetrics, lightingDetector } from './lightingDetector'
import { calculateSharpnessMetrics, sharpnessDetector } from './sharpnessDetector'
import type { AiFinding, AiImageAnalysis, AiIssue, AiScanResult, FaceRegion, FinalAiPrediction, ScanSensitivity, ScanStatus } from './types'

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
  pose?: PoseAnalysisResult,
  subjectSignal?: ReturnType<typeof subjectPresenceSignal>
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
    subjectShadowRatio: Number(lighting.subjectShadowRatio.toFixed(4)),
    subjectHighlightRatio: Number(lighting.subjectHighlightRatio.toFixed(4)),
    backgroundLuminance: Number(lighting.backgroundLuminance.toFixed(2)),
    subjectContrast: Number(lighting.subjectContrast.toFixed(2)),
    faceCount: faces.length,
    poseCount: pose?.poses.length ?? 0,
    largestPoseArea: Number((pose?.largestPoseArea ?? 0).toFixed(4)),
    poseVisibleLandmarks: pose?.visibleLandmarks ?? 0,
    subjectSignalConfidence: Number((subjectSignal?.confidence ?? 0).toFixed(4)),
    intentionalNonHumanSignal: Boolean(subjectSignal?.intentionalNonHuman),
    ...issueScores(issues),
  }
}

function subjectPresenceSignal(
  imageData: { data: Uint8ClampedArray; width: number; height: number },
  faces: FaceRegion[],
  pose: PoseAnalysisResult,
  issues: AiIssue[]
): { hasSignal: boolean; intentionalNonHuman: boolean; confidence: number; reason: string } {
  if (faces.length > 0) {
    const largestFaceArea = Math.max(0, ...faces.map(face => face.area))
    return {
      hasSignal: true,
      intentionalNonHuman: false,
      confidence: Math.min(1, 0.72 + largestFaceArea * 4),
      reason: 'face_detected',
    }
  }

  if (pose.hasPose) {
    return {
      hasSignal: true,
      intentionalNonHuman: false,
      confidence: Math.min(1, 0.68 + pose.largestPoseArea * 2),
      reason: 'body_pose_detected',
    }
  }

  const exposure = calculateExposureMetrics(imageData)
  const sharpness = calculateSharpnessMetrics(imageData, faces)
  const hasSevereBlankFrame = issues.some(issue => issue.type === 'black_frame' || issue.type === 'white_frame')
  const hasTechnicalNoSubject = issues.some(issue => issue.type === 'no_subject')
  const hasIntentionalImageQuality =
    !hasSevereBlankFrame &&
    exposure.mean >= 42 &&
    exposure.mean <= 210 &&
    exposure.stdev >= 24 &&
    sharpness.edgeEnergy >= 7

  return {
    hasSignal: hasIntentionalImageQuality,
    intentionalNonHuman: hasIntentionalImageQuality && !hasTechnicalNoSubject,
    confidence: hasIntentionalImageQuality ? 0.58 : 0,
    reason: hasIntentionalImageQuality ? 'non_human_visual_subject' : 'no_subject_signal',
  }
}

function detectNoSubjectIssue(args: {
  faces: FaceRegion[]
  pose: PoseAnalysisResult
  subjectSignal: ReturnType<typeof subjectPresenceSignal>
  existingIssues: AiIssue[]
}): AiIssue[] {
  if (args.faces.length > 0) return []
  if (args.pose.hasPose) return []
  if (args.subjectSignal.hasSignal) return []
  if (args.subjectSignal.intentionalNonHuman) return []
  if (args.existingIssues.some(issue => issue.type === 'black_frame' || issue.type === 'white_frame' || issue.type === 'no_subject')) return []

  return [{
    type: 'no_subject',
    severity: 'medium',
    confidence: 0.62,
    message: 'No face, body pose, or usable subject signal was detected.',
    metrics: {
      reason: args.subjectSignal.reason,
      faceCount: args.faces.length,
      poseCount: args.pose.poses.length,
      largestPoseArea: Number(args.pose.largestPoseArea.toFixed(4)),
      poseVisibleLandmarks: args.pose.visibleLandmarks,
      subjectSignalConfidence: Number(args.subjectSignal.confidence.toFixed(4)),
    },
  }]
}

function removeNoSubjectIssues(issues: AiIssue[]): void {
  for (let i = issues.length - 1; i >= 0; i--) {
    if (issues[i].type === 'no_subject') issues.splice(i, 1)
  }
}

export function finalRulePrediction(args: {
  issues: AiIssue[]
}): FinalAiPrediction {
  const rejectProbability = Math.max(0, ...args.issues.map(issue => issue.confidence))
  return {
    rejectProbability,
    decision: args.issues.length > 0 ? 'fail' : 'pass',
    reasons: args.issues
      .sort((a, b) => b.confidence - a.confidence)
      .slice(0, 3)
      .map(issue => issue.type),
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
  const poseDetectorRef = useRef<PoseLandmarkerDetector | null>(null)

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
      if (!poseDetectorRef.current) {
        poseDetectorRef.current = new PoseLandmarkerDetector()
      }

      await faceDetectorRef.current.init(setStatus)
      await poseDetectorRef.current.init(setStatus)
      setStatus('scanning')

      const findings: AiFinding[] = []
      const analyses: AiImageAnalysis[] = []
      const scanErrors: Array<{ path: string; message: string }> = []
      let noFaceCount = 0
      let i = 0

      for (; i < images.length; i++) {
        if (cancelRef.current) break

        const path = images[i]
        setCurrentFile(path)
        setProgress(images.length === 0 ? 1 : i / images.length)
        setScannedCount(i)

        try {
          const imageBlob = await loadImageBlob(path)
          const imageData = await imageDataFromBlob(imageBlob, 512)
          const bitmap = await createResizedBitmapFromBlob(imageBlob, 640)
          let issues: AiIssue[] = []
          let faces: FaceRegion[] = []
          let pose: PoseAnalysisResult = { hasPose: false, poses: [], visibleLandmarks: 0, largestPoseArea: 0 }

          try {
            const faceAnalysis = faceDetectorRef.current.analyze(bitmap, sensitivity)
            if (!faceAnalysis.hasFace) noFaceCount++
            faces = faceAnalysis.faces
            issues.push(...faceAnalysis.issues)
            pose = poseDetectorRef.current.analyze(bitmap)
          } finally {
            bitmap.close()
          }

          const subjectSignal = subjectPresenceSignal(imageData, faces, pose, issues)
          const noSubjectIssues = detectNoSubjectIssue({ faces, pose, subjectSignal, existingIssues: issues })
          if (noSubjectIssues.length > 0) {
            issues = noSubjectIssues
            const moduleScores = buildAiScoreModules({ image: imageData, faces, issues, pose, subjectSignal })
            const scores = {
              ...imageScores(imageData, faces, issues, pose, subjectSignal),
              ...flattenModuleScores(moduleScores),
            }
            const finalPrediction = finalRulePrediction({ issues })

            const analysis: AiImageAnalysis = {
              path,
              issues,
              scores,
              moduleScores,
              finalPrediction,
              detectorVersion: AI_DETECTOR_VERSION,
              sensitivity,
            }
            analyses.push(analysis)

            findings.push({
              path,
              issues,
              detectorVersion: AI_DETECTOR_VERSION,
              sensitivity,
            })

            await new Promise(resolve => setTimeout(resolve, 0))
            continue
          }

          issues.push(...exposureDetector.detect({ image: imageData, sensitivity }))
          issues.push(...sharpnessDetector.detect({ image: imageData, sensitivity, faces }))
          issues.push(...lightingDetector.detect({ image: imageData, sensitivity, faces }))
          if (faces.length > 0 || pose.hasPose || subjectSignal.hasSignal || subjectSignal.intentionalNonHuman) {
            removeNoSubjectIssues(issues)
          }
          const moduleScores = buildAiScoreModules({ image: imageData, faces, issues, pose, subjectSignal })
          const scores = {
            ...imageScores(imageData, faces, issues, pose, subjectSignal),
            ...flattenModuleScores(moduleScores),
          }
          const finalPrediction = finalRulePrediction({ issues })

          const analysis: AiImageAnalysis = {
            path,
            issues,
            scores,
            moduleScores,
            finalPrediction,
            detectorVersion: AI_DETECTOR_VERSION,
            sensitivity,
          }
          analyses.push(analysis)

          if (finalPrediction.decision !== 'pass') {
            findings.push({
              path,
              issues,
              detectorVersion: AI_DETECTOR_VERSION,
              sensitivity,
            })
          }
        } catch (e) {
          scanErrors.push({
            path,
            message: e instanceof Error ? e.message : String(e),
          })
          console.warn('[AI Quality Scan] skipping image:', path, e)
        }

        await new Promise(resolve => setTimeout(resolve, 0))
      }

      const cancelled = cancelRef.current
      if (import.meta.env.DEV) {
        console.info('[AI Quality Scan] summary', {
          total: cancelled ? i : images.length,
          decoded: analyses.length,
          skipped: scanErrors.length,
          flagged: findings.length,
          flaggedFiles: findings.map(finding => finding.path.split(/[\\/]/).pop()),
          errors: scanErrors.slice(0, 5).map(error => ({
            file: error.path.split(/[\\/]/).pop(),
            message: error.message,
          })),
        })
      }
      setResult({
        findings,
        analyses,
        noFaceCount,
        skippedCount: scanErrors.length,
        scanErrors,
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
