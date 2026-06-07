import { toLocalSrc } from '../utils'
import type { DecodedImageData } from './types'

const LOAD_TIMEOUT_MS = 10_000

export async function loadImageElement(imagePath: string): Promise<HTMLImageElement> {
  const img = new Image()
  img.src = toLocalSrc(imagePath)

  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('timeout')), LOAD_TIMEOUT_MS)
    img.onload = () => {
      clearTimeout(timeout)
      resolve()
    }
    img.onerror = () => {
      clearTimeout(timeout)
      reject(new Error('load failed'))
    }
  })

  return img
}

export async function createResizedBitmap(
  img: HTMLImageElement,
  maxEdge: number
): Promise<ImageBitmap> {
  const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight, 1))
  const width = Math.max(1, Math.round(img.naturalWidth * scale))
  const height = Math.max(1, Math.round(img.naturalHeight * scale))

  return createImageBitmap(img, { resizeWidth: width, resizeHeight: height })
}

export async function loadImageData(
  imagePath: string,
  maxEdge = 512
): Promise<DecodedImageData> {
  const img = await loadImageElement(imagePath)
  return imageDataFromImageElement(img, maxEdge)
}

export async function imageDataFromImageElement(
  img: HTMLImageElement,
  maxEdge = 512
): Promise<DecodedImageData> {
  const bitmap = await createResizedBitmap(img, maxEdge)

  try {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height

    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('2D canvas unavailable')

    ctx.drawImage(bitmap, 0, 0)
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
    return { data: imageData.data, width: imageData.width, height: imageData.height }
  } finally {
    bitmap.close()
  }
}
