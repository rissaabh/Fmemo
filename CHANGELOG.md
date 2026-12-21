# Changelog — Fmemo

All notable changes to **Fmemo** ([rissaabh/Fmemo](https://github.com/rissaabh/Fmemo)) are documented here.

## v0.1.1 — Patch Notes (2026-12-21)

### Fixed (Desktop App)
- **Native color picker stacking:** Temporarily drops the overlay's `'screen-saver'` always-on-top level while a native `Text` / `BG` / `Border` color picker is open so the OS color palette renders cleanly **in front of** the `⋯` popup menu. Restores always-on-top automatically on close.
- **Quick menu (`⋯`) auto-close bug:** Kept the popup open while changing colors, sliders, and options outside Move / Resize Mode, and added an active-input guard so slider thumbs never jump during live updates.
- **Quick menu (`⋯`) stuck-open bug:** Added a header **`×` close button**, capture-phase outside `pointerdown` dismissal with `body.menu-open`, force-close on overlay hide, and explicit close before **`Open in Editor`**.
- **Editor startup visibility:** Ensured the Editor window always shows and focuses reliably on launch (`did-finish-load` fallback).

### Added (Desktop App)
- **Patch-safe automatic backups:** Before loading data after an app version change, Fmemo snapshots existing `memo.json` and `memo-history.json` into `userData/backups/` (keeping the latest 10 backups) so installing updates never wipes user notes.
- **2C Minimal Bold app icon:** Added `assets/icon.svg`, `assets/icon.png`, and `assets/icon.ico` across the Desktop shortcut, Editor window/taskbar, System Tray, and `electron-builder` packaging.

### Added & Improved (Web Page — `web/`)
- **Full-page live overlay:** Turned the entire website into a live Fmemo notes overlay (removed the fake boxed demo canvas).
- **Complete feature parity:** Added Editor Color Grading (`Hue`, `Tone`, `Accent`, `BG`), mini-map drag/overlap, per-note color/font/size/opacity/style controls, timers, OS-clock alarms, CSS blink (in seconds), and a History tab pre-seeded with *Star the repo on GitHub ★*.
- **Interactive guided tutorial:** Added a 3-step spotlight tour (Move → Resize → Change Color) with background blur & freeze, **`Skip Tutorial`** button, `Esc` support, and **`Start Tutorial`** replay.
- **First-load welcome intro** modal and updated hero product pitch.
- Pointed **Download** links directly to the main GitHub repository ([rissaabh/Fmemo](https://github.com/rissaabh/Fmemo)).

### Docs
- Cleaned up `README.md` with `scripts/copy-static.mjs` layout and Windows packaging note (removed YouTube closed captions comparison).

---

## v0.1.0 — Initial Release (2026-12-19)

- 100% local, private Electron overlay (`default-src 'none'; style-src 'self'`, `webRequest` lockout, `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`).
- Click-through overlay window (`focusable: false`, `showInactive()`, `'screen-saver'` always-on-top) with direct **`⋮⋮`** drag, **`◢`** resize, and borderless **`⋯`** quick menu.
- Separate Editor window with live preview, Move / Resize Mode, overlapping `zIndex`, and interactive mini-map.
- Countdown timers (`elapsedBeforePauseSec` + `startedAt`, restart-safe), OS-clock alarms (once per day), CSS `@keyframes` opacity-only blink (in seconds), and brighter alert glow with **`Dismiss`**.
- Two-tier crash-safe persistence (`memo.json` with 30-item `archive[]` + lazy-loaded `memo-history.json` overflow), atomic writes, retention settings, and JSON import/export (history excluded by default).
- Cross-platform support: Windows 11, CachyOS / Ubuntu Linux (automatic `--ozone-platform=x11` on Wayland), macOS best-effort, System Tray menu, and optional Launch at OS startup.
- MIT License.
