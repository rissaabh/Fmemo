import type {
  ArchivedNote,
  DisplayInfo,
  EditorTheme,
  NoteItem,
  NotePatch,
  MemoStore,
} from '../shared/types';

const HISTORY_PAGE_SIZE = 10;

let currentStore: MemoStore | null = null;
let selectedId: string | null = null;
let menuNoteId: string | null = null;
let isInteractiveMode = false;
let activeTab: 'notes' | 'history' = 'notes';
let historyItems: ArchivedNote[] = [];
let historyTotal = 0;
let historyHasMore = false;
let historyQuery = '';
let displayInfo = { width: 1920, height: 1080 };
let availableDisplays: DisplayInfo[] = [];

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) {
    throw new Error(`Missing element #${id}`);
  }
  return node as T;
}

function getSelectedNote(): NoteItem | null {
  if (!currentStore || !selectedId) {
    return null;
  }
  return currentStore.notes.find((n) => n.id === selectedId) ?? null;
}

function getMenuNote(): NoteItem | null {
  if (!currentStore || !menuNoteId) {
    return null;
  }
  return currentStore.notes.find((n) => n.id === menuNoteId) ?? null;
}

function formatMmSs(totalSeconds: number): string {
  const clamped = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function parseMmSs(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return 0;
  }
  const colonMatch = /^(\d{1,3}):([0-5]?\d)$/.exec(trimmed);
  if (colonMatch) {
    return Math.min(86400, Number.parseInt(colonMatch[1], 10) * 60 + Number.parseInt(colonMatch[2], 10));
  }
  const bareMatch = /^\d{1,5}$/.exec(trimmed);
  if (bareMatch) {
    return Math.min(86400, Number.parseInt(bareMatch[0], 10));
  }
  return null;
}

function getRemainingSec(note: NoteItem, nowMs: number): number {
  const t = note.timer;
  if (t.durationSec <= 0) {
    return 0;
  }
  const live = t.running && t.startedAt !== null ? Math.max(0, (nowMs - t.startedAt) / 1000) : 0;
  return Math.max(0, t.durationSec - (t.elapsedBeforePauseSec + live));
}

function firstLine(text: string): string {
  const line = text.split('\n')[0]?.trim() ?? '';
  return line.length > 0 ? line : 'Empty note';
}

function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const light = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toHex = (v: number): string =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function hexLuminance(hex: string): number {
  const cleaned = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return 0.9;
  }
  const r = Number.parseInt(cleaned.slice(0, 2), 16) / 255;
  const g = Number.parseInt(cleaned.slice(2, 4), 16) / 255;
  const b = Number.parseInt(cleaned.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function hexToRgba(hex: string, alpha: number): string {
  const cleaned = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `rgba(29, 138, 132, ${alpha})`;
  }
  const r = Number.parseInt(cleaned.slice(0, 2), 16);
  const g = Number.parseInt(cleaned.slice(2, 4), 16);
  const b = Number.parseInt(cleaned.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function applyEditorTheme(theme: EditorTheme): void {
  const root = document.documentElement;
  const isLight = hexLuminance(theme.bgColor) >= 0.45;
  const h = theme.hue;

  const bar = isLight ? hslToHex(h, 24, 91) : hslToHex(h, 20, 11);
  const panel = isLight ? hslToHex(h, 22, 99) : hslToHex(h, 18, 16);
  const panelSoft = isLight ? hslToHex(h, 22, 94) : hslToHex(h, 18, 13);
  const border = isLight ? 'rgba(20, 48, 52, 0.14)' : 'rgba(230, 245, 245, 0.14)';
  const borderStrong = isLight ? 'rgba(20, 48, 52, 0.28)' : 'rgba(230, 245, 245, 0.26)';
  const text = isLight ? hslToHex(h, 38, 15) : hslToHex(h, 22, 93);
  const textMuted = isLight ? hslToHex(h, 20, 38) : hslToHex(h, 16, 68);

  root.style.setProperty('--bg', theme.bgColor);
  root.style.setProperty('--bar', bar);
  root.style.setProperty('--panel', panel);
  root.style.setProperty('--panel-soft', panelSoft);
  root.style.setProperty('--border', border);
  root.style.setProperty('--border-strong', borderStrong);
  root.style.setProperty('--text', text);
  root.style.setProperty('--text-muted', textMuted);
  root.style.setProperty('--accent', theme.accentColor);
  root.style.setProperty('--accent-soft', hexToRgba(theme.accentColor, isLight ? 0.14 : 0.24));
  root.style.setProperty('--danger', isLight ? '#b83a3a' : '#ff8c8c');
  root.style.setProperty('--danger-soft', isLight ? 'rgba(184, 58, 58, 0.1)' : 'rgba(255, 107, 107, 0.18)');
}

function setPillState(button: HTMLButtonElement, active: boolean): void {
  button.classList.toggle('active', active);
  button.setAttribute('aria-pressed', String(active));
}

function closeQuickMenu(): void {
  menuNoteId = null;
  el<HTMLElement>('quick-menu').classList.add('hidden');
}

function syncQuickMenuFields(note: NoteItem): void {
  el<HTMLInputElement>('qm-hue').value = String(Math.round(note.hue));
  el<HTMLInputElement>('qm-text').value = note.color;
  el<HTMLInputElement>('qm-bg').value = note.bgColor;
  el<HTMLInputElement>('qm-border').value = note.borderColor;
  el<HTMLInputElement>('qm-opacity').value = String(Math.round(note.opacity * 100));
  el<HTMLElement>('qm-border-state').textContent = note.showBorder ? 'ON' : 'OFF';
}

function openQuickMenu(note: NoteItem, anchor: HTMLElement): void {
  menuNoteId = note.id;
  const menu = el<HTMLElement>('quick-menu');
  syncQuickMenuFields(note);

  const rect = anchor.getBoundingClientRect();
  const left = Math.min(window.innerWidth - 254, Math.max(10, rect.left + 8));
  const top = Math.min(window.innerHeight - 280, Math.max(10, rect.bottom + 6));
  menu.style.setProperty('--qm-left', `${Math.round(left)}px`);
  menu.style.setProperty('--qm-top', `${Math.round(top)}px`);
  menu.classList.remove('hidden');
}

function renderNotesList(store: MemoStore): void {
  const list = el<HTMLUListElement>('notes-list');
  list.replaceChildren();

  for (const note of store.notes) {
    const li = document.createElement('li');
    li.className = 'note-item';
    if (note.id === selectedId) {
      li.classList.add('selected');
    }
    li.addEventListener('click', () => {
      selectedId = note.id;
      render(store);
    });

    const top = document.createElement('div');
    top.className = 'note-item-top';

    const title = document.createElement('div');
    title.className = 'note-item-title';

    const dot = document.createElement('span');
    dot.className = 'color-dot';
    dot.style.setProperty('--dot-color', note.borderColor);

    const label = document.createElement('span');
    label.className = 'label';
    label.textContent = firstLine(note.text);

    title.append(dot, label);

    const actions = document.createElement('div');
    actions.className = 'item-actions';

    const visBtn = document.createElement('button');
    visBtn.type = 'button';
    visBtn.className = 'vis-btn';
    visBtn.title = note.visible ? 'Hide note' : 'Show note';
    visBtn.textContent = note.visible ? 'Hide' : 'Show';
    visBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      void window.api.updateNote(note.id, { visible: !note.visible });
    });

    const dotsBtn = document.createElement('button');
    dotsBtn.type = 'button';
    dotsBtn.className = 'dots-btn';
    dotsBtn.title = 'Customize note';
    dotsBtn.setAttribute('aria-label', 'Customize note');
    dotsBtn.textContent = '⋯';
    dotsBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      if (menuNoteId === note.id) {
        closeQuickMenu();
      } else {
        openQuickMenu(note, dotsBtn);
      }
    });

    actions.append(visBtn, dotsBtn);
    top.append(title, actions);

    const meta = document.createElement('div');
    meta.className = 'note-item-meta';

    const pos = document.createElement('span');
    pos.textContent = `X:${Math.round(note.x)}% Y:${Math.round(note.y)}%`;

    const opacityText = document.createElement('span');
    if (note.timer.durationSec > 0) {
      opacityText.dataset.listTimerFor = note.id;
      opacityText.textContent = formatMmSs(getRemainingSec(note, Date.now()));
    } else {
      opacityText.textContent = `${Math.round(note.opacity * 100)}%`;
    }

    meta.append(pos, opacityText);
    li.append(top, meta);
    list.appendChild(li);
  }
}

