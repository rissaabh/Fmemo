import type { NoteItem, OverlayStatePayload } from '../shared/types';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

let currentState: OverlayStatePayload | null = null;
let menuNoteId: string | null = null;
let isResizingOrDragging = false;
let lastIgnoreMouse = true;
let lastInteractiveMode = false;
let colorPickerOpen = false;

function updateIgnoreMouse(ignore: boolean): void {
  if (currentState?.interactiveMode || isResizingOrDragging) {
    return;
  }
  if (ignore === lastIgnoreMouse) {
    return;
  }
  lastIgnoreMouse = ignore;
  window.api.setOverlayIgnoreMouse(ignore);
}

function isInteractiveHit(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return Boolean(
    target.closest('.note-drag-handle') ||
      target.closest('.note-dots-btn') ||
      target.closest('.resize-handle') ||
      target.closest('.note-dismiss-btn') ||
      target.closest('.quick-menu') ||
      target.closest('.mode-pill')
  );
}

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) {
    throw new Error(`Missing element #${id}`);
  }
  return node as T;
}

function sanitizeHexColor(hex: string, fallback: string): string {
  return HEX_COLOR_RE.test(hex) ? hex : fallback;
}

function hexToRgba(hex: string, alpha: number): string {
  if (!HEX_COLOR_RE.test(hex)) {
    return `rgba(22, 53, 58, ${alpha})`;
  }
  const cleaned = hex.slice(1);
  const r = Number.parseInt(cleaned.slice(0, 2), 16);
  const g = Number.parseInt(cleaned.slice(2, 4), 16);
  const b = Number.parseInt(cleaned.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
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

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function getMenuNote(): NoteItem | null {
  if (!currentState || !menuNoteId) {
    return null;
  }
  return currentState.notes.find((n) => n.id === menuNoteId) ?? null;
}

function closeMenu(): void {
  menuNoteId = null;
  colorPickerOpen = false;
  window.api.setOverlayOnTop(true);
  document.body.classList.remove('menu-open');
  el<HTMLElement>('overlay-menu').classList.add('hidden');
  updateIgnoreMouse(true);
}

function syncMenuFields(note: NoteItem): void {
  const hue = el<HTMLInputElement>('oqm-hue');
  if (document.activeElement !== hue) hue.value = String(Math.round(note.hue));
  const text = el<HTMLInputElement>('oqm-text');
  if (document.activeElement !== text) text.value = note.color;
  const bg = el<HTMLInputElement>('oqm-bg');
  if (document.activeElement !== bg) bg.value = note.bgColor;
  const border = el<HTMLInputElement>('oqm-border');
  if (document.activeElement !== border) border.value = note.borderColor;
  const opacity = el<HTMLInputElement>('oqm-opacity');
  if (document.activeElement !== opacity) opacity.value = String(Math.round(note.opacity * 100));
  el<HTMLElement>('oqm-border-state').textContent = note.showBorder ? 'ON' : 'OFF';
}

function openMenu(note: NoteItem, anchor: HTMLElement): void {
  menuNoteId = note.id;
  syncMenuFields(note);
  const menu = el<HTMLElement>('overlay-menu');
  const rect = anchor.getBoundingClientRect();
  const preferredLeft = rect.left - 246;
  const left = preferredLeft >= 10 ? preferredLeft : Math.min(window.innerWidth - 246, rect.right + 8);
  const top = Math.min(window.innerHeight - 330, Math.max(10, rect.top));
  menu.style.setProperty('--qm-left', `${Math.round(left)}px`);
  menu.style.setProperty('--qm-top', `${Math.round(top)}px`);
  document.body.classList.add('menu-open');
  menu.classList.remove('hidden');
}

function startDrag(
  event: PointerEvent,
  note: NoteItem,
  card: HTMLElement,
  allowOutsideInteractive = false
): void {
  if (!allowOutsideInteractive && !currentState?.interactiveMode) {
    return;
  }
  const target = event.target as HTMLElement;
  if (target.closest('.note-dots-btn') || target.closest('.resize-handle')) {
    return;
  }

  event.preventDefault();
  event.stopPropagation();
  closeMenu();
  isResizingOrDragging = true;
  window.api.setOverlayIgnoreMouse(false);
  lastIgnoreMouse = false;
  const startX = event.clientX;
  const startY = event.clientY;
  const rect = card.getBoundingClientRect();
  const originLeft = rect.left;
  const originTop = rect.top;
  const rootW = Math.max(1, window.innerWidth);
  const rootH = Math.max(1, window.innerHeight);

  let latestX = note.x;
  let latestY = note.y;
  let moved = false;

  const onMove = (moveEvent: PointerEvent): void => {
    const dx = moveEvent.clientX - startX;
    const dy = moveEvent.clientY - startY;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
      moved = true;
    }
    const nextLeft = clamp(originLeft + dx, 0, Math.max(0, rootW - rect.width));
    const nextTop = clamp(originTop + dy, 0, Math.max(0, rootH - 48));
    latestX = (nextLeft / rootW) * 100;
    latestY = (nextTop / rootH) * 100;
    card.style.setProperty('--note-x', `${latestX}%`);
    card.style.setProperty('--note-y', `${latestY}%`);
  };

  const onUp = (): void => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    isResizingOrDragging = false;
    if (moved) {
      void window.api.updateNote(note.id, {
        x: Math.round(latestX * 10) / 10,
        y: Math.round(latestY * 10) / 10,
      });
    }
    updateIgnoreMouse(true);
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
}

function startResize(event: PointerEvent, note: NoteItem, card: HTMLElement): void {
  event.preventDefault();
  event.stopPropagation();
  closeMenu();
  isResizingOrDragging = true;
  window.api.setOverlayIgnoreMouse(false);
  lastIgnoreMouse = false;

  const startX = event.clientX;
  const startY = event.clientY;
  const rect = card.getBoundingClientRect();
  const originW = rect.width;
  const originH = rect.height;

  let latestW = originW;
  let latestH = originH;

  const onMove = (moveEvent: PointerEvent): void => {
    latestW = clamp(originW + (moveEvent.clientX - startX), 120, Math.max(120, window.innerWidth - 16));
    latestH = clamp(originH + (moveEvent.clientY - startY), 48, Math.max(48, window.innerHeight - 16));
    card.style.setProperty('--note-width', `${Math.round(latestW)}px`);
    card.style.setProperty('--note-height', `${Math.round(latestH)}px`);
  };

  const onUp = (): void => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    isResizingOrDragging = false;
    void window.api.updateNote(note.id, {
      width: Math.round(latestW),
      height: Math.round(latestH),
    });
    updateIgnoreMouse(true);
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
}

function formatMmSs(totalSeconds: number): string {
  const clamped = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function computeRemainingSec(note: NoteItem, nowMs: number): number {
  const t = note.timer;
  if (t.durationSec <= 0) {
    return 0;
  }
  const live = t.running && t.startedAt !== null ? Math.max(0, (nowMs - t.startedAt) / 1000) : 0;
  return Math.max(0, t.durationSec - (t.elapsedBeforePauseSec + live));
}

function renderNote(note: NoteItem): HTMLElement {
  const card = document.createElement('section');
  card.className = 'note-card';
  card.dataset.noteId = note.id;

  const isAlerted = note.timer.finished || note.alarm.triggered;
  if (note.softBg) card.classList.add('soft-bg');
  if (note.showBorder) card.classList.add('has-border');
  if (note.textShadow) card.classList.add('has-shadow');
  if (isAlerted) card.classList.add('alert-bright');
  if (note.blink.enabled) {
    card.classList.add('blinking');
    card.style.setProperty('--blink-duration', `${Math.max(0.2, note.blink.intervalMs / 1000)}s`);
    card.style.setProperty('--blink-min', String(clamp(note.blink.minOpacity, 0, 1)));
    card.style.setProperty('--blink-max', String(clamp(note.blink.maxOpacity, 0, 1)));
  }

  // Strict CSSOM / setProperty only (works with style-src 'self')
  card.style.setProperty('--note-x', `${clamp(note.x, 0, 100)}%`);
  card.style.setProperty('--note-y', `${clamp(note.y, 0, 100)}%`);
  card.style.setProperty('--note-width', `${Math.max(120, note.width)}px`);
  card.style.setProperty(
    '--note-height',
    note.height === null ? 'auto' : `${Math.max(48, note.height)}px`
  );
  card.style.setProperty('--note-z', String(Math.round(note.zIndex)));
  card.style.setProperty('--note-opacity', String(clamp(note.opacity, 0, 1)));
  card.style.setProperty('--note-color', sanitizeHexColor(note.color, '#f2f8f9'));
  card.style.setProperty('--note-bg', hexToRgba(note.bgColor, 0.78));
  card.style.setProperty('--note-border', hexToRgba(note.borderColor, 0.58));
  card.style.setProperty('--note-font-family', note.fontFamily);
  card.style.setProperty('--note-font-size', `${Math.max(10, note.fontSize)}px`);
  card.style.setProperty('--note-font-weight', note.bold ? '700' : '400');

  const dragHandle = document.createElement('button');
  dragHandle.type = 'button';
  dragHandle.className = 'note-drag-handle';
  dragHandle.title = 'Drag to move note';
  dragHandle.setAttribute('aria-label', 'Drag to move note');
  dragHandle.textContent = '⋮⋮';
  dragHandle.addEventListener('pointerdown', (event) => startDrag(event, note, card, true));

  const dotsBtn = document.createElement('button');
  dotsBtn.type = 'button';
  dotsBtn.className = 'note-dots-btn';
  dotsBtn.setAttribute('aria-label', 'Customize note');
  dotsBtn.textContent = '⋯';
  dotsBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    if (menuNoteId === note.id) {
      closeMenu();
    } else {
      window.api.setOverlayIgnoreMouse(false);
      lastIgnoreMouse = false;
      openMenu(note, dotsBtn);
    }
  });

  const body = document.createElement('div');
  body.className = 'note-text';
  body.textContent = note.text;

  const resizeHandle = document.createElement('div');
  resizeHandle.className = 'resize-handle';
  resizeHandle.title = 'Drag to resize';
  resizeHandle.addEventListener('pointerdown', (event) => startResize(event, note, card));

  card.addEventListener('pointerdown', (event) => startDrag(event, note, card));

  card.append(dragHandle, dotsBtn, body);

  if (note.timer.durationSec > 0 && (note.timer.running || note.timer.elapsedBeforePauseSec > 0)) {
    const pill = document.createElement('span');
    pill.className = 'note-timer-pill';
    pill.dataset.timerFor = note.id;
    pill.textContent = note.timer.finished
      ? '00:00'
      : formatMmSs(computeRemainingSec(note, Date.now()));
    card.appendChild(pill);
  }

  if (note.alarm.enabled && note.alarm.timeHHMM) {
    const alarmPill = document.createElement('span');
    alarmPill.className = 'note-timer-pill';
    alarmPill.textContent = note.alarm.triggered ? `Alarm ${note.alarm.timeHHMM}!` : note.alarm.timeHHMM;
    card.appendChild(alarmPill);
  }

  if (isAlerted) {
    const dismissBtn = document.createElement('button');
    dismissBtn.type = 'button';
    dismissBtn.className = 'note-dismiss-btn';
    dismissBtn.textContent = 'Dismiss';
    dismissBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      void window.api.dismissAlert(note.id);
      updateIgnoreMouse(true);
    });
    card.appendChild(dismissBtn);
  }

  card.appendChild(resizeHandle);
  return card;
}

