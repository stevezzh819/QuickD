import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAiQualityScan } from '../ai/useAiQualityScan'
import { ISSUE_SHORT_LABEL } from '../ai/types'
import { toLocalSrc, toLocalThumbSrc } from '../utils'
import {
  AI_DATASET_FAILURE_REASONS,
  AI_DATASET_REASON_LABEL,
  type AiDatasetDecision,
  type AiDatasetExportResult,
  type AiDatasetFailureReason,
  type AiDatasetImageRecord,
  type AiDatasetPrediction,
  type AiDatasetProject,
} from '../aiDatasetTypes'
import type { AiImageAnalysis, AiIssueType, AiScoreModuleOutput, ScanSensitivity } from '../ai/types'

interface Props {
  onClose: () => void
}

const ISSUE_TO_REASON: Partial<Record<AiIssueType, AiDatasetFailureReason>> = {
  closed_eyes: 'blinked_subject',
  over_exposed: 'overexposed',
  under_exposed: 'underexposed',
  weird_composition: 'bad_composition',
  blurred: 'blurred',
  out_of_focus: 'out_of_focus',
  missed_flash: 'missing_flash',
}

const REASON_KEY_MAP = new Map<string, AiDatasetFailureReason>(
  AI_DATASET_FAILURE_REASONS.map(reason => [reason.key.toLowerCase(), reason.value])
)

function decisionLabel(decision: AiDatasetDecision): string {
  if (decision === 'unlabelled') return 'Unlabelled'
  return decision[0].toUpperCase() + decision.slice(1)
}

function predictionConfidence(image?: AiDatasetImageRecord, analysis?: AiImageAnalysis): number {
  return Math.max(
    image?.ai_prediction?.decision_confidence ?? 0,
    analysis?.modelPrediction?.rejectProbability ?? 0,
    ...((analysis?.moduleScores ?? []).map(module => module.confidence))
  )
}

function scorePct(value: number | undefined): string {
  return `${Math.round((value ?? 0) * 100)}%`
}

function predictionFromAnalysis(image: AiDatasetImageRecord, analysis: AiImageAnalysis): AiDatasetPrediction {
  const mappedReasons = analysis.issues
    .map(issue => {
      const label = ISSUE_TO_REASON[issue.type]
      return label ? { label, confidence: Number(issue.confidence.toFixed(4)) } : null
    })
    .filter((reason): reason is { label: AiDatasetFailureReason; confidence: number } => reason != null)
  const strongest = predictionConfidence(image, analysis)

  return {
    image_id: image.id,
    relative_path: image.relative_path,
    decision: mappedReasons.length > 0 ? 'fail' : 'pass',
    decision_confidence: Number(strongest.toFixed(4)),
    failure_reasons: mappedReasons,
    technical_scores: analysis.scores,
    model_version: analysis.modelVersion ?? analysis.modelPrediction?.modelVersion ?? null,
    predicted_at: new Date().toISOString(),
  }
}

function modulesForDisplay(image?: AiDatasetImageRecord, analysis?: AiImageAnalysis): AiScoreModuleOutput[] {
  if (analysis?.moduleScores?.length) return analysis.moduleScores
  const prediction = image?.ai_prediction
  if (!prediction) return []
  const scores = prediction.technical_scores
  return [
    {
      id: 'classical_cv',
      label: 'Classical CV',
      version: String(scores['module.classical_cv.version'] ?? 'saved'),
      available: Boolean(scores['module.classical_cv.available'] ?? true),
      confidence: Number(scores['module.classical_cv.confidence'] ?? 0),
      scores,
      issues: [],
      message: 'Saved blur, exposure, clipping, contrast, and lighting scores.',
    },
    {
      id: 'face_quality',
      label: 'Face / Blink',
      version: String(scores['module.face_quality.version'] ?? 'saved'),
      available: Boolean(scores['module.face_quality.available'] ?? true),
      confidence: Number(scores['module.face_quality.confidence'] ?? 0),
      scores,
      issues: [],
      message: 'Saved face and blink scores.',
    },
    {
      id: 'onnx_quality',
      label: 'ONNX Quality',
      version: String(scores['module.onnx_quality.version'] ?? prediction.model_version ?? 'saved'),
      available: Boolean(scores['module.onnx_quality.available'] ?? false),
      confidence: Number(scores['module.onnx_quality.confidence'] ?? prediction.decision_confidence ?? 0),
      scores,
      issues: [],
      message: 'Saved ONNX quality score.',
    },
    {
      id: 'iqa',
      label: 'IQA Model',
      version: String(scores['module.iqa.version'] ?? 'pyiqa-niqe-brisque-v1'),
      available: Boolean(scores['module.iqa.available'] ?? false),
      confidence: Number(scores['module.iqa.confidence'] ?? 0),
      scores,
      issues: [],
      message: 'Saved pyiqa NIQE/BRISQUE score.',
    },
  ]
}

