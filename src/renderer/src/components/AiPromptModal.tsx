import { useState } from 'react'
import { motion } from 'framer-motion'
import { useT, useLang } from '../i18n'
import type { ScanSensitivity } from '../hooks/useFaceDetection'

interface Props {
  imageCount: number
  onScan:     (sensitivity: ScanSensitivity) => void
  onSkip:     () => void
}

export function AiPromptModal({ imageCount, onScan, onSkip }: Props): JSX.Element {
  const [sensitivity, setSensitivity] = useState<ScanSensitivity>('medium')
  const t    = useT()
  const { lang, setLang } = useLang()

  const SENS_LABELS: Record<ScanSensitivity, string> = {
    low:    t.aiSensLow,
    medium: t.aiSensMedium,
    high:   t.aiSensHigh,
  }

  const SENS_DESCS: Record<ScanSensitivity, string> = {
    low:    t.aiSensLowDesc,
    medium: t.aiSensMediumDesc,
    high:   t.aiSensHighDesc,
  }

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
          position: 'relative',
        }}
      >
        {/* Language toggle — top right */}
        <button
          onClick={() => setLang(lang === 'en' ? 'zh' : 'en')}
          className="no-drag"
          style={{
            position: 'absolute', top: 16, right: 16,
            padding: '3px 9px', borderRadius: 6, cursor: 'pointer',
            background: 'rgba(255,255,255,0.06)',
            border: '1px solid rgba(255,255,255,0.12)',
            fontSize: 11, fontWeight: 600,
            color: 'rgba(255,255,255,0.4)',
            letterSpacing: '0.04em',
            transition: 'background 0.15s, color 0.15s',
          }}
          onMouseEnter={e => {
            e.currentTarget.style.background = 'rgba(255,255,255,0.12)'
            e.currentTarget.style.color = 'rgba(255,255,255,0.75)'
          }}
          onMouseLeave={e => {
            e.currentTarget.style.background = 'rgba(255,255,255,0.06)'
            e.currentTarget.style.color = 'rgba(255,255,255,0.4)'
          }}
        >
          {lang === 'en' ? '中文' : 'EN'}
        </button>

        {/* Icon */}
        <div style={{ textAlign: 'center', fontSize: 44, marginBottom: 18 }}>👁️</div>

        {/* Title + Beta badge */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          gap: 8, marginBottom: 12,
        }}>
          <div style={{
            fontSize: 20, fontWeight: 700,
            letterSpacing: '-0.4px',
          }}>
            {t.aiModalTitle}
          </div>
          <div style={{
            background: 'linear-gradient(135deg, rgba(99,102,241,0.35), rgba(139,92,246,0.35))',
            border: '1px solid rgba(139,92,246,0.5)',
            borderRadius: 6, padding: '2px 8px',
            fontSize: 9.5, fontWeight: 700,
            color: '#c4b5fd', letterSpacing: '0.1em',
            textTransform: 'uppercase',
          }}>
            Beta
          </div>
        </div>

        {/* Body */}
        <div style={{
          fontSize: 13.5, color: 'rgba(255,255,255,0.48)',
          textAlign: 'center', lineHeight: 1.65, marginBottom: 28,
        }}>
          {t.aiModalBody(imageCount)}
        </div>

        {/* Sensitivity picker */}
        <div style={{ marginBottom: 28 }}>
          <div style={{
            fontSize: 10.5, fontWeight: 700, letterSpacing: '0.1em',
            textTransform: 'uppercase', color: 'rgba(255,255,255,0.28)',
            marginBottom: 10,
          }}>
            {t.aiSensitivityLabel}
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
                    fontSize: 12.5, fontWeight: 600,
                    border:     active ? '1.5px solid rgba(99,102,241,0.7)' : '1.5px solid rgba(255,255,255,0.1)',
                    background: active ? 'rgba(99,102,241,0.22)' : 'rgba(255,255,255,0.04)',
                    color:      active ? '#a5b4fc' : 'rgba(255,255,255,0.4)',
                    transition: 'all 0.15s',
                  }}
                >
                  {SENS_LABELS[s]}
                </button>
              )
            })}
          </div>

          <div style={{
            fontSize: 11.5, color: 'rgba(255,255,255,0.3)',
            lineHeight: 1.55, minHeight: 36,
          }}>
            {SENS_DESCS[sensitivity]}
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
            {t.aiSkip}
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
            {t.aiScan}
          </button>
        </div>

        {/* Disclaimer */}
        <div style={{
          fontSize: 10.5, color: 'rgba(255,255,255,0.18)',
          textAlign: 'center', marginTop: 18, lineHeight: 1.6,
        }}>
          {t.aiDisclaimerInternet}
          <br />
          <span style={{ color: 'rgba(255,255,255,0.12)' }}>
            {t.aiDisclaimerWindows}
          </span>
        </div>
      </motion.div>
    </div>
  )
}