function renderState(state: OverlayStatePayload): void {
  currentState = state;
  document.body.classList.toggle('interactive', state.interactiveMode);
  el<HTMLElement>('mode-pill').classList.toggle('hidden', !state.interactiveMode);

  // Only close the popup when leaving Move / Resize Mode, not on every note property update.
  if (lastInteractiveMode && !state.interactiveMode) {
    closeMenu();
  }
  lastInteractiveMode = state.interactiveMode;

  const root = el<HTMLElement>('overlay-root');
  root.style.setProperty('--global-opacity', String(clamp(state.globalOpacity, 0, 1)));
  root.replaceChildren();

  if (!state.overlayVisible) {
    closeMenu();
    return;
  }

  const visibleNotes = state.notes
    .filter((note) => note.visible)
    .sort((a, b) => a.zIndex - b.zIndex);

  for (const note of visibleNotes) {
    root.appendChild(renderNote(note));
  }

  const menuNote = getMenuNote();
  if (menuNote) {
    syncMenuFields(menuNote);
  } else {
    closeMenu();
  }
}

function bindEvents(): void {
  window.addEventListener('mousemove', (event) => {
    if (currentState?.interactiveMode || isResizingOrDragging || menuNoteId !== null) {
      return;
    }
    const hit = document.elementFromPoint(event.clientX, event.clientY);
    updateIgnoreMouse(!isInteractiveHit(hit));
  });

  el<HTMLButtonElement>('done-btn').addEventListener('click', () => {
    closeMenu();
    void window.api.setInteractiveMode(false);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (!el<HTMLElement>('overlay-menu').classList.contains('hidden')) {
        closeMenu();
      } else if (currentState?.interactiveMode) {
        void window.api.setInteractiveMode(false);
      }
    }
  });

  el<HTMLButtonElement>('oqm-close').addEventListener('click', () => {
    closeMenu();
  });

  // Use capture-phase pointerdown so clicks outside the menu close it immediately
  // even when body/window had transparent areas.
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (colorPickerOpen) {
        return;
      }
      const menu = el<HTMLElement>('overlay-menu');
      if (menu.classList.contains('hidden')) {
        return;
      }
      const target = event.target as HTMLElement;
      if (!menu.contains(target) && !target.closest('.note-dots-btn')) {
        closeMenu();
      }
    },
    true
  );

  // Drop screen-saver always-on-top while any native color picker is open
  // so the OS palette appears cleanly IN FRONT of the popup menu.
  for (const pickerId of ['oqm-text', 'oqm-bg', 'oqm-border']) {
    const picker = el<HTMLInputElement>(pickerId);
    picker.addEventListener('pointerdown', () => {
      colorPickerOpen = true;
      window.api.setOverlayOnTop(false);
    });
    picker.addEventListener('focus', () => {
      colorPickerOpen = true;
      window.api.setOverlayOnTop(false);
    });
    picker.addEventListener('change', () => {
      colorPickerOpen = false;
      window.api.setOverlayOnTop(true);
    });
    picker.addEventListener('blur', () => {
      setTimeout(() => {
        colorPickerOpen = false;
        window.api.setOverlayOnTop(true);
      }, 180);
    });
  }

  el<HTMLInputElement>('oqm-hue').addEventListener('input', (e) => {
    const note = getMenuNote();
    if (!note) return;
    const hue = Number((e.target as HTMLInputElement).value);
    void window.api.updateNote(note.id, {
      hue,
      bgColor: hslToHex(hue, 44, 17),
      borderColor: hslToHex(hue, 58, 76),
    });
  });
  el<HTMLInputElement>('oqm-text').addEventListener('input', (e) => {
    const note = getMenuNote();
    if (note) void window.api.updateNote(note.id, { color: (e.target as HTMLInputElement).value });
  });
  el<HTMLInputElement>('oqm-bg').addEventListener('input', (e) => {
    const note = getMenuNote();
    if (note) void window.api.updateNote(note.id, { bgColor: (e.target as HTMLInputElement).value });
  });
  el<HTMLInputElement>('oqm-border').addEventListener('input', (e) => {
    const note = getMenuNote();
    if (note) {
      void window.api.updateNote(note.id, { borderColor: (e.target as HTMLInputElement).value });
    }
  });
  el<HTMLInputElement>('oqm-opacity').addEventListener('input', (e) => {
    const note = getMenuNote();
    if (note) {
      void window.api.updateNote(note.id, {
        opacity: Number((e.target as HTMLInputElement).value) / 100,
      });
    }
  });
  el<HTMLButtonElement>('oqm-border-toggle').addEventListener('click', () => {
    const note = getMenuNote();
    if (note) void window.api.updateNote(note.id, { showBorder: !note.showBorder });
  });
  el<HTMLButtonElement>('oqm-front').addEventListener('click', () => {
    const note = getMenuNote();
    if (note) void window.api.bringToFront(note.id);
  });
  el<HTMLButtonElement>('oqm-back').addEventListener('click', () => {
    const note = getMenuNote();
    if (note) void window.api.sendToBack(note.id);
  });
  el<HTMLButtonElement>('oqm-edit').addEventListener('click', () => {
    const note = getMenuNote();
    if (!note) return;
    closeMenu();
    void window.api.openEditorForNote(note.id);
  });
  el<HTMLButtonElement>('oqm-delete').addEventListener('click', () => {
    const note = getMenuNote();
    if (!note) return;
    closeMenu();
    void window.api.deleteNote(note.id);
  });
}

async function bootstrap(): Promise<void> {
  bindEvents();
  const state = await window.api.getOverlayState();
  renderState(state);
  window.api.onOverlayState((nextState) => {
    renderState(nextState);
  });
  // Lightweight display-only readout refresh for active countdown pills (blink stays pure CSS).
  window.setInterval(() => {
    if (!currentState) {
      return;
    }
    const now = Date.now();
    for (const note of currentState.notes) {
      if (!note.timer.running) {
        continue;
      }
      const pill = document.querySelector(`[data-timer-for="${note.id}"]`);
      if (pill) {
        pill.textContent = formatMmSs(computeRemainingSec(note, now));
      }
    }
  }, 500);
}

void bootstrap();
