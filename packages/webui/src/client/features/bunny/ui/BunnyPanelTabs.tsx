// The workbench panel's tab strip: the permanent 「Bunny 工作台」 tab and one
// tab per opened task conversation, each with the conversation's own title.
//
// The strip belongs to the panel header, not to the main conversation column:
// the main conversation never changes when a task tab opens. The pure view is
// exported separately so the markup can be asserted through
// `renderToStaticMarkup`.
import type { ReactElement } from "react";
import { IconX } from "@tabler/icons-react";

import { WebuiButton, WebuiIconButton } from "../../../ui/button.js";
import { WebuiIconSession } from "../../../shell/icons.js";
import type { WebuiBunnyPanelTabEntry } from "../projection/bunny-panel-tabs.js";
import { BunnyGlyph } from "./BunnyAvatar.js";

export interface BunnyPanelTabsViewProps {
  readonly tabs: readonly WebuiBunnyPanelTabEntry[];
  readonly activeTabId: string;
  readonly onSelect: (tabId: string) => void;
  readonly onClose: (sessionId: string) => void;
}

/** The tab strip, as a pure render of its tabs. */
export function BunnyPanelTabsView({
  tabs,
  activeTabId,
  onSelect,
  onClose,
}: BunnyPanelTabsViewProps): ReactElement {
  return (
    <div
      className="webui-bunny-panel-tabs"
      role="tablist"
      aria-label="工作台标签"
      data-testid="bunny-panel-tabs"
    >
      {tabs.map((tab) => {
        const active = tab.id === activeTabId;
        const className = [
          "webui-bunny-panel-tab",
          tab.kind === "workbench" ? "webui-bunny-panel-tab--workbench" : "",
          active ? "webui-bunny-panel-tab--active" : "",
        ]
          .filter(Boolean)
          .join(" ");
        return (
          <div
            key={tab.id}
            className={className}
            data-testid="bunny-panel-tab"
            data-webui-bunny-panel-tab-kind={tab.kind}
            data-webui-bunny-panel-tab-active={active ? "true" : "false"}
            {...(tab.sessionId === undefined ? {} : { "data-session-id": tab.sessionId })}
          >
            <WebuiButton
              variant="plain"
              size="compact"
              role="tab"
              aria-selected={active}
              className="webui-bunny-panel-tab-button"
              title={tab.title}
              data-testid={
                tab.kind === "workbench"
                  ? "bunny-panel-tab-workbench"
                  : "bunny-panel-tab-task"
              }
              onClick={() => onSelect(tab.id)}
            >
              {tab.kind === "workbench" ? (
                <BunnyGlyph className="webui-bunny-panel-tab-icon" />
              ) : (
                <WebuiIconSession className="webui-bunny-panel-tab-icon" />
              )}
              <span className="webui-bunny-panel-tab-label">{tab.title}</span>
            </WebuiButton>
            {tab.closable && tab.sessionId !== undefined ? (
              <WebuiIconButton
                tone="bare"
                size="micro"
                className="webui-bunny-panel-tab-close"
                label={`关闭标签：${tab.title}`}
                data-testid="bunny-panel-tab-close"
                onClick={(event) => {
                  event.stopPropagation();
                  onClose(tab.sessionId ?? "");
                }}
              >
                <IconX aria-hidden="true" size={12} stroke={1.8} />
              </WebuiIconButton>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
