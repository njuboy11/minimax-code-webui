// The file panel's browser-local preferences: the 常用 (favourite) files and
// their order, per workspace.
//
// These are display choices, not workspace facts — the runtime knows nothing
// about a person's pinned files — so they live in browser storage beside the
// rail's pins. A missing entry means an empty list.

import { getWebuiBrowserStorage } from "./storage.js";

export const WEBUI_FILE_FAVORITES_STORAGE_KEY = "webui-file-favorites:v1";

/** The most favourite files remembered per workspace. */
export const WEBUI_FILE_FAVORITES_LIMIT = 40;

export interface WebuiFilePanelStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

type WebuiFileFavoritesMap = Record<string, string[]>;

function workspaceKey(workspaceDir: string | undefined): string {
  return workspaceDir?.trim() || "__default__";
}

function readAll(storage: WebuiFilePanelStorage | undefined): WebuiFileFavoritesMap {
  if (!storage) return {};
  try {
    const raw: unknown = JSON.parse(storage.getItem(WEBUI_FILE_FAVORITES_STORAGE_KEY) ?? "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const map: WebuiFileFavoritesMap = {};
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      if (!Array.isArray(value)) continue;
      const paths = value.filter((entry): entry is string => typeof entry === "string" && entry.length > 0);
      map[key] = [...new Set(paths)].slice(0, WEBUI_FILE_FAVORITES_LIMIT);
    }
    return map;
  } catch {
    return {};
  }
}

function writeAll(storage: WebuiFilePanelStorage | undefined, map: WebuiFileFavoritesMap): void {
  if (!storage) return;
  try {
    storage.setItem(WEBUI_FILE_FAVORITES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Best-effort: a refused write loses only the remembered favourites.
  }
}

export function readWebuiFileFavorites(
  storage: WebuiFilePanelStorage | undefined,
  workspaceDir: string | undefined,
): readonly string[] {
  return readAll(storage)[workspaceKey(workspaceDir)] ?? [];
}

export function writeWebuiFileFavorites(
  storage: WebuiFilePanelStorage | undefined,
  workspaceDir: string | undefined,
  paths: readonly string[],
): readonly string[] {
  const key = workspaceKey(workspaceDir);
  const normalized = [...new Set(paths.filter((path) => path.length > 0))].slice(
    0,
    WEBUI_FILE_FAVORITES_LIMIT,
  );
  const map = readAll(storage);
  if (normalized.length === 0) delete map[key];
  else map[key] = normalized;
  writeAll(storage, map);
  return normalized;
}
