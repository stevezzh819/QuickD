import type {
  AiDetector,
  AiIssue,
  DecodedImageData,
  FaceRegion,
  ScanSensitivity,
} from './types'

interface SharpnessMetrics {
  laplacianVariance: number
  edgeEnergy: number
  frameSharpness: number
  centerSharpness: number
  faceSharpness?: number
  faceArea?: number
}

interface SharpnessThresholds {
  blurVariance: number
  blurEdgeEnergy: number
  softMotionVariance: number
  softMotionEdgeEnergy: number
  focusRatio: number
  minSubjectSharpness: number
  softFaceSharpness: number
}

const THRESHOLDS: Record<ScanSensitivity, SharpnessThresholds> = {
  low: {
    blurVariance: 6,
    blurEdgeEnergy: 5,
    softMotionVariance: 430,
    softMotionEdgeEnergy: 17,
    focusRatio: 0.32,
    minSubjectSharpness: 5,
    softFaceSharpness: 8,
  },
  medium: {
    blurVariance: 10,
    blurEdgeEnergy: 7,
    softMotionVariance: 650,
    softMotionEdgeEnergy: 14,
    focusRatio: 0.42,
    minSubjectSharpness: 7,
    softFaceSharpness: 13,
  },
  high: {
    blurVariance: 16,
    blurEdgeEnergy: 10,
    softMotionVariance: 820,
    softMotionEdgeEnergy: 11,
    focusRatio: 0.52,
    minSubjectSharpness: 10,
    softFaceSharpness: 14,
  },
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n))
}

function luminanceAt(image: DecodedImageData, x: number, y: number): number {
  const offset = (y * image.width + x) * 4
  return 0.2126 * image.data[offset] + 0.7152 * image.data[offset + 1] + 0.0722 * image.data[offset + 2]
}

function regionBounds(
  image: DecodedImageData,
  region?: FaceRegion | { minX: number; minY: number; maxX: number; maxY: number }
): { startX: number; startY: number; endX: number; endY: number } {
  if (!region) {
    const marginX = Math.floor(image.width * 0.25)
    const marginY = Math.floor(image.height * 0.25)
    return {
      startX: marginX,
      startY: marginY,
      endX: image.width - marginX,
      endY: image.height - marginY,
    }
  }

  return {
    startX: clamp(Math.floor(region.minX * image.width), 1, image.width - 2),
    startY: clamp(Math.floor(region.minY * image.height), 1, image.height - 2),
    endX: clamp(Math.ceil(region.maxX * image.width), 2, image.width - 1),
    endY: clamp(Math.ceil(region.maxY * image.height), 2, image.height - 1),
  }
}

export function calculateSharpnessMetrics(image: DecodedImageData, faces: FaceRegion[] = []): SharpnessMetrics {
  let lapSum = 0
  let lapSumSq = 0
  let absLapSum = 0
  let edgeSum = 0
  let count = 0

  for (let y = 1; y < image.height - 1; y++) {
    for (let x = 1; x < image.width - 1; x++) {
      const center = luminanceAt(image, x, y)
      const left = luminanceAt(image, x - 1, y)
      const right = luminanceAt(image, x + 1, y)
      const top = luminanceAt(image, x, y - 1)
      const bottom = luminanceAt(image, x, y + 1)
      const lap = 4 * center - left - right - top - bottom
      lapSum += lap
      lapSumSq += lap * lap
      absLapSum += Math.abs(lap)
      edgeSum += Math.abs(right - left) + Math.abs(bottom - top)
      count++
    }
  }

  const mean = count > 0 ? lapSum / count : 0
  const laplacianVariance = count > 0 ? Math.max(0, lapSumSq / count - mean * mean) : 0
  const edgeEnergy = count > 0 ? edgeSum / count : 0
  const frameSharpness = count > 0 ? absLapSum / count : 0
  const centerSharpness = calculateRegionSharpness(image)

  const largestFace = faces.length > 0
    ? faces.reduce((best, face) => (face.area > best.area ? face : best), faces[0])
    : null

  return {
    laplacianVariance,
    edgeEnergy,
    frameSharpness,
    centerSharpness,
    faceSharpness: largestFace ? calculateRegionSharpness(image, largestFace) : undefined,
    faceArea: largestFace?.area,
  }
}

export function calculateRegionSharpness(
  image: DecodedImageData,
  region?: FaceRegion | { minX: number; minY: number; maxX: number; maxY: number }
): number {
  const { startX, startY, endX, endY } = regionBounds(image, region)
  let sum = 0
  let count = 0

  for (let y = startY; y < endY; y++) {
    for (let x = startX; x < endX; x++) {
      const center = luminanceAt(image, x, y)
      const left = luminanceAt(image, x - 1, y)
      const right = luminanceAt(image, x + 1, y)
      const top = luminanceAt(image, x, y - 1)
      const bottom = luminanceAt(image, x, y + 1)
      sum += Math.abs(4 * center - left - right - top - bottom)
      count++
    }
  }

  return count > 0 ? sum / count : 0
}

