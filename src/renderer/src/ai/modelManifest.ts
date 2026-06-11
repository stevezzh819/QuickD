import type { AiModelManifest, HumanAiCategory } from './types'

const VALID_CATEGORIES = new Set<Exclude<HumanAiCategory, 'pass' | 'other'>>([
  'low_light',
  'closed_eyes',
  'over_exposed',
  'under_exposed',
  'black_frame',
  'white_frame',
  'weird_composition',
  'blurred',
  'out_of_focus',
  'missed_flash',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

export function parseAiModelManifest(value: unknown): AiModelManifest {
  if (!isRecord(value)) throw new Error('Model manifest must be an object')
  if (typeof value.modelVersion !== 'string' || value.modelVersion.length === 0) {
    throw new Error('Model manifest is missing modelVersion')
  }
  if (value.runtime !== 'onnxruntime-web') {
    throw new Error('Model manifest runtime must be onnxruntime-web')
  }
  if (typeof value.modelPath !== 'string' || !value.modelPath.endsWith('.onnx')) {
    throw new Error('Model manifest modelPath must point to an ONNX file')
  }
  if (!isFiniteNumber(value.inputSize) || value.inputSize < 64 || value.inputSize > 1024) {
    throw new Error('Model manifest inputSize is invalid')
  }
  if (!Array.isArray(value.categories) || value.categories.length === 0) {
    throw new Error('Model manifest categories must be a non-empty array')
  }
  const categories = value.categories.map(category => {
    if (typeof category !== 'string' || !VALID_CATEGORIES.has(category as Exclude<HumanAiCategory, 'pass' | 'other'>)) {
      throw new Error(`Unsupported model category: ${String(category)}`)
    }
    return category as Exclude<HumanAiCategory, 'pass' | 'other'>
  })

  if (!isRecord(value.thresholds) || !isFiniteNumber(value.thresholds.rejectProbability)) {
    throw new Error('Model manifest thresholds.rejectProbability is invalid')
  }
  if (!isRecord(value.metrics)) throw new Error('Model manifest metrics are missing')
  for (const key of ['validationPrecision', 'validationRecall', 'falsePositiveRate']) {
    if (!isFiniteNumber(value.metrics[key])) throw new Error(`Model manifest metric ${key} is invalid`)
  }
  if (typeof value.checksum !== 'string' || value.checksum.length === 0) {
    throw new Error('Model manifest checksum is missing')
  }

  return {
    modelVersion: value.modelVersion,
    runtime: 'onnxruntime-web',
    modelPath: value.modelPath,
    inputSize: value.inputSize,
    categories,
    thresholds: {
      rejectProbability: value.thresholds.rejectProbability,
      categories: isRecord(value.thresholds.categories)
        ? value.thresholds.categories as AiModelManifest['thresholds']['categories']
        : undefined,
    },
    metrics: {
      validationPrecision: value.metrics.validationPrecision,
      validationRecall: value.metrics.validationRecall,
      falsePositiveRate: value.metrics.falsePositiveRate,
    },
    checksum: value.checksum,
  }
}

