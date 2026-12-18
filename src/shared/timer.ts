import type { NoteAlarm, NoteTimer } from './types';

export function getElapsedSeconds(timer: NoteTimer, nowMs: number): number {
  const live =
    timer.running && timer.startedAt !== null
      ? Math.max(0, (nowMs - timer.startedAt) / 1000)
      : 0;
  return Math.max(0, timer.elapsedBeforePauseSec + live);
}

export function getRemainingSeconds(timer: NoteTimer, nowMs: number): number {
  if (timer.durationSec <= 0) {
    return 0;
  }
  return Math.max(0, timer.durationSec - getElapsedSeconds(timer, nowMs));
}

export function startTimer(timer: NoteTimer, nowMs: number): NoteTimer {
  if (timer.durationSec <= 0) {
    return timer;
  }
  if (timer.running) {
    return timer;
  }
  const resetElapsed = timer.finished || timer.elapsedBeforePauseSec >= timer.durationSec;
  return {
    ...timer,
    elapsedBeforePauseSec: resetElapsed ? 0 : timer.elapsedBeforePauseSec,
    running: true,
    startedAt: nowMs,
    finished: false,
  };
}

export function pauseTimer(timer: NoteTimer, nowMs: number): NoteTimer {
  if (!timer.running) {
    return timer;
  }
  const elapsed = Math.min(timer.durationSec, getElapsedSeconds(timer, nowMs));
  return {
    ...timer,
    elapsedBeforePauseSec: elapsed,
    running: false,
    startedAt: null,
  };
}

export function resetTimer(timer: NoteTimer): NoteTimer {
  return {
    ...timer,
    elapsedBeforePauseSec: 0,
    running: false,
    startedAt: null,
    finished: false,
  };
}

export function isTimerComplete(timer: NoteTimer, nowMs: number): boolean {
  if (timer.durationSec <= 0) {
    return false;
  }
  return timer.running && getRemainingSeconds(timer, nowMs) <= 0;
}

export function formatMmSs(totalSeconds: number): string {
  const clamped = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function parseMmSs(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return 0;
  }
  const colonMatch = /^(\d{1,3}):([0-5]?\d)$/.exec(trimmed);
  if (colonMatch) {
    const mins = Number.parseInt(colonMatch[1], 10);
    const secs = Number.parseInt(colonMatch[2], 10);
    return Math.min(86400, mins * 60 + secs);
  }
  const bareMatch = /^\d{1,5}$/.exec(trimmed);
  if (bareMatch) {
    return Math.min(86400, Number.parseInt(bareMatch[0], 10));
  }
  return null;
}

export function getLocalDateKey(now: Date): string {
  const y = String(now.getFullYear());
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalHHMM(now: Date): string {
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function shouldAlarmTrigger(alarm: NoteAlarm, now: Date): boolean {
  if (!alarm.enabled || !/^([01]\d|2[0-3]):[0-5]\d$/.test(alarm.timeHHMM)) {
    return false;
  }
  const today = getLocalDateKey(now);
  if (alarm.lastTriggeredDate === today) {
    return false;
  }
  return getLocalHHMM(now) === alarm.timeHHMM;
}
