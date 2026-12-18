import crypto from 'node:crypto';
import fs from 'node:fs';
import { createDefaultStore, createNoteItem } from '../shared/defaults';
import type { ArchivedNote, ArchiveReason, NoteItem, MemoStore } from '../shared/types';
import { sanitizeNotePatch, sanitizeSettingsPatch } from '../shared/validation';
import { atomicWrite } from './fsutil';
import { dedupeById, type HistoryStore, normalizeArchivedNote } from './history';

export const ARCHIVE_CAP = 30;

export function normalizeStore(raw: unknown): MemoStore {
  const base = createDefaultStore();
  if (!raw || typeof raw !== 'object') {
    return base;
  }
  const obj = raw as Record<string, unknown>;

  if (obj.settings && typeof obj.settings === 'object') {
    const patch = sanitizeSettingsPatch(obj.settings);
    Object.assign(base.settings, patch);
  }

  if (Array.isArray(obj.notes)) {
    base.notes = obj.notes
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item, idx) => {
        const id =
          typeof item.id === 'string' && item.id.trim().length > 0
            ? item.id.trim().slice(0, 64)
            : `note-${idx + 1}`;
        const patch = sanitizeNotePatch(item);
        return createNoteItem({ id, ...patch }, idx);
      });
  }

  if (Array.isArray(obj.archive)) {
    const normalized: ArchivedNote[] = [];
    obj.archive.forEach((item, idx) => {
      const rec = normalizeArchivedNote(item, idx);
      if (rec) {
        normalized.push(rec);
      }
    });
    normalized.sort((a, b) => b.archivedAt - a.archivedAt);
    base.archive = dedupeById(normalized).slice(0, ARCHIVE_CAP);
  }

  return base;
}

export function loadStore(filePath: string): MemoStore {
  try {
    if (!fs.existsSync(filePath)) {
      return createDefaultStore();
    }
    const text = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(text) as unknown;
    return normalizeStore(parsed);
  } catch {
    try {
      if (fs.existsSync(filePath)) {
        fs.copyFileSync(filePath, `${filePath}.corrupt-${Date.now()}`);
      }
    } catch {
      // Ignore backup error.
    }
    return createDefaultStore();
  }
}

export function saveStoreAtomic(filePath: string, store: MemoStore): void {
  const payload = JSON.stringify(
    {
      ...store,
      schemaVersion: 1,
      archive: dedupeById(store.archive).slice(0, ARCHIVE_CAP),
    },
    null,
    2
  );
  atomicWrite(filePath, payload);
}

/**
 * Returns a combined, newest-first, id-deduped view across both tiers.
 * Dedupe protects against crashes between appending overflow to history
 * and removing those overflow entries from store.archive.
 */
export function getCombinedArchive(store: MemoStore, history: HistoryStore): ArchivedNote[] {
  const combined = [...store.archive, ...history.readAll()].sort(
    (a, b) => b.archivedAt - a.archivedAt
  );
  return dedupeById(combined);
}

/**
 * Archives a deleted or completed note (respects settings.saveHistory).
 * Crash-safe overflow order: FIRST append overflow records to memo-history.json,
 * THEN trim them out of store.archive.
 */
export function archiveNote(
  store: MemoStore,
  history: HistoryStore,
  note: NoteItem,
  reason: ArchiveReason,
  nowMs: number = Date.now(),
  archiveId?: string
): ArchivedNote | null {
  if (!store.settings.saveHistory) {
    return null;
  }

  const record: ArchivedNote = {
    id: archiveId ?? crypto.randomUUID(),
    reason,
    archivedAt: nowMs,
    note: structuredClone(note),
  };

  const nextArchive = dedupeById([record, ...store.archive]).sort(
    (a, b) => b.archivedAt - a.archivedAt
  );

  if (nextArchive.length > ARCHIVE_CAP) {
    const overflow = nextArchive.slice(ARCHIVE_CAP);
    // 1. Append overflow to memo-history.json FIRST (crash-safe).
    history.append(overflow);
    // 2. THEN remove overflow from store.archive.
    store.archive = nextArchive.slice(0, ARCHIVE_CAP);
  } else {
    store.archive = nextArchive;
  }

  return record;
}

export function pruneExpiredArchive(
  store: MemoStore,
  history: HistoryStore,
  nowMs: number = Date.now()
): number {
  const days = store.settings.historyRetentionDays;
  if (days === null || days <= 0) {
    return 0;
  }
  const cutoffMs = nowMs - days * 24 * 60 * 60 * 1000;
  const beforeArchive = store.archive.length;
  store.archive = store.archive.filter((r) => r.archivedAt >= cutoffMs);
  const removedFromArchive = beforeArchive - store.archive.length;
  const removedFromHistory = history.pruneOlderThan(cutoffMs);
  return removedFromArchive + removedFromHistory;
}

export function buildExportPayload(store: MemoStore, includeHistory = false): string {
  const exported: Record<string, unknown> = {
    schemaVersion: 1,
    settings: store.settings,
    notes: store.notes,
  };
  if (includeHistory) {
    exported.archive = store.archive;
  }
  return JSON.stringify(exported, null, 2);
}
