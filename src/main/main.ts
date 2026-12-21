import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  screen,
  session,
  type Display,
} from 'electron';
import {
  APP_NAME,
  EXPORT_FILENAME,
  HISTORY_FILENAME,
  STORE_FILENAME,
} from '../shared/constants';
import { createDefaultStore, createNoteItem } from '../shared/defaults';
import {
  getLocalDateKey,
  isTimerComplete,
  pauseTimer,
  resetTimer,
  shouldAlarmTrigger,
  startTimer,
} from '../shared/timer';
import type {
  DisplayInfo,
  HistoryPageResult,
  HistorySearchResult,
  OverlayStatePayload,
  MemoStore,
  TimerAction,
} from '../shared/types';
import {
  clamp,
  isFiniteNumber,
  sanitizeNoteId,
  sanitizeNotePatch,
  sanitizeSettingsPatch,
} from '../shared/validation';
import { atomicWrite } from './fsutil';
import { HistoryStore } from './history';
import { applyLaunchAtStartup } from './startup';
import {
  archiveNote,
  buildExportPayload,
  getCombinedArchive,
  loadStore,
  normalizeStore,
  pruneExpiredArchive,
  saveStoreAtomic,
} from './storage';
import { TrayController } from './tray';

// Must run BEFORE app.whenReady() on Linux Wayland sessions (e.g., CachyOS / Ubuntu Wayland)
// so transparent overlays and screen-saver always-on-top behave reliably via XWayland.
const isLinuxWayland =
  process.platform === 'linux' &&
  (process.env.XDG_SESSION_TYPE === 'wayland' || Boolean(process.env.WAYLAND_DISPLAY));

if (isLinuxWayland) {
  app.commandLine.appendSwitch('ozone-platform', 'x11');
}

const STRICT_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'";

let overlayWindow: BrowserWindow | null = null;
let editorWindow: BrowserWindow | null = null;
let trayController: TrayController | null = null;
let isQuitting = false;
let interactiveMode = false;
let store: MemoStore = createDefaultStore();
let storeFilePath = '';
let historyStore: HistoryStore | null = null;
let saveTimer: NodeJS.Timeout | null = null;

function scheduleSave(immediate = false): void {
  if (!storeFilePath) {
    return;
  }
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (immediate) {
    saveStoreAtomic(storeFilePath, store);
    return;
  }
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveStoreAtomic(storeFilePath, store);
  }, 200);
}

function getHistory(): HistoryStore {
  if (!historyStore) {
    historyStore = new HistoryStore(path.join(app.getPath('userData'), 'memo-history.json'));
  }
  return historyStore;
}

function resolveTargetDisplay(selectedDisplayId: number | null): Display {
  if (selectedDisplayId !== null) {
    const match = screen.getAllDisplays().find((d) => d.id === selectedDisplayId);
    if (match) {
      return match;
    }
  }
  return screen.getPrimaryDisplay();
}

function listDisplays(): DisplayInfo[] {
  const primaryId = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d, idx) => ({
    id: d.id,
    label: `Display ${idx + 1} (${d.bounds.width}×${d.bounds.height})${d.id === primaryId ? ' — Primary' : ''}`,
    width: d.bounds.width,
    height: d.bounds.height,
    isPrimary: d.id === primaryId,
  }));
}

function getOverlayState(): OverlayStatePayload {
  return {
    notes: store.notes,
    overlayVisible: store.settings.overlayVisible,
    globalOpacity: store.settings.globalOpacity,
    interactiveMode,
  };
}

function setClickThrough(win: BrowserWindow, ignore: boolean): void {
  if (ignore) {
    // { forward: true } enables hover detection on Windows/macOS; Linux X11/XWayland
    // ignores the second option, where Move / Resize Mode guarantees full mouse control.
    if (process.platform === 'linux') {
      win.setIgnoreMouseEvents(true);
    } else {
      win.setIgnoreMouseEvents(true, { forward: true });
    }
  } else {
    win.setIgnoreMouseEvents(false);
  }
}

