// The workbench panel's own tabs: the permanent 「Bunny 工作台」 tab and one tab
// per task conversation opened from a task row.
//
// These tabs live inside the right-hand workbench panel, not the shell's
// conversation route: opening a task only switches what the panel shows, so the
// main conversation keeps its session, scroll position and draft.
import { WEBUI_BUNNY_WORKBENCH_TITLE } from "./bunny-view.js";

/** The id of the permanent workbench tab. Task tabs use `task:<sessionId>`. */
export const WEBUI_BUNNY_PANEL_WORKBENCH_TAB_ID = "workbench";

export type WebuiBunnyPanelTabKind = "workbench" | "task";

/** One task conversation opened in the panel. */
export interface WebuiBunnyPanelTaskTab {
  readonly sessionId: string;
  readonly title: string;
}

export interface WebuiBunnyPanelTabsState {
  /** `workbench`, or the `task:<sessionId>` tab whose conversation is showing. */
  readonly activeTabId: string;
  readonly tasks: readonly WebuiBunnyPanelTaskTab[];
}

/** One tab as the panel's tab strip draws it. */
export interface WebuiBunnyPanelTabEntry {
  readonly id: string;
  readonly kind: WebuiBunnyPanelTabKind;
  /** Only a task tab names a session. */
  readonly sessionId?: string;
  readonly title: string;
  readonly closable: boolean;
}

export function createWebuiBunnyPanelTabsState(): WebuiBunnyPanelTabsState {
  return { activeTabId: WEBUI_BUNNY_PANEL_WORKBENCH_TAB_ID, tasks: [] };
}

export function webuiBunnyPanelTaskTabId(sessionId: string): string {
  return `task:${sessionId}`;
}

/** The title a tab shows: the task's name, or its session id when it has none. */
export function webuiBunnyPanelTaskTitle(title: string, sessionId: string): string {
  return title.trim() || sessionId;
}

/** Open (or focus) a task's tab; reopening the same task never duplicates it. */
export function openWebuiBunnyPanelTaskTab(
  state: WebuiBunnyPanelTabsState,
  input: { readonly sessionId: string; readonly title: string },
): WebuiBunnyPanelTabsState {
  const title = webuiBunnyPanelTaskTitle(input.title, input.sessionId);
  const activeTabId = webuiBunnyPanelTaskTabId(input.sessionId);
  const existing = state.tasks.find((tab) => tab.sessionId === input.sessionId);
  if (existing) {
    const titleChanged = existing.title !== title;
    if (!titleChanged && state.activeTabId === activeTabId) return state;
    return {
      activeTabId,
      tasks: titleChanged
        ? state.tasks.map((tab) =>
            tab.sessionId === input.sessionId ? { ...tab, title } : tab,
          )
        : state.tasks,
    };
  }
  return {
    activeTabId,
    tasks: [...state.tasks, { sessionId: input.sessionId, title }],
  };
}

/** Focus a tab that is already in the strip; an unknown id is ignored. */
export function selectWebuiBunnyPanelTab(
  state: WebuiBunnyPanelTabsState,
  tabId: string,
): WebuiBunnyPanelTabsState {
  if (tabId === WEBUI_BUNNY_PANEL_WORKBENCH_TAB_ID) {
    return state.activeTabId === tabId ? state : { ...state, activeTabId: tabId };
  }
  const exists = state.tasks.some((tab) => webuiBunnyPanelTaskTabId(tab.sessionId) === tabId);
  if (!exists || state.activeTabId === tabId) return state;
  return { ...state, activeTabId: tabId };
}

export function selectWebuiBunnyPanelWorkbenchTab(
  state: WebuiBunnyPanelTabsState,
): WebuiBunnyPanelTabsState {
  return selectWebuiBunnyPanelTab(state, WEBUI_BUNNY_PANEL_WORKBENCH_TAB_ID);
}

/**
 * Close one task tab. Closing the tab that was showing returns the panel to the
 * workbench tab; closing any other tab leaves the active tab where it was.
 */
export function closeWebuiBunnyPanelTaskTab(
  state: WebuiBunnyPanelTabsState,
  sessionId: string,
): WebuiBunnyPanelTabsState {
  const closingId = webuiBunnyPanelTaskTabId(sessionId);
  if (!state.tasks.some((tab) => tab.sessionId === sessionId)) return state;
  const tasks = state.tasks.filter((tab) => tab.sessionId !== sessionId);
  return {
    activeTabId:
      state.activeTabId === closingId ? WEBUI_BUNNY_PANEL_WORKBENCH_TAB_ID : state.activeTabId,
    tasks,
  };
}

/** The task whose conversation the panel is showing, if any. */
export function activeWebuiBunnyPanelTask(
  state: WebuiBunnyPanelTabsState,
): WebuiBunnyPanelTaskTab | undefined {
  return state.tasks.find(
    (tab) => webuiBunnyPanelTaskTabId(tab.sessionId) === state.activeTabId,
  );
}

/** The tabs the panel's strip shows, in order: workbench first, then tasks. */
export function webuiBunnyPanelTabEntries(
  state: WebuiBunnyPanelTabsState,
): readonly WebuiBunnyPanelTabEntry[] {
  return [
    {
      id: WEBUI_BUNNY_PANEL_WORKBENCH_TAB_ID,
      kind: "workbench",
      title: WEBUI_BUNNY_WORKBENCH_TITLE,
      closable: false,
    },
    ...state.tasks.map((tab) => ({
      id: webuiBunnyPanelTaskTabId(tab.sessionId),
      kind: "task" as const,
      sessionId: tab.sessionId,
      title: tab.title,
      closable: true,
    })),
  ];
}