function renderTopbar(store: MemoStore): void {
  const globalSlider = el<HTMLInputElement>('global-opacity');
  const globalVal = el<HTMLElement>('global-opacity-val');
  const pct = Math.round(store.settings.globalOpacity * 100);
  if (document.activeElement !== globalSlider) {
    globalSlider.value = String(pct);
  }
  globalVal.textContent = `${pct}%`;

  const toggleBtn = el<HTMLButtonElement>('toggle-overlay-btn');
  const on = store.settings.overlayVisible;
  toggleBtn.textContent = on ? 'Overlay ON' : 'Overlay OFF';
  toggleBtn.classList.toggle('btn-active', on);
  toggleBtn.setAttribute('aria-pressed', String(on));

  const moveBtn = el<HTMLButtonElement>('move-resize-btn');
  moveBtn.textContent = isInteractiveMode ? 'Done / Lock' : 'Move / Resize';
  moveBtn.classList.toggle('btn-active', isInteractiveMode);
  moveBtn.setAttribute('aria-pressed', String(isInteractiveMode));

  const theme = store.settings.editorTheme;
  applyEditorTheme(theme);

  const hueInput = el<HTMLInputElement>('editor-hue');
  if (document.activeElement !== hueInput) {
    hueInput.value = String(theme.hue);
  }
  const toneInput = el<HTMLInputElement>('editor-tone');
  if (document.activeElement !== toneInput) {
    toneInput.value = String(theme.tone);
  }
  const accentInput = el<HTMLInputElement>('editor-accent');
  if (document.activeElement !== accentInput) {
    accentInput.value = theme.accentColor;
  }
  const bgInput = el<HTMLInputElement>('editor-bg');
  if (document.activeElement !== bgInput) {
    bgInput.value = theme.bgColor;
  }
}

