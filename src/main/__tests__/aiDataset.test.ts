import { mkdtemp, mkdir, readFile, rm, writeFile } from 'fs/promises'
import { join } from 'path'
import { tmpdir } from 'os'
import { afterEach, describe, expect, it } from 'vitest'
import {
  exportAiDataset,
  openAiDatasetProject,
  saveAiDatasetPredictions,
  undoAiDatasetLabel,
  updateAiDatasetLabel,
} from '../aiDataset'

let tempRoot: string | null = null

async function makeTempProject(): Promise<string> {
  tempRoot = await mkdtemp(join(tmpdir(), 'quickd-ai-dataset-'))
  return tempRoot
}

afterEach(async () => {
  if (tempRoot) {
    await rm(tempRoot, { recursive: true, force: true })
    tempRoot = null
  }
})

describe('aiDataset', () => {
  it('creates .quickd project files and ignores hidden/system entries recursively', async () => {
    const folder = await makeTempProject()
    await mkdir(join(folder, '.quickd'), { recursive: true })
    await mkdir(join(folder, 'nested'), { recursive: true })
    await writeFile(join(folder, 'IMG_0001.JPG'), 'jpeg')
    await writeFile(join(folder, 'IMG_0001.CR3'), 'raw pair')
    await writeFile(join(folder, '.hidden.jpg'), 'hidden')
    await writeFile(join(folder, 'notes.txt'), 'nope')
    await writeFile(join(folder, '.quickd', 'ignored.jpg'), 'ignored')
    await writeFile(join(folder, 'nested', 'IMG_0002.webp'), 'webp')

    const project = await openAiDatasetProject(folder)

    expect(project.images.map(image => image.relative_path)).toEqual(['IMG_0001.JPG', 'nested/IMG_0002.webp'])
    expect(JSON.parse(await readFile(join(folder, '.quickd', 'project.json'), 'utf8')).total_images).toBe(2)
    expect(JSON.parse(await readFile(join(folder, '.quickd', 'labels.json'), 'utf8')).images).toHaveLength(2)
    expect(await readFile(join(folder, '.quickd', 'labels.csv'), 'utf8')).toContain('filename,relative_path,decision')
  })

  it('preserves labels when reopening and adds new images', async () => {
    const folder = await makeTempProject()
    await writeFile(join(folder, 'a.jpg'), 'a')
    let project = await openAiDatasetProject(folder)
    project = await updateAiDatasetLabel(folder, project.images[0].id, {
      decision: 'fail',
      failure_reasons: ['blurred'],
      notes: 'soft',
    })
    await writeFile(join(folder, 'b.jpg'), 'b')

    project = await openAiDatasetProject(folder)

    expect(project.images).toHaveLength(2)
    expect(project.images.find(image => image.filename === 'a.jpg')?.decision).toBe('fail')
    expect(project.images.find(image => image.filename === 'a.jpg')?.failure_reasons).toEqual(['blurred'])
    expect(project.images.find(image => image.filename === 'b.jpg')?.decision).toBe('unlabelled')
  })

  it('normalizes label rules and supports undo', async () => {
    const folder = await makeTempProject()
    await writeFile(join(folder, 'a.jpg'), 'a')
    let project = await openAiDatasetProject(folder)
    const id = project.images[0].id

    project = await updateAiDatasetLabel(folder, id, { decision: 'fail', failure_reasons: ['blurred', 'underexposed'] })
    expect(project.images[0].decision).toBe('fail')
    expect(project.images[0].failure_reasons).toEqual(['blurred', 'underexposed'])

    project = await updateAiDatasetLabel(folder, id, { decision: 'pass', failure_reasons: ['blurred'] })
    expect(project.images[0].decision).toBe('pass')
    expect(project.images[0].failure_reasons).toEqual([])

    project = await updateAiDatasetLabel(folder, id, { failure_reasons: ['blurred'] })
    expect(project.images[0].decision).toBe('fail')
    expect(project.images[0].failure_reasons).toEqual(['blurred'])

    project = await undoAiDatasetLabel(folder)
    expect(project.images[0].decision).toBe('pass')
    expect(project.images[0].failure_reasons).toEqual([])
  })

  it('saves predictions without overwriting manual labels', async () => {
    const folder = await makeTempProject()
    await writeFile(join(folder, 'a.jpg'), 'a')
    let project = await openAiDatasetProject(folder)
    const image = project.images[0]
    project = await updateAiDatasetLabel(folder, image.id, { decision: 'pass' })
    project = await saveAiDatasetPredictions(folder, [{
      image_id: image.id,
      relative_path: image.relative_path,
      decision: 'fail',
      decision_confidence: 0.91,
      failure_reasons: [{ label: 'blurred', confidence: 0.91 }],
      technical_scores: { laplacianVariance: 2 },
      model_version: 'test-model',
      predicted_at: '2026-06-10T00:00:00.000Z',
    }])

    expect(project.images[0].decision).toBe('pass')
    expect(project.images[0].ai_prediction?.decision).toBe('fail')
  })

  it('exports deterministic train val test files', async () => {
    const folder = await makeTempProject()
    for (let i = 0; i < 10; i++) await writeFile(join(folder, `img-${i}.jpg`), String(i))
    let project = await openAiDatasetProject(folder)
    for (const [index, image] of project.images.entries()) {
      project = await updateAiDatasetLabel(folder, image.id, {
        decision: index % 3 === 0 ? 'fail' : index % 3 === 1 ? 'maybe' : 'pass',
        failure_reasons: index % 3 === 0 ? ['blurred'] : [],
      })
    }

    const result = await exportAiDataset(folder, { includeMaybe: true, copyImages: false, seed: 7 })
    const train = await readFile(join(result.exportPath, 'train.csv'), 'utf8')
    const summary = JSON.parse(await readFile(join(result.exportPath, 'dataset_summary.json'), 'utf8'))

    expect(result.total_exported).toBe(10)
    expect(result.train + result.val + result.test).toBe(10)
    expect(summary.label_counts.blurred).toBe(4)
    expect(train).toContain('filename,relative_path,decision,pass,fail,maybe')
  })
})
