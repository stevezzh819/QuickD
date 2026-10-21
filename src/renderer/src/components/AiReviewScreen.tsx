import { useState, useCallback, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { toLocalSrc } from './SwipeCard'
import { toLocalThumbSrc } from '../utils'
import { useT } from '../i18n'
import { ISSUE_SHORT_LABEL } from '../ai/types'
import type { AiFinding, AiIssueType, AiScanResult } from '../ai/types'

interface Props {
  result:      AiScanResult
  totalImages: number
  onConfirm:   (markedFindings: AiFinding[]) => void
  onRescan:    () => void
}

function basename(p: string): string {
  return p.split(/[\\/]/).pop() ?? p
}

function countIssueTypes(findings: AiFinding[]): Partial<Record<AiIssueType, number>> {
  const counts: Partial<Record<AiIssueType, number>> = {}
  for (const finding of findings) {
    const uniqueTypes = new Set(finding.issues.map(issue => issue.type))
    for (const type of uniqueTypes) {
      counts[type] = (counts[type] ?? 0) + 1
    }
  }
  return counts
}

function primaryIssue(finding: AiFinding): AiIssueType {
  return finding.issues[0]?.type ?? 'weird_composition'
}

export function AiReviewScreen({ result, totalImages, onConfirm, onRescan }: Props): JSX.Element {
  const t = useT()
  // Paths the user has un-flagged after reviewing the AI quality finding.
  const [cleared,     setCleared]     = useState<Set<string>>(new Set())
  // Path currently open in the full-screen lightbox
  const [previewPath, setPreviewPath] = useState<string | null>(null)

  // Close lightbox on ESC
  useEffect(() => {
    if (!previewPath) return
    const handler = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') { e.stopImmediatePropagation(); setPreviewPath(null) }
    }
    window.addEventListener('keydown', handler, { capture: true })
    return () => window.removeEventListener('keydown', handler, { capture: true })
  }, [previewPath])

  const toggle = useCallback((path: string) => {
    setCleared(prev => {
      const next = new Set(prev)
      next.has(path) ? next.delete(path) : next.add(path)
      return next
    })
  }, [])

  const toMark = result.findings.filter(finding => !cleared.has(finding.path))
  const issueCounts = countIssueTypes(result.findings)

  return (
    <div
      style={{
        width: '100%', height: '100%', display: 'flex', flexDirection: 'column',
        background:
          'radial-gradient(ellipse at 20% 10%, rgba(59,130,246,0.07) 0%, transparent 50%), #0c0c0e',
      }}
      className="dot-grid"
    >
      <div className="titlebar-spacer" />

      <div style={{
        flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column',
        padding: '24px 48px 32px', overflow: 'hidden', gap: 22,
      }}>

        {/* ── Header ── */}
        <motion.div
          initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 7 }}>
            <div style={{
              background: 'rgba(59,130,246,0.15)', border: '1px solid rgba(59,130,246,0.3)',
              borderRadius: 6, padding: '2px 9px',
              fontSize: 10, fontWeight: 700, color: '#60a5fa', letterSpacing: '0.09em',
            }}>
              {t.aiReviewBadge}
            </div>
            <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.4px' }}>
              {t.aiReviewTitle}
            </div>
            {result.cancelled && (
              <div style={{
                background: 'rgba(251,191,36,0.15)', border: '1px solid rgba(251,191,36,0.3)',
                borderRadius: 6, padding: '2px 8px',
                fontSize: 10, fontWeight: 600, color: '#fbbf24', letterSpacing: '0.06em',
              }}>
                {t.aiReviewPartial}
              </div>
            )}
          </div>

          <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.42)', lineHeight: 1.65 }}>
            {result.findings.length === 0
              ? t.aiReviewNoIssuesSummary(totalImages)
              : t.aiReviewIssuesSummary(result.findings.length, totalImages)}
            {result.noFaceCount > 0 &&
              ` ${t.aiReviewNoFaceNote(result.noFaceCount)}`}
            {result.skippedCount > 0 &&
              ` ${t.aiReviewSkippedNote(result.skippedCount)}`}
          </div>
          {result.findings.length > 0 && (
            <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.25)', marginTop: 5 }}>
              {t.aiReviewInstruction}
            </div>
          )}
          {result.scanErrors && result.scanErrors.length > 0 && (
            <div style={{
              marginTop: 10,
              padding: '9px 11px',
              borderRadius: 8,
              border: '1px solid rgba(251,191,36,0.28)',
              background: 'rgba(251,191,36,0.08)',
              color: 'rgba(255,236,179,0.88)',
              fontSize: 11.5,
              lineHeight: 1.55,
            }}>
              <div style={{ fontWeight: 700, marginBottom: 2 }}>
                {t.aiReviewScanErrorsTitle}
              </div>
              {result.scanErrors.slice(0, 3).map(error => (
                <div key={error.path}>
                  {basename(error.path)}: {t.aiReviewScanErrorMessage(error.message)}
                </div>
              ))}
            </div>
          )}
        </motion.div>

        {/* ── Stats row ── */}
        <motion.div
          initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.07, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          style={{ display: 'flex', gap: 10, flexShrink: 0 }}
        >
          <StatCard value={result.findings.length} label={t.aiReviewStatFlagged} color="#60a5fa" />
          <StatCard value={cleared.size}           label={t.aiReviewStatCleared} color="#30d158" />
          <StatCard value={toMark.length}          label={t.aiReviewStatWillMark} color="#f87171" />
          <StatCard value={result.analyses.length} label={t.aiReviewStatDecoded} color="rgba(255,255,255,0.5)" />
          <StatCard value={result.skippedCount}    label={t.aiReviewStatFailed} color={result.skippedCount > 0 ? '#fbbf24' : 'rgba(255,255,255,0.35)'} />
        </motion.div>

        {result.findings.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1, duration: 0.3 }}
            style={{ display: 'flex', gap: 8, flexWrap: 'wrap', flexShrink: 0 }}
          >
            {(Object.keys(issueCounts) as AiIssueType[]).map(type => (
              <IssueChip key={type} type={type} count={issueCounts[type] ?? 0} />
            ))}
          </motion.div>
        )}

        {/* ── Grid or empty state ── */}
        {result.findings.length > 0 ? (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }}
            transition={{ delay: 0.12 }}
            style={{
              flex: '1 1 auto', minHeight: 220, borderRadius: 14, overflow: 'hidden',
              border: '1px solid rgba(59,130,246,0.18)',
              background: 'rgba(59,130,246,0.03)',
              display: 'flex', flexDirection: 'column',
            }}
          >
            {/* Grid header */}
            <div style={{
              padding: '10px 16px',
              borderBottom: '1px solid rgba(255,255,255,0.06)',
              fontSize: 11, fontWeight: 600, color: 'rgba(255,255,255,0.28)',
              letterSpacing: '0.09em', textTransform: 'uppercase', flexShrink: 0,
            }}>
              {t.aiReviewGridTitle}
            </div>

            {/* Scrollable grid */}
            <div style={{
              overflowY: 'auto', flex: '1 1 auto', minHeight: 0, padding: 12,
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))',
              gridAutoRows: 'max-content',
              gap: 10, alignContent: 'start',
            }}>
              {result.findings.map((finding, i) => {
                const filePath = finding.path
                const isCleared = cleared.has(filePath)
                const mainIssue = primaryIssue(finding)
                return (
                  <motion.div
                    key={filePath}
                    initial={{ opacity: 0, scale: 0.92 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: Math.min(0.18, 0.04 + i * 0.0015), duration: 0.14 }}
                    onClick={() => toggle(filePath)}
                    style={{
                      borderRadius: 8, overflow: 'hidden', cursor: 'pointer',
                      border: isCleared
                        ? '1.5px solid rgba(48,209,88,0.5)'
                        : '1.5px solid rgba(59,130,246,0.6)',
                      background: isCleared
                        ? 'rgba(48,209,88,0.06)'
                        : 'rgba(59,130,246,0.08)',
                      display: 'flex', flexDirection: 'column',
                      minHeight: 132,
                      transition: 'border-color 0.15s, background 0.15s',
                    }}
                  >
                    {/* Thumbnail */}
                    <div style={{
                      position: 'relative', width: '100%', aspectRatio: '10 / 7', minHeight: 92, flexShrink: 0,
                      background: 'rgba(0,0,0,0.3)',
                    }}>
                      <img
                        src={toLocalThumbSrc(filePath)}
                        draggable={false}
                        decoding="async"
                        loading="lazy"
                        style={{
                          position: 'absolute', inset: 0,
                          width: '100%', height: '100%', objectFit: 'cover',
                        }}
                      />
                      {/* Tint */}
                      <div style={{
                        position: 'absolute', inset: 0,
                        background: isCleared
                          ? 'rgba(48,209,88,0.14)'
                          : 'rgba(59,130,246,0.18)',
                        transition: 'background 0.15s',
                        pointerEvents: 'none',
                      }} />
                      {/* Issue / OK badge — top right */}
                      <div style={{
                        position: 'absolute', top: 5, right: 5,
                        background: isCleared
                          ? 'rgba(48,209,88,0.88)'
                          : 'rgba(59,130,246,0.88)',
                        borderRadius: 4, padding: '2px 6px',
                        fontSize: 9, fontWeight: 700, color: '#fff', letterSpacing: '0.07em',
                        transition: 'background 0.15s',
                      }}>
                        {isCleared ? `✓ ${t.aiReviewOkBadge}` : ISSUE_SHORT_LABEL[mainIssue]}
                      </div>

                      {/* Expand button — bottom right */}
                      <button
                        title={t.aiReviewViewFullSize}
                        onClick={e => { e.stopPropagation(); setPreviewPath(filePath) }}
                        style={{
                          position: 'absolute', bottom: 5, right: 5,
                          width: 22, height: 22,
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          background: 'rgba(0,0,0,0.55)',
                          backdropFilter: 'blur(6px)',
                          border: '1px solid rgba(255,255,255,0.18)',
                          borderRadius: 5, cursor: 'pointer',
                          padding: 0, transition: 'background 0.15s',
                        }}
                        onMouseEnter={e => (e.currentTarget.style.background = 'rgba(0,0,0,0.82)')}
                        onMouseLeave={e => (e.currentTarget.style.background = 'rgba(0,0,0,0.55)')}
                      >
                        {/* Expand icon */}
                        <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                          <path d="M1 4V1h3M6 1h3v3M9 6v3H6M4 9H1V6" stroke="rgba(255,255,255,0.85)" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                      </button>
                    </div>

                    {/* Filename */}
                    <div style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 4,
                      padding: '6px 7px 0',
                      minHeight: 22,
                    }}>
                      {finding.issues.slice(0, 3).map((issue, issueIndex) => (
                        <span
                          key={`${filePath}-${issue.type}-${issueIndex}`}
                          title={t.aiIssueDescription[issue.type]}
                          style={{
                            borderRadius: 4,
                            padding: '2px 5px',
                            background: issue.severity === 'high'
                              ? 'rgba(248,113,113,0.16)'
                              : 'rgba(96,165,250,0.14)',
                            color: issue.severity === 'high' ? '#fca5a5' : '#93c5fd',
                            fontSize: 8.5,
                            fontWeight: 700,
                            letterSpacing: '0.04em',
                            lineHeight: 1,
                          }}
                        >
                          {ISSUE_SHORT_LABEL[issue.type]}
                        </span>
                      ))}
                    </div>
                    <div style={{
                      padding: '5px 7px', fontSize: 10,
                      color: isCleared ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.55)',
                      fontFamily: "'SF Mono','Menlo',monospace",
                      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                      transition: 'color 0.15s',
                    }} title={basename(filePath)}>
                      {basename(filePath)}
                    </div>
                  </motion.div>
                )
              })}
            </div>
          </motion.div>
        ) : (
          <div style={{
            flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
            flexDirection: 'column', gap: 14,
          }}>
            <div style={{ fontSize: 48 }}>🎉</div>
            <div style={{ fontSize: 17, fontWeight: 600 }}>{t.aiReviewEmptyTitle}</div>
            <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.38)', textAlign: 'center' }}>
              {t.aiReviewEmptyBody}
            </div>
          </div>
        )}

        {/* ── Action bar ── */}
        <motion.div
          initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexShrink: 0 }}
        >
          <button onClick={onRescan} className="no-drag" style={ghostBtn}>
            {t.aiReviewRescan}
          </button>
          <button
            onClick={() => onConfirm(toMark)}
            className="no-drag"
            style={primaryBtn}
          >
            {toMark.length > 0
              ? t.aiReviewMarkAndStart(toMark.length)
              : t.aiReviewStartCulling}
          </button>
        </motion.div>
      </div>

      {/* ── Lightbox ── */}
      <AnimatePresence>
        {previewPath && (
          <motion.div
            key="lightbox"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setPreviewPath(null)}
            style={{
              position: 'fixed', inset: 0, zIndex: 300,
              background: 'rgba(0,0,0,0.88)',
              backdropFilter: 'blur(18px)',
              WebkitBackdropFilter: 'blur(18px)',
              display: 'flex', flexDirection: 'column',
              alignItems: 'center', justifyContent: 'center',
              gap: 14,
            }}
          >
            {/* Image */}
            <motion.img
              key={previewPath}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              src={toLocalSrc(previewPath)}
              draggable={false}
              onClick={e => e.stopPropagation()}
              style={{
                maxWidth: '88vw', maxHeight: '82vh',
                objectFit: 'contain',
                borderRadius: 12,
                boxShadow: '0 40px 100px rgba(0,0,0,0.7)',
                userSelect: 'none',
              }}
            />

            {/* Filename + hint */}
            <div style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
            }} onClick={e => e.stopPropagation()}>
              <div style={{
                fontSize: 12, color: 'rgba(255,255,255,0.55)',
                fontFamily: "'SF Mono','Menlo',monospace",
              }}>
                {basename(previewPath)}
              </div>
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.22)' }}>
                {t.aiReviewLightboxHint}
              </div>
            </div>

            {/* Close button */}
            <button
              onClick={() => setPreviewPath(null)}
              style={{
                position: 'fixed', top: 16, right: 20,
                width: 34, height: 34,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: 'rgba(255,255,255,0.08)',
                backdropFilter: 'blur(8px)',
                border: '1px solid rgba(255,255,255,0.15)',
                borderRadius: '50%', cursor: 'pointer',
                fontSize: 16, color: 'rgba(255,255,255,0.7)',
                transition: 'background 0.15s',
              }}
              onMouseEnter={e => (e.currentTarget.style.background = 'rgba(255,255,255,0.16)')}
              onMouseLeave={e => (e.currentTarget.style.background = 'rgba(255,255,255,0.08)')}
            >
              ✕
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function StatCard({ value, label, color }: { value: number; label: string; color: string }): JSX.Element {
  return (
    <div style={{
      flex: 1, padding: '12px 14px', borderRadius: 12,
      background: 'rgba(255,255,255,0.03)',
      border: '1px solid rgba(255,255,255,0.07)', textAlign: 'center',
    }}>
      <div style={{
        fontSize: 26, fontWeight: 700, color,
        letterSpacing: '-0.5px', lineHeight: 1.1, fontVariantNumeric: 'tabular-nums',
      }}>
        {value}
      </div>
      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.28)', marginTop: 4, fontWeight: 500 }}>
        {label}
      </div>
    </div>
  )
}

