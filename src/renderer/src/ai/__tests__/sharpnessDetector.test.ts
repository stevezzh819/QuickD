import { describe, expect, it } from 'vitest'
import { calculateSharpnessMetrics, detectSharpnessIssues } from '../sharpnessDetector'
import type { DecodedImageData, FaceRegion, ScanSensitivity } from '../types'

function imageFromValues(values: number[][]): DecodedImageData {
  const height = values.length
  const width = values[0].length
  const data = new Uint8ClampedArray(width * height * 4)

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4
      const value = values[y][x]
      data[offset] = value
      data[offset + 1] = value
      data[offset + 2] = value
      data[offset + 3] = 255
    }
  }

  return { data, width, height }
}

function checkerImage(size = 32): DecodedImageData {
  return imageFromValues(Array.from({ length: size }, (_row, y) =>
    Array.from({ length: size }, (_col, x) => ((x + y) % 2 === 0 ? 20 : 235))
  ))
}

function softGradient(size = 32): DecodedImageData {
  return imageFromValues(Array.from({ length: size }, (_row, y) =>
    Array.from({ length: size }, (_col, x) => 104 + Math.round((x + y) / (size * 2) * 28))
  ))
}

function focusedBackgroundSoftFace(size = 40): DecodedImageData {
  return imageFromValues(Array.from({ length: size }, (_row, y) =>
    Array.from({ length: size }, (_col, x) => {
      const inFace = x >= 14 && x <= 25 && y >= 12 && y <= 27
      if (inFace) return 118 + Math.round((x + y) / (size * 2) * 10)
      return (x + y) % 2 === 0 ? 12 : 242
    })
  ))
}

const face: FaceRegion = {
  minX: 0.35,
  minY: 0.3,
  maxX: 0.65,
  maxY: 0.7,
  width: 0.3,
  height: 0.4,
  area: 0.12,
  centerX: 0.5,
  centerY: 0.5,
}

describe('sharpness detector', () => {
  it('flags synthetic blurred frames', () => {
    const issues = detectSharpnessIssues(softGradient(), 'medium')
    expect(issues.map(issue => issue.type)).toContain('blurred')
  })

  it('does not flag sharp high-edge controls', () => {
    const issues = detectSharpnessIssues(checkerImage(), 'medium')
    expect(issues).toHaveLength(0)
  })

  it('flags a soft detected face against a sharp frame as out of focus', () => {
    const issues = detectSharpnessIssues(focusedBackgroundSoftFace(), 'medium', [face])
    expect(issues.map(issue => issue.type)).toContain('out_of_focus')
  })

  it('uses monotonic sensitivity for blur detection', () => {
    const image = softGradient()
    const counts = (['low', 'medium', 'high'] as ScanSensitivity[])
      .map(sensitivity => detectSharpnessIssues(image, sensitivity).length)

    expect(counts[2]).toBeGreaterThanOrEqual(counts[1])
    expect(counts[1]).toBeGreaterThanOrEqual(counts[0])
  })

  it('calculates higher sharpness for checker images than gradients', () => {
    expect(calculateSharpnessMetrics(checkerImage()).laplacianVariance)
      .toBeGreaterThan(calculateSharpnessMetrics(softGradient()).laplacianVariance)
  })
})

