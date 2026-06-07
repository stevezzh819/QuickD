import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { useT } from '../i18n'

interface Props {
  candidates: SdCardCandidate[]
  defaultDestination: string
  onDismiss: () => void
  onImported: (result: ImportResult, images: string[]) => void
}

function makeImportId(): string {
  return `import-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function initialEventName(): string {
  return ''
}

export function SdCardImportModal({
  candidates,
  defaultDestination,
  onDismiss,
  onImported,
}: Props): JSX.Element {
  const t = useT()
  const [selectedCardId, setSelectedCardId] = useState(candidates[0]?.id ?? '')
  const [eventName, setEventName] = useState(initialEventName)
  const [destinationPath, setDestinationPath] = useState(defaultDestination)
  const [activeImportId, setActiveImportId] = useState<string | null>(null)
  const [progress, setProgress] = useState<ImportProgress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const activeImportIdRef = useRef<string | null>(null)

  const selectedCard = useMemo(
    () => candidates.find(card => card.id === selectedCardId) ?? candidates[0],
    [candidates, selectedCardId]
  )

  const isImporting = activeImportId !== null
  const canImport = Boolean(selectedCard && eventName.trim() && destinationPath && !isImporting)

  useEffect(() => {
    return window.api.onImportProgress((nextProgress) => {
      setProgress((current) => {
        if (nextProgress.importId !== activeImportIdRef.current) return current
        return nextProgress
      })
    })
  }, [])

  const chooseDestination = async (): Promise<void> => {
    if (isImporting) return
    const folder = await window.api.selectImportDestination(destinationPath)
    if (folder) setDestinationPath(folder)
  }

  const startImport = async (): Promise<void> => {
    if (!selectedCard || !canImport) return
    const importId = makeImportId()
    setError(null)
    setProgress(null)
    activeImportIdRef.current = importId
    setActiveImportId(importId)
    try {
      const result = await window.api.importFromSdCard({
        importId,
        cardId: selectedCard.id,
        destinationPath,
        eventName,
      })
      if (result.counts.jpeg === 0) {
        setError(t.sdImportNoJpegs)
        activeImportIdRef.current = null
        setActiveImportId(null)
        return
      }
      const images = await window.api.getImages(result.jpegFolder)
      if (images.length === 0) {
        setError(t.sdImportNoJpegs)
        activeImportIdRef.current = null
        setActiveImportId(null)
        return
      }
      onImported(result, images)
    } catch {
      setError(t.sdImportFailed)
      activeImportIdRef.current = null
      setActiveImportId(null)
    }
  }

  return (
    <motion.div
      className="no-drag"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 30,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        background: 'rgba(5,5,8,0.58)',
        backdropFilter: 'blur(18px)',
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.98, y: 8 }}
        transition={{ duration: 0.2 }}
        style={{
          width: 'min(520px, 100%)',
          borderRadius: 12,
          border: '1px solid rgba(255,255,255,0.12)',
          background: 'rgba(20,20,24,0.96)',
          boxShadow: '0 24px 80px rgba(0,0,0,0.55)',
          padding: 24,
        }}
      >
        <div style={{ marginBottom: 22 }}>
          <div style={{ fontSize: 20, fontWeight: 700, color: '#f5f5f7', marginBottom: 8 }}>
            {t.sdImportTitle}
          </div>
          <div style={{ fontSize: 14, lineHeight: 1.5, color: 'rgba(245,245,247,0.62)' }}>
            {t.sdImportBody}
          </div>
        </div>

        <div style={{ display: 'grid', gap: 14 }}>
          {candidates.length > 1 ? (
            <label style={{ display: 'grid', gap: 7 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'rgba(245,245,247,0.45)' }}>
                {t.sdImportCardLabel}
              </span>
              <select
                value={selectedCardId}
                disabled={isImporting}
                onChange={(e) => setSelectedCardId(e.target.value)}
                style={{
                  height: 38,
                  borderRadius: 8,
                  border: '1px solid rgba(255,255,255,0.14)',
                  background: 'rgba(255,255,255,0.06)',
                  color: '#f5f5f7',
                  padding: '0 10px',
                  fontSize: 14,
                }}
              >
                {candidates.map(card => (
                  <option key={card.id} value={card.id}>
                    {card.name}
                  </option>
                ))}
              </select>
            </label>
          ) : selectedCard ? (
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'rgba(245,245,247,0.45)', marginBottom: 7 }}>
                {t.sdImportCardLabel}
              </div>
              <div style={{ fontSize: 14, color: '#f5f5f7' }}>{selectedCard.name}</div>
            </div>
          ) : null}

          {selectedCard && (
            <div style={{ fontSize: 12, color: 'rgba(245,245,247,0.42)' }}>
              {t.sdImportCounts(selectedCard.counts.jpeg, selectedCard.counts.raw, selectedCard.counts.video)}
            </div>
          )}

          <label style={{ display: 'grid', gap: 7 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'rgba(245,245,247,0.45)' }}>
              {t.sdImportEventLabel}
            </span>
            <input
              value={eventName}
              disabled={isImporting}
              placeholder={t.sdImportEventPlaceholder}
              onChange={(e) => setEventName(e.target.value)}
              style={{
                height: 38,
                borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.14)',
                outline: 'none',
                background: 'rgba(255,255,255,0.06)',
                color: '#f5f5f7',
                padding: '0 12px',
                fontSize: 14,
              }}
            />
          </label>

          <div style={{ display: 'grid', gap: 7 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'rgba(245,245,247,0.45)' }}>
              {t.sdImportDestinationLabel}
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <div
                title={destinationPath}
                style={{
                  flex: 1,
                  minWidth: 0,
                  height: 38,
                  borderRadius: 8,
                  border: '1px solid rgba(255,255,255,0.12)',
                  background: 'rgba(255,255,255,0.035)',
                  color: 'rgba(245,245,247,0.7)',
                  padding: '10px 12px',
                  fontSize: 13,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {destinationPath}
              </div>
              <button
                type="button"
                disabled={isImporting}
                onClick={chooseDestination}
                style={{
                  height: 38,
                  padding: '0 14px',
                  borderRadius: 8,
                  border: '1px solid rgba(255,255,255,0.14)',
                  background: 'rgba(255,255,255,0.08)',
                  color: '#f5f5f7',
                  cursor: isImporting ? 'default' : 'pointer',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                {t.sdImportChoose}
              </button>
            </div>
          </div>
        </div>

        {isImporting && (
          <div style={{ marginTop: 18 }}>
            <div style={{ height: 5, borderRadius: 999, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${progress && progress.total > 0 ? (progress.copied / progress.total) * 100 : 0}%`,
                  height: '100%',
                  background: '#a5b4fc',
                  transition: 'width 0.15s ease',
                }}
              />
            </div>
            <div style={{ marginTop: 9, fontSize: 12, color: 'rgba(245,245,247,0.5)' }}>
              {progress ? t.sdImportProgress(progress.copied, progress.total) : t.sdImportImporting}
            </div>
          </div>
        )}

        {error && (
          <div
            style={{
              marginTop: 16,
              color: '#ff453a',
              fontSize: 13,
              padding: '9px 12px',
              borderRadius: 8,
              background: 'rgba(255,69,58,0.1)',
              border: '1px solid rgba(255,69,58,0.2)',
            }}
          >
            {error}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 24 }}>
          <button
            type="button"
            disabled={isImporting}
            onClick={onDismiss}
            style={{
              height: 38,
              padding: '0 18px',
              borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.12)',
              background: 'transparent',
              color: 'rgba(245,245,247,0.72)',
              cursor: isImporting ? 'default' : 'pointer',
              fontSize: 14,
              fontWeight: 600,
            }}
          >
            {t.sdImportNo}
          </button>
          <button
            type="button"
            disabled={!canImport}
            onClick={startImport}
            style={{
              height: 38,
              padding: '0 18px',
              borderRadius: 8,
              border: 'none',
              background: canImport ? '#f5f5f7' : 'rgba(255,255,255,0.14)',
              color: canImport ? '#111114' : 'rgba(245,245,247,0.35)',
              cursor: canImport ? 'pointer' : 'default',
              fontSize: 14,
              fontWeight: 700,
            }}
          >
            {isImporting ? t.sdImportImporting : t.sdImportYes}
          </button>
        </div>
      </motion.div>
    </motion.div>
  )
}