function IssueChip({ type, count }: { type: AiIssueType; count: number }): JSX.Element {
  const t = useT()
  return (
    <div style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 6,
      borderRadius: 7,
      padding: '5px 8px',
      background: 'rgba(255,255,255,0.045)',
      border: '1px solid rgba(255,255,255,0.075)',
      color: 'rgba(255,255,255,0.58)',
      fontSize: 10.5,
      fontWeight: 600,
      lineHeight: 1,
    }}>
      <span>{t.aiIssueLabel[type]}</span>
      <span style={{
        minWidth: 18,
        textAlign: 'center',
        borderRadius: 999,
        padding: '2px 5px',
        background: 'rgba(96,165,250,0.16)',
        color: '#93c5fd',
        fontVariantNumeric: 'tabular-nums',
      }}>
        {count}
      </span>
    </div>
  )
}

const ghostBtn: React.CSSProperties = {
  padding: '11px 22px', borderRadius: 10,
  border: '1px solid rgba(255,255,255,0.12)',
  background: 'rgba(255,255,255,0.05)',
  color: 'rgba(255,255,255,0.65)', fontSize: 14, fontWeight: 500, cursor: 'pointer',
}

const primaryBtn: React.CSSProperties = {
  padding: '11px 24px', borderRadius: 10, border: 'none',
  background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
  color: '#fff', fontSize: 14, fontWeight: 600, cursor: 'pointer',
  boxShadow: '0 4px 22px rgba(99,102,241,0.42)',
}
