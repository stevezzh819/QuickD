import type { AiIssue, AiIssueType, AiModelManifest, AiModelPrediction, HumanAiCategory } from './types'

const CATEGORY_TO_ISSUE: Record<Exclude<HumanAiCategory, 'pass' | 'other'>, AiIssueType> = {
  low_light: 'under_exposed',
  closed_eyes: 'closed_eyes',
  over_exposed: 'over_exposed',
  under_exposed: 'under_exposed',
  black_frame: 'black_frame',
  white_frame: 'white_frame',
  weird_composition: 'weird_composition',
  blurred: 'blurred',
  out_of_focus: 'out_of_focus',
  missed_flash: 'missed_flash',
}

function categoryLabel(category: string): string {
  return category.replace(/_/g, ' ')
}

export function modelPredictionToIssues(
  prediction: AiModelPrediction,
  manifest: AiModelManifest
): AiIssue[] {
  if (prediction.rejectProbability < manifest.thresholds.rejectProbability) return []

  const issues: AiIssue[] = []
  for (const category of manifest.categories) {
    const probability = prediction.categories[category] ?? 0
    const threshold = manifest.thresholds.categories?.[category] ?? manifest.thresholds.rejectProbability
    if (probability < threshold) continue

    issues.push({
      type: CATEGORY_TO_ISSUE[category],
      severity: probability >= 0.86 ? 'high' : 'medium',
      confidence: Math.min(0.99, Math.max(0, probability)),
      message: `The trained QuickD model predicts ${categoryLabel(category)}.`,
      metrics: {
        source: 'onnx_model',
        modelVersion: prediction.modelVersion,
        rejectProbability: Number(prediction.rejectProbability.toFixed(4)),
        category,
        categoryProbability: Number(probability.toFixed(4)),
      },
    })
  }

  return issues
}

export function mergeModelIssues(ruleIssues: AiIssue[], modelIssues: AiIssue[]): AiIssue[] {
  const merged = [...ruleIssues]
  const seen = new Set(ruleIssues.map(issue => issue.type))

  for (const issue of modelIssues) {
    if (seen.has(issue.type)) {
      const existing = merged.find(candidate => candidate.type === issue.type)
      if (existing && issue.confidence > existing.confidence) {
        existing.confidence = issue.confidence
        existing.metrics = { ...(existing.metrics ?? {}), modelConfidence: Number(issue.confidence.toFixed(4)) }
      }
      continue
    }
    merged.push(issue)
    seen.add(issue.type)
  }

  return merged
}

