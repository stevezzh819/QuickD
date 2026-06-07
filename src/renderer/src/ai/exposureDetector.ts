import type { AiIssue, DecodedImageData, ScanSensitivity } from './types'

interface ExposureThresholds {
  underMean: number
  underShadowRatio: number
  overMean: number
  overHighlightRatio: number
}

export interface ExposureMetrics {
  mean: number
  stdev: number
  shadowRatio: number
  highlightRatio: number
  blackRatio: number
  whiteRatio: number
}

const THRESHOLDS: Record<ScanSensitivity, ExposureThresholds> = {
  low: {
    underMean: 34,
    underShadowRatio: 0.72,
    overMean: 222,
    overHighlightRatio: 0.72,
  },
  medium: {
    underMean: 42,
    underShadowRatio: 0.62,
    overMean: 214,
    overHighlightRatio: 0.62,
  },
  high: {
    underMean: 52,
    underShadowRatio: 0.52,
    overMean: 204,
    overHighlightRatio: 0.52,
  },
}

const TOTAL_FRAME_RATIO = 0.98
const TOTAL_FRAME_STDEV = 5

export function calculateExposureMetrics(image: DecodedImageData): ExposureMetrics {
  const { data } = image
  const pixels = Math.max(1, data.length / 4)

  let sum = 0
  let sumSq = 0
  let shadow = 0
  let highlight = 0
  let black = 0
  let white = 0

  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
    sum += lum
    sumSq += lum * lum
    if (lum < 32) shadow++
    if (lum > 223) highlight++
    if (lum < 5) black++
    if (lum > 250) white++
  }

  const mean = sum / pixels
  const variance = Math.max(0, sumSq / pixels - mean * mean)
  const stdev = Math.sqrt(variance)

  return {
    mean,
    stdev,
    shadowRatio: shadow / pixels,
    highlightRatio: highlight / pixels,
    blackRatio: black / pixels,
    whiteRatio: white / pixels,
  }
}

export function detectExposureIssues(
  image: DecodedImageData,
  sensitivity: ScanSensitivity
): AiIssue[] {
  const metrics = calculateExposureMetrics(image)
  const thresholds = THRESHOLDS[sensitivity]
  const commonMetrics = {
    mean: Number(metrics.mean.toFixed(2)),
    stdev: Number(metrics.stdev.toFixed(2)),
    shadowRatio: Number(metrics.shadowRatio.toFixed(4)),
    highlightRatio: Number(metrics.highlightRatio.toFixed(4)),
    blackRatio: Number(metrics.blackRatio.toFixed(4)),
    whiteRatio: Number(metrics.whiteRatio.toFixed(4)),
  }

  if (metrics.blackRatio >= TOTAL_FRAME_RATIO && metrics.stdev <= TOTAL_FRAME_STDEV) {
    return [{
      type: 'black_frame',
      severity: 'high',
      confidence: Math.min(1, metrics.blackRatio),
      message: 'Almost the entire frame is black.',
      metrics: commonMetrics,
    }]
  }

  if (metrics.whiteRatio >= TOTAL_FRAME_RATIO && metrics.stdev <= TOTAL_FRAME_STDEV) {
    return [{
      type: 'white_frame',
      severity: 'high',
      confidence: Math.min(1, metrics.whiteRatio),
      message: 'Almost the entire frame is white.',
      metrics: commonMetrics,
    }]
  }

  const issues: AiIssue[] = []

  if (metrics.mean <= thresholds.underMean && metrics.shadowRatio >= thresholds.underShadowRatio) {
    issues.push({
      type: 'under_exposed',
      severity: metrics.shadowRatio > 0.78 ? 'high' : 'medium',
      confidence: Math.min(0.96, 0.55 + metrics.shadowRatio * 0.45),
      message: 'The frame is heavily weighted toward blocked shadows.',
      metrics: commonMetrics,
    })
  }

  if (metrics.mean >= thresholds.overMean && metrics.highlightRatio >= thresholds.overHighlightRatio) {
    issues.push({
      type: 'over_exposed',
      severity: metrics.highlightRatio > 0.78 ? 'high' : 'medium',
      confidence: Math.min(0.96, 0.55 + metrics.highlightRatio * 0.45),
      message: 'The frame is heavily weighted toward clipped highlights.',
      metrics: commonMetrics,
    })
  }

  return issues
}
