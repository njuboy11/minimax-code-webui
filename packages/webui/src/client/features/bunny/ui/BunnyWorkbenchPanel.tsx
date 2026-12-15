// The Bunny 工作台: the panel beside a Bunny conversation.
//
// The panel has two views — the 我的事项 list and one Space's own page — and
// the view is a pure render of what it is handed (the rows, the expansion, the
// pins, the filters and the brief), so every branch is assertable through
// `renderToStaticMarkup`; this package has no jsdom. `BunnyWorkbenchPanel` is
// the thin part: it reads the owner, the workspace business's 资料 catalog and
// the browser's own pins, and holds what the reader opened.
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import {
  IconLayoutSidebarRightCollapse,
  IconLayoutSidebarRightExpand,
  IconSettings,
} from "@tabler/icons-react";

import { WebuiIconButton } from "../../../ui/button.js";
import { useWebuiToast, useWebuiToastError } from "../../../ui/toast.js";
import { useWebuiBrowserCapabilities } from "../../../bindings/browser-capabilities.js";
import { useWebuiPortSlice } from "../../../bindings/port-slices-context.js";
import type { WebuiArtifact, WebuiArtifactPage } from "../../../../shared/contracts/artifacts.js";
import { useWebuiBunnySnapshot } from "../bindings/use-bunny-snapshot.js";
import type { WebuiBunnyMutation, WebuiBunnyOwner } from "../application/bunny-owner.js";
import {
  WEBUI_BUNNY_WORKBENCH_TITLE,
  webuiBunnyActivity,
  webuiBunnyActivityCount,
  webuiBunnyLatestProgress,
  webuiBunnySpaceRows,
  type WebuiBunnyActivityItem,
  type WebuiBunnySpaceRow,
  type WebuiBunnyTaskRow,
} from "../projection/bunny-view.js";
import {
  activeWebuiBunnyPanelTask,
  closeWebuiBunnyPanelTaskTab,
  createWebuiBunnyPanelTabsState,
  openWebuiBunnyPanelTaskTab,
  selectWebuiBunnyPanelTab,
  webuiBunnyPanelTabEntries,
  webuiBunnyPanelTaskTabId,
  WEBUI_BUNNY_PANEL_WORKBENCH_TAB_ID,
  type WebuiBunnyPanelTabEntry,
  type WebuiBunnyPanelTabsState,
} from "../projection/bunny-panel-tabs.js";
import { BunnyAvatar } from "./BunnyAvatar.js";
import { BunnyPanelTabsView } from "./BunnyPanelTabs.js";
import { BunnyTaskConversation } from "./BunnyTaskConversation.js";
import { BunnySpaceDetailView, type BunnySpaceDetailViewProps } from "./BunnySpaceDetail.js";
import type { BunnyDetailTab, WebuiBunnyAssetFilter } from "./BunnySpaceDetail.js";
import { BunnySpaceListView } from "./BunnySpaceList.js";
import type { WebuiBunnyStatusFilter } from "./BunnyMenus.js";
import { webuiBunnyTaskQuote } from "./BunnyTaskRow.js";

const noop = (): void => undefined;
const noopDetail = (_spaceId: string, _tab: BunnyDetailTab): void => undefined;
const noopPanelTab = (_tabId: string): void => undefined;
const noopPanelTabClose = (_sessionId: string): void => undefined;
const WORKBENCH_TAB_FALLBACK: readonly WebuiBunnyPanelTabEntry[] = [
  {
    id: WEBUI_BUNNY_PANEL_WORKBENCH_TAB_ID,
    kind: "workbench",
    title: WEBUI_BUNNY_WORKBENCH_TITLE,
    closable: false,
  },
];
const NO_PROGRESS: ReadonlyMap<string, string> = new Map();
const NO_ACTIVITY: readonly WebuiBunnyActivityItem[] = [];