export function detectSharpnessIssues(
  image: DecodedImageData,
  sensitivity: ScanSensitivity,
  faces: FaceRegion[] = []
): AiIssue[] {
  const metrics = calculateSharpnessMetrics(image, faces)
  const thresholds = THRESHOLDS[sensitivity]
  const blurVariance = thresholds.blurVariance
  const blurEdgeEnergy = thresholds.blurEdgeEnergy
  const softMotionVariance = thresholds.softMotionVariance
  const softMotionEdgeEnergy = thresholds.softMotionEdgeEnergy
  const minSubjectSharpness = thresholds.minSubjectSharpness
  const softFaceSharpness = thresholds.softFaceSharpness
  const commonMetrics = {
    detectorVersion: 'sharpness-v1',
    laplacianVariance: Number(metrics.laplacianVariance.toFixed(3)),
    edgeEnergy: Number(metrics.edgeEnergy.toFixed(3)),
    frameSharpness: Number(metrics.frameSharpness.toFixed(3)),
    centerSharpness: Number(metrics.centerSharpness.toFixed(3)),
    faceSharpness: metrics.faceSharpness === undefined ? '' : Number(metrics.faceSharpness.toFixed(3)),
    faceArea: metrics.faceArea === undefined ? '' : Number(metrics.faceArea.toFixed(4)),
    blurThreshold: Number(blurVariance.toFixed(3)),
    edgeThreshold: Number(blurEdgeEnergy.toFixed(3)),
    softMotionVarianceThreshold: Number(softMotionVariance.toFixed(3)),
    softMotionEdgeThreshold: Number(softMotionEdgeEnergy.toFixed(3)),
    softFaceThreshold: Number(softFaceSharpness.toFixed(3)),
  }

  const issues: AiIssue[] = []
  const isGloballyBlurred = metrics.laplacianVariance < blurVariance && metrics.edgeEnergy < blurEdgeEnergy
  const isSoftMotionBlur =
    metrics.laplacianVariance < softMotionVariance &&
    metrics.edgeEnergy >= softMotionEdgeEnergy &&
    metrics.centerSharpness >= 7

  if (isGloballyBlurred) {
    issues.push({
      type: 'blurred',
      severity: metrics.laplacianVariance < blurVariance * 0.58 ? 'high' : 'medium',
      confidence: clamp(0.62 + (blurVariance - metrics.laplacianVariance) / Math.max(1, blurVariance) * 0.35, 0.62, 0.97),
      message: 'The frame has very low edge detail and appears blurred.',
      metrics: commonMetrics,
    })
  }

  if (!isGloballyBlurred && isSoftMotionBlur) {
    issues.push({
      type: 'blurred',
      severity: metrics.laplacianVariance < softMotionVariance * 0.72 ? 'high' : 'medium',
      confidence: clamp(
        0.66 + (softMotionVariance - metrics.laplacianVariance) / Math.max(1, softMotionVariance) * 0.2,
        0.66,
        0.91
      ),
      message: 'The frame has smeared detail consistent with motion blur or missed focus.',
      metrics: {
        ...commonMetrics,
        reason: 'soft_motion_band',
      },
    })
  }

  const subjectSharpness = metrics.faceSharpness ?? metrics.centerSharpness
  const sceneSharpness = Math.max(metrics.frameSharpness, 1)
  const focusRatio = subjectSharpness / sceneSharpness
  const focusThreshold = thresholds.focusRatio
  const hasSubjectSignal = metrics.faceSharpness !== undefined

  const isSoftDetectedSubject =
    hasSubjectSignal &&
    !isGloballyBlurred &&
    (
      (subjectSharpness < minSubjectSharpness && focusRatio < focusThreshold) ||
      (subjectSharpness < softFaceSharpness && focusRatio < 1.1)
    )

  if (isSoftDetectedSubject) {
    issues.push({
      type: 'out_of_focus',
      severity: subjectSharpness < minSubjectSharpness * 0.7 ? 'high' : 'medium',
      confidence: clamp(0.58 + (focusThreshold - focusRatio) * 0.45, 0.58, 0.94),
      message: metrics.faceSharpness === undefined
        ? 'The center subject area appears softer than the rest of the frame.'
        : 'A detected face appears softer than the rest of the frame.',
      metrics: {
        ...commonMetrics,
        focusRatio: Number(focusRatio.toFixed(4)),
        focusRatioThreshold: Number(focusThreshold.toFixed(4)),
        subjectSharpnessThreshold: Number(minSubjectSharpness.toFixed(3)),
        subjectSource: metrics.faceSharpness === undefined ? 'center' : 'face',
      },
    })
  }

  return issues
}

export const sharpnessDetector: AiDetector = {
  id: 'sharpness',
  version: 'sharpness-v1',
  detect: ({ image, sensitivity, faces }) =>
    detectSharpnessIssues(image, sensitivity, faces ?? []),
}
