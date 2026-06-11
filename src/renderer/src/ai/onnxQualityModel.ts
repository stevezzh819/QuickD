import { Tensor, InferenceSession } from 'onnxruntime-web'
import { parseAiModelManifest } from './modelManifest'
import type { AiModelManifest, AiModelPrediction, DecodedImageData } from './types'

const MANIFEST_URL = '/models/model-manifest.json'

let loadPromise: Promise<OnnxQualityModel | null> | null = null

function toModelUrl(path: string): string {
  if (path.startsWith('/') || path.startsWith('http')) return path
  return `/models/${path}`
}

function resizeToRgbTensor(image: DecodedImageData, inputSize: number): Float32Array {
  const out = new Float32Array(1 * 3 * inputSize * inputSize)
  const xRatio = image.width / inputSize
  const yRatio = image.height / inputSize
  const plane = inputSize * inputSize

  for (let y = 0; y < inputSize; y++) {
    const srcY = Math.min(image.height - 1, Math.floor((y + 0.5) * yRatio))
    for (let x = 0; x < inputSize; x++) {
      const srcX = Math.min(image.width - 1, Math.floor((x + 0.5) * xRatio))
      const src = (srcY * image.width + srcX) * 4
      const dst = y * inputSize + x
      out[dst] = image.data[src] / 255
      out[plane + dst] = image.data[src + 1] / 255
      out[plane * 2 + dst] = image.data[src + 2] / 255
    }
  }

  return out
}

function sigmoid(n: number): number {
  return 1 / (1 + Math.exp(-n))
}

export class OnnxQualityModel {
  constructor(
    readonly manifest: AiModelManifest,
    private readonly session: InferenceSession
  ) {}

  async predict(image: DecodedImageData): Promise<AiModelPrediction | null> {
    const inputName = this.session.inputNames[0]
    const outputNames = this.session.outputNames
    if (!inputName || outputNames.length === 0) return null

    const tensor = new Tensor('float32', resizeToRgbTensor(image, this.manifest.inputSize), [
      1,
      3,
      this.manifest.inputSize,
      this.manifest.inputSize,
    ])
    const outputs = await this.session.run({ [inputName]: tensor })
    const rejectOutput = outputs.reject ?? outputs.rejectProbability ?? outputs[outputNames[0]]
    if (!rejectOutput) return null

    const rejectValue = Number(rejectOutput.data[0] ?? 0)
    const categoryOutput = outputs.categories ?? outputs.categoryProbabilities ?? outputs[outputNames[1]]
    const categories: AiModelPrediction['categories'] = {}

    if (categoryOutput) {
      this.manifest.categories.forEach((category, index) => {
        const raw = Number(categoryOutput.data[index] ?? 0)
        categories[category] = raw >= 0 && raw <= 1 ? raw : sigmoid(raw)
      })
    }

    return {
      modelVersion: this.manifest.modelVersion,
      rejectProbability: rejectValue >= 0 && rejectValue <= 1 ? rejectValue : sigmoid(rejectValue),
      categories,
    }
  }
}

export async function loadOnnxQualityModel(): Promise<OnnxQualityModel | null> {
  if (!loadPromise) {
    loadPromise = (async () => {
      try {
        const manifestRes = await fetch(MANIFEST_URL, { cache: 'no-store' })
        if (!manifestRes.ok) return null
        const manifest = parseAiModelManifest(await manifestRes.json())
        if (manifest.checksum === 'placeholder') return null

        const session = await InferenceSession.create(toModelUrl(manifest.modelPath), {
          executionProviders: ['webgpu', 'wasm'],
        })
        return new OnnxQualityModel(manifest, session)
      } catch (e) {
        console.warn('[AI model] ONNX quality model unavailable; using rule detectors only:', e)
        return null
      }
    })()
  }

  return loadPromise
}