/** How often the 资料 are re-read while the panel is open. */
const WEBUI_BUNNY_ASSETS_REFRESH_MS = 30_000;
/** How often the task list (and with it the 动态 feed) is re-read while the panel is open. */
const WEBUI_BUNNY_WORKBENCH_REFRESH_MS = 15_000;
/** A page of the catalog, and how many pages one read follows. */
const WEBUI_BUNNY_ASSETS_PAGE_LIMIT = 200;
const WEBUI_BUNNY_ASSETS_MAX_PAGES = 5;

type WebuiBunnyArtifactReader = (request?: {
  readonly limit?: number;
  readonly cursor?: string;
  readonly sessionId?: string;
  readonly spaceId?: string;
}) => Promise<WebuiArtifactPage>;

/** What the catalog answered, followed to a bounded number of pages. */
async function readWebuiBunnyAssets(
  read: WebuiBunnyArtifactReader,
): Promise<readonly WebuiArtifact[]> {
  const collected: WebuiArtifact[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < WEBUI_BUNNY_ASSETS_MAX_PAGES; page += 1) {
    const answer = await read({
      limit: WEBUI_BUNNY_ASSETS_PAGE_LIMIT,
      ...(cursor === undefined ? {} : { cursor }),
    });
    collected.push(...answer.artifacts);
    if (!answer.hasMore || !answer.nextCursor) break;
    cursor = answer.nextCursor;
  }
  return collected;
}

/** Whether a re-read answered with the same deliveries, so the rows can stay. */
function sameWebuiBunnyAssets(
  left: readonly WebuiArtifact[],
  right: readonly WebuiArtifact[],
): boolean {
  return (
    left.length === right.length &&
    left.every((asset, index) => {
      const other = right[index];
      return other !== undefined && asset.id === other.id && asset.deliveredAtMs === other.deliveredAtMs;
    })
  );
}

export interface BunnyWorkbenchViewProps {
  /** Whether the body is expanded. A collapsed panel keeps its header strip. */
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly onOpenSettings: () => void;
  readonly query: string;
  readonly onQueryChange: (value: string) => void;
  readonly rows: readonly WebuiBunnySpaceRow[];
  readonly selectedSpaceId?: string;
  readonly onSelectSpace: (spaceId: string) => void;
  /** The first read has not answered yet and there is nothing to show. */
  readonly loading: boolean;
  readonly creating: boolean;
  readonly onStartCreate: () => void;
  readonly onCancelCreate: () => void;
  readonly onCreate: (name: string) => Promise<boolean>;
  /** The moment the rows' times are read against; the render's own clock by default. */
  readonly now?: number;
  readonly expandedIds?: readonly string[];
  readonly onToggleExpand?: (spaceId: string) => void;
  readonly collapsedGroups?: readonly string[];
  readonly onToggleGroup?: (key: string) => void;
  readonly pinnedIds?: readonly string[];
  readonly onTogglePin?: (spaceId: string) => void;
  /** Recent task activity, newest first. */
  readonly activity?: readonly WebuiBunnyActivityItem[];
  /** How many activity entries exist in total, for the collapsed 动态 line. */
  readonly activityCount?: number;
  /** Whether the 动态 feed is expanded; collapsed by default. */
  readonly activityExpanded?: boolean;
  readonly onToggleActivity?: () => void;
  readonly progressBySpaceId?: ReadonlyMap<string, string>;
  readonly onOpenDetail?: (spaceId: string, tab: BunnyDetailTab) => void;
  /** Primary task action: open the task's conversation in a panel tab. */
  readonly onOpenTask?: (row: WebuiBunnyTaskRow) => void;
  readonly onOpenArtifact?: (artifact: WebuiArtifact) => void;
  /** The Space whose own page is showing, when one is. */
  readonly detail?: BunnySpaceDetailViewProps;
  /** The panel's tab strip: the 工作台 tab plus task conversation tabs. */
  readonly panelTabs?: readonly WebuiBunnyPanelTabEntry[];
  readonly activePanelTabId?: string;
  readonly onSelectPanelTab?: (tabId: string) => void;
  readonly onClosePanelTab?: (sessionId: string) => void;
  /** The active task tab's conversation, when a task tab is showing. */
  readonly taskConversation?: ReactNode;
  /** The panel's dragged width in pixels; the stylesheet width applies until then. */
  readonly panelWidth?: number;
  readonly onResizeStart?: (event: ReactPointerEvent<HTMLDivElement>) => void;
}

