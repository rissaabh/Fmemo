# Contributing to Fmemo

Thanks for helping improve **Fmemo** (`https://github.com/rissaabh/Fmemo`).

## Local Setup

```bash
npm install
npm run dev
```

## Hard Rules (Keep These Intact)

- **100% local & private:** No network requests, telemetry, analytics, update pings, remote fonts, or CDNs.
- **Strict CSP:** Keep `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'`. Do not add inline `style=""` attributes; use CSSOM `element.style.setProperty(...)`.
- **Electron security:** Keep `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, and validate all IPC inputs in `src/shared/validation.ts`.
- **Atomic writes:** Always persist files via `atomicWrite()` in `src/main/fsutil.ts`.
- **No heavy UI frameworks:** Stick to TypeScript and vanilla HTML/CSS.

## Before Opening a Pull Request

Run these checks and make sure they exit with code `0`:

```bash
npm run typecheck
npm run build
```

## Reporting Bugs

Please include:
- OS and version (e.g., Windows 11, CachyOS Wayland, Ubuntu X11/Wayland)
- Whether a compositor is running (on Linux)
- Steps to reproduce and any terminal output
