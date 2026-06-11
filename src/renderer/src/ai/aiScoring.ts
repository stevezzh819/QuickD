import { calculateExposureMetrics } from './exposureDetector'
import { calculateLightingMetrics } from './lightingDetector'
import { calculateSharpnessMetrics } from './sharpnessDetector'
import type { IqaRuntimeScore } from './iqaRuntime'
import type { AiIssue, AiModelPrediction, AiScoreModuleOutput, DecodedImageData, FaceRegion } from './types'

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
  modelPrediction?: AiModelPrediction | null
  iqaScore?: IqaRuntimeScore | null
}): AiScoreModuleOutput[] {
  const exposure = calculateExposureMetrics(args.image)
  const sharpness = calculateSharpnessMetrics(args.image, args.faces)
  const lighting = calculateLightingMetrics(args.image, args.faces)
  const cvIssueTypes = new Set(['blurred', 'out_of_focus', 'under_exposed', 'over_exposed', 'black_frame', 'white_frame', 'missed_flash'])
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
    args.faces.length === 0 ? 0.18 : 0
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
      },
      message: 'MediaPipe face, blink, and face-composition checks.',
    },
    {
      id: 'onnx_quality',
      label: 'ONNX Quality',
      version: args.modelPrediction?.modelVersion ?? 'not-loaded',
      available: Boolean(args.modelPrediction),
      confidence: round(args.modelPrediction?.rejectProbability ?? 0),
      issues: [],
      scores: {
        rejectProbability: round(args.modelPrediction?.rejectProbability ?? 0),
        ...Object.fromEntries(
          Object.entries(args.modelPrediction?.categories ?? {}).map(([key, value]) => [key, round(value ?? 0)])
        ),
      },
      message: args.modelPrediction ? 'Bundled ONNX quality model output.' : 'No bundled ONNX quality model is installed yet.',
    },
    {
      id: 'iqa',
      label: 'IQA Model',
      version: args.iqaScore?.version ?? 'pyiqa-niqe-brisque-v1',
      available: Boolean(args.iqaScore?.available),
      confidence: round(args.iqaScore?.scores.iqaRisk ?? 0),
      issues: [],
      scores: {
        niqe: round(args.iqaScore?.scores.niqe ?? 0, 4),
        brisque: round(args.iqaScore?.scores.brisque ?? 0, 4),
        niqeRisk: round(args.iqaScore?.scores.niqeRisk ?? 0, 4),
        brisqueRisk: round(args.iqaScore?.scores.brisqueRisk ?? 0, 4),
        iqaRisk: round(args.iqaScore?.scores.iqaRisk ?? 0, 4),
        error: args.iqaScore?.error ?? '',
      },
      message: args.iqaScore?.available
        ? 'pyiqa no-reference IQA using NIQE and BRISQUE.'
        : 'pyiqa is unavailable or still not installed for this machine.',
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
