// One Space's own page: its goal, where it stands, and its 任务 / 资料.
//
// Pure, like the list: the page is a render of the rows it is handed, the tab,
// the two filters and the brief's status, so every branch — an empty 任务 tab,
// a 资料 tab with no document, a brief that could not be read — is assertable
// through `renderToStaticMarkup`.
import type { ReactElement } from "react";
import { IconChevronLeft, IconPencil } from "@tabler/icons-react";

import { WebuiButton, WebuiIconButton } from "../../../ui/button.js";
import { FeedbackSkeleton } from "../../../ui/feedback.js";
import type { WebuiArtifact } from "../../../../shared/contracts/artifacts.js";
import {
  WEBUI_BUNNY_RENAME_SPACE_LABEL,
  WEBUI_BUNNY_SPACES_TITLE,
  type WebuiBunnyTaskRow,
} from "../projection/bunny-view.js";
import { BunnyAssetRow } from "./BunnyAssetRow.js";
import {
  BunnyStatusFilterMenu,
  BunnyTaskRowMenu,
  WEBUI_BUNNY_STATUS_FILTER_CAPTION,
  type WebuiBunnyStatusFilter,
} from "./BunnyMenus.js";
import { BunnySpaceNameForm } from "./BunnySpaceNameForm.js";
import { BunnyTaskRowView } from "./BunnyTaskRow.js";

/** Which half of the page is showing. */
export type BunnyDetailTab = "tasks" | "assets";

/** Which 资料 the 资料 tab shows: everything, or documents alone. */
export type WebuiBunnyAssetFilter = "all" | "document";

/** What a delivery's Session is called when the catalog has no title for it. */
export const WEBUI_BUNNY_UNTITLED_SESSION = "未命名会话";

/** The tasks a status filter keeps; 未设置 keeps every one of them. */
export function webuiBunnyFilterTasks(
  rows: readonly WebuiBunnyTaskRow[],
  filter: WebuiBunnyStatusFilter,
): readonly WebuiBunnyTaskRow[] {
  return filter === "all" ? rows : rows.filter((row) => row.group === filter);
}

/** One delivering Session's deliveries, as the 资料 tab groups them. */
export interface WebuiBunnyAssetGroup {
  readonly sessionId: string;
  readonly title: string;
  readonly items: readonly WebuiArtifact[];
}

/**
 * The 资料 a filter keeps, grouped by the Session that delivered them.
 *
 * Groups come in the order of their newest delivery, and so do the rows inside
 * one, so the tab reads newest first without a second sort per group.
 */
export function webuiBunnyAssetGroups(
  assets: readonly WebuiArtifact[],
  filter: WebuiBunnyAssetFilter,
): readonly WebuiBunnyAssetGroup[] {
  const kept =
    filter === "document" ? assets.filter((asset) => asset.category === "document") : assets;
  const newestFirst = [...kept].sort((left, right) => right.deliveredAtMs - left.deliveredAtMs);
  const groups = new Map<string, { title: string; items: WebuiArtifact[] }>();
  for (const asset of newestFirst) {
    const existing = groups.get(asset.sessionId);
    if (existing) {
      existing.items.push(asset);
      continue;
    }
    groups.set(asset.sessionId, {
      title: asset.sessionTitle.trim() || WEBUI_BUNNY_UNTITLED_SESSION,
      items: [asset],
    });
  }
  return [...groups].map(([sessionId, group]) => ({
    sessionId,
    title: group.title,
    items: group.items,
  }));
}

