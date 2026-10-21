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
  | 'no_subject'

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

export interface FinalAiPrediction {
  rejectProbability: number
  decision: 'pass' | 'fail'
  reasons: string[]
}

export type AiScoreModuleId =
  | 'classical_cv'
  | 'face_quality'
  | 'aesthetic'

export interface AiScoreModuleOutput {
  id: AiScoreModuleId
  label: string
  version: string
  available: boolean
  confidence: number
  scores: Record<string, number | string | boolean>
  issues: AiIssueType[]
  message?: string
}

export interface AiFinding {
  path: string
  issues: AiIssue[]
  detectorVersion?: string
  sensitivity?: ScanSensitivity
}

export interface AiImageAnalysis extends AiFinding {
  scores: Record<string, number | string | boolean>
  moduleScores?: AiScoreModuleOutput[]
  finalPrediction?: FinalAiPrediction
}

export interface AiScanResult {
  findings: AiFinding[]
  analyses: AiImageAnalysis[]
  noFaceCount: number
  skippedCount: number
  scanErrors?: Array<{ path: string; message: string }>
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
  no_subject: 'No subject',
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
  no_subject: 'NO SUBJ',
}

export interface AiDetectorContext {
  image: DecodedImageData
  sensitivity: ScanSensitivity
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