function applyInteractiveMode(enabled: boolean): void {
  interactiveMode = enabled;
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    if (interactiveMode) {
      setClickThrough(overlayWindow, false);
      overlayWindow.setFocusable(true);
      if (store.settings.overlayVisible) {
        overlayWindow.show();
        overlayWindow.focus();
      }
      overlayWindow.setAlwaysOnTop(true, 'screen-saver');
    } else {
      setClickThrough(overlayWindow, true);
      overlayWindow.setFocusable(false);
      if (store.settings.overlayVisible) {
        overlayWindow.showInactive();
      }
      overlayWindow.setAlwaysOnTop(true, 'screen-saver');
    }
    overlayWindow.webContents.send('memo:overlay-state', getOverlayState());
  }
  if (editorWindow && !editorWindow.isDestroyed()) {
    editorWindow.webContents.send('memo:interactive-mode', interactiveMode);
  }
  trayController?.refresh();
}

function broadcastState(persist = true): void {
  if (persist) {
    scheduleSave();
  }
  const overlayState = getOverlayState();
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('memo:overlay-state', overlayState);
    if (store.settings.overlayVisible) {
      overlayWindow.showInactive();
      overlayWindow.setAlwaysOnTop(true, 'screen-saver');
    } else {
      overlayWindow.hide();
    }
  }
  if (editorWindow && !editorWindow.isDestroyed()) {
    editorWindow.webContents.send('memo:store-changed', store);
  }
  trayController?.refresh();
}

function installSecurityGuards(): void {
  const defaultSession = session.defaultSession;

  defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const isAllowedLocal =
      details.url.startsWith('file://') ||
      (!app.isPackaged && details.url.startsWith('devtools://'));
    callback({ cancel: !isAllowedLocal });
  });

  defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [STRICT_CSP],
      },
    });
  });
}

function attachWindowGuards(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) {
      event.preventDefault();
    }
  });
  win.webContents.on('did-fail-load', (_e, code, desc, url) => {
    console.error('[Fmemo] did-fail-load:', code, desc, url);
  });
  win.webContents.on('render-process-gone', (_e, details) => {
    console.error('[Fmemo] render-process-gone:', details);
  });
}

function syncOverlayBounds(): void {
  if (!overlayWindow || overlayWindow.isDestroyed()) {
    return;
  }
  const display = resolveTargetDisplay(store.settings.selectedDisplayId);
  overlayWindow.setBounds(display.bounds);
}

