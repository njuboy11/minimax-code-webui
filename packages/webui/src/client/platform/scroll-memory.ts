// Remembered reading positions for sessions.
//
// Returning to a conversation should put the reader back where they left it,
// unless they were following the newest message (at the bottom), in which case
// following the end again is the right answer. The positions are browser-local
// display memory, not session facts: they live in browser storage beside the
// rail's pins, keyed by session id.
//
// Only non-bottom positions are stored: at the bottom the follower is already
// armed, and an absent entry means exactly that.

import { getWebuiBrowserStorage } from "./storage.js";

export const WEBUI_TRANSCRIPT_SCROLL_STORAGE_KEY = "webui-transcript-scroll-positions:v1";

/** The most sessions whose reading position is remembered. */
export const WEBUI_TRANSCRIPT_SCROLL_MEMORY_LIMIT = 80;

export interface WebuiTranscriptScrollMemoryStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface WebuiTranscriptScrollMemory {
  /** The remembered scroll top for a session, or undefined when it was at the bottom. */
  readonly read: (sessionId: string) => number | undefined;
  /** Remember a position; `undefined` records "at the bottom" and clears the entry. */
  readonly write: (sessionId: string, scrollTop: number | undefined) => void;
}

function readAll(
  storage: WebuiTranscriptScrollMemoryStorage | undefined,
): Record<string, number> {
  if (!storage) return {};
  try {
    const raw: unknown = JSON.parse(storage.getItem(WEBUI_TRANSCRIPT_SCROLL_STORAGE_KEY) ?? "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const entries: Record<string, number> = {};
    for (const [sessionId, value] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0) continue;
      entries[sessionId] = value;
    }
    return entries;
  } catch {
    return {};
  }
}

function writeAll(
  storage: WebuiTranscriptScrollMemoryStorage | undefined,
  entries: Record<string, number>,
): void {
  if (!storage) return;
  try {
    storage.setItem(WEBUI_TRANSCRIPT_SCROLL_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Best-effort: a full or refused storage loses only the remembered position.
  }
}

export function createWebuiTranscriptScrollMemory(
  storage: WebuiTranscriptScrollMemoryStorage | undefined = getWebuiBrowserStorage(),
): WebuiTranscriptScrollMemory {
  return {
    read: (sessionId) => readAll(storage)[sessionId],
    write: (sessionId, scrollTop) => {
      if (!storage) return;
      const entries = readAll(storage);
      const had = Object.prototype.hasOwnProperty.call(entries, sessionId);
      if (scrollTop === undefined || !Number.isFinite(scrollTop) || scrollTop < 0) {
        if (!had) return;
        delete entries[sessionId];
        writeAll(storage, entries);
        return;
      }
      const top = Math.round(scrollTop);
      if (had && entries[sessionId] === top) return;
      // Re-insert so the most recently written entry is last, then keep only
      // the newest entries when the map grows past the limit.
      delete entries[sessionId];
      entries[sessionId] = top;
      const keys = Object.keys(entries);
      for (const stale of keys.slice(0, Math.max(0, keys.length - WEBUI_TRANSCRIPT_SCROLL_MEMORY_LIMIT))) {
        delete entries[stale];
      }
      writeAll(storage, entries);
    },
  };
}
