import { existsSync } from 'fs'
import { join } from 'path'
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process'
import { createInterface, type Interface } from 'readline'

export interface IqaScoreResult {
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

interface PendingRequest {
  resolve: (value: IqaScoreResult) => void
  timer: NodeJS.Timeout
}

interface WorkerMessage {
  id?: string
  ready?: boolean
  ok?: boolean
  scores?: IqaScoreResult['scores']
  error?: string
}

let worker: ChildProcessWithoutNullStreams | null = null
let reader: Interface | null = null
let ready = false
let starting: Promise<boolean> | null = null
let nextId = 1
const pending = new Map<string, PendingRequest>()

function iqaPaths(): { pythonPath: string; scriptPath: string } {
  const root = process.cwd()
  return {
    pythonPath: join(root, '.quickd-iqa-venv', 'bin', 'python'),
    scriptPath: join(root, 'training', 'iqa_worker.py'),
  }
}

function unavailable(error: string): IqaScoreResult {
  return {
    available: false,
    version: 'pyiqa-unavailable',
    scores: {},
    error,
  }
}

function stopWorker(error = 'IQA worker stopped.'): void {
  ready = false
  reader?.close()
  reader = null
  worker?.kill()
  worker = null
  for (const [id, request] of pending) {
    clearTimeout(request.timer)
    request.resolve(unavailable(error))
    pending.delete(id)
  }
}

function handleMessage(message: WorkerMessage): void {
  if (message.ready) {
    ready = true
    return
  }
  if (!message.id) return
  const request = pending.get(message.id)
  if (!request) return

  clearTimeout(request.timer)
  pending.delete(message.id)
  if (message.ok) {
    request.resolve({
      available: true,
      version: 'pyiqa-niqe-brisque-v1',
      scores: message.scores ?? {},
    })
  } else {
    request.resolve(unavailable(message.error ?? 'IQA scoring failed.'))
  }
}

async function ensureWorker(): Promise<boolean> {
  if (ready && worker) return true
  if (starting) return starting

  starting = new Promise(resolve => {
    const { pythonPath, scriptPath } = iqaPaths()
    if (!existsSync(pythonPath) || !existsSync(scriptPath)) {
      resolve(false)
      return
    }

    worker = spawn(pythonPath, [scriptPath], {
      cwd: process.cwd(),
      stdio: ['pipe', 'pipe', 'pipe'],
    })

    const startupTimer = setTimeout(() => {
      resolve(false)
    }, 90000)

    reader = createInterface({ input: worker.stdout })
    reader.on('line', line => {
      try {
        const message = JSON.parse(line) as WorkerMessage
        handleMessage(message)
        if (message.ready) {
          clearTimeout(startupTimer)
          resolve(true)
        }
      } catch {
        // Ignore non-JSON library chatter.
      }
    })

    worker.stderr.on('data', data => {
      const text = String(data).trim()
      if (text) console.warn('[IQA worker]', text)
    })
    worker.on('exit', () => {
      stopWorker('IQA worker exited.')
    })
    worker.on('error', error => {
      stopWorker(error.message)
      clearTimeout(startupTimer)
      resolve(false)
    })
  }).finally(() => {
    starting = null
  })

  return starting
}

export async function scoreIqaImage(filePath: string): Promise<IqaScoreResult> {
  const isReady = await ensureWorker()
  if (!isReady || !worker || !ready) {
    return unavailable('pyiqa is not installed. Run `.quickd-iqa-venv/bin/python -m pip install pyiqa`.')
  }

  const id = String(nextId++)
  return new Promise(resolve => {
    const timer = setTimeout(() => {
      pending.delete(id)
      resolve(unavailable('IQA scoring timed out.'))
    }, 120000)
    pending.set(id, { resolve, timer })
    worker?.stdin.write(`${JSON.stringify({ id, path: filePath })}\n`)
  })
}

export function shutdownIqaWorker(): void {
  stopWorker('IQA worker shutdown.')
}
