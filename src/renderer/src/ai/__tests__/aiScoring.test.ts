import { describe, expect, it } from 'vitest'
import { buildAiScoreModules, flattenModuleScores } from '../aiScoring'
import type { DecodedImageData } from '../types'

function flatImage(width: number, height: number, value: number): DecodedImageData {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < data.length; i += 4) {
    data[i] = value
    data[i + 1] = value
    data[i + 2] = value
    data[i + 3] = 255
  }
  return { data, width, height }
}

describe('aiScoring', () => {
  it('emits separate module outputs and flattened training scores', () => {
    const modules = buildAiScoreModules({
      image: flatImage(24, 24, 8),
      faces: [],
      issues: [{
        type: 'under_exposed',
        severity: 'high',
        confidence: 0.9,
        message: 'dark',
      }],
    })
    const scores = flattenModuleScores(modules)

    expect(modules.map(module => module.id)).toEqual([
      'classical_cv',
      'face_quality',
      'aesthetic',
    ])
    expect(modules.find(module => module.id === 'classical_cv')?.confidence).toBeGreaterThan(0)
    expect(scores['module.classical_cv.confidence']).toBeTypeOf('number')
    expect(scores['module.face_quality.version']).toBe('mediapipe-face-landmarker-v1')
  })
})
