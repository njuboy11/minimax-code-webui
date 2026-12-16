// The rail's 本地 / 云端 scope switch.
//
// The two scopes are two views of one rail. Only the local scope has data
// today (the local projects, tasks and Agent Team); the cloud scope is
// intentionally empty until the kernel exposes cloud capabilities. Both panes
// stay mounted so the local list keeps its expanded sections, and this module
// keeps each scope's scroll position so switching back restores the list where
// the reader left it.

export type WebuiRailScope = "local" | "cloud";

/** The local scope is the landing view; cloud is opt-in. */
export const WEBUI_RAIL_SCOPE_DEFAULT: WebuiRailScope = "local";

export type WebuiRailScopeScrollPositions = Record<WebuiRailScope, number>;

export function createWebuiRailScopeScrollPositions(): WebuiRailScopeScrollPositions {
  return { local: 0, cloud: 0 };
}

/** Record one scope's scroll offset; non-finite and negative values clamp to 0. */
export function rememberWebuiRailScopeScroll(
  positions: WebuiRailScopeScrollPositions,
  scope: WebuiRailScope,
  scrollTop: number,
): void {
  positions[scope] = Number.isFinite(scrollTop) && scrollTop > 0 ? scrollTop : 0;
}

/** The offset to restore when `scope` becomes the visible pane again. */
export function webuiRailScopeScrollTop(
  positions: WebuiRailScopeScrollPositions,
  scope: WebuiRailScope,
): number {
  return positions[scope];
}
