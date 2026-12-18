import crypto from 'node:crypto';
import type { NoteItem, MemoStore } from './types';

export const SYSTEM_FONT_STACK =
  'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", Ubuntu, Cantarell, sans-serif';

export function createNoteItem(
  overrides: Partial<NoteItem> = {},
  existingCount = 0
): NoteItem {
  const staggeredY = Math.min(82, 10 + (existingCount % 5) * 16);
  return {
    id: crypto.randomUUID(),
    text: 'New note',
    x: 78,
    y: staggeredY,
    width: 290,
    height: null,
    zIndex: existingCount + 1,
    fontSize: 15,
    fontFamily: SYSTEM_FONT_STACK,
    color: '#f2f8f9',
    bgColor: '#16353a',
    borderColor: '#b7e6e2',
    hue: 186,
    opacity: 0.88,
    bold: false,
    showBorder: true,
    softBg: true,
    textShadow: true,
    visible: true,
    timer: {
      durationSec: 0,
      elapsedBeforePauseSec: 0,
      onFinish: 'both',
      running: false,
      startedAt: null,
      finished: false,
    },
    blink: {
      enabled: false,
      intervalMs: 1500,
      minOpacity: 0.25,
      maxOpacity: 1.0,
    },
    alarm: {
      enabled: false,
      timeHHMM: '',
      lastTriggeredDate: null,
      triggered: false,
    },
    ...overrides,
  };
}

export function createDefaultStore(): MemoStore {
  return {
    schemaVersion: 1,
    settings: {
      overlayVisible: true,
      globalOpacity: 1.0,
      selectedDisplayId: null,
      launchAtStartup: false,
      saveHistory: true,
      historyRetentionDays: null,
      editorTheme: {
        hue: 176,
        tone: 82,
        accentColor: '#1d8a84',
        bgColor: '#f3f9f8',
      },
      defaults: {
        x: 78,
        width: 290,
        fontSize: 15,
        fontFamily: SYSTEM_FONT_STACK,
        opacity: 0.88,
        showBorder: true,
        softBg: true,
        textShadow: true,
      },
    },
    notes: [
      createNoteItem(
        {
          id: 'welcome-note-1',
          text: 'Call Sam about the invoice before 5 PM.\nSend the updated PDF.',
          x: 78,
          y: 12,
        },
        0
      ),
    ],
    archive: [],
  };
}
