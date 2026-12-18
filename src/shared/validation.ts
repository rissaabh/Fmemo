import type { NotePatch, SettingsPatch } from './types';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function sanitizeNoteId(id: unknown): string | null {
  if (typeof id !== 'string') {
    return null;
  }
  const trimmed = id.trim();
  if (trimmed.length === 0 || trimmed.length > 64) {
    return null;
  }
  return trimmed;
}

export function sanitizeNotePatch(raw: unknown): NotePatch {
  if (!raw || typeof raw !== 'object') {
    return {};
  }
  const input = raw as Record<string, unknown>;
  const patch: NotePatch = {};

  if (typeof input.text === 'string') {
    patch.text = input.text.slice(0, 4000);
  }
  if (isFiniteNumber(input.x)) {
    patch.x = clamp(input.x, 0, 100);
  }
  if (isFiniteNumber(input.y)) {
    patch.y = clamp(input.y, 0, 100);
  }
  if (isFiniteNumber(input.width)) {
    patch.width = clamp(Math.round(input.width), 120, 1600);
  }
  if (input.height === null) {
    patch.height = null;
  } else if (isFiniteNumber(input.height)) {
    patch.height = clamp(Math.round(input.height), 48, 1200);
  }
  if (isFiniteNumber(input.zIndex)) {
    patch.zIndex = clamp(Math.round(input.zIndex), 0, 10000);
  }
  if (isFiniteNumber(input.fontSize)) {
    patch.fontSize = clamp(Math.round(input.fontSize), 10, 96);
  }
  if (typeof input.fontFamily === 'string' && input.fontFamily.trim().length > 0) {
    patch.fontFamily = input.fontFamily.slice(0, 200);
  }
  if (typeof input.color === 'string' && HEX_COLOR_RE.test(input.color)) {
    patch.color = input.color;
  }
  if (typeof input.bgColor === 'string' && HEX_COLOR_RE.test(input.bgColor)) {
    patch.bgColor = input.bgColor;
  }
  if (typeof input.borderColor === 'string' && HEX_COLOR_RE.test(input.borderColor)) {
    patch.borderColor = input.borderColor;
  }
  if (isFiniteNumber(input.hue)) {
    patch.hue = clamp(Math.round(input.hue), 0, 360);
  }
  if (isFiniteNumber(input.opacity)) {
    patch.opacity = clamp(input.opacity, 0.05, 1);
  }
  if (typeof input.bold === 'boolean') {
    patch.bold = input.bold;
  }
  if (typeof input.showBorder === 'boolean') {
    patch.showBorder = input.showBorder;
  }
  if (typeof input.softBg === 'boolean') {
    patch.softBg = input.softBg;
  }
  if (typeof input.textShadow === 'boolean') {
    patch.textShadow = input.textShadow;
  }
  if (typeof input.visible === 'boolean') {
    patch.visible = input.visible;
  }
  if (input.timer && typeof input.timer === 'object') {
    const t = input.timer as Record<string, unknown>;
    const validFinish = ['blink', 'setOpacity100', 'both', 'hide'];
    if (
      isFiniteNumber(t.durationSec) &&
      isFiniteNumber(t.elapsedBeforePauseSec) &&
      typeof t.onFinish === 'string' &&
      validFinish.includes(t.onFinish) &&
      typeof t.running === 'boolean' &&
      (t.startedAt === null || isFiniteNumber(t.startedAt)) &&
      typeof t.finished === 'boolean'
    ) {
      patch.timer = {
        durationSec: clamp(Math.round(t.durationSec), 0, 86400),
        elapsedBeforePauseSec: clamp(t.elapsedBeforePauseSec, 0, 86400),
        onFinish: t.onFinish as 'blink' | 'setOpacity100' | 'both' | 'hide',
        running: t.running,
        startedAt: t.startedAt,
        finished: t.finished,
      };
    }
  }
  if (input.blink && typeof input.blink === 'object') {
    const b = input.blink as Record<string, unknown>;
    if (
      typeof b.enabled === 'boolean' &&
      isFiniteNumber(b.intervalMs) &&
      isFiniteNumber(b.minOpacity) &&
      isFiniteNumber(b.maxOpacity)
    ) {
      const minOp = clamp(b.minOpacity, 0, 1);
      const maxOp = clamp(Math.max(minOp, b.maxOpacity), 0, 1);
      patch.blink = {
        enabled: b.enabled,
        intervalMs: clamp(Math.round(b.intervalMs), 200, 30000),
        minOpacity: minOp,
        maxOpacity: maxOp,
      };
    }
  }
  if (input.alarm && typeof input.alarm === 'object') {
    const a = input.alarm as Record<string, unknown>;
    const timeOk =
      typeof a.timeHHMM === 'string' &&
      (a.timeHHMM === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(a.timeHHMM));
    const dateOk =
      a.lastTriggeredDate === null ||
      (typeof a.lastTriggeredDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(a.lastTriggeredDate));
    if (
      typeof a.enabled === 'boolean' &&
      timeOk &&
      dateOk &&
      typeof a.triggered === 'boolean'
    ) {
      patch.alarm = {
        enabled: a.enabled,
        timeHHMM: a.timeHHMM as string,
        lastTriggeredDate: a.lastTriggeredDate as string | null,
        triggered: a.triggered,
      };
    }
  }

  return patch;
}

export function sanitizeSettingsPatch(raw: unknown): SettingsPatch {
  if (!raw || typeof raw !== 'object') {
    return {};
  }
  const input = raw as Record<string, unknown>;
  const patch: SettingsPatch = {};

  if (typeof input.overlayVisible === 'boolean') {
    patch.overlayVisible = input.overlayVisible;
  }
  if (isFiniteNumber(input.globalOpacity)) {
    patch.globalOpacity = clamp(input.globalOpacity, 0.05, 1);
  }
  if (input.selectedDisplayId === null || isFiniteNumber(input.selectedDisplayId)) {
    patch.selectedDisplayId = input.selectedDisplayId;
  }
  if (typeof input.launchAtStartup === 'boolean') {
    patch.launchAtStartup = input.launchAtStartup;
  }
  if (typeof input.saveHistory === 'boolean') {
    patch.saveHistory = input.saveHistory;
  }
  if (input.historyRetentionDays === null) {
    patch.historyRetentionDays = null;
  } else if (isFiniteNumber(input.historyRetentionDays)) {
    patch.historyRetentionDays = clamp(Math.round(input.historyRetentionDays), 1, 3650);
  }
  if (input.editorTheme && typeof input.editorTheme === 'object') {
    const t = input.editorTheme as Record<string, unknown>;
    if (
      isFiniteNumber(t.hue) &&
      isFiniteNumber(t.tone) &&
      typeof t.accentColor === 'string' &&
      HEX_COLOR_RE.test(t.accentColor) &&
      typeof t.bgColor === 'string' &&
      HEX_COLOR_RE.test(t.bgColor)
    ) {
      patch.editorTheme = {
        hue: clamp(Math.round(t.hue), 0, 360),
        tone: clamp(Math.round(t.tone), 0, 100),
        accentColor: t.accentColor,
        bgColor: t.bgColor,
      };
    }
  }

  return patch;
}
