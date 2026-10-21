import { describe, expect, it } from 'vitest'
import { detectCompositionIssuesFromFaces } from '../faceQualityDetector'

function face(minX: number, minY: number, maxX: number, maxY: number) {
  const point = (x: number, y: number) => ({ x, y, z: 0, visibility: 1 })
  const points = Array.from({ length: 478 }, () => point((minX + maxX) / 2, (minY + maxY) / 2))
  points[0] = point(minX, minY)
  points[1] = point(maxX, maxY)
  points[33] = point(minX + 0.25 * (maxX - minX), minY + 0.4 * (maxY - minY))
  points[263] = point(minX + 0.75 * (maxX - minX), minY + 0.4 * (maxY - minY))
  return points
}

describe('composition detector', () => {
  it('does not flag no detected face by itself', () => {
    const issues = detectCompositionIssuesFromFaces([], 'medium')
    expect(issues).toHaveLength(0)
  })

  it('does not flag a face merely touching the frame edge', () => {
    const issues = detectCompositionIssuesFromFaces([face(0.0, 0.2, 0.28, 0.72)], 'medium')
    expect(issues).toHaveLength(0)
  })

  it('flags a heavily cropped half-face at the frame edge', () => {
    const issues = detectCompositionIssuesFromFaces([face(0.0, 0.2, 0.16, 0.72)], 'medium')
    expect(issues.some(issue => issue.metrics?.reason === 'edge_crop')).toBe(true)
  })

  it('does not flag an extremely small face by composition alone', () => {
    const issues = detectCompositionIssuesFromFaces([face(0.5, 0.5, 0.54, 0.56)], 'medium')
    expect(issues).toHaveLength(0)
  })

  it('does not flag a face pushed near the frame edge', () => {
    const issues = detectCompositionIssuesFromFaces([face(0.03, 0.25, 0.21, 0.62)], 'medium')
    expect(issues).toHaveLength(0)
  })

  it('does not flag normal centered portrait composition', () => {
    const issues = detectCompositionIssuesFromFaces([face(0.34, 0.2, 0.66, 0.72)], 'medium')
    expect(issues).toHaveLength(0)
  })

  it('does not flag severe face tilt by composition alone', () => {
    const tilted = face(0.32, 0.2, 0.68, 0.78)
    tilted[33] = { x: 0.38, y: 0.32, z: 0, visibility: 1 }
    tilted[263] = { x: 0.62, y: 0.52, z: 0, visibility: 1 }
    const issues = detectCompositionIssuesFromFaces([tilted], 'medium')
    expect(issues).toHaveLength(0)
  })
})
