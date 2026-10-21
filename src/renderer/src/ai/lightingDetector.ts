import { calculateExposureMetrics } from './exposureDetector'
import type { AiDetector, AiIssue, DecodedImageData, FaceRegion, ScanSensitivity } from './types'

interface LightingMetrics {
  mean: number
  shadowRatio: number
  highlightRatio: number
  subjectLuminance: number
  subjectShadowRatio: number
  subjectHighlightRatio: number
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

function regionLuminanceStats(
  image: DecodedImageData,
  region: { minX: number; minY: number; maxX: number; maxY: number }
): { mean: number; shadowRatio: number; highlightRatio: number } {
  const startX = clamp(Math.floor(region.minX * image.width), 0, image.width - 1)
  const startY = clamp(Math.floor(region.minY * image.height), 0, image.height - 1)
  const endX = clamp(Math.ceil(region.maxX * image.width), startX + 1, image.width)
  const endY = clamp(Math.ceil(region.maxY * image.height), startY + 1, image.height)
  let sum = 0
  let shadow = 0
  let highlight = 0
  let count = 0

  for (let y = startY; y < endY; y++) {
    for (let x = startX; x < endX; x++) {
      const lum = luminanceAt(image, x, y)
      sum += lum
      if (lum < 42) shadow++
      if (lum > 218) highlight++
      count++
    }
  }

  return {
    mean: count > 0 ? sum / count : 0,
    shadowRatio: count > 0 ? shadow / count : 0,
    highlightRatio: count > 0 ? highlight / count : 0,
  }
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
  const subjectStats = regionLuminanceStats(image, subjectRegion(largestFace))
  const subjectLuminance = subjectStats.mean
  const backgroundLuminance = exposure.mean

  return {
    mean: exposure.mean,
    shadowRatio: exposure.shadowRatio,
    highlightRatio: exposure.highlightRatio,
    subjectLuminance,
    subjectShadowRatio: subjectStats.shadowRatio,
    subjectHighlightRatio: subjectStats.highlightRatio,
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
  const noSubjectMean = 38
  const noSubjectShadowRatio = 0.68
  const noSubjectLuminance = 46
  const underSubjectLuminance = 72
  const underSubjectShadowRatio = 0.38
  const underSubjectContrast = -10
  const overSubjectLuminance = 118
  const overSubjectHighlightRatio = 0.16
  const overSubjectContrast = 18
  const issues: AiIssue[] = []
  const commonMetrics = {
    detectorVersion: 'lighting-v2',
    mean: Number(metrics.mean.toFixed(2)),
    shadowRatio: Number(metrics.shadowRatio.toFixed(4)),
    highlightRatio: Number(metrics.highlightRatio.toFixed(4)),
    subjectLuminance: Number(metrics.subjectLuminance.toFixed(2)),
    subjectShadowRatio: Number(metrics.subjectShadowRatio.toFixed(4)),
    subjectHighlightRatio: Number(metrics.subjectHighlightRatio.toFixed(4)),
    backgroundLuminance: Number(metrics.backgroundLuminance.toFixed(2)),
    subjectContrast: Number(metrics.subjectContrast.toFixed(2)),
    faceCount: faces.length,
  }

  const likelyNoSubject =
    faces.length === 0 &&
    metrics.mean <= noSubjectMean &&
    metrics.shadowRatio >= noSubjectShadowRatio &&
    metrics.highlightRatio <= 0.025 &&
    metrics.subjectLuminance <= noSubjectLuminance

  if (likelyNoSubject) {
    issues.push({
      type: 'no_subject',
      severity: metrics.mean <= 24 ? 'high' : 'medium',
      confidence: clamp(0.68 + (0.82 - metrics.shadowRatio) * 0.12 + (46 - metrics.subjectLuminance) / 120, 0.68, 0.94),
      message: 'No clear usable subject is visible in the frame.',
      metrics: commonMetrics,
    })
  }

  const fallbackDarkNoSubject =
    faces.length === 0 &&
    metrics.mean <= 34 &&
    metrics.shadowRatio >= 0.68 &&
    metrics.subjectLuminance <= 44 &&
    metrics.subjectShadowRatio >= 0.62 &&
    metrics.highlightRatio <= 0.025

  if (!likelyNoSubject && fallbackDarkNoSubject) {
    issues.push({
      type: 'no_subject',
      severity: metrics.mean <= 26 ? 'high' : 'medium',
      confidence: clamp(0.68 + (44 - metrics.subjectLuminance) / 160 + (metrics.shadowRatio - 0.68) * 0.24, 0.68, 0.9),
      message: 'The frame is too dark to identify a usable subject.',
      metrics: commonMetrics,
    })
  }

  const subjectUnderexposed =
    faces.length > 0 &&
    metrics.subjectLuminance <= underSubjectLuminance &&
    metrics.subjectShadowRatio >= underSubjectShadowRatio &&
    metrics.subjectContrast <= underSubjectContrast

  if (subjectUnderexposed) {
    issues.push({
      type: 'missed_flash',
      severity: metrics.subjectLuminance <= 48 || metrics.subjectShadowRatio >= 0.58 ? 'high' : 'medium',
      confidence: clamp(
        0.62 +
        (72 - metrics.subjectLuminance) / 120 +
        metrics.subjectShadowRatio * 0.22 +
        Math.max(0, -metrics.subjectContrast) / 220,
        0.62,
        0.96
      ),
      message: 'The detected subject is too dark compared with the environment, suggesting missed flash or insufficient fill light.',
      metrics: {
        ...commonMetrics,
        reason: 'subject_too_dark_relative_to_scene',
      },
    })
  }

  const fallbackSubjectUnderexposed =
    faces.length === 0 &&
    metrics.mean <= 82 &&
    metrics.subjectLuminance <= 55 &&
    metrics.subjectShadowRatio >= 0.62 &&
    (metrics.subjectContrast >= -8 || metrics.highlightRatio >= 0.005)

  if (fallbackSubjectUnderexposed) {
    issues.push({
      type: 'missed_flash',
      severity: metrics.subjectLuminance <= 38 || metrics.subjectShadowRatio >= 0.72 ? 'high' : 'medium',
      confidence: clamp(
        0.64 +
        (55 - metrics.subjectLuminance) / 140 +
        (metrics.subjectShadowRatio - 0.62) * 0.28,
        0.64,
        0.92
      ),
      message: 'The likely subject area is too dark compared with the environment, suggesting missed flash or insufficient fill light.',
      metrics: {
        ...commonMetrics,
        reason: 'center_subject_too_dark_relative_to_scene',
      },
    })
  }

  const subjectOverexposed =
    faces.length > 0 &&
    metrics.subjectLuminance >= overSubjectLuminance &&
    metrics.subjectHighlightRatio >= overSubjectHighlightRatio &&
    metrics.subjectContrast >= overSubjectContrast

  if (subjectOverexposed) {
    issues.push({
      type: 'over_exposed',
      severity: metrics.subjectHighlightRatio >= 0.28 ? 'high' : 'medium',
      confidence: clamp(
        0.6 +
        metrics.subjectHighlightRatio * 0.45 +
        (metrics.subjectLuminance - 118) / 180 +
        metrics.subjectContrast / 260,
        0.6,
        0.95
      ),
      message: 'The detected subject has strong clipped highlights.',
      metrics: commonMetrics,
    })
  }

  const fallbackSubjectOverexposed =
    faces.length === 0 &&
    metrics.subjectLuminance >= 115 &&
    metrics.subjectHighlightRatio >= 0.22 &&
    metrics.subjectContrast >= 35

  if (fallbackSubjectOverexposed) {
    issues.push({
      type: 'over_exposed',
      severity: metrics.subjectHighlightRatio >= 0.32 ? 'high' : 'medium',
      confidence: clamp(
        0.64 +
        metrics.subjectHighlightRatio * 0.34 +
        (metrics.subjectContrast - 35) / 240,
        0.64,
        0.92
      ),
      message: 'The likely subject area has clipped highlight detail.',
      metrics: {
        ...commonMetrics,
        reason: 'center_subject_fallback',
      },
    })
  }

  const likelyMissedFlash =
    metrics.mean <= threshold.maxMean &&
    metrics.shadowRatio >= threshold.minShadowRatio &&
    metrics.subjectLuminance <= threshold.maxSubjectLuminance &&
    metrics.highlightRatio <= threshold.maxHighlightRatio &&
    metrics.subjectContrast <= threshold.minSubjectContrast

  if (!likelyMissedFlash || issues.some(issue => issue.type === 'missed_flash')) return issues

  issues.push({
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
    metrics: commonMetrics,
  })

  return issues
}

export const lightingDetector: AiDetector = {
  id: 'lighting',
  version: 'lighting-v2',
  detect: ({ image, sensitivity, faces }) => detectLightingIssues(image, sensitivity, faces ?? []),
}
