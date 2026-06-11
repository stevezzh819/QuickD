import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { RAW_EXTS, toLocalThumbSrc } from '../utils'
import type { ScanStatus } from '../ai/types'

interface Props {
  status:       ScanStatus
  currentFile:  string | null
  scannedCount: number
  total:        number
  progress:     number   // 0–1
  onCancel:     () => void
}

function basename(p: string): string {
  return p.split(/[\\/]/).pop() ?? p
}

const STATUS_LABEL: Partial<Record<ScanStatus, string>> = {
  'downloading-model': 'Downloading AI Model…',
  'loading-model':     'Loading AI Model…',
  'scanning':          'Scanning Image Quality…',
}

export function AiScanningScreen({
  status, currentFile, scannedCount, total, progress, onCancel,
}: Props): JSX.Element {
  const isScanning = status === 'scanning'
  const currentExt = currentFile?.split('.').pop()?.toLowerCase() ?? ''
  const canLoadCheapPreview = Boolean(currentFile && !RAW_EXTS.has(currentExt))
  const previewSrc = currentFile && canLoadCheapPreview ? toLocalThumbSrc(currentFile) : null
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null)
  const [loadingSrc, setLoadingSrc] = useState<string | null>(null)

  useEffect(() => {
    setLoadingSrc(previewSrc)
  }, [previewSrc])

  return (
    <div
      style={{
        width: '100%', height: '100%',
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        background:
          'radial-gradient(ellipse at 50% 30%, rgba(99,102,241,0.09) 0%, transparent 60%), #0c0c0e',
      }}
      className="dot-grid"
    >
      <div className="titlebar-spacer" />

      <div style={{
        flex: 1, display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        gap: 32, padding: '0 48px', maxWidth: 480, width: '100%',
      }}>

        {/* Thumbnail preview */}
        <div style={{
          width: 220, height: 154, borderRadius: 16, overflow: 'hidden',
          background: '#111113',
          border: '1px solid rgba(255,255,255,0.08)',
          boxShadow: '0 24px 70px rgba(0,0,0,0.55)',
          position: 'relative', flexShrink: 0,
        }}>
          {loadedSrc && (
            <img
              src={loadedSrc}
              draggable={false}
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                display: 'block',
              }}
            />
          )}

          {loadingSrc && (
            <img
              key={loadingSrc}
              src={loadingSrc}
              draggable={false}
              decoding="async"
              onLoad={event => {
                setLoadedSrc(event.currentTarget.currentSrc || loadingSrc)
                setLoadingSrc(null)
              }}
              onError={() => setLoadingSrc(null)}
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                opacity: 0,
                pointerEvents: 'none',
              }}
            />
          )}

          {!loadedSrc && (
            <div style={{
              width: '100%', height: '100%',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 1.2, repeat: Infinity, ease: 'linear' }}
                style={{
                  width: 28, height: 28,
                  border: '2.5px solid rgba(255,255,255,0.07)',
                  borderTopColor: 'rgba(99,102,241,0.7)',
                  borderRadius: '50%',
                }}
              />
              {currentFile && RAW_EXTS.has(currentExt) && (
                <span style={{
                  position: 'absolute',
                  bottom: 36,
                  fontSize: 10,
                  color: 'rgba(255,255,255,0.28)',
                  letterSpacing: '0.04em',
                }}>
                  RAW preview skipped during scan
                </span>
              )}
            </div>
          )}

          {/* Bottom gradient */}
          <div style={{
            position: 'absolute', inset: 0,
            background: 'linear-gradient(transparent 55%, rgba(0,0,0,0.55))',
            pointerEvents: 'none',
          }} />

          {/* Pulsing AI badge */}
          <motion.div
            animate={{ opacity: [0.5, 1, 0.5] }}
            transition={{ duration: 1.6, repeat: Infinity }}
            style={{
              position: 'absolute', top: 8, left: 8,
              background: 'rgba(99,102,241,0.88)',
              borderRadius: 6, padding: '2px 8px',
              fontSize: 9, fontWeight: 700, color: '#fff', letterSpacing: '0.1em',
            }}
          >
            AI SCAN
          </motion.div>

          {/* Scanned count */}
          {isScanning && (
            <div style={{
              position: 'absolute', bottom: 7, right: 9,
              fontSize: 10, color: 'rgba(255,255,255,0.5)',
              fontVariantNumeric: 'tabular-nums',
            }}>
              {scannedCount} / {total}
            </div>
          )}
        </div>

        {/* Status label */}
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 19, fontWeight: 700, letterSpacing: '-0.3px', marginBottom: 8 }}>
            {STATUS_LABEL[status] ?? 'Preparing…'}
          </div>
          <div style={{
            fontSize: 12.5, color: 'rgba(255,255,255,0.35)',
            lineHeight: 1.65,
          }}>
            {isScanning && currentFile
              ? basename(currentFile)
              : 'This only happens once — model is cached for offline use.'}
          </div>
        </div>

        {/* Progress bar */}
        <div style={{
          width: '100%', height: 4, background: 'rgba(255,255,255,0.07)',
          borderRadius: 2, overflow: 'hidden',
        }}>
          <motion.div
            animate={{ width: `${Math.max(3, progress * 100)}%` }}
            transition={{ type: 'spring', stiffness: 70, damping: 22 }}
            style={{
              height: '100%',
              background: 'linear-gradient(90deg, #6366f1, #8b5cf6)',
              borderRadius: 2,
            }}
          />
        </div>

        {/* Cancel */}
        <button
          onClick={onCancel}
          className="no-drag"
          style={{
            background: 'none',
            border: '1px solid rgba(255,255,255,0.1)',
            color: 'rgba(255,255,255,0.35)',
            borderRadius: 8, padding: '7px 22px',
            fontSize: 13, cursor: 'pointer',
            transition: 'border-color 0.15s, color 0.15s',
          }}
          onMouseEnter={e => {
            e.currentTarget.style.borderColor = 'rgba(255,255,255,0.22)'
            e.currentTarget.style.color = 'rgba(255,255,255,0.6)'
          }}
          onMouseLeave={e => {
            e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)'
            e.currentTarget.style.color = 'rgba(255,255,255,0.35)'
          }}
        >
          Cancel
        </button>
      </div>
    </div>
  )
}
