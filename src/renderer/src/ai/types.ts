export type AiIssueType =
  | 'closed_eyes'
  | 'over_exposed'
  | 'under_exposed'
  | 'black_frame'
  | 'white_frame'
  | 'weird_composition'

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
}

export interface AiScanResult {
  findings: AiFinding[]
  noFaceCount: number
  total: number
  cancelled: boolean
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
}

export const ISSUE_SHORT_LABEL: Record<AiIssueType, string> = {
  closed_eyes: 'BLINK',
  over_exposed: 'OVER',
  under_exposed: 'UNDER',
  black_frame: 'BLACK',
  white_frame: 'WHITE',
  weird_composition: 'COMP',
}
