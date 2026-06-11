import { useState, useEffect, useRef } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { FolderSelector }    from './components/FolderSelector'
import { ImageViewer }       from './components/ImageViewer'
import { SummaryScreen }     from './components/SummaryScreen'
import { AiPromptModal }     from './components/AiPromptModal'
import { AiScanningScreen }  from './components/AiScanningScreen'
import { AiReviewScreen }    from './components/AiReviewScreen'
import { AiDebugScreen }     from './components/AiDebugScreen'
import { SdCardImportModal } from './components/SdCardImportModal'
import { LangProvider }      from './i18n'
import { useAiQualityScan }  from './ai/useAiQualityScan'
import { recordAiReviewFeedback, recordCullingFeedback } from './ai/adaptiveFeedback'
import type { ActionType, AppScreen } from './types'
import type { AiFinding, ScanSensitivity } from './ai/types'

interface Session {
  folderPath: string
  images:     string[]
}

const screenTransition = {
  initial:    { opacity: 0, scale: 0.98, filter: 'blur(4px)' },
  animate:    { opacity: 1, scale: 1,    filter: 'blur(0px)' },
  exit:       { opacity: 0, scale: 1.02, filter: 'blur(4px)' },
  transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] },
}

export default function App(): JSX.Element {
  const [screen,       setScreen]       = useState<AppScreen>('welcome')
  const [session,      setSession]      = useState<Session | null>(null)
  const [toDeletePaths, setToDeletePaths] = useState<string[]>([])
  const [elapsedMs,    setElapsedMs]    = useState(0)
  // Findings confirmed by the AI review screen — filtered out of culling queue
  const [aiMarked,     setAiMarked]     = useState<AiFinding[]>([])
  const [sdCardCandidates, setSdCardCandidates] = useState<SdCardCandidate[]>([])
  const [importDestination, setImportDestination] = useState('')
  const [sdImportDismissed, setSdImportDismissed] = useState(false)

  const cullingStartRef = useRef<number>(0)
  const sdCardCheckInFlightRef = useRef(false)
  const screenBeforeDebugRef = useRef<AppScreen>('welcome')

  const {
    status: aiStatus, progress, scannedCount, currentFile,
    result: aiResult, scan, cancel: cancelScan, reset: resetScan,
  } = useAiQualityScan()

  // ── Launch SD-card import prompt ───────────────────────────────────────────
  useEffect(() => {
    if (screen !== 'welcome' || sdImportDismissed || sdCardCandidates.length > 0) return
    let cancelled = false
    const timeoutIds: number[] = []

    const checkForSdCards = async (): Promise<void> => {
      if (sdCardCheckInFlightRef.current) return
      sdCardCheckInFlightRef.current = true
      try {
        const [defaultDestination, candidates] = await Promise.all([
          window.api.getDefaultImportDestination(),
          window.api.detectSdCards(),
        ])
        if (cancelled) return
        setImportDestination(defaultDestination)
        if (candidates.length > 0) setSdCardCandidates(candidates)
      } catch {
        if (!cancelled) setSdCardCandidates([])
      } finally {
        sdCardCheckInFlightRef.current = false
      }
    }

    const handleDetectedCandidates = (candidates: SdCardCandidate[]): void => {
      if (cancelled || candidates.length === 0) return
      setSdCardCandidates(candidates)
      if (!importDestination) {
        window.api.getDefaultImportDestination()
          .then((defaultDestination) => {
            if (!cancelled) setImportDestination(defaultDestination)
          })
          .catch(() => {})
      }
    }

    const removeSdCardDetectedListener = window.api.onSdCardDetected(handleDetectedCandidates)
    checkForSdCards()
    timeoutIds.push(window.setTimeout(checkForSdCards, 300))
    timeoutIds.push(window.setTimeout(checkForSdCards, 1000))
    const intervalId = window.setInterval(checkForSdCards, 2000)

    return () => {
      cancelled = true
      removeSdCardDetectedListener()
      timeoutIds.forEach(window.clearTimeout)
      window.clearInterval(intervalId)
    }
  }, [screen, sdImportDismissed, sdCardCandidates.length, importDestination])

  // ── Navigate to AI review when scan finishes/cancels ──────────────────────
  useEffect(() => {
    if ((aiStatus === 'done' || aiStatus === 'cancelled') && screen === 'ai-scanning') {
      setScreen('ai-review')
    }
  }, [aiStatus, screen])

  // ── Folder selected → show AI prompt ──────────────────────────────────────
  const handleFolderSelected = (folderPath: string, images: string[]): void => {
    setSession({ folderPath, images })
    setToDeletePaths([])
    setAiMarked([])
    resetScan()
    setScreen('ai-prompt')
  }

  const handleSdImportComplete = (result: ImportResult, images: string[]): void => {
    setSdCardCandidates([])
    setSdImportDismissed(true)
    handleFolderSelected(result.jpegFolder, images)
  }

  // ── AI prompt handlers ─────────────────────────────────────────────────────
  const handleSkipAi = (): void => {
    cullingStartRef.current = Date.now()
    setScreen('culling')
  }

  const handleStartScan = (sensitivity: ScanSensitivity): void => {
    if (!session) return
    setScreen('ai-scanning')
    scan(session.images, sensitivity)
  }

  // ── AI review handlers ─────────────────────────────────────────────────────
  const handleAiConfirm = (confirmedFindings: AiFinding[]): void => {
    if (aiResult) {
      recordAiReviewFeedback({
        findings: aiResult.findings,
        confirmedFindings,
        sensitivity: aiResult.sensitivity,
        detectorVersion: aiResult.detectorVersion,
      }).catch(e => console.warn('[AI feedback] review feedback failed:', e))
    }
    setAiMarked(confirmedFindings)
    cullingStartRef.current = Date.now()
    setScreen('culling')
  }

  const handleAiRescan = (): void => {
    resetScan()
    setScreen('ai-prompt')
  }

  // ── Culling / summary handlers ─────────────────────────────────────────────
  // Images shown in culling = all images MINUS AI-confirmed quality rejects.
  const cullingImages = session
    ? session.images.filter(p => !aiMarked.some(finding => finding.path === p))
    : []

  const handleCullingDone = (
    manuallyDeleted: string[],
    decisions: Array<{ path: string; type: ActionType }>
  ): void => {
    setElapsedMs(Date.now() - cullingStartRef.current)
    if (aiResult) {
      recordCullingFeedback({
        decisions,
        aiFindings: aiMarked,
        sensitivity: aiResult.sensitivity,
        detectorVersion: aiResult.detectorVersion,
      }).catch(e => console.warn('[AI feedback] culling feedback failed:', e))
    }
    // Combine AI-marked + manually deleted for the summary
    setToDeletePaths([...aiMarked.map(finding => finding.path), ...manuallyDeleted])
    setScreen('summary')
  }

  const handleConfirmDelete = async (): Promise<void> => {
    await window.api.deleteFiles(toDeletePaths)
  }

  const handleReset = (): void => {
    setSession(null)
    setToDeletePaths([])
    setAiMarked([])
    resetScan()
    setScreen('welcome')
  }

  const handleBackFromSummary = (): void => {
    if (toDeletePaths.length === 0) handleReset()
    else setScreen('culling')
  }

  // ── Global ESC handler ─────────────────────────────────────────────────────
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      if (screen === 'ai-debug')    { setScreen(screenBeforeDebugRef.current); return }
      if (screen === 'ai-prompt')   { handleReset(); return }
      if (screen === 'ai-review')   { setScreen('ai-prompt'); return }
      if (screen === 'culling')     { handleReset(); return }
      if (screen === 'summary')     { handleBackFromSummary(); return }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [screen, toDeletePaths]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!import.meta.env.DEV) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (!(e.metaKey && e.shiftKey && e.key.toLowerCase() === 'd')) return
      e.preventDefault()
      e.stopPropagation()
      setScreen(current => {
        if (current === 'ai-debug') return screenBeforeDebugRef.current
        screenBeforeDebugRef.current = current
        return 'ai-debug'
      })
    }
    window.addEventListener('keydown', onKeyDown, { capture: true })
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true })
  }, [])

  // Screens that show the copyright label
  const showCredit = screen !== 'culling' && screen !== 'ai-scanning' && screen !== 'ai-debug'

  return (
    <LangProvider>
      <div style={{ width: '100%', height: '100%', background: '#0c0c0e' }}>

        {/* Copyright label */}
        {showCredit && (
          <div style={{
            position: 'fixed', bottom: 10, left: 0, right: 0,
            textAlign: 'center', fontSize: 11,
            color: 'rgba(255,255,255,0.2)', letterSpacing: '0.04em',
            pointerEvents: 'none', zIndex: 9999, userSelect: 'none',
          }}>
            © VIART PTE. LTD. 2026
          </div>
        )}

        {/* AI prompt modal — layered on top of the welcome screen */}
        {screen === 'ai-prompt' && session && (
          <motion.div key="ai-prompt-bg" style={{ width: '100%', height: '100%', position: 'absolute', zIndex: 10 }}>
            <FolderSelector onFolderSelected={handleFolderSelected} />
            <AiPromptModal
              imageCount={session.images.length}
              onScan={handleStartScan}
              onSkip={handleSkipAi}
            />
          </motion.div>
        )}

        <AnimatePresence>
          {screen === 'welcome' && sdCardCandidates.length > 0 && importDestination && !sdImportDismissed && (
            <SdCardImportModal
              candidates={sdCardCandidates}
              defaultDestination={importDestination}
              onDismiss={() => setSdImportDismissed(true)}
              onImported={handleSdImportComplete}
            />
          )}
        </AnimatePresence>

        <AnimatePresence mode="wait">

          {screen === 'welcome' && (
            <motion.div key="welcome" style={{ width: '100%', height: '100%' }} {...screenTransition}>
              <FolderSelector onFolderSelected={handleFolderSelected} />
            </motion.div>
          )}

          {import.meta.env.DEV && screen === 'ai-debug' && (
            <motion.div key="ai-debug" style={{ width: '100%', height: '100%' }} {...screenTransition}>
              <AiDebugScreen onClose={() => setScreen(screenBeforeDebugRef.current)} />
            </motion.div>
          )}

          {screen === 'ai-scanning' && session && (
            <motion.div key="ai-scanning" style={{ width: '100%', height: '100%' }} {...screenTransition}>
              <AiScanningScreen
                status={aiStatus as 'downloading-model' | 'loading-model' | 'scanning'}
                currentFile={currentFile}
                scannedCount={scannedCount}
                total={session.images.length}
                progress={progress}
                onCancel={cancelScan}
              />
            </motion.div>
          )}

          {screen === 'ai-review' && session && aiResult && (
            <motion.div key="ai-review" style={{ width: '100%', height: '100%' }} {...screenTransition}>
              <AiReviewScreen
                result={aiResult}
                totalImages={session.images.length}
                onConfirm={handleAiConfirm}
                onRescan={handleAiRescan}
              />
            </motion.div>
          )}

          {screen === 'culling' && session && (
            <motion.div key="culling" style={{ width: '100%', height: '100%' }} {...screenTransition}>
              <ImageViewer
                key={session.folderPath}
                images={cullingImages}
                folderPath={session.folderPath}
                onDone={handleCullingDone}
              />
            </motion.div>
          )}

          {screen === 'summary' && session && (
            <motion.div key="summary" style={{ width: '100%', height: '100%' }} {...screenTransition}>
              <SummaryScreen
                totalImages={session.images.length}
                toDeletePaths={toDeletePaths}
                aiFindings={aiMarked}
                elapsedMs={elapsedMs}
                onConfirmDelete={handleConfirmDelete}
                onBack={handleBackFromSummary}
                onStartOver={handleReset}
              />
            </motion.div>
          )}

        </AnimatePresence>
      </div>
    </LangProvider>
  )
}
