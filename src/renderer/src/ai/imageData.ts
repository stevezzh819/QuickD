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

export async function loadImageBlob(imagePath: string): Promise<Blob> {
  if (window.api?.readImageBytes) {
    const bytes = await window.api.readImageBytes(imagePath, 1024)
    return new Blob([bytes])
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), LOAD_TIMEOUT_MS)

  try {
    const response = await fetch(toLocalSrc(imagePath), { signal: controller.signal })
    if (!response.ok) {
      throw new Error(`image fetch failed (${response.status})`)
    }
    return await response.blob()
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') {
      throw new Error('image fetch timeout')
    }
    throw e
  } finally {
    clearTimeout(timeout)
  }
}

export async function createResizedBitmapFromBlob(
  blob: Blob,
  maxEdge: number
): Promise<ImageBitmap> {
  const original = await createImageBitmap(blob)
  const scale = Math.min(1, maxEdge / Math.max(original.width, original.height, 1))
  const width = Math.max(1, Math.round(original.width * scale))
  const height = Math.max(1, Math.round(original.height * scale))

  try {
    if (width === original.width && height === original.height) {
      return original
    }
    return await createImageBitmap(original, {
      resizeWidth: width,
      resizeHeight: height,
      resizeQuality: 'high',
    })
  } finally {
    if (width !== original.width || height !== original.height) original.close()
  }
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
  const blob = await loadImageBlob(imagePath)
  return imageDataFromBlob(blob, maxEdge)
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

export async function imageDataFromBlob(
  blob: Blob,
  maxEdge = 512
): Promise<DecodedImageData> {
  const bitmap = await createResizedBitmapFromBlob(blob, maxEdge)
  return imageDataFromBitmap(bitmap)
}

export function imageDataFromBitmap(bitmap: ImageBitmap): DecodedImageData {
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