function createOverlayWindow(): BrowserWindow {
  const display = resolveTargetDisplay(store.settings.selectedDisplayId);

  const win = new BrowserWindow({
    x: display.bounds.x,
    y: display.bounds.y,
    width: display.bounds.width,
    height: display.bounds.height,
    transparent: true,
    frame: false,
    skipTaskbar: true,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    focusable: false,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  attachWindowGuards(win);
  win.setAlwaysOnTop(true, 'screen-saver');
  setClickThrough(win, true);

  if (process.platform === 'darwin') {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }

  win.on('closed', () => {
    overlayWindow = null;
  });

  win.once('ready-to-show', () => {
    if (!win.isDestroyed() && store.settings.overlayVisible) {
      win.showInactive();
      win.setAlwaysOnTop(true, 'screen-saver');
    }
  });

  void win.loadFile(path.join(__dirname, '..', 'overlay', 'overlay.html'));
  return win;
}

function createEditorWindow(): BrowserWindow {
  const iconPath = path.join(
    __dirname,
    '..',
    '..',
    'assets',
    process.platform === 'win32' ? 'icon.ico' : 'icon.png'
  );

  const win = new BrowserWindow({
    width: 1060,
    height: 720,
    minWidth: 800,
    minHeight: 560,
    title: `${APP_NAME} Editor`,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#f3f9f8',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  attachWindowGuards(win);

  win.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      win.hide();
    }
  });

  win.on('closed', () => {
    editorWindow = null;
  });

  win.once('ready-to-show', () => {
    if (!win.isDestroyed()) {
      win.show();
      win.focus();
    }
  });

  win.webContents.on('did-finish-load', () => {
    if (!win.isDestroyed() && !win.isVisible()) {
      win.show();
      win.focus();
    }
  });

  void win.loadFile(path.join(__dirname, '..', 'editor', 'editor.html'));
  return win;
}

function showEditor(selectNoteId?: string): void {
  if (!editorWindow || editorWindow.isDestroyed()) {
    editorWindow = createEditorWindow();
  }
  if (editorWindow.isMinimized()) {
    editorWindow.restore();
  }
  editorWindow.show();
  editorWindow.focus();
  if (selectNoteId) {
    editorWindow.webContents.send('memo:select-note', selectNoteId);
  }
}

function nextZIndex(): number {
  let max = 0;
  for (const n of store.notes) {
    if (n.zIndex > max) {
      max = n.zIndex;
    }
  }
  return max + 1;
}

function minZIndex(): number {
  let min = Number.POSITIVE_INFINITY;
  for (const n of store.notes) {
    if (n.zIndex < min) {
      min = n.zIndex;
    }
  }
  return Number.isFinite(min) ? min : 1;
}

function normalizeZIndices(): void {
  const sorted = [...store.notes].sort((a, b) => a.zIndex - b.zIndex);
  sorted.forEach((n, idx) => {
    n.zIndex = idx + 1;
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle('memo:get-store', (): MemoStore => store);
  ipcMain.handle('memo:get-overlay-state', (): OverlayStatePayload => getOverlayState());
  ipcMain.handle('memo:get-display-info', () => {
    const d = resolveTargetDisplay(store.settings.selectedDisplayId);
    return { width: d.bounds.width, height: d.bounds.height };
  });
  ipcMain.handle('memo:get-displays', (): DisplayInfo[] => listDisplays());

  ipcMain.handle('memo:create-note', (): MemoStore => {
    const note = createNoteItem(
      {
        x: store.settings.defaults.x,
        width: store.settings.defaults.width,
        fontSize: store.settings.defaults.fontSize,
        fontFamily: store.settings.defaults.fontFamily,
        opacity: store.settings.defaults.opacity,
        showBorder: store.settings.defaults.showBorder,
        softBg: store.settings.defaults.softBg,
        textShadow: store.settings.defaults.textShadow,
        zIndex: nextZIndex(),
      },
      store.notes.length
    );
    store.notes.push(note);
    broadcastState();
    return store;
  });

  ipcMain.handle('memo:duplicate-note', (_event, rawId: unknown): MemoStore => {
    const id = sanitizeNoteId(rawId);
    if (!id) return store;
    const existing = store.notes.find((n) => n.id === id);
    if (!existing) return store;
    const copy = {
      ...existing,
      id: crypto.randomUUID(),
      x: Math.max(0, Math.min(95, existing.x - 2)),
      y: Math.max(0, Math.min(90, existing.y + 4)),
      zIndex: nextZIndex(),
      timer: { ...existing.timer, running: false, startedAt: null, finished: false },
      blink: { ...existing.blink },
      alarm: { ...existing.alarm, triggered: false },
    };
    store.notes.push(copy);
    broadcastState();
    return store;
  });

  ipcMain.handle('memo:delete-note', (_event, rawId: unknown): MemoStore => {
    const id = sanitizeNoteId(rawId);
    if (!id) return store;
    const index = store.notes.findIndex((n) => n.id === id);
    if (index >= 0) {
      const [removed] = store.notes.splice(index, 1);
      archiveNote(store, getHistory(), removed, 'deleted', Date.now());
      broadcastState();
    }
    return store;
  });

  ipcMain.handle(
    'memo:update-note',
    (_event, rawId: unknown, rawPatch: unknown): MemoStore => {
      const id = sanitizeNoteId(rawId);
      if (!id) return store;
      const note = store.notes.find((n) => n.id === id);
      if (!note) return store;
      Object.assign(note, sanitizeNotePatch(rawPatch));
      broadcastState();
      return store;
    }
  );

  ipcMain.handle(
    'memo:timer-action',
    (_event, rawId: unknown, rawAction: unknown): MemoStore => {
      const id = sanitizeNoteId(rawId);
      if (!id) return store;
      const note = store.notes.find((n) => n.id === id);
      if (!note) return store;
      const action = rawAction as TimerAction;
      const now = Date.now();
      if (action === 'start') {
        note.timer = startTimer(note.timer, now);
      } else if (action === 'pause') {
        note.timer = pauseTimer(note.timer, now);
      } else if (action === 'reset') {
        note.timer = resetTimer(note.timer);
      } else {
        return store;
      }
      broadcastState();
      return store;
    }
  );

  ipcMain.handle('memo:dismiss-alert', (_event, rawId: unknown): MemoStore => {
    const id = sanitizeNoteId(rawId);
    if (!id) return store;
    const note = store.notes.find((n) => n.id === id);
    if (note) {
      note.timer = { ...note.timer, finished: false };
      note.alarm = { ...note.alarm, triggered: false };
      note.blink = { ...note.blink, enabled: false };
      broadcastState();
    }
    return store;
  });

  ipcMain.handle(
    'history:list',
    (_event, rawOffset: unknown, rawLimit: unknown): HistoryPageResult => {
      const offset = isFiniteNumber(rawOffset) ? Math.max(0, Math.floor(rawOffset)) : 0;
      const limit = isFiniteNumber(rawLimit) ? clamp(Math.floor(rawLimit), 1, 100) : 10;
      const combined = getCombinedArchive(store, getHistory());
      const items = combined.slice(offset, offset + limit);
      return {
        items,
        total: combined.length,
        hasMore: offset + items.length < combined.length,
      };
    }
  );

  ipcMain.handle('history:search', (_event, rawQuery: unknown): HistorySearchResult => {
    const query = typeof rawQuery === 'string' ? rawQuery.slice(0, 200).trim().toLowerCase() : '';
    const combined = getCombinedArchive(store, getHistory());
    const items = query
      ? combined.filter(
          (rec) =>
            rec.note.text.toLowerCase().includes(query) ||
            rec.reason.toLowerCase().includes(query)
        )
      : combined;
    return { items, total: items.length };
  });

  ipcMain.handle(
    'history:restore',
    (_event, rawId: unknown): { store: MemoStore; restored: boolean } => {
      const id = sanitizeNoteId(rawId);
      if (!id) return { store, restored: false };
      const history = getHistory();
      let found = store.archive.find((r) => r.id === id) ?? null;
      if (found) {
        store.archive = store.archive.filter((r) => r.id !== id);
        history.deleteById(id); // clean up if duplicated after a crash
      } else {
        found = history.findById(id);
        if (found) {
          history.deleteById(id);
        }
      }
      if (!found) {
        return { store, restored: false };
      }
      const restoredNote = {
        ...structuredClone(found.note),
        id: crypto.randomUUID(),
        visible: true,
        zIndex: nextZIndex(),
        timer: {
          ...found.note.timer,
          running: false,
          startedAt: null,
          finished: false,
        },
        alarm: {
          ...found.note.alarm,
          triggered: false,
        },
      };
      store.notes.push(restoredNote);
      broadcastState();
      return { store, restored: true };
    }
  );

  ipcMain.handle('history:deleteForever', (_event, rawId: unknown): boolean => {
    const id = sanitizeNoteId(rawId);
    if (!id) return false;
    const before = store.archive.length;
    store.archive = store.archive.filter((r) => r.id !== id);
    const removedArchive = store.archive.length < before;
    const removedHistory = getHistory().deleteById(id);
    if (removedArchive) {
      broadcastState();
    }
    return removedArchive || removedHistory;
  });

  ipcMain.handle('history:clearAll', (): MemoStore => {
    store.archive = [];
    getHistory().clear();
    broadcastState();
    return store;
  });

  ipcMain.handle('memo:bring-to-front', (_event, rawId: unknown): MemoStore => {
    const id = sanitizeNoteId(rawId);
    if (!id) return store;
    const note = store.notes.find((n) => n.id === id);
    if (note) {
      note.zIndex = nextZIndex();
      normalizeZIndices();
      broadcastState();
    }
    return store;
  });

  ipcMain.handle('memo:send-to-back', (_event, rawId: unknown): MemoStore => {
    const id = sanitizeNoteId(rawId);
    if (!id) return store;
    const note = store.notes.find((n) => n.id === id);
    if (note) {
      note.zIndex = minZIndex() - 1;
      normalizeZIndices();
      broadcastState();
    }
    return store;
  });

  ipcMain.handle('memo:update-settings', (_event, rawPatch: unknown): MemoStore => {
    const patch = sanitizeSettingsPatch(rawPatch);
    const displayChanged =
      'selectedDisplayId' in patch && patch.selectedDisplayId !== store.settings.selectedDisplayId;
    const startupChanged =
      'launchAtStartup' in patch && patch.launchAtStartup !== store.settings.launchAtStartup;

    const retentionChanged =
      'historyRetentionDays' in patch &&
      patch.historyRetentionDays !== store.settings.historyRetentionDays;

    Object.assign(store.settings, patch);

    if (displayChanged) {
      syncOverlayBounds();
    }
    if (retentionChanged) {
      pruneExpiredArchive(store, getHistory(), Date.now());
    }
    if (startupChanged) {
      try {
        applyLaunchAtStartup(store.settings.launchAtStartup);
      } catch (err) {
        console.error('[Fmemo] Failed to update startup setting:', err);
      }
    }
    broadcastState();
    return store;
  });

  ipcMain.handle('memo:set-interactive-mode', (_event, rawEnabled: unknown): boolean => {
    applyInteractiveMode(Boolean(rawEnabled));
    return interactiveMode;
  });

  ipcMain.on('memo:overlay-ignore-mouse', (_event, rawIgnore: unknown) => {
    if (interactiveMode || !overlayWindow || overlayWindow.isDestroyed()) {
      return;
    }
    setClickThrough(overlayWindow, Boolean(rawIgnore));
  });

  // Temporarily drop screen-saver always-on-top while a native color picker opens
  // so the OS palette renders cleanly IN FRONT of the overlay popup menu.
  ipcMain.on('memo:overlay-on-top', (_event, rawOnTop: unknown) => {
    if (!overlayWindow || overlayWindow.isDestroyed()) {
      return;
    }
    const onTop = Boolean(rawOnTop);
    if (onTop) {
      overlayWindow.setAlwaysOnTop(true, 'screen-saver');
    } else {
      overlayWindow.setAlwaysOnTop(false);
    }
  });

  ipcMain.handle('memo:open-editor-for-note', (_event, rawId: unknown): void => {
    const id = sanitizeNoteId(rawId);
    applyInteractiveMode(false);
    showEditor(id ?? undefined);
  });

  ipcMain.handle('memo:export-json', async (): Promise<boolean> => {
    const result = await dialog.showSaveDialog({
      title: `Export ${APP_NAME} Data`,
      defaultPath: EXPORT_FILENAME,
      filters: [{ name: 'JSON Files', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) {
      return false;
    }
    // History is excluded from export by default.
    atomicWrite(result.filePath, buildExportPayload(store, false));
    return true;
  });

  ipcMain.handle('memo:import-json', async (): Promise<MemoStore | null> => {
    const result = await dialog.showOpenDialog({
      title: `Import ${APP_NAME} Data`,
      properties: ['openFile'],
      filters: [{ name: 'JSON Files', extensions: ['json'] }],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    try {
      const content = fs.readFileSync(result.filePaths[0], 'utf8');
      const parsed = JSON.parse(content) as unknown;
      store = normalizeStore(parsed);
      syncOverlayBounds();
      broadcastState();
      return store;
    } catch {
      return null;
    }
  });
}

app.whenReady().then(() => {
  if (isLinuxWayland) {
    console.info('[Fmemo] Wayland session detected; switched Ozone platform to x11 (XWayland).');
  }

  storeFilePath = path.join(app.getPath('userData'), STORE_FILENAME);
  const historyFilePath = path.join(app.getPath('userData'), HISTORY_FILENAME);

  // Patch-safe backup: snapshot existing notes & history whenever app version changes
  // so updating/installing a new patch can never silently wipe user data.
  try {
    const backupDir = path.join(app.getPath('userData'), 'backups');
    const safeVer = app.getVersion().replace(/[^0-9a-zA-Z._-]/g, '_');
    const versionMarker = path.join(backupDir, '.last-version');
    const prevVersion = fs.existsSync(versionMarker)
      ? fs.readFileSync(versionMarker, 'utf8').trim()
      : '';

    if (prevVersion !== safeVer) {
      fs.mkdirSync(backupDir, { recursive: true });
      const tag = `${prevVersion || 'pre'}-to-${safeVer}-${Date.now()}`;
      if (fs.existsSync(storeFilePath)) {
        fs.copyFileSync(storeFilePath, path.join(backupDir, `memo-${tag}.json`));
      }
      if (fs.existsSync(historyFilePath)) {
        fs.copyFileSync(historyFilePath, path.join(backupDir, `memo-history-${tag}.json`));
      }
      fs.writeFileSync(versionMarker, safeVer, 'utf8');

      // Keep at most 10 backup files so disk stays tidy.
      const backupFiles = fs
        .readdirSync(backupDir)
        .filter((f) => f.endsWith('.json'))
        .map((f) => ({ name: f, mtime: fs.statSync(path.join(backupDir, f)).mtimeMs }))
        .sort((a, b) => b.mtime - a.mtime);
      for (const old of backupFiles.slice(10)) {
        fs.unlinkSync(path.join(backupDir, old.name));
      }
    }
  } catch (err) {
    console.error('[Fmemo] Backup before upgrade failed:', err);
  }

  store = loadStore(storeFilePath);
  historyStore = new HistoryStore(historyFilePath);
  pruneExpiredArchive(store, historyStore, Date.now());

  installSecurityGuards();
  registerIpcHandlers();
  overlayWindow = createOverlayWindow();
  editorWindow = createEditorWindow();

  trayController = new TrayController({
    getOverlayVisible: () => store.settings.overlayVisible,
    getInteractiveMode: () => interactiveMode,
    onToggleOverlay: () => {
      store.settings.overlayVisible = !store.settings.overlayVisible;
      broadcastState();
    },
    onOpenEditor: () => showEditor(),
    onToggleInteractive: () => applyInteractiveMode(!interactiveMode),
    onPauseAllTimers: () => {
      const now = Date.now();
      for (const note of store.notes) {
        if (note.timer.running) {
          note.timer = pauseTimer(note.timer, now);
        }
      }
      broadcastState();
    },
    onQuit: () => {
      isQuitting = true;
      scheduleSave(true);
      app.quit();
    },
  });

  // Check running timers and OS-clock alarms once per second.
  setInterval(() => {
    const nowDate = new Date();
    const now = nowDate.getTime();
    let changed = false;
    for (const note of store.notes) {
      if (isTimerComplete(note.timer, now)) {
        note.timer = {
          ...note.timer,
          elapsedBeforePauseSec: note.timer.durationSec,
          running: false,
          startedAt: null,
          finished: true,
        };
        if (note.timer.onFinish === 'blink' || note.timer.onFinish === 'both') {
          note.blink = { ...note.blink, enabled: true };
        }
        if (note.timer.onFinish === 'setOpacity100' || note.timer.onFinish === 'both') {
          note.opacity = 1;
        }
        if (note.timer.onFinish === 'hide') {
          note.visible = false;
        }
        archiveNote(store, getHistory(), note, 'completed', now);
        changed = true;
      }

      if (shouldAlarmTrigger(note.alarm, nowDate)) {
        note.alarm = {
          ...note.alarm,
          lastTriggeredDate: getLocalDateKey(nowDate),
          triggered: true,
        };
        note.visible = true;
        note.opacity = 1;
        note.blink = { ...note.blink, enabled: true };
        archiveNote(store, getHistory(), note, 'completed', now);
        changed = true;
      }
    }
    if (changed) {
      broadcastState();
    }
  }, 1000);

  screen.on('display-metrics-changed', syncOverlayBounds);
  screen.on('display-added', syncOverlayBounds);
  screen.on('display-removed', syncOverlayBounds);
});

app.on('before-quit', () => {
  isQuitting = true;
  scheduleSave(true);
  trayController?.destroy();
});

app.on('window-all-closed', () => {
  if (isQuitting) {
    app.quit();
  }
});
