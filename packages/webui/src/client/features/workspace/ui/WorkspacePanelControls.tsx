import type { ReactElement } from "react";
import { IconBrowser } from "@tabler/icons-react";
import { WebuiIconButton } from "../../../ui/button.js";
import { WebuiIconWorkspacePanel } from "../../../shell/icons.js";

/** Entry controls for the independent workspace and side panels. */
export function WebuiWorkspacePanelControls({ browserPanelOpen, progressPanelOpen, progressPanelAvailable = true, onOpenBrowser, onToggleProgressPanel }: {
  readonly browserPanelOpen: boolean;
  readonly progressPanelOpen: boolean;
  /**
   * Whether the window is wide enough for the progress panel to be open.
   *
   * Below the contract's width the card would sit on the conversation's text, so
   * the panel closes itself. The control says so instead of pretending to work:
   * it keeps its place in the row, keeps its accessible name, and explains
   * itself.
   */
  readonly progressPanelAvailable?: boolean;
  readonly onOpenBrowser: () => void;
  readonly onToggleProgressPanel: () => void;
}): ReactElement {
  return <div className="webui-workspace-panel-controls" data-testid="workspace-panel-controls">
    {/*
     * The workspace panel leads and the side panel follows, the order the
     * desktop client uses: the workspace panel is the one that stays in the
     * conversation's corner, and the side panel is what takes the right-hand
     * space. With the side panel open there is nothing left for its control to
     * do — the panel has its own close affordance — so it leaves the row and
     * the workspace control stands alone in the corner, as it does there.
     */}
    <WebuiIconButton
      tone="bare"
      size="panel"
      label="工作区面板"
      data-webui-progress-toggle="true"
      aria-pressed={progressPanelOpen}
      aria-disabled={progressPanelAvailable ? undefined : "true"}
      title={progressPanelAvailable ? undefined : "窗口宽度不足，进度面板已收起"}
      onClick={onToggleProgressPanel}
    ><WebuiIconWorkspacePanel className="size-5" /></WebuiIconButton>
    {browserPanelOpen ? null : (
      <WebuiIconButton tone="bare" size="panel" label="侧边面板" onClick={onOpenBrowser}><IconBrowser className="size-5" stroke={1.6} aria-hidden="true" /></WebuiIconButton>
    )}
  </div>;
}