export interface BunnySpaceDetailViewProps {
  readonly spaceId: string;
  readonly name: string;
  /** What the Space is for, when it says. */
  readonly goal?: string;
  /** The 最新进展 section of the Space's own context document. */
  readonly progress: string;
  /** Whether the brief (goal + summary) is still being read, or could not be. */
  readonly briefStatus: "loading" | "ready" | "error";
  readonly tasks: readonly WebuiBunnyTaskRow[];
  readonly assets: readonly WebuiArtifact[];
  readonly now: number;
  readonly tab: BunnyDetailTab;
  readonly onTabChange: (tab: BunnyDetailTab) => void;
  readonly statusFilter: WebuiBunnyStatusFilter;
  readonly onStatusFilterChange: (filter: WebuiBunnyStatusFilter) => void;
  readonly assetFilter: WebuiBunnyAssetFilter;
  readonly onAssetFilterChange: (filter: WebuiBunnyAssetFilter) => void;
  readonly renaming: boolean;
  readonly onStartRename: () => void;
  readonly onCancelRename: () => void;
  readonly onRename: (name: string) => Promise<boolean>;
  readonly onBack: () => void;
  readonly onQuote?: (row: WebuiBunnyTaskRow) => void;
  readonly onCopySessionId?: (row: WebuiBunnyTaskRow) => void;
  readonly onOpenTask?: (row: WebuiBunnyTaskRow) => void;
  readonly onOpenArtifact?: (artifact: WebuiArtifact) => void;
}

const TABS: readonly {
  readonly value: BunnyDetailTab;
  readonly label: (tasks: number, assets: number) => string;
}[] = [
  { value: "tasks", label: (tasks) => `任务 ${tasks}` },
  { value: "assets", label: (_tasks, assets) => `资料 ${assets}` },
];

