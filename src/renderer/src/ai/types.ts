export type AiIssueType =
  | 'closed_eyes'
  | 'over_exposed'
  | 'under_exposed'
  | 'black_frame'
  | 'white_frame'
  | 'weird_composition'
  | 'blurred'
  | 'out_of_focus'
  | 'missed_flash'

export type AiSeverity = 'low' | 'medium' | 'high'

export type ScanSensitivity = 'low' | 'medium' | 'high'

export type ScanStatus =
  | 'idle'
  | 'downloading-model'
  | 'loading-model'
  | 'scanning'
  | 'done'
  | 'cancelled'
  | 'error'

export interface AiIssue {
  type: AiIssueType
  severity: AiSeverity
  confidence: number
  message: string
  metrics?: Record<string, number | string | boolean>
}

export interface AiFinding {
  path: string
  issues: AiIssue[]
  detectorVersion?: string
  modelVersion?: string
  sensitivity?: ScanSensitivity
}

export interface AiScanResult {
  findings: AiFinding[]
  noFaceCount: number
  total: number
  cancelled: boolean
  sensitivity: ScanSensitivity
  detectorVersion: string
}

export interface DecodedImageData {
  data: Uint8ClampedArray
  width: number
  height: number
}

export const ISSUE_LABEL: Record<AiIssueType, string> = {
  closed_eyes: 'Closed eyes',
  over_exposed: 'Overexposed',
  under_exposed: 'Underexposed',
  black_frame: 'Black frame',
  white_frame: 'White frame',
  weird_composition: 'Composition',
  blurred: 'Blurred',
  out_of_focus: 'Out of focus',
  missed_flash: 'Missed flash',
}

export const ISSUE_SHORT_LABEL: Record<AiIssueType, string> = {
  closed_eyes: 'BLINK',
  over_exposed: 'OVER',
  under_exposed: 'UNDER',
  black_frame: 'BLACK',
  white_frame: 'WHITE',
  weird_composition: 'COMP',
  blurred: 'BLUR',
  out_of_focus: 'FOCUS',
  missed_flash: 'FLASH',
}

export interface AiDetectorContext {
  image: DecodedImageData
  sensitivity: ScanSensitivity
  calibration?: AdaptiveCalibration
  faces?: FaceRegion[]
}

export interface AiDetector {
  readonly id: string
  readonly version: string
  detect(context: AiDetectorContext): AiIssue[]
}

export interface FaceRegion {
  minX: number
  minY: number
  maxX: number
  maxY: number
  width: number
  height: number
  area: number
  centerX: number
  centerY: number
}

export interface AdaptiveCalibration {
  thresholdOffsets: Partial<Record<AiIssueType, number>>
  sampleCounts: Partial<Record<AiIssueType, number>>
  updatedAt: number
}

export interface AiFeedbackRecord {
  pathHash: string
  issueTypes: AiIssueType[]
  scores: Record<string, number | string | boolean>
  aiAction: 'flagged' | 'none'
  userAction: 'confirmed_delete' | 'cleared' | 'manual_delete' | 'manual_keep'
  sensitivity: ScanSensitivity
  timestamp: number
  appVersion: string
  detectorVersion: string
}
