import { describe, expect, it } from 'vitest'
import { finalRulePrediction } from '../useAiQualityScan'
import type { AiIssue } from '../types'

describe('finalRulePrediction', () => {
  it('fails deterministically when hard-rule issues exist', () => {
    const issues: AiIssue[] = [{
      type: 'blurred',
      severity: 'high',
      confidence: 0.88,
      message: 'blurred',
    }]

    expect(finalRulePrediction({ issues })).toEqual({
      rejectProbability: 0.88,
      decision: 'fail',
      reasons: ['blurred'],
    })
  })

  it('passes when no hard-rule issues exist', () => {
    expect(finalRulePrediction({ issues: [] })).toEqual({
      rejectProbability: 0,
      decision: 'pass',
      reasons: [],
    })
  })
})
