import { access, mkdtemp, mkdir, readFile, rm, unlink, writeFile } from 'fs/promises'
import { join } from 'path'
import { tmpdir } from 'os'
import { afterEach, describe, expect, it } from 'vitest'
import { deleteFilesAndRawPairs } from '../deleteFiles'

const tempFolders: string[] = []

async function makeWorkingFolder(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'quickd-delete-'))
  tempFolders.push(root)
  await Promise.all(['JPEG', 'RAW', 'SELECTS'].map(folder => mkdir(join(root, folder))))
  return root
}

afterEach(async () => {
  await Promise.all(tempFolders.splice(0).map(folder => rm(folder, { recursive: true, force: true })))
})

describe('delete file operations', () => {
  it('does nothing to a kept JPEG, its RAW pair, or SELECTS', async () => {
    const root = await makeWorkingFolder()
    const jpeg = join(root, 'JPEG', 'IMG_1.JPG')
    const raw = join(root, 'RAW', 'IMG_1.CR3')
    const selected = join(root, 'SELECTS', 'EXISTING.NEF')
    await Promise.all([
      writeFile(jpeg, 'jpeg'),
      writeFile(raw, 'raw'),
      writeFile(selected, 'selected'),
    ])
    const trashed: string[] = []

    const results = await deleteFilesAndRawPairs([], async path => { trashed.push(path) })

    expect(results).toEqual([])
    expect(trashed).toEqual([])
    expect(await readFile(jpeg, 'utf8')).toBe('jpeg')
    expect(await readFile(raw, 'utf8')).toBe('raw')
    expect(await readFile(selected, 'utf8')).toBe('selected')
  })

  it('trashes a deleted JPEG and every case-insensitive matching RAW variant', async () => {
    const root = await makeWorkingFolder()
    const jpeg = join(root, 'JPEG', 'IMG_2.JPG')
    const raws = [join(root, 'RAW', 'IMG_2.CR3'), join(root, 'RAW', 'img_2.DNG')]
    await Promise.all([writeFile(jpeg, 'jpeg'), ...raws.map(path => writeFile(path, 'raw'))])
    const trashed: string[] = []

    await deleteFilesAndRawPairs([jpeg], async path => { trashed.push(path) })

    expect(new Set(trashed)).toEqual(new Set([jpeg, ...raws]))
  })

  it('trashes a JPEG normally when there is no matching RAW', async () => {
    const root = await makeWorkingFolder()
    const jpeg = join(root, 'JPEG', 'IMG_3.JPG')
    await writeFile(jpeg, 'jpeg')
    const trashed: string[] = []

    await deleteFilesAndRawPairs([jpeg], async path => { trashed.push(path) })

    expect(trashed).toEqual([jpeg])
  })

  it('only trashes the explicitly deleted file when culling SELECTS', async () => {
    const root = await makeWorkingFolder()
    const kept = join(root, 'SELECTS', 'KEEP.NEF')
    const deleted = join(root, 'SELECTS', 'DELETE.NEF')
    const sameStemRaw = join(root, 'RAW', 'DELETE.NEF')
    await Promise.all([
      writeFile(kept, 'keep'),
      writeFile(deleted, 'delete'),
      writeFile(sameStemRaw, 'raw'),
    ])
    const trashed: string[] = []

    await deleteFilesAndRawPairs([deleted], async path => { trashed.push(path) })

    expect(trashed).toEqual([deleted])
    expect(await readFile(kept, 'utf8')).toBe('keep')
    expect(await readFile(sameStemRaw, 'utf8')).toBe('raw')
  })

  it('treats an already deleted file as a successful retry no-op', async () => {
    const root = await makeWorkingFolder()
    const missing = join(root, 'JPEG', 'MISSING.JPG')

    const results = await deleteFilesAndRawPairs([missing], async () => {})

    expect(results).toEqual([{ path: missing, ok: true, skipped: true }])
  })

  it('can safely retry after a partial Trash failure', async () => {
    const root = await makeWorkingFolder()
    const jpeg = join(root, 'JPEG', 'IMG_4.JPG')
    const raw = join(root, 'RAW', 'IMG_4.CR3')
    await Promise.all([writeFile(jpeg, 'jpeg'), writeFile(raw, 'raw')])

    const firstResults = await deleteFilesAndRawPairs([jpeg], async path => {
      if (path === raw) throw new Error('Trash unavailable')
      await unlink(path)
    })
    const retryResults = await deleteFilesAndRawPairs([jpeg], unlink)

    expect(firstResults).toContainEqual({ path: jpeg, ok: true })
    expect(firstResults.find(result => result.path === raw)?.ok).toBe(false)
    expect(retryResults).toContainEqual({ path: jpeg, ok: true, skipped: true })
    expect(retryResults).toContainEqual({ path: raw, ok: true })
    await expect(access(raw)).rejects.toThrow()
  })
})