/** The detail page, as a pure render of its props. */
export function BunnySpaceDetailView(props: BunnySpaceDetailViewProps): ReactElement {
  const shownTasks = webuiBunnyFilterTasks(props.tasks, props.statusFilter);
  const assetGroups = webuiBunnyAssetGroups(props.assets, props.assetFilter);
  const goal = props.goal?.trim() ?? "";
  return (
    <div className="webui-bunny-panel-body webui-bunny-detail" data-testid="bunny-space-detail">
      <div className="webui-bunny-detail-top">
        <WebuiButton
          variant="quiet-secondary"
          size="inline"
          className="webui-bunny-back"
          data-testid="bunny-detail-back"
          onClick={props.onBack}
        >
          <IconChevronLeft aria-hidden="true" size={16} stroke={1.7} />
          <span>{WEBUI_BUNNY_SPACES_TITLE}</span>
        </WebuiButton>
      </div>
      <div className="webui-bunny-detail-title">
        {props.renaming ? (
          <BunnySpaceNameForm
            label={`${WEBUI_BUNNY_RENAME_SPACE_LABEL}：${props.name}`}
            initialValue={props.name}
            submitLabel="保存"
            onSubmit={props.onRename}
            onCancel={props.onCancelRename}
          />
        ) : (
          <>
            <h3 className="webui-bunny-detail-name">{props.name}</h3>
            <WebuiIconButton
              tone="bare"
              size="compact"
              className="webui-bunny-detail-rename"
              label={`${WEBUI_BUNNY_RENAME_SPACE_LABEL}：${props.name}`}
              data-testid="bunny-detail-rename"
              onClick={props.onStartRename}
            >
              <IconPencil aria-hidden="true" size={16} stroke={1.7} />
            </WebuiIconButton>
          </>
        )}
      </div>
      {props.briefStatus === "loading" ? (
        <FeedbackSkeleton rows={2} label="正在加载事项详情" testId="bunny-detail-loading" />
      ) : null}
      {props.briefStatus === "error" ? (
        <p className="webui-bunny-detail-error" role="status" data-testid="bunny-detail-error">
          读取事项详情失败。
        </p>
      ) : null}
      {goal ? (
        <section className="webui-bunny-detail-section">
          <h4>目标</h4>
          <p>{goal}</p>
        </section>
      ) : null}
      {props.progress ? (
        <section className="webui-bunny-detail-section">
          <h4>最新进展</h4>
          <p>{props.progress}</p>
        </section>
      ) : null}
      <div
        className="webui-bunny-tabs"
        role="tablist"
        aria-label="事项内容"
        data-testid="bunny-detail-tabs"
      >
        {TABS.map((tab) => {
          const selected = props.tab === tab.value;
          return (
            <WebuiButton
              key={tab.value}
              variant="plain"
              size="compact"
              role="tab"
              aria-selected={selected}
              className={
                selected
                  ? "webui-bunny-tab webui-bunny-tab--selected"
                  : "webui-bunny-tab"
              }
              data-testid={`bunny-detail-tab-${tab.value}`}
              onClick={() => props.onTabChange(tab.value)}
            >
              {tab.label(props.tasks.length, props.assets.length)}
            </WebuiButton>
          );
        })}
      </div>
      {props.tab === "tasks" ? (
        <div
          className="webui-bunny-tasks"
          role="tabpanel"
          aria-label="任务"
          data-testid="bunny-detail-tasks-panel"
        >
          <div
            className="webui-bunny-task-filter"
            title="事项本身没有状态，这里只筛选这个事项下的任务"
          >
            <span className="webui-bunny-task-filter-caption">
              {WEBUI_BUNNY_STATUS_FILTER_CAPTION}
            </span>
            <BunnyStatusFilterMenu value={props.statusFilter} onChange={props.onStatusFilterChange} />
          </div>
          {shownTasks.length > 0 ? (
            <ul className="webui-bunny-task-list" data-testid="bunny-detail-tasks">
              {shownTasks.map((row) => (
                <li key={row.sessionId}>
                  <BunnyTaskRowView
                    row={row}
                    now={props.now}
                    variant="detail"
                    {...(props.onOpenTask ? { onOpenTask: () => props.onOpenTask?.(row) } : {})}
                    {...(props.onQuote || props.onCopySessionId
                      ? {
                          menu: (
                            <BunnyTaskRowMenu
                              title={row.title || row.sessionId}
                              {...(props.onQuote ? { onQuote: () => props.onQuote?.(row) } : {})}
                              {...(props.onCopySessionId
                                ? { onCopySessionId: () => props.onCopySessionId?.(row) }
                                : {})}
                            />
                          ),
                        }
                      : {})}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="webui-bunny-quiet" data-testid="bunny-tasks-empty">
              {props.tasks.length === 0 ? "这个事项还没有任务" : "没有符合这个状态的任务"}
            </p>
          )}
        </div>
      ) : (
        <div className="webui-bunny-assets" data-testid="bunny-detail-assets">
          <div className="webui-bunny-asset-filters" role="group" aria-label="资料筛选">
            <WebuiButton
              variant="plain"
              size="compact"
              className={
                props.assetFilter === "all"
                  ? "webui-bunny-filter-chip webui-bunny-filter-chip--selected"
                  : "webui-bunny-filter-chip"
              }
              aria-pressed={props.assetFilter === "all"}
              data-testid="bunny-asset-filter-all"
              onClick={() => props.onAssetFilterChange("all")}
            >
              全部
            </WebuiButton>
            <WebuiButton
              variant="plain"
              size="compact"
              className={
                props.assetFilter === "document"
                  ? "webui-bunny-filter-chip webui-bunny-filter-chip--selected"
                  : "webui-bunny-filter-chip"
              }
              aria-pressed={props.assetFilter === "document"}
              data-testid="bunny-asset-filter-document"
              onClick={() => props.onAssetFilterChange("document")}
            >
              文档
            </WebuiButton>
          </div>
          {assetGroups.length > 0 ? (
            assetGroups.map((group) => (
              <section className="webui-bunny-asset-group" key={group.sessionId}>
                <h4 className="webui-bunny-asset-group-title">
                  <span>{group.title}</span>
                  <span className="webui-bunny-asset-group-count">{group.items.length}</span>
                </h4>
                <ul className="webui-bunny-asset-list">
                  {group.items.map((asset) => (
                    <li key={asset.id}>
                      <BunnyAssetRow
                        artifact={asset}
                        now={props.now}
                        {...(props.onOpenArtifact ? { onOpen: props.onOpenArtifact } : {})}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ))
          ) : (
            <p className="webui-bunny-quiet" data-testid="bunny-assets-empty">
              {props.assets.length === 0 ? "这个事项还没有资料" : "没有文档类资料"}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
