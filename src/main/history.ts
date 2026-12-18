import fs from 'node:fs';
import { createNoteItem } from '../shared/defaults';
import type { ArchivedNote, ArchiveReason, HistoryFile } from '../shared/types';
import { sanitizeNotePatch } from '../shared/validation';
import { atomicWrite } from './fsutil';

export function dedupeById(records: ArchivedNote[]): ArchivedNote[] {
  const seen = new Set<string>();
  const result: ArchivedNote[] = [];
  for (const rec of records) {
    if (seen.has(rec.id)) {
      continue;
    }
    seen.add(rec.id);
    result.push(rec);
  }
  return result;
}

export function normalizeArchivedNote(raw: unknown, fallbackIdx = 0): ArchivedNote | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.id !== 'string' ||
    obj.id.trim().length === 0 ||
    (obj.reason !== 'deleted' && obj.reason !== 'completed') ||
    typeof obj.archivedAt !== 'number' ||
    !Number.isFinite(obj.archivedAt) ||
    !obj.note ||
    typeof obj.note !== 'object'
  ) {
    return null;
  }
  const noteObj = obj.note as Record<string, unknown>;
  const noteId =
    typeof noteObj.id === 'string' && noteObj.id.trim().length > 0
      ? noteObj.id.trim().slice(0, 64)
      : `restored-${fallbackIdx + 1}`;
  const notePatch = sanitizeNotePatch(noteObj);

  return {
    id: obj.id.trim().slice(0, 64),
    reason: obj.reason as ArchiveReason,
    archivedAt: obj.archivedAt,
    note: createNoteItem({ id: noteId, ...notePatch }, fallbackIdx),
  };
}

export class HistoryStore {
  private readonly filePath: string;
  private cache: HistoryFile | null = null;

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  private ensureLoaded(): HistoryFile {
    if (this.cache) {
      return this.cache;
    }
    try {
      if (!fs.existsSync(this.filePath)) {
        this.cache = { schemaVersion: 1, records: [] };
        return this.cache;
      }
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as unknown;
      if (!raw || typeof raw !== 'object') {
        this.cache = { schemaVersion: 1, records: [] };
        return this.cache;
      }
      const obj = raw as Record<string, unknown>;
      const records: ArchivedNote[] = [];
      if (Array.isArray(obj.records)) {
        obj.records.forEach((item, idx) => {
          const normalized = normalizeArchivedNote(item, idx);
          if (normalized) {
            records.push(normalized);
          }
        });
      }
      // Sort newest first & dedupe by id for crash safety.
      records.sort((a, b) => b.archivedAt - a.archivedAt);
      this.cache = { schemaVersion: 1, records: dedupeById(records) };
      return this.cache;
    } catch {
      try {
        if (fs.existsSync(this.filePath)) {
          fs.copyFileSync(this.filePath, `${this.filePath}.corrupt-${Date.now()}`);
        }
      } catch {
        // Ignore backup errors.
      }
      this.cache = { schemaVersion: 1, records: [] };
      return this.cache;
    }
  }

  private persist(): void {
    const file = this.ensureLoaded();
    atomicWrite(this.filePath, JSON.stringify({ schemaVersion: 1, records: file.records }, null, 2));
  }

  readAll(): ArchivedNote[] {
    return this.ensureLoaded().records;
  }

  append(entries: ArchivedNote[]): void {
    if (entries.length === 0) {
      return;
    }
    const file = this.ensureLoaded();
    // Newest first, dedupe by id so retrying after a crash never duplicates records.
    const merged = [...entries, ...file.records].sort((a, b) => b.archivedAt - a.archivedAt);
    file.records = dedupeById(merged);
    this.persist();
  }

  search(query: string): ArchivedNote[] {
    const q = query.trim().toLowerCase();
    const records = this.ensureLoaded().records;
    if (!q) {
      return records;
    }
    return records.filter(
      (rec) => rec.note.text.toLowerCase().includes(q) || rec.reason.toLowerCase().includes(q)
    );
  }

  findById(id: string): ArchivedNote | null {
    return this.ensureLoaded().records.find((r) => r.id === id) ?? null;
  }

  deleteById(id: string): boolean {
    const file = this.ensureLoaded();
    const idx = file.records.findIndex((r) => r.id === id);
    if (idx < 0) {
      return false;
    }
    file.records.splice(idx, 1);
    this.persist();
    return true;
  }

  pruneOlderThan(cutoffMs: number): number {
    const file = this.ensureLoaded();
    const before = file.records.length;
    file.records = file.records.filter((r) => r.archivedAt >= cutoffMs);
    const removed = before - file.records.length;
    if (removed > 0) {
      this.persist();
    }
    return removed;
  }

  clear(): void {
    this.cache = { schemaVersion: 1, records: [] };
    this.persist();
  }
}
