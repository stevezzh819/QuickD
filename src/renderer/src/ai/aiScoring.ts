import { calculateExposureMetrics } from './exposureDetector'
import { calculateLightingMetrics } from './lightingDetector'
import { calculateSharpnessMetrics } from './sharpnessDetector'
import type { AiIssue, AiScoreModuleOutput, DecodedImageData, FaceRegion } from './types'
import type { PoseAnalysisResult } from './poseLandmarkerDetector'

function clamp(n: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, n))
}

function round(n: number, digits = 4): number {
  return Number(n.toFixed(digits))
}

function issueConfidence(issues: AiIssue[], types: Set<string>): number {
  return round(Math.max(0, ...issues.filter(issue => types.has(issue.type)).map(issue => issue.confidence)))
}

function normalizedLow(value: number, low: number, high: number): number {
  return clamp((high - value) / Math.max(1, high - low))
}

function normalizedHigh(value: number, low: number, high: number): number {
  return clamp((value - low) / Math.max(1, high - low))
}

export function buildAiScoreModules(args: {
  image: DecodedImageData
  faces: FaceRegion[]
  issues: AiIssue[]
  pose?: PoseAnalysisResult
  subjectSignal?: { hasSignal: boolean; intentionalNonHuman: boolean; confidence: number; reason: string }
}): AiScoreModuleOutput[] {
  const exposure = calculateExposureMetrics(args.image)
  const sharpness = calculateSharpnessMetrics(args.image, args.faces)
  const lighting = calculateLightingMetrics(args.image, args.faces)
  const cvIssueTypes = new Set(['blurred', 'out_of_focus', 'under_exposed', 'over_exposed', 'black_frame', 'white_frame', 'missed_flash', 'no_subject'])
  const faceIssueTypes = new Set(['closed_eyes', 'weird_composition'])

  const blurRisk = Math.max(
    normalizedLow(sharpness.laplacianVariance, 6, 24),
    normalizedLow(sharpness.edgeEnergy, 5, 15)
  )
  const exposureRisk = Math.max(
    normalizedLow(exposure.mean, 28, 72) * exposure.shadowRatio,
    normalizedHigh(exposure.mean, 180, 235) * exposure.highlightRatio,
    exposure.blackRatio,
    exposure.whiteRatio
  )
  const contrastRisk = normalizedLow(exposure.stdev, 8, 42)
  const lightingRisk = normalizedLow(lighting.subjectLuminance, 38, 92) * clamp(lighting.shadowRatio + 0.25)
  const cvConfidence = round(Math.max(blurRisk, exposureRisk, contrastRisk, lightingRisk, issueConfidence(args.issues, cvIssueTypes)))

  const faceConfidence = round(Math.max(
    issueConfidence(args.issues, faceIssueTypes),
    args.faces.length === 0 && !args.pose?.hasPose ? 0.08 : 0
  ))
  const subjectConfidence = round(Math.max(
    args.faces.length > 0 ? 0.9 : 0,
    args.pose?.hasPose ? 0.82 : 0,
    args.subjectSignal?.confidence ?? 0,
    issueConfidence(args.issues, new Set(['no_subject']))
  ))

  const modules: AiScoreModuleOutput[] = [
    {
      id: 'classical_cv',
      label: 'Classical CV',
      version: 'cv-sharpness-exposure-v1',
      available: true,
      confidence: cvConfidence,
      issues: args.issues.filter(issue => cvIssueTypes.has(issue.type)).map(issue => issue.type),
      scores: {
        blurRisk,
        exposureRisk,
        contrastRisk,
        lightingRisk,
        laplacianVariance: round(sharpness.laplacianVariance, 3),
        edgeEnergy: round(sharpness.edgeEnergy, 3),
        mean: round(exposure.mean, 2),
        stdev: round(exposure.stdev, 2),
        shadowRatio: round(exposure.shadowRatio),
        highlightRatio: round(exposure.highlightRatio),
        blackRatio: round(exposure.blackRatio),
        whiteRatio: round(exposure.whiteRatio),
        subjectLuminance: round(lighting.subjectLuminance, 2),
      },
      message: 'Blur, exposure, clipping, contrast, and lighting metrics.',
    },
    {
      id: 'face_quality',
      label: 'Face / Blink',
      version: 'mediapipe-face-landmarker-v1',
      available: true,
      confidence: faceConfidence,
      issues: args.issues.filter(issue => faceIssueTypes.has(issue.type)).map(issue => issue.type),
      scores: {
        faceCount: args.faces.length,
        largestFaceArea: round(Math.max(0, ...args.faces.map(face => face.area))),
        poseCount: args.pose?.poses.length ?? 0,
        largestPoseArea: round(args.pose?.largestPoseArea ?? 0),
        poseVisibleLandmarks: args.pose?.visibleLandmarks ?? 0,
        subjectSignalConfidence: round(args.subjectSignal?.confidence ?? 0),
        subjectSignalReason: args.subjectSignal?.reason ?? '',
      },
      message: `MediaPipe face, blink, face-composition, and pose subject checks. Subject signal ${subjectConfidence}.`,
    },
    {
      id: 'aesthetic',
      label: 'Aesthetic',
      version: 'optional',
      available: false,
      confidence: 0,
      issues: [],
      scores: {},
      message: 'Reserved for optional CLIP aesthetic predictor.',
    },
  ]

  return modules
}

export function flattenModuleScores(modules: AiScoreModuleOutput[]): Record<string, number | string | boolean> {
  const scores: Record<string, number | string | boolean> = {}
  for (const module of modules) {
    scores[`module.${module.id}.available`] = module.available
    scores[`module.${module.id}.confidence`] = module.confidence
    scores[`module.${module.id}.version`] = module.version
    for (const [key, value] of Object.entries(module.scores)) {
      scores[`module.${module.id}.${key}`] = value
    }
  }
  return scores
}