export function AiDebugScreen({ onClose }: Props): JSX.Element {
  const [project, setProject] = useState<AiDatasetProject | null>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const [draftNotes, setDraftNotes] = useState('')
  const [sensitivity, setSensitivity] = useState<ScanSensitivity>('medium')
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [exportResult, setExportResult] = useState<AiDatasetExportResult | null>(null)
  const savedPredictionKey = useRef<string | null>(null)

  const {
    status: scanStatus,
    progress: scanProgress,
    scannedCount,
    currentFile,
    result: scanResult,
    errorMsg,
    scan,
    cancel,
    reset,
  } = useAiQualityScan()

  const images = project?.images ?? []
  const activeImage = images[Math.min(activeIndex, Math.max(images.length - 1, 0))]
  const analysisByPath = useMemo(() => new Map((scanResult?.analyses ?? []).map(analysis => [analysis.path, analysis])), [scanResult])
  const activeAnalysis = activeImage ? analysisByPath.get(activeImage.file_path) : undefined
  const modules = modulesForDisplay(activeImage, activeAnalysis)
  const isScanning = scanStatus === 'downloading-model' || scanStatus === 'loading-model' || scanStatus === 'scanning'
  const scanPercent = Math.round(scanProgress * 100)

  useEffect(() => {
    setDraftNotes(activeImage?.notes ?? '')
  }, [activeImage?.id])

  const setProjectFromUnknown = (nextProject: unknown): void => {
    setProject(nextProject as AiDatasetProject)
  }

  const runScan = useCallback((nextProject: AiDatasetProject): void => {
    savedPredictionKey.current = null
    scan(nextProject.images.map(image => image.file_path), sensitivity)
  }, [scan, sensitivity])

  const openFolder = async (): Promise<void> => {
    const folder = await window.api.selectFolder()
    if (!folder) return
    setStatusMessage('Opening folder...')
    const nextProject = await window.api.openAiDatasetProject(folder) as AiDatasetProject
    setProject(nextProject)
    setActiveIndex(0)
    setExportResult(null)
    reset()
    setStatusMessage('Folder loaded. Running AI scan...')
    runScan(nextProject)
  }

  const savePredictions = useCallback(async (): Promise<void> => {
    if (!project || !scanResult || scanResult.analyses.length === 0) return
    const key = `${project.folder_path}:${scanResult.detectorVersion}:${scanResult.analyses.length}:${scanResult.cancelled}`
    if (savedPredictionKey.current === key) return

    const byPath = new Map(project.images.map(image => [image.file_path, image]))
    const predictions = scanResult.analyses
      .map(analysis => {
        const image = byPath.get(analysis.path)
        return image ? predictionFromAnalysis(image, analysis) : null
      })
      .filter((prediction): prediction is AiDatasetPrediction => prediction != null)

    const nextProject = await window.api.saveAiDatasetPredictions(project.folder_path, predictions)
    savedPredictionKey.current = key
    setProjectFromUnknown(nextProject)
    setStatusMessage(`AI predictions saved for ${predictions.length} images.`)
  }, [project, scanResult])

  useEffect(() => {
    if (scanStatus === 'done') {
      savePredictions()
    }
  }, [savePredictions, scanStatus])

  const saveLabel = async (patch: {
    decision?: AiDatasetDecision
    failure_reasons?: AiDatasetFailureReason[]
    notes?: string
    labelled_by?: 'manual' | 'manual_correction' | 'ai_accepted'
  }): Promise<void> => {
    if (!project || !activeImage) return
    const nextProject = await window.api.updateAiDatasetLabel(project.folder_path, activeImage.id, {
      ...patch,
      notes: patch.notes ?? draftNotes,
      labelled_by: patch.labelled_by ?? 'manual',
    })
    setProjectFromUnknown(nextProject)
    setStatusMessage('Training label saved.')
  }

  const saveNotes = async (): Promise<void> => {
    if (!activeImage || draftNotes === activeImage.notes) return
    await saveLabel({ notes: draftNotes })
  }

  const moveTo = async (index: number): Promise<void> => {
    await saveNotes()
    setActiveIndex(Math.max(0, Math.min(index, Math.max(images.length - 1, 0))))
  }

  const nextUnlabelled = async (): Promise<void> => {
    await saveNotes()
    const next = images.findIndex((image, index) => index > activeIndex && image.decision === 'unlabelled')
    if (next >= 0) setActiveIndex(next)
  }

  const toggleReason = async (reason: AiDatasetFailureReason): Promise<void> => {
    if (!activeImage) return
    const reasons = new Set(activeImage.failure_reasons)
    if (reasons.has(reason)) reasons.delete(reason)
    else reasons.add(reason)
    await saveLabel({
      decision: reasons.size > 0 && (activeImage.decision === 'unlabelled' || activeImage.decision === 'pass') ? 'fail' : activeImage.decision,
      failure_reasons: [...reasons],
    })
  }

  const undo = async (): Promise<void> => {
    if (!project) return
    const nextProject = await window.api.undoAiDatasetLabel(project.folder_path)
    setProjectFromUnknown(nextProject)
    setStatusMessage('Undo applied.')
  }

  const exportDataset = async (): Promise<void> => {
    if (!project) return
    const result = await window.api.exportAiDataset(project.folder_path, { includeMaybe: true, copyImages: true, seed: 42 })
    setExportResult(result as AiDatasetExportResult)
    setStatusMessage('Dataset exported.')
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null
      const editingText = target?.tagName === 'TEXTAREA' || target?.tagName === 'INPUT' || target?.tagName === 'SELECT'
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (!activeImage || editingText) return
      if (event.metaKey && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        undo()
        return
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        moveTo(activeIndex - 1)
        return
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault()
        moveTo(activeIndex + 1)
        return
      }
      if (event.key === ' ') {
        event.preventDefault()
        nextUnlabelled()
        return
      }
      if (event.key === 'Enter') {
        event.preventDefault()
        moveTo(activeIndex + 1)
        return
      }
      if (event.key === '1') {
        event.preventDefault()
        saveLabel({ decision: 'pass', failure_reasons: [] })
        return
      }
      if (event.key === '2') {
        event.preventDefault()
        saveLabel({ decision: 'fail' })
        return
      }
      if (event.key === '3') {
        event.preventDefault()
        saveLabel({ decision: 'maybe' })
        return
      }
      const reason = REASON_KEY_MAP.get(event.key.toLowerCase())
      if (reason) {
        event.preventDefault()
        toggleReason(reason)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeImage, activeIndex, draftNotes, images.length, onClose, project])

  return (
    <div style={root}>
      <div className="titlebar-spacer" />
      <header style={topBar}>
        <div style={brandBlock}>
          <div style={brand}>QuickD<span style={{ color: '#3b82f6' }}> Dev</span></div>
          <div style={divider} />
          <div style={subtle}>AI Training Workspace</div>
        </div>
        <div style={topActions}>
          <button style={tabActive}>Labelling</button>
          <button style={tabBtn} onClick={() => project && runScan(project)} disabled={!project || isScanning}>AI Batch</button>
          <button style={tabBtn} onClick={exportDataset} disabled={!project}>Export</button>
          <select style={selectStyle} value={sensitivity} onChange={event => setSensitivity(event.target.value as ScanSensitivity)} disabled={isScanning}>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
          <button style={folderBtn} onClick={openFolder}>Folder</button>
          <button style={iconBtn} onClick={onClose}>Esc</button>
        </div>
      </header>

      <div style={workspace}>
        <aside style={leftRail}>
          <Panel title="Project">
            <div style={folderPath}>{project?.folder_path ?? 'No folder opened'}</div>
            <div style={loadedLine}><span style={greenDot} />{project ? 'Folder Loaded' : 'Waiting for folder'}</div>
          </Panel>

          <Panel title="Dataset Status">
            <StatLine label="Total Images" value={project?.stats.total ?? 0} />
            <StatLine label="Labelled" value={`${project?.stats.labelled ?? 0} (${project && project.stats.total ? Math.round(project.stats.labelled / project.stats.total * 100) : 0}%)`} good />
            <StatLine label="Unlabelled" value={`${project?.stats.unlabelled ?? 0}`} />
            <StatLine label="Pass" value={project?.stats.pass ?? 0} good />
            <StatLine label="Fail" value={project?.stats.fail ?? 0} bad />
            <StatLine label="Maybe" value={project?.stats.maybe ?? 0} warn />
          </Panel>

          <Panel title="AI Scan">
            <div style={progressTrack}><div style={{ ...progressFill, width: `${scanPercent}%` }} /></div>
            <div style={scanLine}>{scanStatus} · {scannedCount}/{images.length}</div>
            {currentFile && <div style={smallMono}>{currentFile.split(/[\\/]/).pop()}</div>}
            {errorMsg && <div style={errorText}>{errorMsg}</div>}
            {isScanning && <button style={dangerBtn} onClick={cancel}>Cancel Scan</button>}
          </Panel>

          <Panel title="Keyboard Shortcuts">
            <Shortcut keyName="1" label="Pass" />
            <Shortcut keyName="2" label="Fail" />
            <Shortcut keyName="3" label="Maybe" />
            <Shortcut keyName="← →" label="Previous / Next" />
            <Shortcut keyName="Space" label="Next Unlabelled" />
            <Shortcut keyName="Enter" label="Save & Next" />
            <Shortcut keyName="Cmd+Z" label="Undo" />
            <Shortcut keyName="Esc" label="Exit" />
          </Panel>
        </aside>

        <main style={centerStage}>
          {activeImage ? (
            <>
              <div style={imageHeader}>
                <button style={navBtn} onClick={() => moveTo(activeIndex - 1)}>← Previous</button>
                <div style={imageMeta}>
                  <div style={imageCount}>Image {activeIndex + 1} / {images.length} <span style={muted}>({decisionLabel(activeImage.decision)})</span></div>
                  <div style={fileMeta}>{activeImage.filename} · {(activeImage.file_size / 1024 / 1024).toFixed(1)} MB</div>
                </div>
                <button style={navBtn} onClick={() => moveTo(activeIndex + 1)}>Next →</button>
              </div>
              <div style={imageFrame}>
                <img src={toLocalSrc(activeImage.file_path)} style={largeImage} draggable={false} />
              </div>
              <div style={thumbStrip}>
                {images.slice(Math.max(0, activeIndex - 5), activeIndex + 8).map(image => {
                  const realIndex = images.findIndex(row => row.id === image.id)
                  const selected = image.id === activeImage.id
                  return (
                    <button key={image.id} style={selected ? thumbActive : thumbBtn} onClick={() => setActiveIndex(realIndex)}>
                      <img src={toLocalThumbSrc(image.file_path)} style={thumbImg} draggable={false} />
                      {image.decision !== 'unlabelled' && <span style={thumbBadge}>{image.decision === 'pass' ? '✓' : image.decision === 'fail' ? '×' : '?'}</span>}
                    </button>
                  )
                })}
              </div>
              <div style={bottomActions}>
                <button style={wideBtn} onClick={() => moveTo(activeIndex - 1)}>Previous (←)</button>
                <button style={wideBtn} onClick={nextUnlabelled}>Next Unlabelled (Space)</button>
                <button style={primaryWideBtn} onClick={() => moveTo(activeIndex + 1)}>Save & Next (Enter) →</button>
                <button style={wideBtn} onClick={() => moveTo(activeIndex + 1)}>Next (→)</button>
              </div>
            </>
          ) : (
            <div style={emptyState}>
              <button style={folderBtn} onClick={openFolder}>Open Folder</button>
              <div style={{ marginTop: 12 }}>Open a folder to begin AI-assisted training labels.</div>
            </div>
          )}
        </main>

        <aside style={rightRail}>
          <Panel title="AI Confidence">
            {modules.length === 0 && <div style={muted}>Scores appear after the AI scan finishes.</div>}
            {modules.map(module => (
              <div key={module.id} style={scoreCard}>
                <div style={scoreHeader}>
                  <span>{module.label}</span>
                  <span style={module.available ? scorePctStyle : unavailableStyle}>{module.available ? scorePct(module.confidence) : 'Optional'}</span>
                </div>
                <div style={scoreMeter}><div style={{ ...scoreFill, width: `${Math.round(module.confidence * 100)}%` }} /></div>
                <div style={scoreMsg}>{module.message}</div>
              </div>
            ))}
            {activeAnalysis && (
              <div style={issueRow}>
                {activeAnalysis.issues.length === 0
                  ? <span style={passChip}>AI PASS</span>
                  : activeAnalysis.issues.map(issue => <span key={issue.type} style={issueChip}>{ISSUE_SHORT_LABEL[issue.type]} {scorePct(issue.confidence)}</span>)}
              </div>
            )}
          </Panel>

          <Panel title="Decision">
            <button style={activeImage?.decision === 'pass' ? passActive : passBtn} disabled={!activeImage} onClick={() => saveLabel({ decision: 'pass', failure_reasons: [] })}><span style={keyCap}>1</span>Pass</button>
            <button style={activeImage?.decision === 'fail' ? failActive : failBtn} disabled={!activeImage} onClick={() => saveLabel({ decision: 'fail' })}><span style={keyCap}>2</span>Fail</button>
            <button style={activeImage?.decision === 'maybe' ? maybeActive : maybeBtn} disabled={!activeImage} onClick={() => saveLabel({ decision: 'maybe' })}><span style={keyCap}>3</span>Maybe</button>
          </Panel>

          <Panel title="Failure Reasons">
            <div style={reasonGrid}>
              {AI_DATASET_FAILURE_REASONS.map(reason => {
                const selected = activeImage?.failure_reasons.includes(reason.value)
                return (
                  <button key={reason.value} style={selected ? reasonActive : reasonBtn} disabled={!activeImage} onClick={() => toggleReason(reason.value)}>
                    <span style={keyCap}>{reason.key}</span>{reason.label}
                  </button>
                )
              })}
            </div>
          </Panel>

          <Panel title="Notes">
            <textarea
              style={notesBox}
              value={draftNotes}
              disabled={!activeImage}
              maxLength={500}
              placeholder="Add notes here..."
              onChange={event => setDraftNotes(event.target.value)}
              onBlur={saveNotes}
            />
            <div style={charCount}>{draftNotes.length} / 500</div>
          </Panel>

          <Panel title="Label Info">
            <StatLine label="Status" value={activeImage ? decisionLabel(activeImage.decision) : '-'} />
            <StatLine label="Labelled By" value={activeImage?.labelled_by ?? '-'} />
            <StatLine label="Labelled At" value={activeImage?.labelled_at ? new Date(activeImage.labelled_at).toLocaleString() : '-'} />
          </Panel>
        </aside>
      </div>

      <footer style={footer}>
        <span>QuickD AI Dev v0.2.0</span>
        <span>.quickd project folder</span>
        <span style={loadedLine}><span style={greenDot} />{statusMessage ?? 'Ready'}</span>
        {exportResult && <span>Exported {exportResult.total_exported} labels</span>}
        <button style={footerBtn} disabled={!project} onClick={undo}>Undo (Cmd + Z)</button>
        <button style={exitBtn} onClick={onClose}>Exit Labelling (Esc)</button>
      </footer>
    </div>
  )
}

