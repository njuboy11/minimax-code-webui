// The 我的事项 list: the workbench's default view.
//
// A row is a Space; expanding it shows the Space's own account of where it
// stands and what it holds — 资料 first, then the three task lists. Everything
// here is a pure render of what it is handed (the rows the projection built, the
// expansion, the pins and the progress lines), so each branch is assertable
// through `renderToStaticMarkup`.
import type { ReactElement } from "react";
import { IconChevronDown, IconPlus, IconSearch } from "@tabler/icons-react";

import { WebuiButton, WebuiIconButton } from "../../../ui/button.js";
import { WebuiSearchField } from "../../../ui/field.js";
import { FeedbackEmpty, FeedbackSkeleton } from "../../../ui/feedback.js";
import type { WebuiArtifact } from "../../../../shared/contracts/artifacts.js";
import {
  WEBUI_BUNNY_ACTIVITY_TITLE,
  WEBUI_BUNNY_EMPTY_TEXT,
  WEBUI_BUNNY_NEW_SPACE_LABEL,
  WEBUI_BUNNY_SEARCH_LABEL,
  WEBUI_BUNNY_SPACES_TITLE,
  webuiBunnyTimeLabel,
  type WebuiBunnyActivityItem,
  type WebuiBunnySpaceRow,
  type WebuiBunnyTaskRow,
} from "../projection/bunny-view.js";
import { BunnyAssetRow } from "./BunnyAssetRow.js";
import { BunnySpaceRowMenu } from "./BunnyMenus.js";
import { BunnySpaceNameForm } from "./BunnySpaceNameForm.js";
import { BunnyTaskRowView } from "./BunnyTaskRow.js";
import type { BunnyDetailTab } from "./BunnySpaceDetail.js";

/** The rows with the pinned ones first; each bucket keeps the rows' own order. */
export function webuiBunnyPinnedFirst<T extends { readonly id: string }>(
  rows: readonly T[],
  pinnedIds: readonly string[],
): readonly T[] {
  if (pinnedIds.length === 0) return rows;
  const pinned = new Set(pinnedIds);
  return [...rows.filter((row) => pinned.has(row.id)), ...rows.filter((row) => !pinned.has(row.id))];
}

/** One collapsible group of an expanded Space. */
export interface WebuiBunnySpaceGroup {
  readonly key: "assets" | "running" | "todo" | "finished";
  readonly title: string;
  readonly tasks: readonly WebuiBunnyTaskRow[];
  readonly assets: readonly WebuiArtifact[];
}

/** How many 资料 rows an expanded Space shows before 全部 takes over. */
export const WEBUI_BUNNY_GROUP_ASSET_LIMIT = 3;

/**
 * The groups an expanded Space shows, in the order the official workbench
 * draws them: what it delivered, what is moving, what is waiting, what ended.
 * A group with nothing in it is not drawn at all.
 */
export function webuiBunnySpaceGroups(row: WebuiBunnySpaceRow): readonly WebuiBunnySpaceGroup[] {
  // The projection always fills the four lists; a caller that hands a row it
  // built by hand (a fixture, an older host's row) gets an empty group rather
  // than a panel that cannot draw.
  const assets = row.assets ?? [];
  const runningTasks = row.runningTasks ?? [];
  const todoTasks = row.todoTasks ?? [];
  const finishedTasks = row.finishedTasks ?? [];
  const groups: WebuiBunnySpaceGroup[] = [];
  if (assets.length > 0) {
    groups.push({
      key: "assets",
      title: "资料",
      tasks: [],
      assets: assets.slice(0, WEBUI_BUNNY_GROUP_ASSET_LIMIT),
    });
  }
  if (runningTasks.length > 0) {
    groups.push({ key: "running", title: "进行中", tasks: runningTasks, assets: [] });
  }
  if (todoTasks.length > 0) {
    groups.push({ key: "todo", title: "待办", tasks: todoTasks, assets: [] });
  }
  if (finishedTasks.length > 0) {
    groups.push({
      key: "finished",
      title: `已结束 · ${finishedTasks.length}`,
      tasks: finishedTasks,
      assets: [],
    });
  }
  return groups;
}

/** The key a group's folded state is kept under. */
export function webuiBunnyGroupKey(spaceId: string, group: WebuiBunnySpaceGroup["key"]): string {
  return `${spaceId}:${group}`;
}