function renderInspector(note: NoteItem | null): void {
  const empty = el<HTMLElement>('empty-state');
  const content = el<HTMLElement>('inspector-content');

  if (!note) {
    empty.classList.remove('hidden');
    content.classList.add('hidden');
    return;
  }

  empty.classList.add('hidden');
  content.classList.remove('hidden');

  el<HTMLElement>('inspector-title').textContent = `Editing: ${firstLine(note.text).slice(0, 42)}`;

  const textArea = el<HTMLTextAreaElement>('note-text');
  if (document.activeElement !== textArea) {
    textArea.value = note.text;
  }

  const xInput = el<HTMLInputElement>('note-x');
  if (document.activeElement !== xInput) {
    xInput.value = String(Math.round(note.x));
  }

  const yInput = el<HTMLInputElement>('note-y');
  if (document.activeElement !== yInput) {
    yInput.value = String(Math.round(note.y));
  }

  const widthInput = el<HTMLInputElement>('note-width');
  if (document.activeElement !== widthInput) {
    widthInput.value = String(Math.round(note.width));
  }

  const heightInput = el<HTMLInputElement>('note-height');
  if (document.activeElement !== heightInput) {
    heightInput.value = note.height === null ? '' : String(Math.round(note.height));
  }

  const colorInput = el<HTMLInputElement>('note-color');
  if (document.activeElement !== colorInput) {
    colorInput.value = note.color;
  }

  const bgInput = el<HTMLInputElement>('note-bg');
  if (document.activeElement !== bgInput) {
    bgInput.value = note.bgColor;
  }

  const borderColorInput = el<HTMLInputElement>('note-border-color');
  if (document.activeElement !== borderColorInput) {
    borderColorInput.value = note.borderColor;
  }

  const hueSlider = el<HTMLInputElement>('note-hue');
  if (document.activeElement !== hueSlider) {
    hueSlider.value = String(Math.round(note.hue));
  }
  el<HTMLElement>('note-hue-val').textContent = `${Math.round(note.hue)}°`;

  const fontSelect = el<HTMLSelectElement>('note-font');
  if (document.activeElement !== fontSelect) {
    fontSelect.value = note.fontFamily;
  }

  const opacitySlider = el<HTMLInputElement>('note-opacity');
  const opacityPct = Math.round(note.opacity * 100);
  if (document.activeElement !== opacitySlider) {
    opacitySlider.value = String(opacityPct);
  }
  el<HTMLElement>('note-opacity-val').textContent = `${opacityPct}%`;

  const sizeSlider = el<HTMLInputElement>('note-font-size');
  if (document.activeElement !== sizeSlider) {
    sizeSlider.value = String(Math.round(note.fontSize));
  }
  el<HTMLElement>('note-font-size-val').textContent = `${Math.round(note.fontSize)} px`;

  setPillState(el<HTMLButtonElement>('toggle-border'), note.showBorder);
  setPillState(el<HTMLButtonElement>('toggle-soft-bg'), note.softBg);
  setPillState(el<HTMLButtonElement>('toggle-shadow'), note.textShadow);
  setPillState(el<HTMLButtonElement>('toggle-bold'), note.bold);

  // Timer controls
  const timerInput = el<HTMLInputElement>('timer-input');
  if (document.activeElement !== timerInput) {
    timerInput.value = note.timer.durationSec > 0 ? formatMmSs(note.timer.durationSec) : '';
  }
  el<HTMLElement>('timer-remaining').textContent = formatMmSs(getRemainingSec(note, Date.now()));
  const onFinishSelect = el<HTMLSelectElement>('timer-on-finish');
  if (document.activeElement !== onFinishSelect) {
    onFinishSelect.value = note.timer.onFinish;
  }

  // Blink controls (displayed in seconds)
  const blinkBtn = el<HTMLButtonElement>('toggle-blink');
  blinkBtn.textContent = note.blink.enabled ? 'Blink ON' : 'Blink OFF';
  setPillState(blinkBtn, note.blink.enabled);

  const blinkSecInput = el<HTMLInputElement>('blink-interval-sec');
  if (document.activeElement !== blinkSecInput) {
    blinkSecInput.value = String(Number((note.blink.intervalMs / 1000).toFixed(1)));
  }

  const blinkMin = el<HTMLInputElement>('blink-min');
  const blinkMinPct = Math.round(note.blink.minOpacity * 100);
  if (document.activeElement !== blinkMin) {
    blinkMin.value = String(blinkMinPct);
  }
  el<HTMLElement>('blink-min-val').textContent = `${blinkMinPct}%`;

  const blinkMax = el<HTMLInputElement>('blink-max');
  const blinkMaxPct = Math.round(note.blink.maxOpacity * 100);
  if (document.activeElement !== blinkMax) {
    blinkMax.value = String(blinkMaxPct);
  }
  el<HTMLElement>('blink-max-val').textContent = `${blinkMaxPct}%`;

  // Alarm controls (OS local time)
  const alarmInput = el<HTMLInputElement>('alarm-time');
  if (document.activeElement !== alarmInput) {
    alarmInput.value = note.alarm.timeHHMM;
  }
  const alarmBtn = el<HTMLButtonElement>('toggle-alarm');
  alarmBtn.textContent = note.alarm.enabled ? 'Alarm ON' : 'Alarm OFF';
  setPillState(alarmBtn, note.alarm.enabled);

  const dismissBtn = el<HTMLButtonElement>('dismiss-alert-btn');
  dismissBtn.classList.toggle('hidden', !(note.timer.finished || note.alarm.triggered));
}

