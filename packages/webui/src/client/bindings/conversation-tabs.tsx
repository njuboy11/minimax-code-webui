// Browser-style conversation tabs shared by the shell's top tab strip and the
// Bunny workbench's task rows.
//
// The strip is a view of this owner: the Bunny 工作台 tab is always the first
// (unclosable) tab, every task conversation opened from the workbench adds one
// tab, and reopening a task that already has a tab selects that tab instead of
// duplicating it. Navigation stays on the URL hash, which is the shell's existing
// session route, so the tabs component does not need a shell callback.
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { sessionHash } from "../projection/common/router.js";

export type WebuiConversationTabKind = "bunny-workbench" | "task";

export interface WebuiConversationTab {
  readonly id: string;
  readonly sessionId: string;
  readonly kind: WebuiConversationTabKind;
  readonly title: string;
}

export interface WebuiConversationTabsState {
  readonly tabs: readonly WebuiConversationTab[];
}

export const WEBUI_BUNNY_WORKBENCH_TAB_ID = "bunny-workbench";
export const WEBUI_BUNNY_WORKBENCH_TAB_TITLE = "Bunny 工作台";

export function createInitialWebuiConversationTabsState(): WebuiConversationTabsState {
  return { tabs: [] };
}

/** Keep exactly one Bunny 工作台 tab at the front, pointing at `sessionId`. */
export function ensureWebuiWorkbenchTab(
  state: WebuiConversationTabsState,
  sessionId: string,
): WebuiConversationTabsState {
  const existing = state.tabs.find((tab) => tab.kind === "bunny-workbench");
  if (
    existing &&
    existing.sessionId === sessionId &&
    existing.title === WEBUI_BUNNY_WORKBENCH_TAB_TITLE &&
    state.tabs[0] === existing
  ) {
    return state;
  }
  const workbench: WebuiConversationTab = {
    id: WEBUI_BUNNY_WORKBENCH_TAB_ID,
    sessionId,
    kind: "bunny-workbench",
    title: WEBUI_BUNNY_WORKBENCH_TAB_TITLE,
  };
  return { tabs: [workbench, ...state.tabs.filter((tab) => tab.kind !== "bunny-workbench")] };
}

export interface OpenWebuiTaskTabInput {
  readonly sessionId: string;
  readonly title: string;
  readonly workbenchSessionId?: string;
}

/**
 * Open (or select) a task's conversation tab. A task session already in the
 * strip keeps its place and is never duplicated; a changed title updates it.
 */
export function openWebuiTaskTab(
  state: WebuiConversationTabsState,
  input: OpenWebuiTaskTabInput,
): WebuiConversationTabsState {
  const next = input.workbenchSessionId
    ? ensureWebuiWorkbenchTab(state, input.workbenchSessionId)
    : state;
  const title = input.title.trim() || input.sessionId;
  const existing = next.tabs.find(
    (tab) => tab.kind === "task" && tab.sessionId === input.sessionId,
  );
  if (existing) {
    if (existing.title === title) return next;
    return {
      tabs: next.tabs.map((tab) =>
        tab.id === existing.id ? { ...tab, title } : tab,
      ),
    };
  }
  return {
    tabs: [
      ...next.tabs,
      {
        id: `task:${input.sessionId}`,
        sessionId: input.sessionId,
        kind: "task",
        title,
      },
    ],
  };
}

/** Close a task tab; the Bunny 工作台 tab stays. */
export function closeWebuiConversationTab(
  state: WebuiConversationTabsState,
  tabId: string,
): WebuiConversationTabsState {
  const tab = state.tabs.find((entry) => entry.id === tabId);
  if (!tab || tab.kind === "bunny-workbench") return state;
  return { tabs: state.tabs.filter((entry) => entry.id !== tabId) };
}

/**
 * The tabs a session should show: a Bunny conversation always names its
 * workbench tab (even before the provider has registered it); a task tab shows
 * the strip only while the task is one of the open tabs; any other session
 * hides the strip.
 */
export function webuiConversationTabsDisplay(
  state: WebuiConversationTabsState,
  currentSessionId: string | undefined,
  isBunnyConversation: boolean,
): readonly WebuiConversationTab[] {
  if (!currentSessionId) return [];
  if (isBunnyConversation) {
    return ensureWebuiWorkbenchTab(state, currentSessionId).tabs;
  }
  if (!state.tabs.some((tab) => tab.sessionId === currentSessionId)) return [];
  return state.tabs;
}

/** Navigate to a session through the existing `#session=` route. */
export function navigateToWebuiSession(sessionId: string): void {
  if (typeof window === "undefined") return;
  const hash = sessionHash(sessionId);
  if (window.location.hash === hash) return;
  window.location.hash = hash;
}

export interface WebuiConversationTabsActions {
  readonly registerWorkbenchTab: (sessionId: string) => void;
  readonly openTaskTab: (input: OpenWebuiTaskTabInput) => void;
  readonly closeTab: (tabId: string) => void;
}

export interface WebuiConversationTabsContextValue extends WebuiConversationTabsActions {
  readonly tabs: readonly WebuiConversationTab[];
}

const WebuiConversationTabsContext = createContext<
  WebuiConversationTabsContextValue | undefined
>(undefined);

export function WebuiConversationTabsProvider({
  children,
}: {
  readonly children: ReactNode;
}): JSX.Element {
  const [state, setState] = useState<WebuiConversationTabsState>(() =>
    createInitialWebuiConversationTabsState(),
  );
  const registerWorkbenchTab = useCallback((sessionId: string) => {
    setState((current) => ensureWebuiWorkbenchTab(current, sessionId));
  }, []);
  const openTaskTab = useCallback((input: OpenWebuiTaskTabInput) => {
    setState((current) => openWebuiTaskTab(current, input));
    navigateToWebuiSession(input.sessionId);
  }, []);
  const closeTab = useCallback((tabId: string) => {
    setState((current) => closeWebuiConversationTab(current, tabId));
  }, []);
  const value = useMemo<WebuiConversationTabsContextValue>(
    () => ({
      tabs: state.tabs,
      registerWorkbenchTab,
      openTaskTab,
      closeTab,
    }),
    [state.tabs, registerWorkbenchTab, openTaskTab, closeTab],
  );
  return (
    <WebuiConversationTabsContext.Provider value={value}>
      {children}
    </WebuiConversationTabsContext.Provider>
  );
}

export function useWebuiConversationTabsOptional():
  | WebuiConversationTabsContextValue
  | undefined {
  return useContext(WebuiConversationTabsContext);
}
