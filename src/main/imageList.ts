import { join } from 'path'

export const RAW_EXTENSIONS = new Set([
  'cr2', 'cr3',
  'nef', 'nrw',
  'arw', 'srf', 'sr2',
  'raf',
  'rwl', 'raw',
  '3fr', 'fff',
  'rw2',
  'pef', 'ptx',
  'orf',
  'srw',
  'iiq',
  'dng',
  'x3f',
  'erf',
  'mef',
  'mos',
])

export const SUPPORTED_EXT_RE = new RegExp(
  `\\.(jpg|jpeg|png|heic|tif|tiff|webp|${[...RAW_EXTENSIONS].join('|')})$`, 'i'
)

export function listCullableImagePaths(entries: string[], folderPath: string): string[] {
  const visibleImageNames = entries
    .filter((name) => !name.startsWith('.') && SUPPORTED_EXT_RE.test(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))

  const previewStems = new Set(
    visibleImageNames
      .filter((name) => {
        const ext = name.split('.').pop()?.toLowerCase() ?? ''
        return ext === 'jpg' || ext === 'jpeg' || ext === 'png' || ext === 'heic' || ext === 'tif' || ext === 'tiff' || ext === 'webp'
      })
      .map((name) => name.replace(/\.[^.]+$/, '').toLowerCase())
  )

  return visibleImageNames
    .filter((name) => {
      const ext = name.split('.').pop()?.toLowerCase() ?? ''
      const stem = name.replace(/\.[^.]+$/, '').toLowerCase()
      return !RAW_EXTENSIONS.has(ext) || !previewStems.has(stem)
    })
    .map((name) => join(folderPath, name))
}
