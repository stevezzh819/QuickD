import { calculateExposureMetrics } from './exposureDetector'
import type { AiDetector, AiIssue, DecodedImageData, FaceRegion, ScanSensitivity } from './types'

interface LightingMetrics {
  mean: number
  shadowRatio: number
  highlightRatio: number
  subjectLuminance: number
  backgroundLuminance: number
  subjectContrast: number
}

interface LightingThresholds {
  maxMean: number
  minShadowRatio: number
  maxSubjectLuminance: number
  maxHighlightRatio: number
  minSubjectContrast: number
}

const THRESHOLDS: Record<ScanSensitivity, LightingThresholds> = {
  low: {
    maxMean: 30,
    minShadowRatio: 0.78,
    maxSubjectLuminance: 42,
    maxHighlightRatio: 0.02,
    minSubjectContrast: -10,
  },
  medium: {
    maxMean: 42,
    minShadowRatio: 0.66,
    maxSubjectLuminance: 56,
    maxHighlightRatio: 0.04,
    minSubjectContrast: -4,
  },
  high: {
    maxMean: 54,
    minShadowRatio: 0.56,
    maxSubjectLuminance: 70,
    maxHighlightRatio: 0.07,
    minSubjectContrast: 4,
  },
}

function luminanceAt(image: DecodedImageData, x: number, y: number): number {
  const offset = (y * image.width + x) * 4
  return 0.2126 * image.data[offset] + 0.7152 * image.data[offset + 1] + 0.0722 * image.data[offset + 2]
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n))
}

function regionAverage(
  image: DecodedImageData,
  region: { minX: number; minY: number; maxX: number; maxY: number }
): number {
  const startX = clamp(Math.floor(region.minX * image.width), 0, image.width - 1)
  const startY = clamp(Math.floor(region.minY * image.height), 0, image.height - 1)
  const endX = clamp(Math.ceil(region.maxX * image.width), startX + 1, image.width)
  const endY = clamp(Math.ceil(region.maxY * image.height), startY + 1, image.height)
  let sum = 0
  let count = 0

  for (let y = startY; y < endY; y++) {
    for (let x = startX; x < endX; x++) {
      sum += luminanceAt(image, x, y)
      count++
    }
  }

  return count > 0 ? sum / count : 0
}

function subjectRegion(face?: FaceRegion): { minX: number; minY: number; maxX: number; maxY: number } {
  if (!face) {
    return { minX: 0.28, minY: 0.22, maxX: 0.72, maxY: 0.78 }
  }

  const padX = face.width * 0.35
  const padY = face.height * 0.5
  return {
    minX: clamp(face.minX - padX, 0, 1),
    minY: clamp(face.minY - padY, 0, 1),
    maxX: clamp(face.maxX + padX, 0, 1),
    maxY: clamp(face.maxY + padY, 0, 1),
  }
}

export function calculateLightingMetrics(image: DecodedImageData, faces: FaceRegion[] = []): LightingMetrics {
  const exposure = calculateExposureMetrics(image)
  const largestFace = faces.length > 0
    ? faces.reduce((best, face) => (face.area > best.area ? face : best), faces[0])
    : undefined
  const subjectLuminance = regionAverage(image, subjectRegion(largestFace))
  const backgroundLuminance = exposure.mean

  return {
    mean: exposure.mean,
    shadowRatio: exposure.shadowRatio,
    highlightRatio: exposure.highlightRatio,
    subjectLuminance,
    backgroundLuminance,
    subjectContrast: subjectLuminance - backgroundLuminance,
  }
}

export function detectLightingIssues(
  image: DecodedImageData,
  sensitivity: ScanSensitivity,
  faces: FaceRegion[] = []
): AiIssue[] {
  const metrics = calculateLightingMetrics(image, faces)
  const threshold = THRESHOLDS[sensitivity]

  const likelyMissedFlash =
    metrics.mean <= threshold.maxMean &&
    metrics.shadowRatio >= threshold.minShadowRatio &&
    metrics.subjectLuminance <= threshold.maxSubjectLuminance &&
    metrics.highlightRatio <= threshold.maxHighlightRatio &&
    metrics.subjectContrast <= threshold.minSubjectContrast

  if (!likelyMissedFlash) return []

  return [{
    type: 'missed_flash',
    severity: metrics.subjectLuminance <= threshold.maxSubjectLuminance * 0.72 ? 'high' : 'medium',
    confidence: clamp(
      0.62 +
      (threshold.maxSubjectLuminance - metrics.subjectLuminance) / Math.max(1, threshold.maxSubjectLuminance) * 0.24 +
      (metrics.shadowRatio - threshold.minShadowRatio) * 0.18,
      0.62,
      0.95
    ),
    message: faces.length > 0
      ? 'The detected subject is very dark with little flash or highlight lift.'
      : 'The likely subject area is very dark with little flash or highlight lift.',
    metrics: {
      detectorVersion: 'lighting-v1',
      mean: Number(metrics.mean.toFixed(2)),
      shadowRatio: Number(metrics.shadowRatio.toFixed(4)),
      highlightRatio: Number(metrics.highlightRatio.toFixed(4)),
      subjectLuminance: Number(metrics.subjectLuminance.toFixed(2)),
      backgroundLuminance: Number(metrics.backgroundLuminance.toFixed(2)),
      subjectContrast: Number(metrics.subjectContrast.toFixed(2)),
    },
  }]
}

export const lightingDetector: AiDetector = {
  id: 'lighting',
  version: 'lighting-v1',
  detect: ({ image, sensitivity, faces }) => detectLightingIssues(image, sensitivity, faces ?? []),
}