/** The panel, as a pure render of its props. */
export function BunnyWorkbenchView(props: BunnyWorkbenchViewProps): ReactElement {
  const { open } = props;
  const now = props.now ?? Date.now();
  const panelTabs = props.panelTabs ?? WORKBENCH_TAB_FALLBACK;
  const activePanelTabId = props.activePanelTabId ?? WEBUI_BUNNY_PANEL_WORKBENCH_TAB_ID;
  return (
    <aside
      className="webui-bunny-panel"
      data-webui-bunny-panel="true"
      data-webui-bunny-open={open ? "true" : "false"}
      aria-label={WEBUI_BUNNY_WORKBENCH_TITLE}
      style={props.panelWidth === undefined ? undefined : { width: `${props.panelWidth}px` }}
    >
      <header className="webui-bunny-panel-header">
        {open ? (
          <BunnyPanelTabsView
            tabs={panelTabs}
            activeTabId={activePanelTabId}
            onSelect={props.onSelectPanelTab ?? noopPanelTab}
            onClose={props.onClosePanelTab ?? noopPanelTabClose}
          />
        ) : (
          <BunnyAvatar />
        )}
        <div className="webui-bunny-panel-actions">
          <WebuiIconButton
            tone="bare"
            size="compact"
            label="Bunny 设置"
            data-testid="bunny-settings-trigger"
            onClick={props.onOpenSettings}
          >
            <IconSettings aria-hidden="true" size={18} stroke={1.7} />
          </WebuiIconButton>
          <WebuiIconButton
            tone="bare"
            size="compact"
            label={open ? "收起工作台" : "展开工作台"}
            aria-expanded={open}
            data-testid="bunny-panel-toggle"
            onClick={props.onToggle}
          >
            {open ? (
              <IconLayoutSidebarRightCollapse aria-hidden="true" size={18} stroke={1.7} />
            ) : (
              <IconLayoutSidebarRightExpand aria-hidden="true" size={18} stroke={1.7} />
            )}
          </WebuiIconButton>
        </div>
      </header>
      {open && props.onResizeStart ? (
        <div
          className="webui-bunny-panel-resize"
          role="separator"
          aria-orientation="vertical"
          aria-label="调整工作台宽度"
          data-testid="bunny-panel-resize"
          onPointerDown={props.onResizeStart}
        />
      ) : null}
      {open ? (
        activePanelTabId !== WEBUI_BUNNY_PANEL_WORKBENCH_TAB_ID &&
        props.taskConversation !== undefined ? (
          props.taskConversation
        ) : props.detail ? (
          <BunnySpaceDetailView {...props.detail} />
        ) : (
          <BunnySpaceListView
            query={props.query}
            onQueryChange={props.onQueryChange}
            rows={props.rows}
            now={now}
            loading={props.loading}
            creating={props.creating}
            onStartCreate={props.onStartCreate}
            onCancelCreate={props.onCancelCreate}
            onCreate={props.onCreate}
            expandedIds={props.expandedIds ?? []}
            onToggleExpand={props.onToggleExpand ?? noop}
            collapsedGroups={props.collapsedGroups ?? []}
            onToggleGroup={props.onToggleGroup ?? noop}
            pinnedIds={props.pinnedIds ?? []}
            onTogglePin={props.onTogglePin ?? noop}
            activity={props.activity ?? NO_ACTIVITY}
            activityCount={props.activityCount ?? props.activity?.length ?? 0}
            activityExpanded={props.activityExpanded ?? false}
            onToggleActivity={props.onToggleActivity ?? noop}
            progressBySpaceId={props.progressBySpaceId ?? NO_PROGRESS}
            {...(props.selectedSpaceId === undefined ? {} : { selectedSpaceId: props.selectedSpaceId })}
            onSelectSpace={props.onSelectSpace}
            onOpenDetail={props.onOpenDetail ?? noopDetail}
            {...(props.onOpenTask ? { onOpenTask: props.onOpenTask } : {})}
            {...(props.onOpenArtifact ? { onOpenArtifact: props.onOpenArtifact } : {})}
          />
        )
      ) : null}
    </aside>
  );
}

