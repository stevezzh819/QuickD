import { useState } from 'react'
import { motion } from 'framer-motion'
import type { ScanSensitivity } from '../hooks/useFaceDetection'

interface Props {
  imageCount: number
  onScan:     (sensitivity: ScanSensitivity) => void
  onSkip:     () => void
}

const DESCRIPTIONS: Record<ScanSensitivity, string> = {
  low:    'Flags only clearly closed eyes. Fewest false positives.',
  medium: 'Flags closed and most half-open eyes. Recommended.',
  high:   'Flags even slightly drooping eyelids. May flag squinting.',
}

export function AiPromptModal({ imageCount, onScan, onSkip }: Props): JSX.Element {
  const [sensitivity, setSensitivity] = useState<ScanSensitivity>('medium')

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 200,
        background: 'rgba(0,0,0,0.55)',
        backdropFilter: 'blur(14px)',
        WebkitBackdropFilter: 'blur(14px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.93, y: 16 }}
        animate={{ opacity: 1, scale: 1,    y: 0  }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        style={{
          background: 'rgba(22,22,28,0.95)',
          border:     '1px solid rgba(255,255,255,0.1)',
          borderRadius: 22,
          padding:    '36px 40px',
          maxWidth:   460,
          width:      '90vw',
          boxShadow:  '0 40px 100px rgba(0,0,0,0.65), inset 0 1px 0 rgba(255,255,255,0.07)',
        }}
      >
        {/* Icon */}
        <div style={{ textAlign: 'center', fontSize: 44, marginBottom: 18 }}>👁️</div>

        {/* Title */}
        <div style={{
          fontSize: 20, fontWeight: 700, textAlign: 'center',
          letterSpacing: '-0.4px', marginBottom: 12,
        }}>
          AI Blink Detection
        </div>

        {/* Body */}
        <div style={{
          fontSize: 13.5, color: 'rgba(255,255,255,0.48)',
          textAlign: 'center', lineHeight: 1.65, marginBottom: 28,
        }}>
          QuickD can scan your <strong style={{ color: 'rgba(255,255,255,0.75)' }}>{imageCount} photo{imageCount !== 1 ? 's' : ''}</strong> for
          closed or half-open eyes and flag them for your review — before you start culling.
        </div>

        {/* Sensitivity picker */}
        <div style={{ marginBottom: 28 }}>
          <div style={{
            fontSize: 10.5, fontWeight: 700, letterSpacing: '0.1em',
            textTransform: 'uppercase', color: 'rgba(255,255,255,0.28)',
            marginBottom: 10,
          }}>
            Detection Sensitivity
          </div>

          <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
            {(['low', 'medium', 'high'] as ScanSensitivity[]).map(s => {
              const active = sensitivity === s
              return (
                <button
                  key={s}
                  onClick={() => setSensitivity(s)}
                  style={{
                    flex: 1, padding: '9px 0', borderRadius: 10, cursor: 'pointer',
                    fontSize: 12.5, fontWeight: 600, textTransform: 'capitalize',
                    border:      active ? '1.5px solid rgba(99,102,241,0.7)' : '1.5px solid rgba(255,255,255,0.1)',
                    background:  active ? 'rgba(99,102,241,0.22)' : 'rgba(255,255,255,0.04)',
                    color:       active ? '#a5b4fc' : 'rgba(255,255,255,0.4)',
                    transition:  'all 0.15s',
                  }}
                >
                  {s}
                </button>
              )
            })}
          </div>

          <div style={{
            fontSize: 11.5, color: 'rgba(255,255,255,0.3)',
            lineHeight: 1.55, minHeight: 36,
          }}>
            {DESCRIPTIONS[sensitivity]}
          </div>
        </div>

        {/* Action buttons */}
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            onClick={onSkip}
            className="no-drag"
            style={{
              flex: 1, padding: '12px 0', borderRadius: 12, cursor: 'pointer',
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.1)',
              color: 'rgba(255,255,255,0.5)', fontSize: 14, fontWeight: 500,
              transition: 'background 0.15s',
            }}
          >
            Skip
          </button>
          <button
            onClick={() => onScan(sensitivity)}
            className="no-drag"
            style={{
              flex: 2, padding: '12px 0', borderRadius: 12, cursor: 'pointer',
              background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
              border: 'none', color: '#fff', fontSize: 14, fontWeight: 600,
              boxShadow: '0 4px 24px rgba(99,102,241,0.45)',
              transition: 'opacity 0.15s',
            }}
          >
            Scan Photos →
          </button>
        </div>

        {/* Disclaimer */}
        <div style={{
          fontSize: 10.5, color: 'rgba(255,255,255,0.18)',
          textAlign: 'center', marginTop: 18, lineHeight: 1.6,
        }}>
          Requires internet on first use to download the AI model (~30 MB).
          Subsequent scans work offline.
          <br />
          <span style={{ color: 'rgba(255,255,255,0.12)' }}>
            Windows users: RAW file scanning unavailable (JPEG only).
          </span>
        </div>
      </motion.div>
    </div>
  )
}
