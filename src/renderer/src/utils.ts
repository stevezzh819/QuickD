// ── Renderer-side shared utilities ───────────────────────────────────────────
//
// Single source of truth for the local-file:// URL scheme and the RAW
// extension list. Import from here instead of hard-coding these in hooks
// or components — one edit propagates everywhere.

/** Convert an absolute file path to the custom Electron protocol URL. */
export function toLocalSrc(filePath: string): string {
  return `local-file://img?p=${encodeURIComponent(filePath)}`
}

/** Convert an absolute file path to a small local thumbnail URL. */
export function toLocalThumbSrc(filePath: string): string {
  return `local-file://img?p=${encodeURIComponent(filePath)}&thumb=1`
}

/**
 * All RAW camera formats supported by macOS sips.
 * Keep this list in sync with RAW_EXTENSIONS in src/main/index.ts.
 */
export const RAW_EXTS = new Set([
  'cr2', 'cr3',           // Canon
  'nef', 'nrw',           // Nikon
  'arw', 'srf', 'sr2',   // Sony
  'raf',                  // Fujifilm
  'rwl', 'raw',           // Leica
  '3fr', 'fff',           // Hasselblad
  'rw2',                  // Lumix / Panasonic
  'pef', 'ptx',           // Ricoh / Pentax
  'orf',                  // Olympus / OM System
  'srw',                  // Samsung
  'iiq',                  // Phase One
  'dng',                  // Adobe DNG (universal)
  'x3f',                  // Sigma
  'erf',                  // Epson
  'mef',                  // Mamiya
  'mos',                  // Leaf / Capture One
])