export interface BunnyWorkbenchPanelProps {
  readonly owner: WebuiBunnyOwner;
  readonly onOpenSettings: () => void;
  /** Hands a quoted task to the composer, which appends it to the draft. */
  readonly onQuote?: (text: string) => void;
  /** Opens a delivered file where the host opens files. */
  readonly onOpenArtifact?: (artifact: WebuiArtifact) => void;
}

interface WebuiBunnyBrief {
  readonly goal: string;
  readonly progress: string;
}

/** The panel, subscribed to the owner that holds Bunny's state. */
export function BunnyWorkbenchPanel({
  owner,
  onOpenSettings,
  onQuote,
  onOpenArtifact,
}: BunnyWorkbenchPanelProps): ReactElement | null {
  const snapshot = useWebuiBunnySnapshot(owner);
  const { show } = useWebuiToast();
  // A read that did not come back is said once, through the toast; the rows the
  // panel still has stay on screen.
  useWebuiToastError(snapshot.error, { testId: "bunny-workbench-read-error" });
  // 资料 belong to the workspace business's catalog, so they are read through
  // its slice: the Bunny owner holds Spaces and tasks, not deliveries.
  const listArtifacts = useWebuiPortSlice("workspace")?.listArtifacts;
  const dom = useWebuiBrowserCapabilities().dom;

  const [panelTabs, setPanelTabs] = useState<WebuiBunnyPanelTabsState>(() =>
    createWebuiBunnyPanelTabsState(),
  );
  const [taskDrafts, setTaskDrafts] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [panelWidth, setPanelWidth] = useState<number>();
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  // The 动态 feed starts folded every time the panel opens; it is not sticky.
  const [activityExpanded, setActivityExpanded] = useState(false);
  const [renamingId, setRenamingId] = useState<string>();
  const [expandedIds, setExpandedIds] = useState<readonly string[]>([]);
  const [collapsedGroups, setCollapsedGroups] = useState<readonly string[]>([]);
  const [detailView, setDetailView] = useState<{
    readonly spaceId: string;
    readonly tab: BunnyDetailTab;
  }>();
  const [statusFilter, setStatusFilter] = useState<WebuiBunnyStatusFilter>("all");
  const [assetFilter, setAssetFilter] = useState<WebuiBunnyAssetFilter>("all");
  const [assets, setAssets] = useState<readonly WebuiArtifact[]>([]);
  const [assetsError, setAssetsError] = useState<string>();
  const [briefs, setBriefs] = useState<ReadonlyMap<string, WebuiBunnyBrief>>(new Map());
  useWebuiToastError(assetsError, { testId: "bunny-assets-read-error" });

  // The host's own view state is read once per mount, and before the list: an
  // open panel adopts the first Space it has, and adopting before the restore
  // would record a state the reader never chose.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    void (async () => {
      await owner.loadPinnedSpaces();
      await owner.restoreViewState();
      await owner.loadWorkbench();
    })();
  }, [owner]);
  // Re-opening the panel re-reads the list: Bunny dispatches work while the
  // panel is closed, and a stale list is the first thing the reader would see.
  const wasOpen = useRef(snapshot.panelOpen);
  useEffect(() => {
    if (snapshot.panelOpen && !wasOpen.current) {
      void owner.loadWorkbench();
      void owner.loadPinnedSpaces();
    }
    wasOpen.current = snapshot.panelOpen;
  }, [owner, snapshot.panelOpen]);

  // Closing the panel forgets the fold: the next open starts collapsed again.
  useEffect(() => {
    if (!snapshot.panelOpen) setActivityExpanded(false);
  }, [snapshot.panelOpen]);

  // The activity feed is read from the tasks' own lifecycle; while the panel
  // stays open, re-read quietly so a dispatch or closure shows up without a
  // manual collapse-and-reopen.
  useEffect(() => {
    if (!snapshot.panelOpen) return;
    const timer = setInterval(() => {
      void owner.loadWorkbench();
    }, WEBUI_BUNNY_WORKBENCH_REFRESH_MS);
    return () => clearInterval(timer);
  }, [owner, snapshot.panelOpen]);

  // What the Spaces delivered, re-read when the panel opens, when the list has
  // just been re-read, and every so often while it stays open.
  useEffect(() => {
    if (!listArtifacts || !snapshot.panelOpen) return;
    let cancelled = false;
    const load = (): void => {
      void readWebuiBunnyAssets(listArtifacts).then(
        (next) => {
          if (cancelled) return;
          setAssetsError(undefined);
          // A re-read that says the same thing must not re-render the rows: the
          // scroll position and the folds belong to the reader.
          setAssets((current) => (sameWebuiBunnyAssets(current, next) ? current : next));
        },
        (error: unknown) => {
          if (cancelled) return;
          setAssetsError(
            error instanceof Error && error.message ? error.message : "读取资料失败。",
          );
        },
      );
    };
    load();
    const timer = setInterval(load, WEBUI_BUNNY_ASSETS_REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [listArtifacts, snapshot.panelOpen, snapshot.loadedAtMs]);

  // The owner answers one Space's brief at a time; each answer is kept, so two
  // expanded Spaces can both show their own progress line.
  useEffect(() => {
    const answered = snapshot.spaceDetail;
    if (!answered) return;
    const goal = answered.detail.context.goal ?? "";
    const progress = webuiBunnyLatestProgress(answered.detail.context.summary);
    setBriefs((current) => {
      const existing = current.get(answered.spaceId);
      if (existing && existing.goal === goal && existing.progress === progress) return current;
      const next = new Map(current);
      next.set(answered.spaceId, { goal, progress });
      return next;
    });
  }, [snapshot.spaceDetail]);

  if (snapshot.availability !== "available") return null;

  const announce = (outcome: WebuiBunnyMutation): boolean => {
    if (outcome.ok) return true;
    // "Nothing to choose from yet" is not a failure, and is said as quietly as
    // a confirmation would be.
    show({ tone: outcome.kind === "unavailable" ? "info" : "error", message: outcome.message });
    return false;
  };

  const toggleExpand = (spaceId: string): void => {
    const opening = !expandedIds.includes(spaceId);
    setExpandedIds((current) =>
      current.includes(spaceId)
        ? current.filter((id) => id !== spaceId)
        : [...current, spaceId],
    );
    if (!opening) return;
    owner.selectSpace(spaceId);
    void owner.loadSpaceDetail(spaceId);
  };

  const openDetail = (spaceId: string, tab: BunnyDetailTab): void => {
    setDetailView({ spaceId, tab });
    owner.selectSpace(spaceId);
    void owner.loadSpaceDetail(spaceId);
  };

  const toggleGroup = (key: string): void => {
    setCollapsedGroups((current) =>
      current.includes(key) ? current.filter((entry) => entry !== key) : [...current, key],
    );
  };

  const togglePin = (spaceId: string): void => {
    void owner.togglePinnedSpace(spaceId).then(announce);
  };

  // Opening a task row only switches the panel's own tab: the main
  // conversation's session, route, scroll position and draft are untouched.
  const openTask = (row: WebuiBunnyTaskRow): void => {
    setPanelTabs((current) =>
      openWebuiBunnyPanelTaskTab(current, {
        sessionId: row.sessionId,
        title: row.title,
      }),
    );
  };

  const updateTaskDraft = (sessionId: string, value: string): void => {
    setTaskDrafts((current) => {
      if ((current.get(sessionId) ?? "") === value) return current;
      const next = new Map(current);
      if (value) next.set(sessionId, value);
      else next.delete(sessionId);
      return next;
    });
  };

  const consumeTaskDraft = (sessionId: string): void => {
    setTaskDrafts((current) => {
      if (!current.has(sessionId)) return current;
      const next = new Map(current);
      next.delete(sessionId);
      return next;
    });
  };

  const startResize = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (typeof window === "undefined") return;
    event.preventDefault();
    const panel = event.currentTarget.parentElement;
    const startWidth = panel?.getBoundingClientRect().width ?? 420;
    const startX = event.clientX;
    const onMove = (moveEvent: PointerEvent): void => {
      const upper = Math.max(400, Math.min(960, window.innerWidth - 420));
      const next = Math.min(Math.max(startWidth + (startX - moveEvent.clientX), 360), upper);
      setPanelWidth(next);
    };
    const onUp = (): void => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const quote = (row: WebuiBunnyTaskRow): void => {
    if (!onQuote) return;
    onQuote(webuiBunnyTaskQuote(row));
    show({ tone: "success", message: "已引用到对话框" });
  };

  const copySessionId = (row: WebuiBunnyTaskRow): void => {
    const text = row.sessionId;
    const copy = async (): Promise<boolean> => {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(text);
          return true;
        } catch {
          // The async clipboard can be refused on a plain-http origin; fall
          // back to the DOM copy every other copy action uses.
        }
      }
      try {
        dom.copyTextFallback(text);
        return true;
      } catch {
        return false;
      }
    };
    void copy().then((copied) => {
      show(
        copied
          ? { tone: "success", message: "已复制会话 ID" }
          : { tone: "error", message: "复制会话 ID 失败。" },
      );
    });
  };

  const now = Date.now();
  const allRows = webuiBunnySpaceRows(snapshot.spaces, snapshot.assignments, assets, "");
  const rows = query.trim()
    ? webuiBunnySpaceRows(snapshot.spaces, snapshot.assignments, assets, query)
    : allRows;
  const progressBySpaceId = new Map(
    [...briefs].map(([spaceId, brief]) => [spaceId, brief.progress] as const),
  );
  const activity = webuiBunnyActivity(snapshot.spaces, snapshot.assignments);
  const activityCount = webuiBunnyActivityCount(snapshot.assignments);
  const detailRow = detailView
    ? allRows.find((row) => row.id === detailView.spaceId)
    : undefined;
  const detailBrief = detailRow ? briefs.get(detailRow.id) : undefined;
  const detail: BunnySpaceDetailViewProps | undefined =
    detailView && detailRow
      ? {
          spaceId: detailRow.id,
          name: detailRow.name,
          ...(detailBrief?.goal
            ? { goal: detailBrief.goal }
            : detailRow.goal === undefined
              ? {}
              : { goal: detailRow.goal }),
          progress: detailBrief?.progress ?? "",
          briefStatus:
            snapshot.detailStatus === "error"
              ? "error"
              : !detailBrief && snapshot.detailStatus === "loading"
                ? "loading"
                : "ready",
          tasks: [
            ...detailRow.runningTasks,
            ...detailRow.todoTasks,
            ...detailRow.finishedTasks,
          ],
          assets: detailRow.assets,
          now,
          tab: detailView.tab,
          onTabChange: (tab) =>
            setDetailView((current) => (current ? { ...current, tab } : current)),
          statusFilter,
          onStatusFilterChange: setStatusFilter,
          assetFilter,
          onAssetFilterChange: setAssetFilter,
          renaming: renamingId === detailRow.id,
          onStartRename: () => setRenamingId(detailRow.id),
          onCancelRename: () => setRenamingId(undefined),
          onRename: async (name) => announce(await owner.updateSpace(detailRow.id, { name })),
          onBack: () => {
            setDetailView(undefined);
            setRenamingId(undefined);
          },
          ...(onQuote ? { onQuote: quote } : {}),
          onCopySessionId: copySessionId,
          onOpenTask: openTask,
          ...(onOpenArtifact ? { onOpenArtifact } : {}),
        }
      : undefined;

  const activeTask = activeWebuiBunnyPanelTask(panelTabs);
  const taskConversation =
    activeTask === undefined ? undefined : (
      <BunnyTaskConversation
        key={activeTask.sessionId}
        sessionId={activeTask.sessionId}
        title={activeTask.title}
        draft={taskDrafts.get(activeTask.sessionId) ?? ""}
        onDraftChange={(value) => updateTaskDraft(activeTask.sessionId, value)}
        onConsumeDraft={() => consumeTaskDraft(activeTask.sessionId)}
      />
    );

  return (
    <BunnyWorkbenchView
      open={snapshot.panelOpen}
      onToggle={() => owner.setPanelOpen(!snapshot.panelOpen)}
      onOpenSettings={onOpenSettings}
      query={query}
      onQueryChange={setQuery}
      rows={rows}
      {...(snapshot.spaceId === undefined ? {} : { selectedSpaceId: snapshot.spaceId })}
      onSelectSpace={(spaceId) => owner.selectSpace(spaceId)}
      loading={snapshot.status === "loading" || snapshot.status === "idle"}
      creating={creating}
      onStartCreate={() => setCreating(true)}
      onCancelCreate={() => setCreating(false)}
      onCreate={async (name) => announce(await owner.createSpace(name))}
      now={now}
      expandedIds={expandedIds}
      onToggleExpand={toggleExpand}
      collapsedGroups={collapsedGroups}
      onToggleGroup={toggleGroup}
      pinnedIds={snapshot.pinnedSpaceIds}
      onTogglePin={togglePin}
      activity={activity}
      activityCount={activityCount}
      activityExpanded={activityExpanded}
      onToggleActivity={() => setActivityExpanded((current) => !current)}
      progressBySpaceId={progressBySpaceId}
      onOpenDetail={openDetail}
      onOpenTask={openTask}
      {...(onOpenArtifact ? { onOpenArtifact } : {})}
      {...(detail === undefined ? {} : { detail })}
      panelTabs={webuiBunnyPanelTabEntries(panelTabs)}
      activePanelTabId={panelTabs.activeTabId}
      onSelectPanelTab={(tabId) => {
        // The workbench tab's content is 我的事项; switching back lands on the
        // list rather than leaving a previous detail page under another tab.
        if (tabId === WEBUI_BUNNY_PANEL_WORKBENCH_TAB_ID) {
          setDetailView(undefined);
          setRenamingId(undefined);
        }
        setPanelTabs((current) => selectWebuiBunnyPanelTab(current, tabId));
      }}
      onClosePanelTab={(sessionId) => {
        if (panelTabs.activeTabId === webuiBunnyPanelTaskTabId(sessionId)) {
          setDetailView(undefined);
          setRenamingId(undefined);
        }
        setPanelTabs((current) => closeWebuiBunnyPanelTaskTab(current, sessionId));
      }}
      {...(taskConversation === undefined ? {} : { taskConversation })}
      {...(panelWidth === undefined ? {} : { panelWidth })}
      onResizeStart={startResize}
    />
  );
}