export interface BunnySpaceListViewProps {
  readonly query: string;
  readonly onQueryChange: (value: string) => void;
  readonly rows: readonly WebuiBunnySpaceRow[];
  readonly now: number;
  /** The first read has not answered yet and there is nothing to show. */
  readonly loading: boolean;
  readonly creating: boolean;
  readonly onStartCreate: () => void;
  readonly onCancelCreate: () => void;
  readonly onCreate: (name: string) => Promise<boolean>;
  readonly expandedIds: readonly string[];
  readonly onToggleExpand: (spaceId: string) => void;
  readonly collapsedGroups: readonly string[];
  readonly onToggleGroup: (key: string) => void;
  readonly pinnedIds: readonly string[];
  readonly onTogglePin: (spaceId: string) => void;
  /** Recent task activity, newest first; the feed above the list. */
  readonly activity?: readonly WebuiBunnyActivityItem[];
  /** How many activity entries exist in total, for the collapsed 动态 line. */
  readonly activityCount?: number;
  /** Whether the 动态 feed is expanded; collapsed by default. */
  readonly activityExpanded?: boolean;
  readonly onToggleActivity?: () => void;
  /** What each Space's own context document says, for the Spaces it was read for. */
  readonly progressBySpaceId: ReadonlyMap<string, string>;
  readonly selectedSpaceId?: string;
  readonly onSelectSpace: (spaceId: string) => void;
  readonly onOpenDetail: (spaceId: string, tab: BunnyDetailTab) => void;
  readonly onOpenTask?: (row: WebuiBunnyTaskRow) => void;
  readonly onOpenArtifact?: (artifact: WebuiArtifact) => void;
}

interface BunnySpaceRowViewProps {
  readonly row: WebuiBunnySpaceRow;
  readonly now: number;
  readonly expanded: boolean;
  readonly pinned: boolean;
  readonly selected: boolean;
  readonly progress: string;
  readonly collapsedGroups: readonly string[];
  readonly onToggleExpand: (spaceId: string) => void;
  readonly onToggleGroup: (key: string) => void;
  readonly onTogglePin: (spaceId: string) => void;
  readonly onOpenDetail: (spaceId: string, tab: BunnyDetailTab) => void;
  readonly onOpenTask?: (row: WebuiBunnyTaskRow) => void;
  readonly onOpenArtifact?: (artifact: WebuiArtifact) => void;
}

