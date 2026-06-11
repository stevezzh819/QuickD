import { describe, expect, it } from 'vitest'
import { parseAiModelManifest } from '../modelManifest'

const validManifest = {
  modelVersion: 'quickd-quality-v1',
  runtime: 'onnxruntime-web',
  modelPath: 'quickd-quality-v1.onnx',
  inputSize: 384,
  categories: ['low_light', 'missed_flash', 'blurred'],
  thresholds: {
    rejectProbability: 0.72,
  },
  metrics: {
    validationPrecision: 0.8,
    validationRecall: 0.7,
    falsePositiveRate: 0.1,
  },
  checksum: 'sha256-test',
}

describe('AI model manifest parser', () => {
  it('accepts a valid ONNX Runtime Web manifest', () => {
    expect(parseAiModelManifest(validManifest).modelVersion).toBe('quickd-quality-v1')
  })

  it('rejects unsupported categories', () => {
    expect(() => parseAiModelManifest({
      ...validManifest,
      categories: ['not_a_category'],
    })).toThrow(/Unsupported model category/)
  })

  it('rejects invalid thresholds', () => {
    expect(() => parseAiModelManifest({
      ...validManifest,
      thresholds: { rejectProbability: 'high' },
    })).toThrow(/thresholds/)
  })
})

