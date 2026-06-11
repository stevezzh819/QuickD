export interface IqaRuntimeScore {
  available: boolean
  version: string
  scores: {
    niqe?: number
    brisque?: number
    niqeRisk?: number
    brisqueRisk?: number
    iqaRisk?: number
  }
  error?: string
}

export async function scoreIqaImage(filePath: string): Promise<IqaRuntimeScore> {
  try {
    return await window.api.scoreIqaImage(filePath) as IqaRuntimeScore
  } catch (e) {
    return {
      available: false,
      version: 'pyiqa-unavailable',
      scores: {},
      error: e instanceof Error ? e.message : 'IQA scoring failed.',
    }
  }
}
