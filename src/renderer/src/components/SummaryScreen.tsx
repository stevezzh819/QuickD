import { useState, useCallback, useMemo } from 'react'
import { motion } from 'framer-motion'
import { useT } from '../i18n'
import bmcLogo from '../assets/bmc-logo.png'
import { toLocalThumbSrc } from '../utils'
import { ISSUE_SHORT_LABEL } from '../ai/types'
import type { AiFinding } from '../ai/types'

interface Props {
  totalImages:    number
  toDeletePaths:  string[]
  aiFindings?:    AiFinding[]
  elapsedMs:      number
  onConfirmDelete: () => Promise<DeleteFileResult[]>
  onBack:      () => void
  onStartOver: () => void
}

function formatElapsed(ms: number): string {
  const s = Math.floor(ms / 1000)
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  const rem = s % 60
  if (m < 60) return `${m}m ${rem}s`
  return `${Math.floor(m / 60)}h ${m % 60}m`
}

function estimatedSavedMs(totalImages: number, elapsedMs: number): number {
  const manualBaselineMs = totalImages * 3000
  return Math.max(0, manualBaselineMs - elapsedMs)
}

function basename(filePath: string): string {
  return filePath.split(/[\\/]/).pop() ?? filePath
}

export function SummaryScreen({
  totalImages,
  toDeletePaths,
  aiFindings = [],
  elapsedMs,
  onConfirmDelete,
  onBack,
  onStartOver,
}: Props): JSX.Element {
  const aiFindingByPath = useMemo(
    () => new Map(aiFindings.map(finding => [finding.path, finding])),
    [aiFindings]
  )
  const [isDeleting, setIsDeleting] = useState(false)
  const [isDone, setIsDone] = useState(false)
  const [results, setResults] = useState<DeleteFileResult[]>([])
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const t = useT()

  const keptCount = totalImages - toDeletePaths.length
  const savedMs = estimatedSavedMs(totalImages, elapsedMs)
  const failures = results.filter(result => !result.ok)
  const trashedCount = results.filter(result => result.ok && !result.skipped).length

  const handleConfirm = async (): Promise<void> => {
    setIsDeleting(true)
    setDeleteError(null)
    try {
      const nextResults = await onConfirmDelete()
      const merged = new Map(results.map(result => [result.path, result]))
      for (const result of nextResults) {
        const previous = merged.get(result.path)
        if (result.skipped && previous?.ok && !previous.skipped) continue
        merged.set(result.path, result)
      }
      const mergedResults = [...merged.values()]
      setResults(mergedResults)
      setIsDone(mergedResults.every(result => result.ok))
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : String(error))
    } finally {
      setIsDeleting(false)
    }
  }

  if (isDone) {
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#0c0c0e',
          gap: 20,
        }}
        className="dot-grid"
      >
        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 300, damping: 24 }}
          style={{ textAlign: 'center' }}
        >
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: '50%',
              background: 'rgba(48,209,88,0.15)',
              border: '1.5px solid rgba(48,209,88,0.4)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 20px',
              fontSize: 28,
            }}
          >
            ✓
          </div>
          <div style={{ fontSize: 22, fontWeight: 600, marginBottom: 8 }}>
            {t.movedToTrash(trashedCount)}
          </div>
          <div style={{ color: 'rgba(255,255,255,0.4)', fontSize: 14, marginBottom: 32 }}>
            {t.imagesKept(keptCount)}
          </div>
          <button
            onClick={onStartOver}

            style={{
              padding: '11px 28px',
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.12)',
              background: 'rgba(255,255,255,0.05)',
              color: 'rgba(255,255,255,0.7)',
              fontSize: 14,
              fontWeight: 500,
              cursor: 'pointer',
            }}
            className="no-drag"
          >
            {t.startOver}
          </button>
        </motion.div>
      </div>
    )
  }

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background:
          'radial-gradient(ellipse at 20% 10%, rgba(239,68,68,0.06) 0%, transparent 50%), #0c0c0e',
      }}
      className="dot-grid"
    >
      {/* Title bar drag region */}
      <div className="titlebar-spacer" />

      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          padding: '24px 48px 32px',
          overflow: 'hidden',
          gap: 28,
        }}
      >
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
            <div
              style={{
                fontSize: 26,
                fontWeight: 700,
                letterSpacing: '-0.5px',
              }}
            >
              {t.reviewDeletions}
            </div>
          </div>
          <div style={{ fontSize: 14, color: 'rgba(255,255,255,0.4)', marginTop: 6 }}>
            {t.keptWillDelete(keptCount, toDeletePaths.length)}
          </div>
        </motion.div>

        {elapsedMs > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.045, duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(220px, 1.2fr) minmax(160px, 0.8fr)',
              gap: 12,
            }}
          >
            <div
              style={{
                borderRadius: 16,
                border: '1px solid rgba(34,197,94,0.34)',
                background:
                  'linear-gradient(135deg, rgba(34,197,94,0.16), rgba(15,23,42,0.72))',
                boxShadow:
                  '0 18px 50px rgba(0,0,0,0.28), 0 0 32px rgba(34,197,94,0.08), inset 0 1px 0 rgba(255,255,255,0.08)',
                padding: '16px 18px',
              }}
            >
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 11,
                color: 'rgba(187,247,208,0.72)',
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
              }}>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <circle cx="8" cy="8" r="6.2" stroke="#22c55e" strokeWidth="1.6"/>
                  <path d="M8 4.6V8L10.4 10.1" stroke="#22c55e" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
                {t.timeSavedLabel}
              </div>
              <div style={{
                marginTop: 6,
                fontSize: 38,
                fontWeight: 800,
                letterSpacing: '-1px',
                lineHeight: 1,
                color: '#bbf7d0',
                textShadow: '0 0 18px rgba(34,197,94,0.2)',
                fontVariantNumeric: 'tabular-nums',
              }}>
                ~{formatElapsed(savedMs)}
              </div>
              <div style={{ marginTop: 7, fontSize: 12, color: 'rgba(255,255,255,0.42)' }}>
                {t.timeSavedNote}
              </div>
            </div>

            <div
              style={{
                borderRadius: 16,
                border: '1px solid rgba(255,255,255,0.08)',
                background: 'rgba(15,23,42,0.52)',
                padding: '16px 18px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
              }}
            >
              <div style={{
                fontSize: 11,
                color: 'rgba(255,255,255,0.42)',
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
              }}>
                {t.timeSpentLabel}
              </div>
              <div style={{
                marginTop: 7,
                fontSize: 30,
                fontWeight: 750,
                color: '#f8fafc',
                fontVariantNumeric: 'tabular-nums',
              }}>
                {formatElapsed(elapsedMs)}
              </div>
            </div>
          </motion.div>
        )}

        {/* Stats row */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.07, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          style={{ display: 'flex', gap: 12 }}
        >
          <StatCard value={keptCount} label={t.statKept} color="#30d158" />
          <StatCard value={toDeletePaths.length} label={t.statDeleting} color="#ff453a" />
          <StatCard value={totalImages} label={t.statTotal} color="rgba(255,255,255,0.5)" />
        </motion.div>

        {/* Image grid */}
        {toDeletePaths.length > 0 ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.12 }}
            style={{
              flex: 1,
              overflow: 'hidden',
              borderRadius: 14,
              border: '1px solid rgba(255,255,255,0.07)',
              background: 'rgba(255,69,58,0.04)',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {/* Grid header */}
            <div
              style={{
                padding: '10px 16px',
                borderBottom: '1px solid rgba(255,255,255,0.06)',
                fontSize: 11,
                fontWeight: 600,
                color: 'rgba(255,255,255,0.3)',
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                flexShrink: 0,
              }}
            >
              {t.filesToDelete}
            </div>

            {/* Scrollable grid */}
            <div
              style={{
                overflowY: 'auto',
                flex: 1,
                minHeight: 0,
                padding: 12,
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))',
                gridAutoRows: 'max-content',
                gap: 10,
                alignContent: 'start',
              }}
            >
              {toDeletePaths.map((filePath, i) => (
                <motion.div
                  key={filePath}
                  initial={{ opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: Math.min(0.2, 0.05 + i * 0.0015), duration: 0.14 }}
                  style={{
                    borderRadius: 8,
                    overflow: 'hidden',
                    border: aiFindingByPath.has(filePath)
                      ? '1px solid rgba(59,130,246,0.4)'
                      : '1px solid rgba(255,69,58,0.3)',
                    background: aiFindingByPath.has(filePath)
                      ? 'rgba(59,130,246,0.06)'
                      : 'rgba(255,69,58,0.06)',
                    display: 'flex',
                    flexDirection: 'column',
                    minHeight: 132,
                  }}
                >
                  {/* Thumbnail */}
                  <GridThumb
                    src={toLocalThumbSrc(filePath)}
                    isAi={aiFindingByPath.has(filePath)}
                    noPreviewLabel={t.noPreview}
                    aiLabel={aiFindingByPath.get(filePath)
                      ? ISSUE_SHORT_LABEL[aiFindingByPath.get(filePath)!.issues[0]?.type ?? 'weird_composition']
                      : undefined}
                  />
                  {/* Filename */}
                  <div
                    style={{
                      padding: '5px 7px',
                      fontSize: 10,
                      color: 'rgba(255,255,255,0.5)',
                      fontFamily: "'SF Mono', 'Menlo', monospace",
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                    title={basename(filePath)}
                  >
                    {basename(filePath)}
                  </div>
                </motion.div>
              ))}
            </div>
          </motion.div>
        ) : (
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'rgba(255,255,255,0.3)',
              fontSize: 15,
            }}
          >
            {t.nothingToDelete}
          </div>
        )}

        {(failures.length > 0 || deleteError) && (
          <div style={{
            maxHeight: 120,
            overflowY: 'auto',
            padding: '12px 14px',
            borderRadius: 10,
            border: '1px solid rgba(255,69,58,0.35)',
            background: 'rgba(255,69,58,0.08)',
            color: 'rgba(255,255,255,0.75)',
            fontSize: 12,
          }}>
            <div style={{ fontWeight: 650, marginBottom: 6 }}>{t.deleteFailuresIntro}</div>
            {deleteError && <div>{deleteError}</div>}
            {failures.map(result => (
              <div key={result.path} style={{ marginTop: 4 }}>
                {basename(result.path)} — {result.error ?? t.unknownFileError}
              </div>
            ))}
          </div>
        )}

        {/* Action buttons */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          style={{ display: 'flex', gap: 12, justifyContent: 'flex-end', alignItems: 'center' }}
        >
          {/* BMC link — liquid glass */}
          <button
            onClick={() => window.api.openExternal('https://buymeacoffee.com/stevezzh')}
            className="no-drag"
            title={t.supportCta}
            style={{
              marginRight: 'auto',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              background: 'rgba(255,255,255,0.07)',
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
              border: '1px solid rgba(255,255,255,0.15)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12), 0 4px 20px rgba(0,0,0,0.25)',
              cursor: 'pointer',
              padding: '9px 16px',
              borderRadius: 12,
              transition: 'background 0.2s, box-shadow 0.2s, border-color 0.2s',
            }}
            onMouseEnter={e => {
              e.currentTarget.style.background = 'rgba(255,255,255,0.12)'
              e.currentTarget.style.borderColor = 'rgba(255,255,255,0.25)'
              e.currentTarget.style.boxShadow = 'inset 0 1px 0 rgba(255,255,255,0.18), 0 6px 24px rgba(0,0,0,0.3)'
            }}
            onMouseLeave={e => {
              e.currentTarget.style.background = 'rgba(255,255,255,0.07)'
              e.currentTarget.style.borderColor = 'rgba(255,255,255,0.15)'
              e.currentTarget.style.boxShadow = 'inset 0 1px 0 rgba(255,255,255,0.12), 0 4px 20px rgba(0,0,0,0.25)'
            }}
          >
            <img src={bmcLogo} alt={t.supportCta} style={{ width: 22, height: 22, objectFit: 'contain' }} />
            <span style={{ fontSize: 13, color: 'rgba(255,255,255,0.8)', fontWeight: 500, letterSpacing: '0.02em', whiteSpace: 'nowrap' }}>
              {t.supportCta}
            </span>
          </button>

          <button
            onClick={onBack}
            disabled={isDeleting}
            className="no-drag"
            style={{
              padding: '11px 22px',
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.12)',
              background: 'rgba(255,255,255,0.05)',
              color: isDeleting ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.7)',
              fontSize: 14,
              fontWeight: 500,
              cursor: isDeleting ? 'not-allowed' : 'pointer',
              transition: 'background 0.15s',
            }}
          >
            {t.back}
          </button>

          {toDeletePaths.length > 0 && (
            <button
              onClick={handleConfirm}
              disabled={isDeleting}
              className="no-drag"
              style={{
                padding: '11px 28px',
                borderRadius: 10,
                border: 'none',
                background: isDeleting
                  ? 'rgba(255,69,58,0.4)'
                  : 'linear-gradient(135deg, #ff453a 0%, #ff2d55 100%)',
                color: '#fff',
                fontSize: 14,
                fontWeight: 600,
                cursor: isDeleting ? 'not-allowed' : 'pointer',
                boxShadow: isDeleting ? 'none' : '0 4px 20px rgba(255,69,58,0.4)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                transition: 'transform 0.15s, box-shadow 0.15s',
              }}
            >
              {isDeleting ? (
                <>
                  <motion.div
                    animate={{ rotate: 360 }}
                    transition={{ duration: 0.8, repeat: Infinity, ease: 'linear' }}
                    style={{
                      width: 14,
                      height: 14,
                      border: '2px solid rgba(255,255,255,0.3)',
                      borderTopColor: '#fff',
                      borderRadius: '50%',
                    }}
                  />
                  {t.movingToTrash}
                </>
              ) : (
                failures.length > 0 || deleteError ? t.retryDelete : t.moveToTrash(toDeletePaths.length)
              )}
            </button>
          )}
        </motion.div>
      </div>
    </div>
  )
}

