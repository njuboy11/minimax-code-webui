// The top tab strip of the conversation area: the Bunny 工作台 tab and the task
// conversation tabs opened from the workbench.
//
// The pure view is exported separately so its markup is assertable through
// `renderToStaticMarkup` (this package has no jsdom). The connected component
// reads the tab owner from the shared conversation-tabs binding.
import { useEffect, useSyncExternalStore, type ReactElement } from "react";
import { IconX } from "@tabler/icons-react";

import { useWebuiApplicationOptional } from "../bindings/application-context.js";
import { WebuiIconButton } from "../ui/button.js";
import { sessionHash } from "../projection/common/router.js";
import {
  navigateToWebuiSession,
  useWebuiConversationTabsOptional,
  webuiConversationTabsDisplay,
  type WebuiConversationTab,
} from "../bindings/conversation-tabs.js";

export interface ConversationTabsViewProps {
  readonly tabs: readonly WebuiConversationTab[];
  readonly activeSessionId?: string;
  readonly onClose: (tab: WebuiConversationTab) => void;
}

/** The tab strip, as a pure render of its props. */
export function ConversationTabsView({
  tabs,
  activeSessionId,
  onClose,
}: ConversationTabsViewProps): ReactElement | null {
  if (tabs.length === 0) return null;
  return (
    <div
      className="webui-conversation-tabs"
      role="tablist"
      aria-label="对话标签"
      data-testid="conversation-tabs"
    >
      {tabs.map((tab) => {
        const active = tab.sessionId === activeSessionId;
        return (
          <div
            key={tab.id}
            className={
              active
                ? "webui-conversation-tab webui-conversation-tab--active"
                : "webui-conversation-tab"
            }
            data-testid="conversation-tab"
            data-webui-conversation-tab-kind={tab.kind}
            data-webui-conversation-tab-session={tab.sessionId}
          >
            <a
              className="webui-conversation-tab-link"
              href={sessionHash(tab.sessionId)}
              role="tab"
              aria-selected={active}
              title={tab.title}
              data-testid={`conversation-tab-link-${tab.kind}`}
            >
              <span className="webui-conversation-tab-label">{tab.title}</span>
            </a>
            {tab.kind === "task" ? (
              <WebuiIconButton
                tone="bare"
                size="compact"
                className="webui-conversation-tab-close"
                label={`关闭标签：${tab.title}`}
                data-testid="conversation-tab-close"
                onClick={() => onClose(tab)}
              >
                <IconX aria-hidden="true" size={14} stroke={1.7} />
              </WebuiIconButton>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export interface ConversationTabsProps {
  readonly currentSessionId?: string;
  readonly isBunnyConversation: boolean;
}

/** The connected tab strip. */
const noopSubscribe = (): (() => void) => () => undefined;
const readNoSelection = (): string | undefined => undefined;

export function ConversationTabs({
  currentSessionId,
  isBunnyConversation,
}: ConversationTabsProps): ReactElement | null {
  const owner = useWebuiConversationTabsOptional();
  const application = useWebuiApplicationOptional();
  // The shell's current selection is the application store's selected session;
  // reading it here keeps the tab strip in sync with every navigation path
  // (rail links, hash changes and the shell's own session selection buttons).
  const selectedSessionId = useSyncExternalStore(
    application?.subscribe ?? noopSubscribe,
    () => application?.getSnapshot().selectedSessionId ?? undefined,
    () => application?.getSnapshot().selectedSessionId ?? undefined,
  );
  const activeSessionId = currentSessionId ?? selectedSessionId;
  const registerWorkbenchTab = owner?.registerWorkbenchTab;
  useEffect(() => {
    if (!registerWorkbenchTab || !isBunnyConversation || !activeSessionId) return;
    registerWorkbenchTab(activeSessionId);
  }, [registerWorkbenchTab, isBunnyConversation, activeSessionId]);
  if (!owner) return null;
  const displayTabs = webuiConversationTabsDisplay(
    { tabs: owner.tabs },
    activeSessionId,
    isBunnyConversation,
  );
  const closeTab = (tab: WebuiConversationTab): void => {
    const wasActive = tab.sessionId === activeSessionId;
    const remaining = owner.tabs.filter((entry) => entry.id !== tab.id);
    owner.closeTab(tab.id);
    if (!wasActive) return;
    const next =
      remaining.find((entry) => entry.kind === "bunny-workbench") ?? remaining[0];
    if (next) navigateToWebuiSession(next.sessionId);
  };
  return (
    <ConversationTabsView
      tabs={displayTabs}
      activeSessionId={activeSessionId}
      onClose={closeTab}
    />
  );
}
