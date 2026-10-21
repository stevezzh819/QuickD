import { access, readdir } from 'fs/promises'
import { basename, dirname, join, parse } from 'path'
import { RAW_EXTENSIONS } from './imageList'

export interface DeleteFileResult {
  path: string
  ok: boolean
  skipped?: boolean
  error?: string
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath)
    return true
  } catch {
    return false
  }
}

async function findRawPairsForJpeg(jpegPath: string): Promise<string[]> {
  const jpegFolder = dirname(jpegPath)
  if (basename(jpegFolder).toLowerCase() !== 'jpeg') return []

  const rawFolder = join(dirname(jpegFolder), 'RAW')
  const expectedStem = parse(jpegPath).name.toLowerCase()

  try {
    const entries = await readdir(rawFolder, { withFileTypes: true })
    return entries
      .filter(entry => {
        if (!entry.isFile()) return false
        const parsed = parse(entry.name)
        return parsed.name.toLowerCase() === expectedStem
          && RAW_EXTENSIONS.has(parsed.ext.slice(1).toLowerCase())
      })
      .map(entry => join(rawFolder, entry.name))
  } catch {
    return []
  }
}

export async function deleteFilesAndRawPairs(
  paths: string[],
  trashFile: (filePath: string) => Promise<void>
): Promise<DeleteFileResult[]> {
  const pathsToTrash = new Set<string>()

  for (const filePath of paths) {
    pathsToTrash.add(filePath)
    const rawPairs = await findRawPairsForJpeg(filePath)
    rawPairs.forEach(rawPath => pathsToTrash.add(rawPath))
  }

  const results: DeleteFileResult[] = []
  for (const filePath of pathsToTrash) {
    if (!(await pathExists(filePath))) {
      results.push({ path: filePath, ok: true, skipped: true })
      continue
    }

    try {
      await trashFile(filePath)
      results.push({ path: filePath, ok: true })
    } catch (error) {
      results.push({ path: filePath, ok: false, error: String(error) })
    }
  }

  return results
}