function renderMinimap(store: MemoStore): void {
  const map = el<HTMLElement>('minimap');
  map.style.setProperty('--display-aspect', `${displayInfo.width} / ${displayInfo.height}`);
  el<HTMLElement>('display-label').textContent = `${displayInfo.width}×${displayInfo.height}`;
  map.replaceChildren();

  const sorted = [...store.notes].filter((n) => n.visible).sort((a, b) => a.zIndex - b.zIndex);

  for (const note of sorted) {
    const box = document.createElement('div');
    box.className = 'mm-note';
    if (note.id === selectedId) {
      box.classList.add('selected');
    }

    const wPct = Math.max(8, Math.min(100, (note.width / displayInfo.width) * 100));
    const hPx = note.height ?? Math.max(80, note.fontSize * 5);
    const hPct = Math.max(8, Math.min(100, (hPx / displayInfo.height) * 100));

    box.style.setProperty('--mm-x', `${Math.max(0, Math.min(100 - wPct, note.x))}%`);
    box.style.setProperty('--mm-y', `${Math.max(0, Math.min(100 - hPct, note.y))}%`);
    box.style.setProperty('--mm-w', `${wPct}%`);
    box.style.setProperty('--mm-h', `${hPct}%`);
    box.style.setProperty('--mm-z', String(note.zIndex));
    box.style.setProperty('--mm-bg', hexToRgba(note.bgColor, 0.72));
    box.style.setProperty('--mm-border', note.borderColor);

    const lbl = document.createElement('span');
    lbl.className = 'mm-note-label';
    lbl.textContent = firstLine(note.text);

    const grip = document.createElement('div');
    grip.className = 'mm-resize';
    grip.title = 'Drag to resize';

    grip.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      selectedId = note.id;
      const mapRect = map.getBoundingClientRect();
      const startX = event.clientX;
      const startY = event.clientY;
      const startW = note.width;
      const startH = hPx;
      let latestW = startW;
      let latestH = startH;

      const onMove = (me: PointerEvent): void => {
        const dxPct = (me.clientX - startX) / Math.max(1, mapRect.width);
        const dyPct = (me.clientY - startY) / Math.max(1, mapRect.height);
        latestW = Math.max(120, Math.min(displayInfo.width, Math.round(startW + dxPct * displayInfo.width)));
        latestH = Math.max(48, Math.min(displayInfo.height, Math.round(startH + dyPct * displayInfo.height)));
        box.style.setProperty('--mm-w', `${(latestW / displayInfo.width) * 100}%`);
        box.style.setProperty('--mm-h', `${(latestH / displayInfo.height) * 100}%`);
      };
      const onUp = (): void => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        void window.api.updateNote(note.id, { width: latestW, height: latestH });
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });

    box.addEventListener('pointerdown', (event) => {
      if ((event.target as HTMLElement).closest('.mm-resize')) {
        return;
      }
      event.preventDefault();
      selectedId = note.id;
      const mapRect = map.getBoundingClientRect();
      const startX = event.clientX;
      const startY = event.clientY;
      const originX = note.x;
      const originY = note.y;
      let latestX = originX;
      let latestY = originY;
      let moved = false;

      const onMove = (me: PointerEvent): void => {
        const dxPct = ((me.clientX - startX) / Math.max(1, mapRect.width)) * 100;
        const dyPct = ((me.clientY - startY) / Math.max(1, mapRect.height)) * 100;
        if (Math.abs(dxPct) > 0.3 || Math.abs(dyPct) > 0.3) {
          moved = true;
        }
        latestX = Math.max(0, Math.min(100 - wPct, originX + dxPct));
        latestY = Math.max(0, Math.min(100 - hPct, originY + dyPct));
        box.style.setProperty('--mm-x', `${latestX}%`);
        box.style.setProperty('--mm-y', `${latestY}%`);
      };
      const onUp = (): void => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        if (moved) {
          void window.api.updateNote(note.id, {
            x: Math.round(latestX * 10) / 10,
            y: Math.round(latestY * 10) / 10,
          });
        } else {
          render(store);
        }
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });

    box.append(lbl, grip);
    map.appendChild(box);
  }
}

function switchTab(tab: 'notes' | 'history'): void {
  activeTab = tab;
  el<HTMLElement>('notes-workspace').classList.toggle('hidden', tab !== 'notes');
  el<HTMLElement>('history-workspace').classList.toggle('hidden', tab !== 'history');
  el<HTMLButtonElement>('tab-notes-btn').classList.toggle('active', tab === 'notes');
  el<HTMLButtonElement>('tab-history-btn').classList.toggle('active', tab === 'history');
  if (tab === 'history') {
    void loadHistory(true);
  }
}

async function loadHistory(reset = false): Promise<void> {
  if (historyQuery.trim().length > 0) {
    const res = await window.api.historySearch(historyQuery);
    historyItems = res.items;
    historyTotal = res.total;
    historyHasMore = false;
    renderHistoryView();
    return;
  }

  const offset = reset ? 0 : historyItems.length;
  const page = await window.api.historyList(offset, HISTORY_PAGE_SIZE);
  historyItems = reset ? page.items : [...historyItems, ...page.items];
  historyTotal = page.total;
  historyHasMore = page.hasMore;
  renderHistoryView();
}

function renderHistorySettings(store: MemoStore): void {
  const saveBtn = el<HTMLButtonElement>('toggle-save-history');
  const saveOn = Boolean(store.settings.saveHistory);
  saveBtn.textContent = saveOn ? 'Save history: ON' : 'Save history: OFF';
  setPillState(saveBtn, saveOn);

  const retBtn = el<HTMLButtonElement>('toggle-retention');
  const days = store.settings.historyRetentionDays;
  const retOn = days !== null && days > 0;
  retBtn.textContent = retOn ? 'Auto-delete: ON' : 'Auto-delete: OFF';
  setPillState(retBtn, retOn);

  const daysInput = el<HTMLInputElement>('retention-days-input');
  if (document.activeElement !== daysInput && retOn) {
    daysInput.value = String(days);
  }
}

