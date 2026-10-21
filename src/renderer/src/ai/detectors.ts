import { detectExposureIssues } from './exposureDetector'
import type { AiDetector } from './types'

export const AI_DETECTOR_VERSION = 'hard-rules-v2'

export const exposureDetector: AiDetector = {
  id: 'exposure',
  version: 'histogram-v1',
  detect: ({ image, sensitivity }) => detectExposureIssues(image, sensitivity),
}