// ── GridThumb ─────────────────────────────────────────────────────────────────
// Handles loading/error state per thumbnail cell, including async RAW conversion

const GRID_THUMB_MAX_ATTEMPTS = 4  // 1 initial + 3 retries

function GridThumb({
  src,
  isAi = false,
  aiLabel = 'AI',
  noPreviewLabel,
}: {
  src: string
  isAi?: boolean
  aiLabel?: string
  noPreviewLabel: string
}): JSX.Element {
  const [state,   setState]   = useState<'loading' | 'loaded' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)

  const onLoad = useCallback(() => setState('loaded'), [])
  const onError = useCallback(() => {
    if (attempt < GRID_THUMB_MAX_ATTEMPTS - 1) {
      // Reset to loading, then increment attempt after a backoff delay.
      // Incrementing attempt changes the <img key=>, forcing React to remount
      // the element and issue a fresh protocol request.
      setState('loading')
      const delay = 500 * (attempt + 1)   // 500 ms, 1 s, 1.5 s
      setTimeout(() => setAttempt(a => a + 1), delay)
    } else {
      setState('error')
    }
  }, [attempt])

  return (
    <div style={{
      position: 'relative',
      width: '100%',
      aspectRatio: '10 / 7',
      minHeight: 92,
      flexShrink: 0,
      background: 'rgba(0,0,0,0.3)',
    }}>
      {/* Loading spinner — shown while image/RAW loads or is retrying */}
      {state === 'loading' && (
        <div style={{
          position: 'absolute', inset: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <motion.div
            animate={{ rotate: 360 }}
            transition={{ duration: 1.2, repeat: Infinity, ease: 'linear' }}
            style={{
              width: 16, height: 16,
              border: '2px solid rgba(255,255,255,0.06)',
              borderTopColor: 'rgba(255,255,255,0.3)',
              borderRadius: '50%',
            }}
          />
        </div>
      )}

      {/* Error placeholder — shown only after all retries are exhausted */}
      {state === 'error' && (
        <div style={{
          position: 'absolute', inset: 0,
          display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center', gap: 4,
        }}>
          <span style={{ fontSize: 18, opacity: 0.2 }}>⚠</span>
          <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.2)' }}>{noPreviewLabel}</span>
        </div>
      )}

      {/* Actual image — key changes on each retry, forcing a fresh fetch */}
      <img
        key={attempt}
        src={src}
        draggable={false}
        decoding="async"
        onLoad={onLoad}
        onError={onError}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          display: state === 'loaded' ? 'block' : 'none',
        }}
      />

      {/* Tint overlay */}
      {state === 'loaded' && (
        <div style={{
          position: 'absolute', inset: 0,
          background: isAi ? 'rgba(59,130,246,0.15)' : 'rgba(255,69,58,0.12)',
        }} />
      )}

      {/* Badge */}
      <div style={{
        position: 'absolute', top: 5, right: 5,
        background: isAi ? 'rgba(59,130,246,0.88)' : 'rgba(255,69,58,0.85)',
        borderRadius: 4, padding: '1px 6px',
        fontSize: 9, fontWeight: 700, color: '#fff', letterSpacing: '0.06em',
      }}>
        {isAi ? aiLabel : '✕'}
      </div>
    </div>
  )
}

interface StatCardProps {
  value: number
  label: string
  color: string
}

function StatCard({ value, label, color }: StatCardProps): JSX.Element {
  return (
    <div
      style={{
        flex: 1,
        padding: '14px 16px',
        borderRadius: 12,
        background: 'rgba(255,255,255,0.03)',
        border: '1px solid rgba(255,255,255,0.07)',
        textAlign: 'center',
      }}
    >
      <div
        style={{
          fontSize: 28,
          fontWeight: 700,
          color,
          letterSpacing: '-0.5px',
          lineHeight: 1.1,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {value}
      </div>
      <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.35)', marginTop: 4, fontWeight: 500 }}>
        {label}
      </div>
    </div>
  )
}
