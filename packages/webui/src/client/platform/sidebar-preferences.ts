// Browser-local sidebar organisation: custom sections, pinned order, and the
// projects the person removed from the rail.
//
// The kernel's project/section services are not exposed on the 0.8.5 runtime
// port, so the rail's organisation is a client-side overlay beside the existing
// pin/name overlays. Nothing is deleted from disk: removing a project only hides
// its row, and the sessions and files stay where they are.

import { getWebuiBrowserStorage } from "./storage.js";

export const WEBUI_SIDEBAR_STORAGE_KEYS = {
  sections: "mavis-webui-rail-sections:v1",
  pinnedOrder: "mavis-webui-rail-pinned-order:v1",
  hiddenProjects: "mavis-webui-project-hidden:v1",
  projectOrder: "mavis-webui-project-order:v1",
} as const;

export interface WebuiRailSection {
  readonly id: string;
  readonly name: string;
  readonly sessionIds: readonly string[];
  readonly projectKeys: readonly string[];
}

export interface WebuiSidebarStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function readJson(storage: WebuiSidebarStorage | undefined, key: string): unknown {
  if (!storage) return undefined;
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

function writeJson(storage: WebuiSidebarStorage | undefined, key: string, value: unknown): void {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Best-effort: a refused write loses only the remembered arrangement.
  }
}

export function readWebuiRailSections(
  storage: WebuiSidebarStorage | undefined = getWebuiBrowserStorage(),
): readonly WebuiRailSection[] {
  const raw = readJson(storage, WEBUI_SIDEBAR_STORAGE_KEYS.sections);
  if (!Array.isArray(raw)) return [];
  const sections: WebuiRailSection[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    if (typeof record.id !== "string" || !record.id.trim()) continue;
    if (typeof record.name !== "string" || !record.name.trim()) continue;
    const sessionIds = Array.isArray(record.sessionIds)
      ? record.sessionIds.filter((id): id is string => typeof id === "string" && id.length > 0)
      : [];
    const projectKeys = Array.isArray(record.projectKeys)
      ? record.projectKeys.filter((key): key is string => typeof key === "string" && key.length > 0)
      : [];
    sections.push({ id: record.id, name: record.name.trim(), sessionIds, projectKeys });
  }
  return sections;
}

export function writeWebuiRailSections(
  storage: WebuiSidebarStorage | undefined,
  sections: readonly WebuiRailSection[],
): readonly WebuiRailSection[] {
  const normalized = sections.map((section) => ({
    id: section.id,
    name: section.name,
    sessionIds: [...new Set(section.sessionIds)],
    projectKeys: [...new Set(section.projectKeys)],
  }));
  writeJson(storage, WEBUI_SIDEBAR_STORAGE_KEYS.sections, normalized);
  return normalized;
}

export function createWebuiRailSectionId(): string {
  return `section-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function readWebuiPinnedOrder(
  storage: WebuiSidebarStorage | undefined = getWebuiBrowserStorage(),
): readonly string[] {
  const raw = readJson(storage, WEBUI_SIDEBAR_STORAGE_KEYS.pinnedOrder);
  if (!Array.isArray(raw)) return [];
  return raw.filter((id): id is string => typeof id === "string" && id.length > 0);
}

export function writeWebuiPinnedOrder(
  storage: WebuiSidebarStorage | undefined,
  order: readonly string[],
): readonly string[] {
  const normalized = [...new Set(order)];
  writeJson(storage, WEBUI_SIDEBAR_STORAGE_KEYS.pinnedOrder, normalized);
  return normalized;
}

export function readWebuiHiddenProjects(
  storage: WebuiSidebarStorage | undefined = getWebuiBrowserStorage(),
): Readonly<Record<string, boolean>> {
  const raw = readJson(storage, WEBUI_SIDEBAR_STORAGE_KEYS.hiddenProjects);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const hidden: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (value === true) hidden[key] = true;
  }
  return hidden;
}

export function writeWebuiHiddenProjects(
  storage: WebuiSidebarStorage | undefined,
  hidden: Readonly<Record<string, boolean>>,
): Readonly<Record<string, boolean>> {
  const next: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(hidden)) {
    if (value) next[key] = true;
  }
  writeJson(storage, WEBUI_SIDEBAR_STORAGE_KEYS.hiddenProjects, next);
  return next;
}

export function readWebuiProjectOrder(
  storage: WebuiSidebarStorage | undefined = getWebuiBrowserStorage(),
): readonly string[] {
  const raw = readJson(storage, WEBUI_SIDEBAR_STORAGE_KEYS.projectOrder);
  if (!Array.isArray(raw)) return [];
  return raw.filter((key): key is string => typeof key === "string" && key.length > 0);
}

export function writeWebuiProjectOrder(
  storage: WebuiSidebarStorage | undefined,
  order: readonly string[],
): readonly string[] {
  const normalized = [...new Set(order)];
  writeJson(storage, WEBUI_SIDEBAR_STORAGE_KEYS.projectOrder, normalized);
  return normalized;
}
