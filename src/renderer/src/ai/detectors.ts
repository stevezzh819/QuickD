import { detectExposureIssues } from './exposureDetector'
import type { AiDetector } from './types'

export const AI_DETECTOR_VERSION = 'adaptive-local-v1'

export const exposureDetector: AiDetector = {
  id: 'exposure',
  version: 'histogram-v1',
  detect: ({ image, sensitivity }) => detectExposureIssues(image, sensitivity),
}