function renderHistoryView(): void {
  const list = el<HTMLUListElement>('history-list');
  list.replaceChildren();

  el<HTMLElement>('history-count-label').textContent =
    historyTotal === 1 ? '1 record' : `${historyTotal} records`;

  el<HTMLButtonElement>('history-load-more-btn').classList.toggle('hidden', !historyHasMore);

  if (historyItems.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'history-empty';
    empty.textContent = historyQuery.trim()
      ? 'No matching records found.'
      : 'No deleted or completed notes in history yet.';
    list.appendChild(empty);
    return;
  }

  for (const item of historyItems) {
    const li = document.createElement('li');
    li.className = 'history-item';

    const body = document.createElement('div');
    body.className = 'history-item-body';

    const main = document.createElement('span');
    main.className = 'history-main';
    main.textContent = firstLine(item.note.text);

    const meta = document.createElement('span');
    meta.className = 'history-meta';
    const when = new Date(item.archivedAt).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    const reasonLabel = item.reason === 'completed' ? 'Completed' : 'Deleted';
    meta.textContent = `${reasonLabel} · ${when}`;

    body.append(main, meta);

    const actions = document.createElement('div');
    actions.className = 'history-item-actions';

    const restoreBtn = document.createElement('button');
    restoreBtn.type = 'button';
    restoreBtn.className = 'btn btn-sm btn-primary';
    restoreBtn.textContent = 'Restore';
    restoreBtn.addEventListener('click', async () => {
      const res = await window.api.historyRestore(item.id);
      if (res.restored) {
        currentStore = res.store;
        await loadHistory(true);
      }
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-sm btn-danger';
    delBtn.textContent = 'Delete forever';
    delBtn.addEventListener('click', async () => {
      await window.api.historyDeleteForever(item.id);
      await loadHistory(true);
    });

    actions.append(restoreBtn, delBtn);
    li.append(body, actions);
    list.appendChild(li);
  }
}

function renderFooter(store: MemoStore): void {
  const picker = el<HTMLSelectElement>('display-picker');
  picker.replaceChildren();

  const autoOpt = document.createElement('option');
  autoOpt.value = '';
  autoOpt.textContent = 'Primary (Auto)';
  picker.appendChild(autoOpt);

  for (const d of availableDisplays) {
    const opt = document.createElement('option');
    opt.value = String(d.id);
    opt.textContent = d.label;
    picker.appendChild(opt);
  }

  picker.value = store.settings.selectedDisplayId === null ? '' : String(store.settings.selectedDisplayId);

  const startupBtn = el<HTMLButtonElement>('toggle-startup-btn');
  const enabled = Boolean(store.settings.launchAtStartup);
  startupBtn.textContent = enabled ? 'Start with OS: ON' : 'Start with OS: OFF';
  setPillState(startupBtn, enabled);
}

function render(store: MemoStore): void {
  currentStore = store;
  if (!selectedId || !store.notes.some((n) => n.id === selectedId)) {
    selectedId = store.notes[0]?.id ?? null;
  }
  renderTopbar(store);
  renderNotesList(store);
  renderInspector(getSelectedNote());
  renderMinimap(store);
  renderHistorySettings(store);
  renderFooter(store);
  if (activeTab === 'history') {
    void loadHistory(true);
  }

  const menuNote = getMenuNote();
  if (menuNote) {
    syncQuickMenuFields(menuNote);
  } else {
    closeQuickMenu();
  }
}

function patchSelected(patch: NotePatch): void {
  const note = getSelectedNote();
  if (!note) {
    return;
  }
  void window.api.updateNote(note.id, patch);
}

function updateEditorGrade(partial: Partial<EditorTheme>): void {
  if (!currentStore) {
    return;
  }
  const nextTheme: EditorTheme = { ...currentStore.settings.editorTheme, ...partial };
  applyEditorTheme(nextTheme);
  void window.api.updateSettings({ editorTheme: nextTheme });
}

function applyHueToNote(id: string, hue: number): void {
  const bgColor = hslToHex(hue, 44, 17);
  const borderColor = hslToHex(hue, 58, 76);
  void window.api.updateNote(id, { hue, bgColor, borderColor });
}

function bindEvents(): void {
  document.addEventListener('click', (event) => {
    const menu = el<HTMLElement>('quick-menu');
    if (menu.classList.contains('hidden')) {
      return;
    }
    const target = event.target as Node;
    if (!menu.contains(target)) {
      closeQuickMenu();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeQuickMenu();
    }
  });

  el<HTMLInputElement>('global-opacity').addEventListener('input', (e) => {
    const val = Number((e.target as HTMLInputElement).value);
    el<HTMLElement>('global-opacity-val').textContent = `${val}%`;
    void window.api.updateSettings({ globalOpacity: val / 100 });
  });

  el<HTMLButtonElement>('move-resize-btn').addEventListener('click', () => {
    void window.api.setInteractiveMode(!isInteractiveMode);
  });

  el<HTMLButtonElement>('bring-front-btn').addEventListener('click', () => {
    const note = getSelectedNote();
    if (note) void window.api.bringToFront(note.id);
  });

  el<HTMLButtonElement>('send-back-btn').addEventListener('click', () => {
    const note = getSelectedNote();
    if (note) void window.api.sendToBack(note.id);
  });

  el<HTMLButtonElement>('toggle-overlay-btn').addEventListener('click', () => {
    if (!currentStore) {
      return;
    }
    void window.api.updateSettings({
      overlayVisible: !currentStore.settings.overlayVisible,
    });
  });

  // Editor Color Grading
  el<HTMLInputElement>('editor-hue').addEventListener('input', (e) => {
    if (!currentStore) {
      return;
    }
    const hue = Number((e.target as HTMLInputElement).value);
    const tone = currentStore.settings.editorTheme.tone;
    const isLight = tone >= 45;
    const bgLightness = Math.round(10 + tone * 0.86);
    const accentLightness = isLight ? 34 : 58;
    updateEditorGrade({
      hue,
      bgColor: hslToHex(hue, isLight ? 24 : 20, bgLightness),
      accentColor: hslToHex(hue, 60, accentLightness),
    });
  });

  el<HTMLInputElement>('editor-tone').addEventListener('input', (e) => {
    if (!currentStore) {
      return;
    }
    const tone = Number((e.target as HTMLInputElement).value);
    const hue = currentStore.settings.editorTheme.hue;
    const isLight = tone >= 45;
    const bgLightness = Math.round(10 + tone * 0.86);
    const accentLightness = isLight ? 34 : 58;
    updateEditorGrade({
      tone,
      bgColor: hslToHex(hue, isLight ? 24 : 20, bgLightness),
      accentColor: hslToHex(hue, 60, accentLightness),
    });
  });

  el<HTMLInputElement>('editor-accent').addEventListener('input', (e) => {
    updateEditorGrade({ accentColor: (e.target as HTMLInputElement).value });
  });

  el<HTMLInputElement>('editor-bg').addEventListener('input', (e) => {
    const bgColor = (e.target as HTMLInputElement).value;
    updateEditorGrade({
      bgColor,
      tone: Math.round(hexLuminance(bgColor) * 100),
    });
  });

  el<HTMLButtonElement>('editor-grade-reset').addEventListener('click', () => {
    updateEditorGrade({
      hue: 176,
      tone: 82,
      accentColor: '#1d8a84',
      bgColor: '#f3f9f8',
    });
  });

  // CRUD
  const create = async (): Promise<void> => {
    const next = await window.api.createNote();
    const newest = next.notes[next.notes.length - 1];
    selectedId = newest?.id ?? selectedId;
    render(next);
  };

  el<HTMLButtonElement>('new-note-btn').addEventListener('click', () => void create());
  el<HTMLButtonElement>('empty-new-btn').addEventListener('click', () => void create());

  el<HTMLButtonElement>('duplicate-btn').addEventListener('click', async () => {
    const note = getSelectedNote();
    if (!note) {
      return;
    }
    const next = await window.api.duplicateNote(note.id);
    const newest = next.notes[next.notes.length - 1];
    selectedId = newest?.id ?? selectedId;
    render(next);
  });

  el<HTMLButtonElement>('delete-btn').addEventListener('click', async () => {
    const note = getSelectedNote();
    if (!note) {
      return;
    }
    const next = await window.api.deleteNote(note.id);
    render(next);
  });

  // Inspector inputs
  el<HTMLTextAreaElement>('note-text').addEventListener('input', (e) => {
    patchSelected({ text: (e.target as HTMLTextAreaElement).value });
  });

  el<HTMLInputElement>('note-x').addEventListener('input', (e) => {
    const val = Number((e.target as HTMLInputElement).value);
    if (Number.isFinite(val)) patchSelected({ x: val });
  });

  el<HTMLInputElement>('note-y').addEventListener('input', (e) => {
    const val = Number((e.target as HTMLInputElement).value);
    if (Number.isFinite(val)) patchSelected({ y: val });
  });

  el<HTMLInputElement>('note-width').addEventListener('input', (e) => {
    const val = Number((e.target as HTMLInputElement).value);
    if (Number.isFinite(val)) patchSelected({ width: val });
  });

  el<HTMLInputElement>('note-height').addEventListener('input', (e) => {
    const raw = (e.target as HTMLInputElement).value.trim();
    if (raw === '') {
      patchSelected({ height: null });
      return;
    }
    const val = Number(raw);
    if (Number.isFinite(val)) patchSelected({ height: val });
  });

  el<HTMLButtonElement>('reset-right-btn').addEventListener('click', () => {
    patchSelected({ x: 78, y: 12, width: 290, height: null });
  });

  // Per-note Color Grading
  el<HTMLInputElement>('note-color').addEventListener('input', (e) => {
    patchSelected({ color: (e.target as HTMLInputElement).value });
  });

  el<HTMLInputElement>('note-bg').addEventListener('input', (e) => {
    patchSelected({ bgColor: (e.target as HTMLInputElement).value });
  });

  el<HTMLInputElement>('note-border-color').addEventListener('input', (e) => {
    patchSelected({ borderColor: (e.target as HTMLInputElement).value });
  });

  el<HTMLInputElement>('note-hue').addEventListener('input', (e) => {
    const note = getSelectedNote();
    if (!note) {
      return;
    }
    const hue = Number((e.target as HTMLInputElement).value);
    el<HTMLElement>('note-hue-val').textContent = `${hue}°`;
    applyHueToNote(note.id, hue);
  });

  el<HTMLSelectElement>('note-font').addEventListener('change', (e) => {
    patchSelected({ fontFamily: (e.target as HTMLSelectElement).value });
  });

  el<HTMLInputElement>('note-opacity').addEventListener('input', (e) => {
    const val = Number((e.target as HTMLInputElement).value);
    el<HTMLElement>('note-opacity-val').textContent = `${val}%`;
    patchSelected({ opacity: val / 100 });
  });

  el<HTMLInputElement>('note-font-size').addEventListener('input', (e) => {
    const val = Number((e.target as HTMLInputElement).value);
    el<HTMLElement>('note-font-size-val').textContent = `${val} px`;
    patchSelected({ fontSize: val });
  });

  el<HTMLButtonElement>('toggle-border').addEventListener('click', () => {
    const note = getSelectedNote();
    if (note) patchSelected({ showBorder: !note.showBorder });
  });

  el<HTMLButtonElement>('toggle-soft-bg').addEventListener('click', () => {
    const note = getSelectedNote();
    if (note) patchSelected({ softBg: !note.softBg });
  });

  el<HTMLButtonElement>('toggle-shadow').addEventListener('click', () => {
    const note = getSelectedNote();
    if (note) patchSelected({ textShadow: !note.textShadow });
  });

  el<HTMLButtonElement>('toggle-bold').addEventListener('click', () => {
    const note = getSelectedNote();
    if (note) patchSelected({ bold: !note.bold });
  });

  // Timer bindings
  const applyTimerInput = (): number | null => {
    const note = getSelectedNote();
    if (!note) return null;
    const parsed = parseMmSs(el<HTMLInputElement>('timer-input').value);
    if (parsed === null) {
      return null;
    }
    if (parsed !== note.timer.durationSec) {
      void window.api.updateNote(note.id, {
        timer: {
          ...note.timer,
          durationSec: parsed,
          elapsedBeforePauseSec: 0,
          running: false,
          startedAt: null,
          finished: false,
        },
      });
    }
    return parsed;
  };

  el<HTMLInputElement>('timer-input').addEventListener('change', () => {
    applyTimerInput();
  });

  el<HTMLButtonElement>('timer-start-btn').addEventListener('click', async () => {
    const note = getSelectedNote();
    if (!note) return;
    const parsed = applyTimerInput();
    if (parsed !== null && parsed > 0) {
      await window.api.timerAction(note.id, 'start');
    }
  });

  el<HTMLButtonElement>('timer-pause-btn').addEventListener('click', () => {
    const note = getSelectedNote();
    if (note) void window.api.timerAction(note.id, 'pause');
  });

  el<HTMLButtonElement>('timer-reset-btn').addEventListener('click', () => {
    const note = getSelectedNote();
    if (note) void window.api.timerAction(note.id, 'reset');
  });

  el<HTMLSelectElement>('timer-on-finish').addEventListener('change', (e) => {
    const note = getSelectedNote();
    if (!note) return;
    const onFinish = (e.target as HTMLSelectElement).value as NoteItem['timer']['onFinish'];
    patchSelected({ timer: { ...note.timer, onFinish } });
  });

  // Blink bindings (in seconds)
  el<HTMLButtonElement>('toggle-blink').addEventListener('click', () => {
    const note = getSelectedNote();
    if (note) patchSelected({ blink: { ...note.blink, enabled: !note.blink.enabled } });
  });

  el<HTMLInputElement>('blink-interval-sec').addEventListener('input', (e) => {
    const note = getSelectedNote();
    const sec = Number((e.target as HTMLInputElement).value);
    if (!note || !Number.isFinite(sec) || sec < 0.2) return;
    patchSelected({ blink: { ...note.blink, intervalMs: Math.round(sec * 1000) } });
  });

  el<HTMLInputElement>('blink-min').addEventListener('input', (e) => {
    const note = getSelectedNote();
    if (!note) return;
    const pct = Number((e.target as HTMLInputElement).value);
    el<HTMLElement>('blink-min-val').textContent = `${pct}%`;
    patchSelected({ blink: { ...note.blink, minOpacity: pct / 100 } });
  });

  el<HTMLInputElement>('blink-max').addEventListener('input', (e) => {
    const note = getSelectedNote();
    if (!note) return;
    const pct = Number((e.target as HTMLInputElement).value);
    el<HTMLElement>('blink-max-val').textContent = `${pct}%`;
    patchSelected({ blink: { ...note.blink, maxOpacity: pct / 100 } });
  });

  // Alarm bindings (OS clock)
  el<HTMLInputElement>('alarm-time').addEventListener('change', (e) => {
    const note = getSelectedNote();
    if (!note) return;
    const timeHHMM = (e.target as HTMLInputElement).value;
    patchSelected({
      alarm: {
        ...note.alarm,
        timeHHMM,
        lastTriggeredDate: null,
        triggered: false,
      },
    });
  });

  el<HTMLButtonElement>('toggle-alarm').addEventListener('click', () => {
    const note = getSelectedNote();
    if (!note) return;
    patchSelected({
      alarm: {
        ...note.alarm,
        enabled: !note.alarm.enabled,
        lastTriggeredDate: null,
        triggered: false,
      },
    });
  });

  el<HTMLButtonElement>('dismiss-alert-btn').addEventListener('click', () => {
    const note = getSelectedNote();
    if (note) void window.api.dismissAlert(note.id);
  });

  el<HTMLButtonElement>('tab-notes-btn').addEventListener('click', () => switchTab('notes'));
  el<HTMLButtonElement>('tab-history-btn').addEventListener('click', () => switchTab('history'));

  el<HTMLInputElement>('history-search-input').addEventListener('input', (e) => {
    historyQuery = (e.target as HTMLInputElement).value;
    void loadHistory(true);
  });

  el<HTMLButtonElement>('history-load-more-btn').addEventListener('click', () => {
    void loadHistory(false);
  });

  el<HTMLButtonElement>('history-clear-all-btn').addEventListener('click', async () => {
    await window.api.historyClearAll();
    await loadHistory(true);
  });

  el<HTMLButtonElement>('toggle-save-history').addEventListener('click', () => {
    if (!currentStore) return;
    void window.api.updateSettings({ saveHistory: !currentStore.settings.saveHistory });
  });

  el<HTMLButtonElement>('toggle-retention').addEventListener('click', () => {
    if (!currentStore) return;
    const currentlyOn = currentStore.settings.historyRetentionDays !== null;
    const rawDays = Number(el<HTMLInputElement>('retention-days-input').value);
    const days = Number.isFinite(rawDays) && rawDays >= 1 ? Math.round(rawDays) : 30;
    void window.api.updateSettings({
      historyRetentionDays: currentlyOn ? null : days,
    });
  });

  el<HTMLInputElement>('retention-days-input').addEventListener('change', (e) => {
    if (!currentStore || currentStore.settings.historyRetentionDays === null) return;
    const days = Number((e.target as HTMLInputElement).value);
    if (Number.isFinite(days) && days >= 1) {
      void window.api.updateSettings({ historyRetentionDays: Math.round(days) });
    }
  });

  el<HTMLButtonElement>('export-json-btn').addEventListener('click', () => {
    void window.api.exportJson();
  });

  el<HTMLButtonElement>('import-json-btn').addEventListener('click', async () => {
    const imported = await window.api.importJson();
    if (imported) {
      displayInfo = await window.api.getDisplayInfo();
      render(imported);
    }
  });

  el<HTMLSelectElement>('display-picker').addEventListener('change', async (e) => {
    const raw = (e.target as HTMLSelectElement).value;
    const selectedDisplayId = raw === '' ? null : Number(raw);
    await window.api.updateSettings({ selectedDisplayId });
    displayInfo = await window.api.getDisplayInfo();
    if (currentStore) {
      renderMinimap(currentStore);
    }
  });

  el<HTMLButtonElement>('toggle-startup-btn').addEventListener('click', () => {
    if (!currentStore) return;
    void window.api.updateSettings({
      launchAtStartup: !currentStore.settings.launchAtStartup,
    });
  });

  // Quick ... menu bindings
  el<HTMLInputElement>('qm-hue').addEventListener('input', (e) => {
    const note = getMenuNote();
    if (note) applyHueToNote(note.id, Number((e.target as HTMLInputElement).value));
  });
  el<HTMLInputElement>('qm-text').addEventListener('input', (e) => {
    const note = getMenuNote();
    if (note) void window.api.updateNote(note.id, { color: (e.target as HTMLInputElement).value });
  });
  el<HTMLInputElement>('qm-bg').addEventListener('input', (e) => {
    const note = getMenuNote();
    if (note) void window.api.updateNote(note.id, { bgColor: (e.target as HTMLInputElement).value });
  });
  el<HTMLInputElement>('qm-border').addEventListener('input', (e) => {
    const note = getMenuNote();
    if (note) {
      void window.api.updateNote(note.id, { borderColor: (e.target as HTMLInputElement).value });
    }
  });
  el<HTMLInputElement>('qm-opacity').addEventListener('input', (e) => {
    const note = getMenuNote();
    if (note) {
      void window.api.updateNote(note.id, {
        opacity: Number((e.target as HTMLInputElement).value) / 100,
      });
    }
  });
  el<HTMLButtonElement>('qm-border-toggle').addEventListener('click', () => {
    const note = getMenuNote();
    if (note) void window.api.updateNote(note.id, { showBorder: !note.showBorder });
  });
  el<HTMLButtonElement>('qm-duplicate').addEventListener('click', async () => {
    const note = getMenuNote();
    if (!note) {
      return;
    }
    const next = await window.api.duplicateNote(note.id);
    const newest = next.notes[next.notes.length - 1];
    selectedId = newest?.id ?? selectedId;
    closeQuickMenu();
    render(next);
  });
  el<HTMLButtonElement>('qm-delete').addEventListener('click', async () => {
    const note = getMenuNote();
    if (!note) {
      return;
    }
    const next = await window.api.deleteNote(note.id);
    closeQuickMenu();
    render(next);
  });
}

async function bootstrap(): Promise<void> {
  bindEvents();
  displayInfo = await window.api.getDisplayInfo();
  availableDisplays = await window.api.getDisplays();
  const store = await window.api.getStore();
  render(store);
  window.api.onStoreChanged((nextStore) => {
    render(nextStore);
  });
  window.api.onInteractiveModeChanged((enabled) => {
    isInteractiveMode = enabled;
    if (currentStore) {
      renderTopbar(currentStore);
    }
  });
  window.api.onSelectNote((id) => {
    selectedId = id;
    if (currentStore) {
      render(currentStore);
    }
  });
  // Refresh timer countdown & OS clock readouts smoothly without IPC spam.
  const updateOsClock = (): void => {
    const nowDate = new Date();
    const hh = String(nowDate.getHours()).padStart(2, '0');
    const mm = String(nowDate.getMinutes()).padStart(2, '0');
    el<HTMLElement>('os-clock-now').textContent = `OS ${hh}:${mm}`;
  };
  updateOsClock();

  window.setInterval(() => {
    updateOsClock();
    if (!currentStore) {
      return;
    }
    const now = Date.now();
    const selected = getSelectedNote();
    if (selected) {
      el<HTMLElement>('timer-remaining').textContent = formatMmSs(getRemainingSec(selected, now));
    }
    for (const note of currentStore.notes) {
      if (!note.timer.running) {
        continue;
      }
      const badge = document.querySelector(`[data-list-timer-for="${note.id}"]`);
      if (badge) {
        badge.textContent = formatMmSs(getRemainingSec(note, now));
      }
    }
  }, 500);
}

void bootstrap();
