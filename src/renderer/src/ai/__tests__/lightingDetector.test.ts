import { describe, expect, it } from 'vitest'
import { detectLightingIssues } from '../lightingDetector'
import type { DecodedImageData, FaceRegion, ScanSensitivity } from '../types'

function imageWithSubject(args: {
  background: number
  subject: number
  highlight?: number
  width?: number
  height?: number
}): DecodedImageData {
  const width = args.width ?? 24
  const height = args.height ?? 24
  const data = new Uint8ClampedArray(width * height * 4)

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4
      const inSubject = x >= 4 && x <= 19 && y >= 2 && y <= 22
      const inHighlight = args.highlight !== undefined && x >= 18 && y <= 4
      const value = inHighlight ? args.highlight : inSubject ? args.subject : args.background
      data[offset] = value
      data[offset + 1] = value
      data[offset + 2] = value
      data[offset + 3] = 255
    }
  }

  return { data, width, height }
}

function imageWithCentralRegion(args: {
  background: number
  subject: number
  highlightStripe?: boolean
  width?: number
  height?: number
}): DecodedImageData {
  const width = args.width ?? 40
  const height = args.height ?? 40
  const data = new Uint8ClampedArray(width * height * 4)

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4
      const inSubject = x >= 12 && x <= 27 && y >= 9 && y <= 30
      const inHighlight = args.highlightStripe && y < 2
      const value = inHighlight ? 245 : inSubject ? args.subject : args.background
      data[offset] = value
      data[offset + 1] = value
      data[offset + 2] = value
      data[offset + 3] = 255
    }
  }

  return { data, width, height }
}

const face: FaceRegion = {
  minX: 0.32,
  minY: 0.28,
  maxX: 0.68,
  maxY: 0.7,
  width: 0.36,
  height: 0.42,
  area: 0.1512,
  centerX: 0.5,
  centerY: 0.49,
}

describe('lighting detector', () => {
  it('flags missed flash when the subject is very dark without highlight lift', () => {
    const issues = detectLightingIssues(imageWithSubject({ background: 22, subject: 10 }), 'medium', [face])
    expect(issues.map(issue => issue.type)).toContain('missed_flash')
  })

  it('flags missed flash when a detected face area is too dark relative to the scene', () => {
    const issues = detectLightingIssues(imageWithSubject({ background: 96, subject: 24 }), 'medium', [face])
    expect(issues.map(issue => issue.type)).toContain('missed_flash')
  })

  it('flags subject-level overexposure when the detected subject has clipped highlights', () => {
    const issues = detectLightingIssues(imageWithSubject({ background: 72, subject: 224, highlight: 245 }), 'medium', [face])
    expect(issues.map(issue => issue.type)).toContain('over_exposed')
  })

  it('flags very dark frames with no detected face as no subject', () => {
    const issues = detectLightingIssues(imageWithSubject({ background: 20, subject: 24 }), 'medium', [])
    expect(issues.map(issue => issue.type)).toContain('no_subject')
  })

  it('flags dark no-face frames where the likely subject cannot be identified', () => {
    const issues = detectLightingIssues(imageWithCentralRegion({ background: 24, subject: 36 }), 'medium', [])
    expect(issues.map(issue => issue.type)).toContain('no_subject')
  })

  it('flags missed flash when the likely subject is too dark even when face detection misses', () => {
    const issues = detectLightingIssues(imageWithCentralRegion({ background: 76, subject: 32, highlightStripe: true }), 'medium', [])
    expect(issues.map(issue => issue.type)).toContain('missed_flash')
  })

  it('flags likely subject highlight clipping even when face detection misses', () => {
    const issues = detectLightingIssues(imageWithCentralRegion({ background: 60, subject: 230 }), 'medium', [])
    expect(issues.map(issue => issue.type)).toContain('over_exposed')
  })

  it('does not flag normal low-key images at low sensitivity', () => {
    const issues = detectLightingIssues(
      imageWithSubject({ background: 38, subject: 52, highlight: 180 }),
      'low',
      [face]
    )
    expect(issues).toHaveLength(0)
  })

  it('uses monotonic sensitivity for missed flash detection', () => {
    const image = imageWithSubject({ background: 30, subject: 20 })
    const counts = (['low', 'medium', 'high'] as ScanSensitivity[])
      .map(sensitivity => detectLightingIssues(image, sensitivity, [face]).length)

    expect(counts[2]).toBeGreaterThanOrEqual(counts[1])
    expect(counts[1]).toBeGreaterThanOrEqual(counts[0])
  })
})
