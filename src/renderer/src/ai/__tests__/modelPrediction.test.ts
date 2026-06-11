import { describe, expect, it } from 'vitest'
import { mergeModelIssues, modelPredictionToIssues } from '../modelPrediction'
import type { AiModelManifest, AiModelPrediction } from '../types'

const manifest: AiModelManifest = {
  modelVersion: 'quickd-quality-v1',
  runtime: 'onnxruntime-web',
  modelPath: 'quickd-quality-v1.onnx',
  inputSize: 384,
  categories: ['missed_flash', 'blurred'],
  thresholds: {
    rejectProbability: 0.72,
    categories: {
      missed_flash: 0.7,
      blurred: 0.75,
    },
  },
  metrics: {
    validationPrecision: 0,
    validationRecall: 0,
    falsePositiveRate: 0,
  },
  checksum: 'sha256-test',
}

describe('model prediction merger', () => {
  it('converts model predictions into AI issues', () => {
    const prediction: AiModelPrediction = {
      modelVersion: 'quickd-quality-v1',
      rejectProbability: 0.9,
      categories: { missed_flash: 0.84, blurred: 0.2 },
    }

    const issues = modelPredictionToIssues(prediction, manifest)
    expect(issues).toHaveLength(1)
    expect(issues[0].type).toBe('missed_flash')
  })

  it('does not emit issues below reject threshold', () => {
    const issues = modelPredictionToIssues({
      modelVersion: 'quickd-quality-v1',
      rejectProbability: 0.4,
      categories: { missed_flash: 0.99 },
    }, manifest)

    expect(issues).toHaveLength(0)
  })

  it('merges duplicate issue types without duplicating cards', () => {
    const merged = mergeModelIssues([
      { type: 'blurred', severity: 'medium', confidence: 0.62, message: 'Rule blur' },
    ], [
      { type: 'blurred', severity: 'high', confidence: 0.91, message: 'Model blur' },
    ])

    expect(merged).toHaveLength(1)
    expect(merged[0].confidence).toBe(0.91)
    expect(merged[0].metrics?.modelConfidence).toBe(0.91)
  })
})