function Panel({ title, children }: { title: string; children: React.ReactNode }): JSX.Element {
  return (
    <section style={panel}>
      <div style={panelTitle}>{title}</div>
      {children}
    </section>
  )
}

function StatLine({ label, value, good, bad, warn }: { label: string; value: React.ReactNode; good?: boolean; bad?: boolean; warn?: boolean }): JSX.Element {
  return (
    <div style={statLine}>
      <span>{label}</span>
      <strong style={good ? greenText : bad ? redText : warn ? yellowText : undefined}>{value}</strong>
    </div>
  )
}

function Shortcut({ keyName, label }: { keyName: string; label: string }): JSX.Element {
  return (
    <div style={shortcutLine}>
      <span style={shortcutKey}>{keyName}</span>
      <span>{label}</span>
    </div>
  )
}

const root: React.CSSProperties = { height: '100%', width: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden', background: '#0b0d10', color: '#f5f7fb' }
const topBar: React.CSSProperties = { height: 52, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 18px 0 28px', borderBottom: '1px solid rgba(255,255,255,0.08)', background: '#0f1217' }
const brandBlock: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 14 }
const brand: React.CSSProperties = { fontSize: 18, fontWeight: 800 }
const divider: React.CSSProperties = { width: 1, height: 22, background: 'rgba(255,255,255,0.1)' }
const subtle: React.CSSProperties = { fontSize: 12, color: 'rgba(255,255,255,0.5)' }
const topActions: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 10 }
const workspace: React.CSSProperties = { flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: '286px minmax(0, 1fr) 360px', gap: 8, padding: 10 }
const leftRail: React.CSSProperties = { minHeight: 0, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }
const rightRail: React.CSSProperties = { minHeight: 0, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }
const centerStage: React.CSSProperties = { minHeight: 0, minWidth: 0, display: 'grid', gridTemplateRows: '58px minmax(0, 1fr) 84px 54px', gap: 8, borderRadius: 8, border: '1px solid rgba(255,255,255,0.08)', background: '#11151b', padding: 12 }
const panel: React.CSSProperties = { borderRadius: 8, border: '1px solid rgba(255,255,255,0.08)', background: '#12171d', padding: 14 }
const panelTitle: React.CSSProperties = { marginBottom: 12, color: 'rgba(255,255,255,0.72)', fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase' }
const folderPath: React.CSSProperties = { fontSize: 13, color: 'rgba(255,255,255,0.86)', lineHeight: 1.45, overflowWrap: 'anywhere' }
const loadedLine: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 8, marginTop: 10, color: '#61d66f', fontSize: 12 }
const greenDot: React.CSSProperties = { width: 7, height: 7, borderRadius: 999, background: '#61d66f', display: 'inline-block' }
const statLine: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: 12, color: 'rgba(255,255,255,0.56)', fontSize: 13, lineHeight: 1.9 }
const greenText: React.CSSProperties = { color: '#58df64' }
const redText: React.CSSProperties = { color: '#ff5c64' }
const yellowText: React.CSSProperties = { color: '#f5c400' }
const progressTrack: React.CSSProperties = { height: 8, background: 'rgba(255,255,255,0.08)', borderRadius: 999, overflow: 'hidden' }
const progressFill: React.CSSProperties = { height: '100%', borderRadius: 999, background: '#3b82f6' }
const scanLine: React.CSSProperties = { marginTop: 10, fontSize: 12, color: 'rgba(255,255,255,0.58)' }
const smallMono: React.CSSProperties = { marginTop: 8, fontFamily: 'SF Mono, Menlo, monospace', fontSize: 10, color: 'rgba(255,255,255,0.42)', overflow: 'hidden', textOverflow: 'ellipsis' }
const errorText: React.CSSProperties = { marginTop: 8, color: '#ff8b92', fontSize: 12 }
const shortcutLine: React.CSSProperties = { display: 'grid', gridTemplateColumns: '72px 1fr', alignItems: 'center', color: 'rgba(255,255,255,0.62)', fontSize: 12, lineHeight: 1.9 }
const shortcutKey: React.CSSProperties = { color: '#dbe7ff', fontFamily: 'SF Mono, Menlo, monospace' }
const imageHeader: React.CSSProperties = { display: 'grid', gridTemplateColumns: '140px 1fr 140px', alignItems: 'center', gap: 12 }
const imageMeta: React.CSSProperties = { textAlign: 'center', minWidth: 0 }
const imageCount: React.CSSProperties = { fontSize: 16, fontWeight: 800 }
const muted: React.CSSProperties = { color: 'rgba(255,255,255,0.42)' }
const fileMeta: React.CSSProperties = { marginTop: 10, fontSize: 12, color: 'rgba(255,255,255,0.54)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }
const imageFrame: React.CSSProperties = { minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: '#090b0e' }
const largeImage: React.CSSProperties = { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', display: 'block' }
const thumbStrip: React.CSSProperties = { display: 'flex', gap: 10, overflowX: 'auto', overflowY: 'hidden', padding: '2px 0 8px' }
const thumbBtn: React.CSSProperties = { position: 'relative', flex: '0 0 76px', height: 70, padding: 0, overflow: 'hidden', borderRadius: 6, border: '1px solid rgba(255,255,255,0.12)', background: '#0d1117', cursor: 'pointer' }
const thumbActive: React.CSSProperties = { ...thumbBtn, border: '2px solid #3b82f6', boxShadow: '0 0 0 2px rgba(59,130,246,0.25)' }
const thumbImg: React.CSSProperties = { width: '100%', height: '100%', objectFit: 'cover', display: 'block' }
const thumbBadge: React.CSSProperties = { position: 'absolute', right: 5, bottom: 5, width: 20, height: 20, borderRadius: 999, display: 'grid', placeItems: 'center', background: 'rgba(0,0,0,0.62)', color: '#fff', fontWeight: 800, fontSize: 12 }
const bottomActions: React.CSSProperties = { display: 'grid', gridTemplateColumns: '1fr 1.45fr 1.45fr 1fr', gap: 10 }
const scoreCard: React.CSSProperties = { borderRadius: 7, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)', padding: 10, marginBottom: 8 }
const scoreHeader: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 700 }
const scorePctStyle: React.CSSProperties = { color: '#dbe7ff' }
const unavailableStyle: React.CSSProperties = { color: 'rgba(255,255,255,0.34)', fontSize: 11 }
const scoreMeter: React.CSSProperties = { height: 6, marginTop: 8, borderRadius: 999, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }
const scoreFill: React.CSSProperties = { height: '100%', background: '#3b82f6', borderRadius: 999 }
const scoreMsg: React.CSSProperties = { marginTop: 7, fontSize: 11, lineHeight: 1.4, color: 'rgba(255,255,255,0.42)' }
const issueRow: React.CSSProperties = { display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }
const passChip: React.CSSProperties = { borderRadius: 5, background: 'rgba(74,222,128,0.15)', color: '#86efac', padding: '4px 7px', fontSize: 10, fontWeight: 900 }
const issueChip: React.CSSProperties = { borderRadius: 5, background: 'rgba(96,165,250,0.16)', color: '#bfdbfe', padding: '4px 7px', fontSize: 10, fontWeight: 900 }
const reasonGrid: React.CSSProperties = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }
const notesBox: React.CSSProperties = { width: '100%', minHeight: 86, boxSizing: 'border-box', resize: 'vertical', borderRadius: 7, border: '1px solid rgba(255,255,255,0.12)', background: '#0d1117', color: 'rgba(255,255,255,0.78)', padding: 10, outline: 'none', fontSize: 12 }
const charCount: React.CSSProperties = { textAlign: 'right', marginTop: 5, color: 'rgba(255,255,255,0.36)', fontSize: 11 }
const footer: React.CSSProperties = { height: 48, display: 'flex', alignItems: 'center', gap: 22, padding: '0 18px', borderTop: '1px solid rgba(255,255,255,0.08)', background: '#0f1217', color: 'rgba(255,255,255,0.46)', fontSize: 12 }
const topButtonBase: React.CSSProperties = { height: 34, borderRadius: 7, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.72)', padding: '0 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }
const tabBtn: React.CSSProperties = { ...topButtonBase }
const tabActive: React.CSSProperties = { ...topButtonBase, color: '#8bb7ff', border: '1px solid rgba(59,130,246,0.36)', background: 'rgba(59,130,246,0.14)' }
const folderBtn: React.CSSProperties = { ...topButtonBase, color: '#fff' }
const iconBtn: React.CSSProperties = { ...topButtonBase, padding: '0 10px' }
const selectStyle: React.CSSProperties = { ...topButtonBase, background: '#0d1117' }
const navBtn: React.CSSProperties = { ...topButtonBase, height: 38 }
const wideBtn: React.CSSProperties = { ...topButtonBase, height: 42, fontSize: 13 }
const primaryWideBtn: React.CSSProperties = { ...wideBtn, border: '1px solid rgba(59,130,246,0.55)', background: 'rgba(37,99,235,0.56)', color: '#fff' }
const dangerBtn: React.CSSProperties = { ...topButtonBase, marginTop: 10, border: '1px solid rgba(248,113,113,0.34)', background: 'rgba(248,113,113,0.12)', color: '#fca5a5' }
const footerBtn: React.CSSProperties = { ...topButtonBase, marginLeft: 'auto' }
const exitBtn: React.CSSProperties = { ...topButtonBase, border: '1px solid rgba(248,113,113,0.42)', background: 'rgba(185,28,28,0.62)', color: '#fff' }
const decisionBtn: React.CSSProperties = { width: '100%', height: 44, marginBottom: 8, borderRadius: 7, display: 'flex', alignItems: 'center', gap: 10, padding: '0 14px', fontSize: 14, fontWeight: 800, cursor: 'pointer' }
const keyCap: React.CSSProperties = { minWidth: 20, height: 20, borderRadius: 5, display: 'inline-grid', placeItems: 'center', background: 'rgba(255,255,255,0.12)', fontFamily: 'SF Mono, Menlo, monospace', fontSize: 11, fontWeight: 900 }
const passBtn: React.CSSProperties = { ...decisionBtn, border: '1px solid rgba(74,222,128,0.28)', background: 'rgba(22,101,52,0.22)', color: '#d9fbe1' }
const passActive: React.CSSProperties = { ...passBtn, border: '1px solid rgba(74,222,128,0.72)', background: 'rgba(34,197,94,0.36)' }
const failBtn: React.CSSProperties = { ...decisionBtn, border: '1px solid rgba(248,113,113,0.28)', background: 'rgba(127,29,29,0.24)', color: '#ffd5d8' }
const failActive: React.CSSProperties = { ...failBtn, border: '1px solid rgba(248,113,113,0.72)', background: 'rgba(185,28,28,0.42)' }
const maybeBtn: React.CSSProperties = { ...decisionBtn, border: '1px solid rgba(245,196,0,0.34)', background: 'rgba(113,63,18,0.22)', color: '#fff1a6' }
const maybeActive: React.CSSProperties = { ...maybeBtn, border: '1px solid rgba(245,196,0,0.72)', background: 'rgba(161,98,7,0.42)' }
const reasonBtn: React.CSSProperties = { borderRadius: 6, border: '1px solid rgba(255,255,255,0.1)', background: '#10151b', color: 'rgba(255,255,255,0.74)', display: 'flex', alignItems: 'center', gap: 7, minHeight: 32, padding: '0 8px', fontSize: 12, cursor: 'pointer', textAlign: 'left' }
const reasonActive: React.CSSProperties = { ...reasonBtn, border: '1px solid rgba(139,92,246,0.7)', background: 'rgba(109,40,217,0.55)', color: '#fff' }
const emptyState: React.CSSProperties = { height: '100%', display: 'grid', placeItems: 'center', alignContent: 'center', color: 'rgba(255,255,255,0.48)', fontSize: 13 }
