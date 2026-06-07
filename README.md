<div align="center">
  <img src="build/icon.png" alt="QuickD" width="120" />
  <h1>QuickD</h1>
  <p>Fast, keyboard-driven photo culling for photographers — built for speed, not clicks.</p>

  ![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Windows-black?style=flat-square&logo=apple)
  ![Version](https://img.shields.io/badge/version-1.1.0-blueviolet?style=flat-square)
  ![License](https://img.shields.io/badge/license-MIT-blue?style=flat-square)
  ![Made by](https://img.shields.io/badge/made%20by-VIART%20PTE.%20LTD.-white?style=flat-square)
</div>

---

## Overview

As photographers, delivering unedited images often means hours of tedious culling in apps like Lightroom or Capture One. QuickD streamlines the process — fly through your images and decide what to keep or delete using just your keyboard. No menus, no lag, no heavy software.

<!-- Screenshot: Welcome screen / home page -->
![Welcome Screen](docs/screenshots/welcome.png)

---

## What's New in v1.1.0

- **AI Quality Scan** *(Beta)* — automatically flags likely rejects before you start culling: closed eyes, exposure failures, black/white frames, and obvious composition issues
- **RAW file support** — natively handles CR2, CR3, NEF, NRW, ARW, RAF, DNG, RW2, ORF and 15+ more formats on macOS
- **Zoom view** — press `Space` to enter full-resolution zoom; pan with `H`/`J`/`K`/`L`, adjust zoom level with `⇧J`/`⇧K`
- **Session timer** — elapsed culling time shown in the summary screen
- **AI / Manual split in summary** — deleted images are colour-coded by whether AI or you flagged them
- **Windows support** — NSIS installer for Windows x64 / ARM64
- **Security hardening** — IPC layer validated; async folder reads; shared URL utility

---

## Features

- **Keyboard-first** — `J` to mark delete, `K` to keep, `H`/`L` to navigate, `U` to undo
- **AI Quality Scan** *(Beta)* — scan your shoot for closed eyes, exposure problems, black/white frames, and obvious composition issues; choose Low / Medium / High sensitivity; face model cached offline after first download (~30 MB)
- **RAW file support** — converts RAW files on macOS via `sips` (same engine as Preview.app); GPU-accelerated on Apple Silicon; no extra dependencies
- **Zoom view** — full-resolution inspection without leaving the culling flow
- **Non-destructive** — files are moved to Trash, never permanently deleted without confirmation
- **Sliding preload** — images ahead and behind are preloaded into memory for instant flipping
- **Summary grid** — review every file queued for deletion; AI-flagged (blue) and manually-flagged (red) images distinguished visually
- **Session timer** — see exactly how long your cull took
- **Drag & drop** — drop a folder onto the app to start immediately
- **Bilingual** — English and 中文 fully supported

---

## Download

Go to the [Releases](https://github.com/stevezzh819/PhotoCullingSystem/releases) page and download the right installer for your system:

### macOS
| Chip | File |
|------|------|
| Apple Silicon (M1/M2/M3/M4) | `QuickD-1.1.0-arm64.dmg` |
| Intel | `QuickD-1.1.0.dmg` |

> **First launch on macOS:** the app is not notarized. Right-click → **Open** to bypass Gatekeeper. Subsequent launches are normal.

### Windows
| Architecture | File |
|---|---|
| x64 (most PCs) | `QuickD-Setup-1.1.0.exe` |
| ARM64 | `QuickD-Setup-1.1.0-arm64.exe` |

> **Windows note:** RAW file scanning in AI Quality Scan is unavailable on Windows (`sips` is macOS-only). JPEG culling works fully on both platforms.

---

## Keyboard Shortcuts

### Culling

| Key | Action |
|-----|--------|
| `J` / `←` | Mark for deletion |
| `K` / `→` | Keep |
| `H` | Previous image |
| `L` | Next image |
| `U` | Undo last decision |
| `Space` | Enter zoom view |
| `Esc` | Return to home screen |

### Zoom View

| Key | Action |
|-----|--------|
| `H` / `J` / `K` / `L` | Pan left / down / up / right |
| `⇧K` | Zoom in (+10%) |
| `⇧J` | Zoom out (−10%) |
| `Space` / `Esc` | Exit zoom |

---

## AI Quality Scan *(Beta)*

QuickD uses [MediaPipe Face Landmarker](https://developers.google.com/mediapipe/solutions/vision/face_landmarker) plus local image histogram analysis to flag likely technical rejects across your entire shoot before you start culling.

1. Select a folder → the AI prompt appears automatically
2. Choose a sensitivity level:
   - **Low** — only the clearest technical rejects; fewest false positives
   - **Medium** — clear quality issues while staying conservative *(recommended)*
   - **High** — stricter exposure and composition checks
3. Click **Scan Photos** — the face model downloads once (~30 MB) and is cached for offline use
4. Review flagged photos with reason chips such as **BLINK**, **OVER**, **UNDER**, **BLACK**, **WHITE**, or **COMP**
5. Confirmed AI rejects are hidden from your culling queue and marked for deletion automatically

> **Requires internet on first use.** Subsequent scans work fully offline.

---

## RAW File Support *(macOS only)*

QuickD converts RAW files on-the-fly using macOS `sips` — the same engine that powers Preview.app and Photos. No external tools or plugins required.

**Supported formats:**

| Brand | Extensions |
|-------|-----------|
| Canon | `.cr2` `.cr3` |
| Nikon | `.nef` `.nrw` |
| Sony | `.arw` `.srf` `.sr2` |
| Fujifilm | `.raf` |
| Adobe / Universal | `.dng` |
| Panasonic | `.rw2` |
| Olympus / OM System | `.orf` |
| Ricoh / Pentax | `.pef` `.ptx` |
| Leica | `.rwl` `.raw` |
| Hasselblad | `.3fr` `.fff` |
| Samsung | `.srw` |
| Phase One | `.iiq` |
| Sigma | `.x3f` |
| Epson | `.erf` |
| Mamiya | `.mef` |
| Leaf / Capture One | `.mos` |

---

## Tech Stack

- [Electron](https://www.electronjs.org/) — desktop shell
- [React](https://react.dev/) + [Framer Motion](https://www.framer.com/motion/) — UI & animations
- [electron-vite](https://electron-vite.org/) — build tooling
- [MediaPipe Tasks Vision](https://developers.google.com/mediapipe) — on-device AI face/eye and composition checks
- Canvas luminance histograms — local exposure, black-frame, and white-frame detection
- macOS `sips` — GPU-accelerated RAW → JPEG conversion

---

## Build from Source

```bash
# Clone
git clone https://github.com/stevezzh819/PhotoCullingSystem.git
cd PhotoCullingSystem

# Install dependencies
npm install

# Run in development
npm run dev

# Build for macOS (produces DMG + ZIP in dist/)
npm run dist

# Build for Windows (produces NSIS installer in dist/)
npm run dist:win
```

**Requirements:**
- Node.js 18+
- macOS for `.dmg` builds and RAW conversion
- Windows or cross-compilation for `.exe` builds

---

## Buy Me a Coffee

If QuickD saved you time on a shoot, you can support development here:

<a href="https://buymeacoffee.com/stevezzh">
  <img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" height="50" alt="Buy Me A Coffee">
</a>

---

## License

MIT — © VIART PTE. LTD. 2026
