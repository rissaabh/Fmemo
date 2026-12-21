# Fmemo

**Fmemo** is a 100% local, private, open-source (MIT) cross-platform desktop app for floating, click-through screen notes.

Repository: [rissaabh/Fmemo](https://github.com/rissaabh/Fmemo) · Patch notes: [CHANGELOG.md](./CHANGELOG.md)

---

## Features

- **Click-through overlay window:** Transparent, frameless, always-on-top (`screen-saver` level), `focusable: false`, `showInactive()` so it stays over apps and borderless fullscreen video without stealing focus or blocking your mouse.
- **Separate Editor window:** Opened from the desktop/app icon or the system tray. Live-edits every note instantly.
- **Direct desktop controls + Move/Resize Mode:**
  - Top-left **`⋮⋮`** grip to drag notes anywhere (including overlapping other notes).
  - Top-right borderless **`⋯`** button for quick Color Hue, Text/BG/Border, Opacity, Light Border, Bring to Front, Send to Back, Open in Editor, and Delete.
  - Bottom-right **`◢`** corner grip to resize to any width and height with the mouse.
  - Full **`Move / Resize`** mode toggle (ideal for Linux/XWayland) with a floating **`Done / Click-through`** pill.
- **Full `Position & Size` parity in Editor:** Interactive display mini-map with drag/resize/overlap, numeric `X (%)`, `Y (%)`, `Width (px)`, `Height (px)`, **`Bring to Front` / `Send to Back`**, and **`Reset to Right`**.
- **Color Grading:** Change **Hue**, **Tone (Dark ↔ Light)**, **Accent**, and **BG** for the entire Editor, plus per-note **Hue**, **Text**, **BG**, and **Border** colors.
- **Countdown timers & OS-clock alarms:**
  - Per-note `mm:ss` countdown (`Start / Pause / Reset`) that survives pause/resume and app restarts via `elapsedBeforePauseSec` + `startedAt`.
  - Per-note **OS-clock alarm** (`HH:MM` 24h local time, fires once per day).
  - Pure CSS `@keyframes memo-blink` opacity-only blink configured **in seconds**.
  - Brighter alert glow + **`Dismiss`** button when a countdown ends or an alarm hits.
- **Two-tier crash-safe History & Archive:**
  - `userData/memo.json`: settings, active notes (uncapped), and `archive[]` (capped at `30`, newest first).
  - `userData/memo-history.json`: lazy-loaded overflow beyond `30` (uncapped, own `schemaVersion`).
  - Crash-safe overflow (append to history first, then trim from `archive`), id-deduped on load.
  - History tab with **`Load more`** paging, cross-tier **Search**, **Restore**, **Delete forever**, **Clear all**, **`Save history`** toggle, and optional **`Auto-delete older than N days`** (default OFF).
- **System Tray & OS Startup:**
  - Tray menu: `Show / Hide Overlay`, `Open Editor`, `Move / Resize Mode`, `Pause All Timers`, `Quit`.
  - Optional **Launch at OS startup** (Windows/macOS login item; Linux XDG `~/.config/autostart/fmemo.desktop`).
- **Multi-monitor picker** (automatically falls back to the primary display if a monitor is disconnected) and **JSON Import / Export** (history excluded from export by default).
- **No global shortcuts** registered.

---

## Privacy & Security

- **100% local:** Zero network calls, zero telemetry, zero analytics, zero auto-update pings, zero remote fonts or CDNs.
- **Strict CSP:** `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'`.
- **Network lockout:** `session.defaultSession.webRequest.onBeforeRequest` cancels every non-local request (`devtools://` only allowed when unpackaged).
- **Electron hardening:** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, typed `window.api` via `contextBridge`, runtime validation on every IPC handler, and blocked `window.open` / external navigation.
- **Atomic writes & patch-safe backups:** Both `memo.json` and `memo-history.json` write to a temp file and rename atomically. Corrupt files are backed up rather than silently overwritten, and version upgrades automatically snapshot existing data into `userData/backups/` (retaining the latest 10 backups).

---

## Install & Run from Source

Requires Node.js 18+ (20+ recommended).

```bash
git clone https://github.com/rissaabh/Fmemo.git
cd Fmemo
npm install
npm run dev
```

### Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Compile TypeScript, copy static assets, and launch Fmemo |
| `npm run build` | Build `dist/` for production |
| `npm run typecheck` | Run strict TypeScript checks |
| `npm run dist:win` | Package Windows installer (`nsis`) and `portable` executable |
| `npm run dist:linux` | Package Linux `AppImage` and `deb` |

Packaged outputs are written to `release/`.

> **Windows tip:** If `electron-builder` fails with `spawn UNKNOWN` while signing the NSIS uninstaller inside a synced folder like OneDrive, copy/clone the repo to a plain local path (e.g. `C:\dev\Fmemo`) and run `npm run dist:win` there.

---

## Known Platform Limitations

- **Windows 11:** Works above normal windows and **borderless fullscreen video**. Exclusive-fullscreen DirectX games can still render over OS overlay windows.
- **Linux (CachyOS / Ubuntu):**
  - Works natively on **X11**.
  - On **Wayland**, Fmemo automatically sets `--ozone-platform=x11` (XWayland) before `app.whenReady()` for reliable transparency and always-on-top behavior.
  - Transparency requires a running compositor.
  - Direct hover-based click-through (`{ forward: true }`) is not consistently supported by X11/XWayland; use the **`Move / Resize`** button in the Editor or Tray menu for reliable mouse control.
- **macOS (best-effort):** Calls `setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })` so the overlay stays visible across fullscreen Spaces.

---

## Interactive Web Demo (`web/`)

The [`web/`](./web) folder contains a zero-dependency static landing page where the **entire website acts as a live Fmemo overlay**:
- Every page section floats as a real draggable, resizable, color-gradable note controlled from the built-in Editor.
- Includes a 3-step guided spotlight tutorial (Move → Resize → Change Color) with background blur, freeze, **`Skip Tutorial`**, and **`Start Tutorial`** replay.
- Host directly on GitHub Pages, Vercel, or Cloudflare Pages, or open `web/index.html` locally.

---

## Project Structure

```text
assets/
├── icon.svg             # 2C Minimal Bold vector logo
├── icon.png             # 256×256 transparent PNG (tray / Linux)
└── icon.ico             # Windows app & shortcut icon
scripts/
└── copy-static.mjs      # Copies HTML/CSS assets into dist/
web/
├── index.html           # Full-page live overlay website
├── styles.css           # Responsive theme, tour blur & popup styles
├── demo.js              # Interactive notes, editor & guided tutorial
└── icon.svg             # Self-contained copy of the 2C icon
src/
├── shared/
│   ├── constants.ts     # APP_NAME ('Fmemo'), filenames, repo metadata
│   ├── types.ts         # Store, NoteItem, ArchivedNote, IPC types
│   ├── defaults.ts      # Default store & note factory
│   ├── validation.ts    # Runtime IPC & schema sanitization
│   └── timer.ts         # Pure countdown & OS-clock alarm helpers
├── main/
│   ├── main.ts          # Electron lifecycle, CSP, windows, IPC, 1s watcher
│   ├── fsutil.ts        # Shared atomicWrite utility
│   ├── storage.ts       # memo.json + 30-item archive + overflow trigger
│   ├── history.ts       # Lazy-loaded memo-history.json overflow tier
│   ├── startup.ts       # Cross-platform launch-at-boot helper
│   └── tray.ts          # System tray menu & app icon loader
├── preload/
│   └── preload.ts       # Typed contextBridge API (window.api)
├── overlay/             # Transparent click-through overlay (vanilla HTML/CSS/TS)
└── editor/              # Separate Editor & History window (vanilla HTML/CSS/TS)
```

---

## License

Licensed under the [MIT License](./LICENSE) — © 2026 [rissaabh/Fmemo](https://github.com/rissaabh/Fmemo).
