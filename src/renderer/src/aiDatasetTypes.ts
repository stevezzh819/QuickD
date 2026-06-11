export type AiDatasetDecision = 'pass' | 'fail' | 'maybe' | 'unlabelled'

export type AiDatasetFailureReason =
  | 'blurred'
  | 'out_of_focus'
  | 'underexposed'
  | 'overexposed'
  | 'blinked_subject'
  | 'no_subject'
  | 'bad_composition'
  | 'missing_flash'
  | 'duplicate'
  | 'bad_expression'
  | 'motion_blur'
  | 'high_noise'
  | 'harsh_flash'
  | 'highlight_clipped'
  | 'shadow_crushed'
  | 'subject_cut_off'
  | 'face_blocked'
  | 'weird_crop'
  | 'unclear_subject'

export interface AiDatasetPredictionReason {
  label: AiDatasetFailureReason
  confidence: number
}

export interface AiDatasetPrediction {
  image_id: string
  relative_path: string
  decision: Exclude<AiDatasetDecision, 'unlabelled'> | null
  decision_confidence: number | null
  failure_reasons: AiDatasetPredictionReason[]
  technical_scores: Record<string, number | string | boolean>
  model_version: string | null
  predicted_at: string | null
}

export interface AiDatasetImageRecord {
  id: string
  file_path: string
  relative_path: string
  filename: string
  extension: string
  file_size: number
  width: number | null
  height: number | null
  created_at: string
  decision: AiDatasetDecision
  failure_reasons: AiDatasetFailureReason[]
  notes: string
  reviewed: boolean
  labelled_by: 'manual' | 'manual_correction' | 'ai_accepted' | null
  labelled_at: string | null
  missing?: boolean
  ai_prediction: Omit<AiDatasetPrediction, 'image_id' | 'relative_path'> | null
}

export interface AiDatasetStats {
  total: number
  labelled: number
  unlabelled: number
  pass: number
  fail: number
  maybe: number
  reasons: Record<AiDatasetFailureReason, number>
  warnings: string[]
}

export interface AiDatasetProject {
  project_name: string
  folder_path: string
  created_at: string
  updated_at: string
  quickd_version: string
  schema_version: '1.0'
  total_images: number
  supported_extensions: string[]
  images: AiDatasetImageRecord[]
  stats: AiDatasetStats
}

export interface AiDatasetLabelPatch {
  decision?: AiDatasetDecision
  failure_reasons?: AiDatasetFailureReason[]
  notes?: string
  labelled_by?: 'manual' | 'manual_correction' | 'ai_accepted'
}

export interface AiDatasetExportOptions {
  includeMaybe?: boolean
  copyImages?: boolean
  seed?: number
}

export interface AiDatasetExportResult {
  exportPath: string
  total_exported: number
  train: number
  val: number
  test: number
}

export const AI_DATASET_FAILURE_REASONS: Array<{ value: AiDatasetFailureReason; label: string; key: string }> = [
  { value: 'blurred', label: 'Blurred', key: 'Q' },
  { value: 'out_of_focus', label: 'Out of Focus', key: 'W' },
  { value: 'underexposed', label: 'Underexposed', key: 'E' },
  { value: 'overexposed', label: 'Overexposed', key: 'R' },
  { value: 'blinked_subject', label: 'Blinked Subject', key: 'T' },
  { value: 'no_subject', label: 'No Subject', key: 'Y' },
  { value: 'bad_composition', label: 'Bad Composition', key: 'U' },
  { value: 'missing_flash', label: 'Missing Flash', key: 'I' },
  { value: 'duplicate', label: 'Duplicate', key: 'O' },
  { value: 'bad_expression', label: 'Bad Expression', key: 'P' },
  { value: 'motion_blur', label: 'Motion Blur', key: 'A' },
  { value: 'high_noise', label: 'High Noise', key: 'S' },
  { value: 'harsh_flash', label: 'Harsh Flash', key: 'F' },
  { value: 'highlight_clipped', label: 'Highlight Clipped', key: 'G' },
  { value: 'shadow_crushed', label: 'Shadow Crushed', key: 'H' },
  { value: 'subject_cut_off', label: 'Subject Cut Off', key: 'J' },
  { value: 'face_blocked', label: 'Face Blocked', key: 'K' },
  { value: 'weird_crop', label: 'Weird Crop', key: 'L' },
  { value: 'unclear_subject', label: 'Unclear Subject', key: ';' },
]

export const AI_DATASET_REASON_LABEL: Record<AiDatasetFailureReason, string> = Object.fromEntries(
  AI_DATASET_FAILURE_REASONS.map(reason => [reason.value, reason.label])
) as Record<AiDatasetFailureReason, string>
