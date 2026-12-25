import type { ImportHistoryEntry } from '../core/InputTypes';

const KEY = 'motionflow_import_history_v1';
const MAX_ENTRIES = 100;

function readStorage(): ImportHistoryEntry[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeStorage(entries: ImportHistoryEntry[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(entries.slice(0, MAX_ENTRIES)));
  } catch {}
}

export class ImportHistory {
  static list(): ImportHistoryEntry[] {
    return readStorage();
  }

  static add(entry: Omit<ImportHistoryEntry, 'id' | 'timestamp'>): ImportHistoryEntry {
    const full: ImportHistoryEntry = {
      ...entry,
      id: `imp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString()
    };
    const next = [full, ...readStorage()].slice(0, MAX_ENTRIES);
    writeStorage(next);
    return full;
  }

  static clear() {
    try {
      localStorage.removeItem(KEY);
    } catch {}
  }
}
