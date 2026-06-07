import { describe, expect, it } from 'vitest'
import { calculateExposureMetrics, detectExposureIssues } from '../exposureDetector'
import type { DecodedImageData } from '../types'

function solidImage(value: number, width = 8, height = 8): DecodedImageData {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < data.length; i += 4) {
    data[i] = value
    data[i + 1] = value
    data[i + 2] = value
    data[i + 3] = 255
  }
  return { data, width, height }
}

function mixedImage(values: number[], width = 10): DecodedImageData {
  const height = Math.ceil(values.length / width)
  const data = new Uint8ClampedArray(width * height * 4)
  for (let pixel = 0; pixel < width * height; pixel++) {
    const value = values[pixel] ?? values[values.length - 1]
    const offset = pixel * 4
    data[offset] = value
    data[offset + 1] = value
    data[offset + 2] = value
    data[offset + 3] = 255
  }
  return { data, width, height }
}

describe('exposure detector', () => {
  it('flags totally black frames before generic underexposure', () => {
    const issues = detectExposureIssues(solidImage(0), 'medium')
    expect(issues).toHaveLength(1)
    expect(issues[0].type).toBe('black_frame')
  })

  it('flags totally white frames before generic overexposure', () => {
    const issues = detectExposureIssues(solidImage(255), 'medium')
    expect(issues).toHaveLength(1)
    expect(issues[0].type).toBe('white_frame')
  })

  it('flags heavily underexposed frames', () => {
    const values = [...Array(70).fill(18), ...Array(30).fill(64)]
    const issues = detectExposureIssues(mixedImage(values), 'medium')
    expect(issues.map(issue => issue.type)).toContain('under_exposed')
  })

  it('flags heavily overexposed frames', () => {
    const values = [...Array(70).fill(238), ...Array(30).fill(190)]
    const issues = detectExposureIssues(mixedImage(values), 'medium')
    expect(issues.map(issue => issue.type)).toContain('over_exposed')
  })

  it('does not flag balanced midtone frames', () => {
    const issues = detectExposureIssues(solidImage(128), 'medium')
    expect(issues).toHaveLength(0)
  })

  it('calculates stable luminance metrics', () => {
    const metrics = calculateExposureMetrics(solidImage(32))
    expect(metrics.mean).toBeCloseTo(32)
    expect(metrics.stdev).toBeCloseTo(0)
    expect(metrics.shadowRatio).toBe(0)
  })
})