function BunnySpaceGroup({
  spaceId,
  group,
  now,
  collapsed,
  onToggle,
  onOpenDetail,
  onOpenTask,
  onOpenArtifact,
}: {
  readonly spaceId: string;
  readonly group: WebuiBunnySpaceGroup;
  readonly now: number;
  readonly collapsed: boolean;
  readonly onToggle: () => void;
  readonly onOpenDetail: (spaceId: string, tab: BunnyDetailTab) => void;
  readonly onOpenTask?: (row: WebuiBunnyTaskRow) => void;
  readonly onOpenArtifact?: (artifact: WebuiArtifact) => void;
}): ReactElement {
  return (
    <section className="webui-bunny-group" data-testid={`bunny-group-${group.key}`}>
      <div className="webui-bunny-group-head">
        <WebuiButton
          variant="plain"
          size="compact"
          className="webui-bunny-group-toggle"
          aria-expanded={!collapsed}
          data-testid={`bunny-group-toggle-${group.key}`}
          onClick={onToggle}
        >
          <span className="webui-bunny-group-title">{group.title}</span>
          <IconChevronDown
            aria-hidden="true"
            size={14}
            stroke={1.7}
            className={
              collapsed
                ? "webui-bunny-group-chevron"
                : "webui-bunny-group-chevron webui-bunny-group-chevron--open"
            }
          />
        </WebuiButton>
        {group.key === "assets" ? (
          <WebuiButton
            variant="quiet-secondary"
            size="inline"
            className="webui-bunny-group-all"
            data-testid="bunny-group-assets-all"
            onClick={() => onOpenDetail(spaceId, "assets")}
          >
            全部
          </WebuiButton>
        ) : null}
      </div>
      {collapsed ? null : group.key === "assets" ? (
        <ul className="webui-bunny-asset-list">
          {group.assets.map((asset) => (
            <li key={asset.id}>
              <BunnyAssetRow artifact={asset} now={now} {...(onOpenArtifact ? { onOpen: onOpenArtifact } : {})} />
            </li>
          ))}
        </ul>
      ) : (
        <ul className="webui-bunny-task-list">
          {group.tasks.map((task) => (
            <li key={task.sessionId}>
              <BunnyTaskRowView
                row={task}
                now={now}
                variant="list"
                {...(onOpenTask ? { onOpenTask: () => onOpenTask(task) } : {})}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function BunnySpaceRowView({
  row,
  now,
  expanded,
  pinned,
  selected,
  progress,
  collapsedGroups,
  onToggleExpand,
  onToggleGroup,
  onTogglePin,
  onOpenDetail,
  onOpenTask,
  onOpenArtifact,
}: BunnySpaceRowViewProps): ReactElement {
  const time = webuiBunnyTimeLabel(row.updatedAt, now);
  const groups = webuiBunnySpaceGroups(row);
  return (
    <li
      className={
        expanded
          ? "webui-bunny-space-row webui-bunny-space-row--expanded"
          : "webui-bunny-space-row"
      }
      data-testid="bunny-space-row-item"
      data-webui-bunny-pinned={pinned ? "true" : "false"}
    >
      <div className="webui-bunny-space-head">
        <WebuiButton
          variant="selectable-row"
          size="regular"
          className="webui-bunny-space-select"
          aria-expanded={expanded}
          aria-current={selected ? "page" : undefined}
          data-testid="bunny-space-row"
          onClick={() => onToggleExpand(row.id)}
        >
          <span className="webui-bunny-space-name">{row.name}</span>
          {row.taskCount > 0 ? (
            <span className="webui-bunny-space-count" title={`${row.taskCount} 个任务`}>
              · {row.taskCount}
            </span>
          ) : null}
          <IconChevronDown
            aria-hidden="true"
            size={14}
            stroke={1.7}
            className={
              expanded
                ? "webui-bunny-space-chevron webui-bunny-space-chevron--open"
                : "webui-bunny-space-chevron"
            }
          />
        </WebuiButton>
        {time ? <span className="webui-bunny-space-time">{time}</span> : null}
        <BunnySpaceRowMenu
          name={row.name}
          pinned={pinned}
          onTogglePin={() => onTogglePin(row.id)}
          onOpenDetail={() => onOpenDetail(row.id, "tasks")}
        />
      </div>
      {expanded ? (
        <div className="webui-bunny-space-body">
          {progress ? (
            <p className="webui-bunny-space-progress" data-testid="bunny-space-progress">
              {progress}
            </p>
          ) : null}
          {groups.length > 0 ? (
            groups.map((group) => (
              <BunnySpaceGroup
                key={group.key}
                spaceId={row.id}
                group={group}
                now={now}
                collapsed={collapsedGroups.includes(webuiBunnyGroupKey(row.id, group.key))}
                onToggle={() => onToggleGroup(webuiBunnyGroupKey(row.id, group.key))}
                onOpenDetail={onOpenDetail}
                {...(onOpenTask ? { onOpenTask } : {})}
                {...(onOpenArtifact ? { onOpenArtifact } : {})}
              />
            ))
          ) : (
            <p className="webui-bunny-quiet" data-testid="bunny-space-empty">
              这个事项还没有任务和资料
            </p>
          )}
        </div>
      ) : null}
    </li>
  );
}

/** The activity mark class for each lifecycle moment. */
function activityMarkClass(kind: WebuiBunnyActivityItem["kind"]): string {
  // The modifiers are written out literally: the build keeps a rule only when
  // the scanned sources contain its selector.
  if (kind === "dispatched") return "webui-bunny-activity-mark webui-bunny-activity-mark--dispatched";
  if (kind === "started") return "webui-bunny-activity-mark webui-bunny-activity-mark--started";
  if (kind === "ended") return "webui-bunny-activity-mark webui-bunny-activity-mark--ended";
  return "webui-bunny-activity-mark webui-bunny-activity-mark--closed";
}

/** The 动态 feed: recent task lifecycles, read from the tasks themselves. */
function BunnyActivityFeed({
  activity,
  count,
  expanded,
  onToggle,
  now,
  hidden,
}: {
  readonly activity: readonly WebuiBunnyActivityItem[];
  readonly count: number;
  readonly expanded: boolean;
  readonly onToggle: () => void;
  readonly now: number;
  readonly hidden: boolean;
}): ReactElement {
  return (
    <section className="webui-bunny-activity" data-testid="bunny-activity">
      <div className="webui-bunny-activity-head">
        <WebuiButton
          variant="plain"
          size="compact"
          className="webui-bunny-activity-toggle"
          aria-expanded={expanded}
          data-testid="bunny-activity-toggle"
          onClick={onToggle}
        >
          <span className="webui-bunny-activity-title">{WEBUI_BUNNY_ACTIVITY_TITLE}</span>
          <span
            className="webui-bunny-activity-count"
            data-testid="bunny-activity-count"
            title={`共 ${count} 条动态`}
          >
            · {count}
          </span>
          <IconChevronDown
            aria-hidden="true"
            size={14}
            stroke={1.7}
            className={
              expanded
                ? "webui-bunny-activity-chevron webui-bunny-activity-chevron--open"
                : "webui-bunny-activity-chevron"
            }
          />
        </WebuiButton>
      </div>
      {!expanded ? null : hidden ? null : activity.length > 0 ? (
        <ul className="webui-bunny-activity-list" data-testid="bunny-activity-list">
          {activity.map((item) => {
            const time = webuiBunnyTimeLabel(item.at, now);
            return (
              <li
                key={item.id}
                className="webui-bunny-activity-item"
                data-testid="bunny-activity-item"
                data-kind={item.kind}
              >
                <span className={activityMarkClass(item.kind)} aria-hidden="true" />
                <div className="webui-bunny-activity-body">
                  <p className="webui-bunny-activity-text">{item.text}</p>
                  <p className="webui-bunny-activity-meta">
                    {item.spaceName ? (
                      <span className="webui-bunny-activity-space">{item.spaceName}</span>
                    ) : null}
                    {time ? <span>{time}</span> : null}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="webui-bunny-quiet" data-testid="bunny-no-activity">
          {WEBUI_BUNNY_EMPTY_TEXT}
        </p>
      )}
    </section>
  );
}

/** The list, as a pure render of its props. */
export function BunnySpaceListView(props: BunnySpaceListViewProps): ReactElement {
  const ordered = webuiBunnyPinnedFirst(props.rows, props.pinnedIds);
  // While the very first read is out there is nothing to say yet, so the quiet
  // line waits for it rather than claiming there is no activity.
  const firstReadOut = props.loading && ordered.length === 0;
  return (
    <div className="webui-bunny-panel-body">
      <div className="webui-bunny-section-head">
        <h3>{WEBUI_BUNNY_SPACES_TITLE}</h3>
        <WebuiIconButton
          tone="bare"
          size="compact"
          label={WEBUI_BUNNY_NEW_SPACE_LABEL}
          data-testid="bunny-space-create"
          onClick={props.onStartCreate}
        >
          <IconPlus aria-hidden="true" size={18} stroke={1.7} />
        </WebuiIconButton>
      </div>
      <WebuiSearchField
        icon={<IconSearch aria-hidden="true" size={16} stroke={1.7} />}
        label={WEBUI_BUNNY_SEARCH_LABEL}
        placeholder={WEBUI_BUNNY_SEARCH_LABEL}
        value={props.query}
        onChange={(event) => props.onQueryChange(event.target.value)}
      />
      {props.creating ? (
        <BunnySpaceNameForm
          label={WEBUI_BUNNY_NEW_SPACE_LABEL}
          initialValue=""
          submitLabel="创建"
          onSubmit={props.onCreate}
          onCancel={props.onCancelCreate}
        />
      ) : null}
      <BunnyActivityFeed
        activity={props.activity ?? []}
        count={props.activityCount ?? props.activity?.length ?? 0}
        expanded={props.activityExpanded ?? false}
        onToggle={props.onToggleActivity ?? (() => undefined)}
        now={props.now}
        hidden={firstReadOut}
      />
      {ordered.length > 0 ? (
        <ul className="webui-bunny-space-list">
          {ordered.map((row) => (
            <BunnySpaceRowView
              key={row.id}
              row={row}
              now={props.now}
              expanded={props.expandedIds.includes(row.id)}
              pinned={props.pinnedIds.includes(row.id)}
              selected={props.selectedSpaceId === row.id}
              progress={props.progressBySpaceId.get(row.id) ?? ""}
              collapsedGroups={props.collapsedGroups}
              onToggleExpand={(spaceId) => {
                props.onToggleExpand(spaceId);
                props.onSelectSpace(spaceId);
              }}
              onToggleGroup={props.onToggleGroup}
              onTogglePin={props.onTogglePin}
              onOpenDetail={props.onOpenDetail}
              {...(props.onOpenTask ? { onOpenTask: props.onOpenTask } : {})}
              {...(props.onOpenArtifact ? { onOpenArtifact: props.onOpenArtifact } : {})}
            />
          ))}
        </ul>
      ) : props.loading ? (
        <FeedbackSkeleton rows={3} label="正在加载事项" testId="bunny-spaces-loading" />
      ) : (
        <FeedbackEmpty
          title="还没有事项"
          description="用右上角的 + 新建一个，Bunny 派发的任务会归到它下面。"
          testId="bunny-spaces-empty"
        />
      )}
    </div>
  );
}
