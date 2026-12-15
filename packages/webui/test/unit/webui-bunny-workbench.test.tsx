// The Bunny 工作台's own views: the list, one Space's page, and the local
// projections they read.
//
// Everything here is asserted through `renderToStaticMarkup` — this package has
// no jsdom — so the branches that matter are pinned as markup: the quiet
// 暂无动态 line, a row with its `· N`, an expanded Space's groups, the two tabs
// with their real counts, both empty states, and the status filter.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  webuiBunnyActivity,
  webuiBunnyActivityCount,
  webuiBunnySpaceRows,
  type WebuiBunnySpaceRow,
} from "../../src/client/features/bunny/projection/bunny-view.js";
import {
  BunnyWorkbenchView,
  type BunnyWorkbenchViewProps,
} from "../../src/client/features/bunny/ui/BunnyWorkbenchPanel.js";
import {
  BunnySpaceDetailView,
  webuiBunnyAssetGroups,
  webuiBunnyFilterTasks,
  type BunnySpaceDetailViewProps,
} from "../../src/client/features/bunny/ui/BunnySpaceDetail.js";
import {
  webuiBunnyGroupKey,
  webuiBunnyPinnedFirst,
  webuiBunnySpaceGroups,
  WEBUI_BUNNY_GROUP_ASSET_LIMIT,
} from "../../src/client/features/bunny/ui/BunnySpaceList.js";
import {
  BunnyTaskRowView,
  webuiBunnyTaskMetaLabel,
  webuiBunnyTaskQuote,
} from "../../src/client/features/bunny/ui/BunnyTaskRow.js";
import {
  activeWebuiBunnyPanelTask,
  closeWebuiBunnyPanelTaskTab,
  createWebuiBunnyPanelTabsState,
  openWebuiBunnyPanelTaskTab,
  selectWebuiBunnyPanelTab,
  webuiBunnyPanelTabEntries,
} from "../../src/client/features/bunny/projection/bunny-panel-tabs.js";
import { BunnyPanelTabsView } from "../../src/client/features/bunny/ui/BunnyPanelTabs.js";
import { BunnyTaskComposerView } from "../../src/client/features/bunny/ui/BunnyTaskComposer.js";
import {
  BunnyTaskConversationHeader,
  BunnyTaskMessagesView,
} from "../../src/client/features/bunny/ui/BunnyTaskConversation.js";
import { projectWebuiTranscriptView } from "../../src/client/features/transcript/projection/transcript-view-model.public.js";
import type { WebuiClientMessage } from "../../src/client/features/transcript/contracts/message-view.js";
import type { WebuiBunnyAssignment } from "../../src/shared/contracts/bunny.js";
import type { WebuiArtifact } from "../../src/shared/contracts/artifacts.js";

const now = new Date(2026, 11, 15, 10, 0, 0).getTime();
const hour = 3_600_000;

const assets: readonly WebuiArtifact[] = [
  {
    id: "f1",
    name: "发布说明",
    path: "/work/notes.md",
    extension: "md",
    category: "document",
    sessionId: "a4",
    sessionTitle: "查资料",
    workspaceDir: "/work",
    deliveredAtMs: now - 3 * hour,
    spaceId: "s1",
  },
  {
    id: "f2",
    name: "官方文档",
    path: "https://example.com/doc",
    extension: "",
    category: "link",
    sessionId: "a4",
    sessionTitle: "查资料",
    workspaceDir: "/work",
    deliveredAtMs: now - 2 * hour,
    spaceId: "s1",
  },
];

const assignments: readonly WebuiBunnyAssignment[] = [
  { sessionId: "a1", title: "写发布说明", state: "running", spaceId: "s1", updatedAtMs: now - hour },
  { sessionId: "a2", title: "约面试", state: "queued", spaceId: "s1", updatedAtMs: now - 2 * hour },
  {
    sessionId: "a4",
    title: "查资料",
    state: "completed",
    spaceId: "s1",
    updatedAtMs: now - 3 * hour,
    completion: {
      state: "completed",
      by: "assigner",
      at: new Date(2026, 11, 14, 21, 7, 0).getTime(),
    },
  },
  { sessionId: "a3", title: "没有归类", state: "queued" },
];

const spaces = [
  { id: "s1", name: "发布", updatedAt: now - 3 * hour },
  { id: "s2", name: "招聘" },
];

const rows: readonly WebuiBunnySpaceRow[] = webuiBunnySpaceRows(spaces, assignments, assets, "");
const busy = rows[0]!;
const idle = rows[1]!;
const allTasks = [...busy.runningTasks, ...busy.todoTasks, ...busy.finishedTasks];

function workbench(overrides: Partial<BunnyWorkbenchViewProps> = {}): string {
  return renderToStaticMarkup(
    createElement(BunnyWorkbenchView, {
      open: true,
      onToggle: () => undefined,
      onOpenSettings: () => undefined,
      query: "",
      onQueryChange: () => undefined,
      rows: [],
      onSelectSpace: () => undefined,
      loading: false,
      creating: false,
      onStartCreate: () => undefined,
      onCancelCreate: () => undefined,
      onCreate: async () => true,
      now,
      ...overrides,
    }),
  );
}

function detail(overrides: Partial<BunnySpaceDetailViewProps> = {}): string {
  return renderToStaticMarkup(
    createElement(BunnySpaceDetailView, {
      spaceId: "s1",
      name: "发布",
      goal: "把发布说明写完",
      progress: "模型切换入口已查清：设置 → 通用 → 模型",
      briefStatus: "ready",
      tasks: [],
      assets: [],
      now,
      tab: "tasks",
      onTabChange: () => undefined,
      statusFilter: "all",
      onStatusFilterChange: () => undefined,
      assetFilter: "all",
      onAssetFilterChange: () => undefined,
      renaming: false,
      onStartRename: () => undefined,
      onCancelRename: () => undefined,
      onRename: async () => true,
      onBack: () => undefined,
      ...overrides,
    }),
  );
}

describe("the workbench's own projections", () => {
  it("puts the pinned Spaces first and keeps the rows' own order in each half", () => {
    expect(webuiBunnyPinnedFirst(rows, []).map((row) => row.id)).toEqual(["s1", "s2"]);
    expect(webuiBunnyPinnedFirst(rows, ["s2"]).map((row) => row.id)).toEqual(["s2", "s1"]);
    expect(webuiBunnyPinnedFirst(rows, ["s1", "s2"]).map((row) => row.id)).toEqual(["s1", "s2"]);
  });

  it("reads task lifecycles into the 动态 feed, newest first, and counts every entry", () => {
    const lifecycle = [
      {
        sessionId: "a1",
        title: "写发布说明",
        state: "running",
        spaceId: "s1",
        createdAtMs: now - 5 * hour,
        turnStartedAt: now - 4 * hour,
      },
      {
        sessionId: "a2",
        title: "约面试",
        state: "completed",
        spaceId: "s1",
        createdAtMs: now - 3 * hour,
        turnEndedAt: now - 2 * hour,
        completion: { state: "completed", by: "assigner", at: now - hour },
      },
    ];
    const activity = webuiBunnyActivity(spaces, lifecycle);
    expect(activity.map((item) => item.kind)).toEqual([
      "closed",
      "ended",
      "dispatched",
      "started",
      "dispatched",
    ]);
    expect(activity[0]?.text).toBe("结案：任务「约面试」已完成");
    expect(activity[0]?.spaceName).toBe("发布");
    expect(activity.at(-1)?.text).toBe("派发了任务「写发布说明」");
    expect(webuiBunnyActivityCount(lifecycle)).toBe(5);
    // The feed itself stays capped at the newest few, while the count covers all.
    expect(webuiBunnyActivity(spaces, lifecycle, 2)).toHaveLength(2);
  });

  it("groups an expanded Space the way the official workbench does", () => {
    expect(webuiBunnySpaceGroups(busy).map((group) => [group.key, group.title])).toEqual([
      ["assets", "资料"],
      ["running", "进行中"],
      ["todo", "待办"],
      ["finished", "已结束 · 1"],
    ]);
    expect(webuiBunnySpaceGroups(busy)[0]?.assets.map((asset) => asset.id)).toEqual(["f2", "f1"]);
    expect(webuiBunnySpaceGroups(idle)).toEqual([]);
  });

  it("shows only the newest few 资料 in a group, and names a group by its Space", () => {
    const many = Array.from({ length: 6 }, (_, index) => ({
      ...assets[0]!,
      id: `m${index}`,
      deliveredAtMs: now - index * hour,
    }));
    const [group] = webuiBunnySpaceGroups({ ...busy, assets: many });
    expect(group?.assets).toHaveLength(WEBUI_BUNNY_GROUP_ASSET_LIMIT);
    expect(webuiBunnyGroupKey("s1", "finished")).toBe("s1:finished");
  });

  it("times a closed task with what it ended as, and an open one with the time alone", () => {
    const finished = busy.finishedTasks[0]!;
    const running = busy.runningTasks[0]!;
    expect(webuiBunnyTaskMetaLabel(finished, now)).toBe("已完成 · 昨天 21:07");
    expect(webuiBunnyTaskMetaLabel(running, now)).toBe("1小时前");
    expect(webuiBunnyTaskMetaLabel({ ...finished, at: undefined }, now)).toBe("已完成");
  });

  it("names a task the way a quote into the composer reads", () => {
    expect(webuiBunnyTaskQuote(busy.finishedTasks[0]!)).toBe("任务「查资料」（已完成）");
    expect(
      webuiBunnyTaskQuote({
        sessionId: "a9",
        title: "",
        state: "queued",
        group: "todo",
        statusLabel: "",
        links: [],
      }),
    ).toBe("任务「a9」");
  });

  it("keeps the tasks a status filter names, and every one of them when it is unset", () => {
    expect(webuiBunnyFilterTasks(allTasks, "all")).toHaveLength(3);
    expect(webuiBunnyFilterTasks(allTasks, "todo").map((row) => row.title)).toEqual(["约面试"]);
    expect(webuiBunnyFilterTasks(allTasks, "running").map((row) => row.title)).toEqual(["写发布说明"]);
    expect(webuiBunnyFilterTasks(allTasks, "finished").map((row) => row.title)).toEqual(["查资料"]);
  });

  it("groups 资料 by the Session that delivered them, newest first", () => {
    expect(webuiBunnyAssetGroups(busy.assets, "all")).toEqual([
      { sessionId: "a4", title: "查资料", items: [assets[1], assets[0]] },
    ]);
    expect(webuiBunnyAssetGroups(busy.assets, "document").map((group) => group.items.map((asset) => asset.id))).toEqual([
      ["f1"],
    ]);
    expect(
      webuiBunnyAssetGroups([{ ...assets[0]!, sessionTitle: "  " }], "all")[0]?.title,
    ).toBe("未命名会话");
  });
});

describe("the 我的事项 list", () => {
  it("starts with the 动态 feed folded on one row, and offers the way to a first Space", () => {
    const markup = workbench();
    expect(markup).toContain("Bunny 工作台");
    expect(markup).toContain("我的事项");
    expect(markup).toContain("动态");
    expect(markup).toContain('data-testid="bunny-activity-toggle"');
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).toContain('data-testid="bunny-activity-count"');
    expect(markup).toContain("· 0");
    expect(markup).not.toContain('data-testid="bunny-activity-list"');
    expect(markup).not.toContain('data-testid="bunny-no-activity"');
    expect(markup).not.toContain("暂无动态");
    expect(markup).toContain('data-testid="bunny-spaces-empty"');
    expect(markup).toContain("还没有事项");
    expect(markup).toContain('aria-label="Bunny 设置"');
    expect(markup).toContain('aria-label="收起工作台"');
    expect(markup).toContain('aria-label="新建事项"');
    expect(markup).toContain('aria-label="搜索事项"');
  });

  it("says 暂无动态 only when the empty feed is expanded", () => {
    const markup = workbench({ activityExpanded: true });
    expect(markup).toContain('aria-expanded="true"');
    expect(markup).toContain('data-testid="bunny-no-activity"');
    expect(markup).toContain("暂无动态");
  });

  it("shows the shape the list will arrive in while the first read is out", () => {
    const markup = workbench({ loading: true });
    expect(markup).toContain('data-testid="bunny-spaces-loading"');
    expect(markup).not.toContain("暂无动态");
  });

  it("keeps the real 动态 feed behind the toggle, counting every entry", () => {
    const activity = webuiBunnyActivity(spaces, assignments, 10);
    const collapsed = workbench({ rows, activity, activityCount: 12 });
    expect(collapsed).toContain('data-testid="bunny-activity-toggle"');
    expect(collapsed).toContain('aria-expanded="false"');
    expect(collapsed).toContain('data-testid="bunny-activity-count"');
    expect(collapsed).toContain("· 12");
    expect(collapsed).not.toContain('data-testid="bunny-activity-list"');
    expect(collapsed).not.toContain("结案：任务「查资料」已完成");

    const expanded = workbench({ rows, activity, activityCount: 12, activityExpanded: true });
    expect(expanded).toContain('aria-expanded="true"');
    expect(expanded).toContain('data-testid="bunny-activity-list"');
    expect(expanded).toContain('data-testid="bunny-activity-item"');
    expect(expanded).toContain("结案：任务「查资料」已完成");
    expect(expanded).toContain("昨天 21:07");
    expect(expanded).not.toContain('data-testid="bunny-no-activity"');
  });

  it("keeps its header and drops its body when it is collapsed", () => {
    const markup = workbench({ open: false, rows });
    expect(markup).toContain('data-webui-bunny-open="false"');
    expect(markup).toContain('aria-label="展开工作台"');
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).not.toContain("我的事项");
    expect(markup).not.toContain("发布");
  });

  it("shows each Space with the tasks it holds, when it moved, and its own menu", () => {
    const markup = workbench({ rows, selectedSpaceId: "s1" });
    expect(markup).toContain("发布");
    expect(markup).toContain("招聘");
    expect(markup).toContain("· 3");
    expect(markup).toContain('title="3 个任务"');
    expect(markup).toContain("3小时前");
    expect(markup).toContain('aria-current="page"');
    expect(markup).toContain('data-testid="bunny-space-menu"');
    expect(markup).toContain('aria-label="发布 的更多操作"');
    // A row with no task says nothing about a count, and nothing is expanded.
    expect(markup).not.toContain('title="0 个任务"');
    expect(markup).not.toContain('data-testid="bunny-space-progress"');
    expect(markup).not.toContain('data-testid="bunny-group-finished"');
  });

  it("draws the pinned Spaces first", () => {
    const markup = workbench({ rows, pinnedIds: ["s2"] });
    expect(markup.indexOf("招聘")).toBeLessThan(markup.indexOf("发布"));
    expect(markup).toContain('data-webui-bunny-pinned="true"');
  });

  it("shows what an expanded Space says and holds, and keeps the rest folded", () => {
    const markup = workbench({
      rows,
      expandedIds: ["s1"],
      progressBySpaceId: new Map([["s1", "模型切换入口已查清"]]),
    });
    expect(markup).toContain('data-testid="bunny-space-progress"');
    expect(markup).toContain("模型切换入口已查清");
    expect(markup).toContain('data-testid="bunny-group-assets"');
    expect(markup).toContain('data-testid="bunny-group-assets-all"');
    expect(markup).toContain("全部");
    expect(markup).toContain('data-testid="bunny-group-running"');
    expect(markup).toContain('data-testid="bunny-group-todo"');
    expect(markup).toContain('data-testid="bunny-group-finished"');
    expect(markup).toContain("已结束 · 1");
    // The task rows: the mark, the title, what it delivered and when it ended.
    expect(markup).toContain("写发布说明");
    expect(markup).toContain("约面试");
    expect(markup).toContain("查资料");
    expect(markup).toContain("已完成 · 昨天 21:07");
    expect(markup).toContain('href="https://example.com/doc"');
    expect(markup).toContain("官方文档");
    // The Space that is not expanded still shows no groups.
    expect(markup).not.toContain('data-testid="bunny-space-empty"');
  });

  it("folds a group the reader folded, and says so on its own toggle", () => {
    const markup = workbench({
      rows,
      expandedIds: ["s1"],
      collapsedGroups: [webuiBunnyGroupKey("s1", "finished")],
    });
    expect(markup).toContain('data-testid="bunny-group-toggle-finished"');
    expect(markup).not.toContain("查资料");
    expect(markup).toContain("写发布说明");
  });

  it("says quietly that an expanded Space holds nothing yet", () => {
    const markup = workbench({ rows: [idle], expandedIds: ["s2"] });
    expect(markup).toContain('data-testid="bunny-space-empty"');
    expect(markup).toContain("这个事项还没有任务和资料");
    expect(markup).not.toContain('data-testid="bunny-group-assets"');
  });

  it("opens a name field for a new Space", () => {
    const markup = workbench({ creating: true });
    expect(markup).toContain('aria-label="新建事项"');
    expect(markup).toContain("创建");
    expect(markup).toContain("取消");
  });

  it("shows a Space's own page instead of the list when one is open", () => {
    const markup = workbench({
      rows,
      detail: {
        spaceId: "s1",
        name: "发布",
        progress: "",
        briefStatus: "ready",
        tasks: [],
        assets: [],
        now,
        tab: "tasks",
        onTabChange: () => undefined,
        statusFilter: "all",
        onStatusFilterChange: () => undefined,
        assetFilter: "all",
        onAssetFilterChange: () => undefined,
        renaming: false,
        onStartRename: () => undefined,
        onCancelRename: () => undefined,
        onRename: async () => true,
        onBack: () => undefined,
      },
    });
    expect(markup).toContain('data-testid="bunny-space-detail"');
    expect(markup).not.toContain('data-testid="bunny-no-activity"');
  });
});

describe("one Space's page", () => {
  it("shows the way back, the status filter, the name and the brief", () => {
    const markup = detail();
    expect(markup).toContain('data-testid="bunny-detail-back"');
    expect(markup).toContain("我的事项");
    expect(markup).toContain('data-testid="bunny-status-filter"');
    expect(markup).toContain("任务状态");
    expect(markup).toContain("全部");
    expect(markup).toContain("发布");
    expect(markup).toContain('aria-label="改名：发布"');
    expect(markup).toContain("目标");
    expect(markup).toContain("把发布说明写完");
    expect(markup).toContain("最新进展");
    expect(markup).toContain("模型切换入口已查清：设置 → 通用 → 模型");
  });

  it("counts the tasks and the 资料 it actually holds", () => {
    const markup = detail({ tasks: allTasks, assets: busy.assets });
    expect(markup).toContain("任务 3");
    expect(markup).toContain("资料 2");
    expect(markup).toContain('data-testid="bunny-detail-tab-tasks"');
    expect(markup).toContain('data-testid="bunny-detail-tab-assets"');
    // The tabs are the underline tablist, not the segmented pill control.
    expect(markup).toContain('class="webui-bunny-tabs"');
    expect(markup).toContain('role="tablist"');
    expect(markup).toContain('aria-selected="true"');
    expect(markup).not.toContain("webui-segmented-control");
    // The status filter lives in the 任务 tab as a caption-led task filter.
    expect(markup).toContain('title="事项本身没有状态，这里只筛选这个事项下的任务"');
  });

  it("draws each task with what it ended as, what it delivered and its own menu", () => {
    const markup = detail({ tasks: allTasks, assets: busy.assets, onQuote: () => undefined, onCopySessionId: () => undefined });
    expect(markup).toContain('data-testid="bunny-detail-tasks"');
    expect(markup).toContain("写发布说明");
    expect(markup).toContain("约面试");
    expect(markup).toContain("已完成 · 昨天 21:07");
    expect(markup).toContain('href="https://example.com/doc"');
    expect(markup).toContain('data-testid="bunny-task-menu"');
    expect(markup).toContain('aria-label="查资料 的更多操作"');
  });

  it("shows only the tasks the status filter names, and says when it names none", () => {
    const finished = detail({ tasks: allTasks, statusFilter: "finished" });
    expect(finished).toContain("查资料");
    expect(finished).not.toContain("约面试");
    expect(finished).toContain("已结束");
    const nothing = detail({ tasks: allTasks, statusFilter: "todo" });
    expect(nothing).toContain("约面试");
    const empty = detail({ tasks: [], statusFilter: "finished" });
    expect(empty).toContain('data-testid="bunny-tasks-empty"');
    expect(empty).toContain("这个事项还没有任务");
    const filteredAway = detail({ tasks: allTasks.filter((row) => row.group === "finished"), statusFilter: "todo" });
    expect(filteredAway).toContain('data-testid="bunny-tasks-empty"');
    expect(filteredAway).toContain("没有符合这个状态的任务");
  });

  it("hides the task-status filter on the 资料 tab so it cannot read as a Space filter", () => {
    const markup = detail({ tab: "assets", tasks: allTasks, assets: busy.assets });
    expect(markup).not.toContain('data-testid="bunny-status-filter"');
    expect(markup).not.toContain("任务状态");
  });

  it("groups the 资料 by the task that delivered them, with both filters", () => {
    const all = detail({ tab: "assets", assets: busy.assets, onOpenArtifact: () => undefined });
    expect(all).toContain('data-testid="bunny-asset-filter-all"');
    expect(all).toContain('data-testid="bunny-asset-filter-document"');
    expect(all).toContain("全部");
    expect(all).toContain("文档");
    expect(all).toContain("查资料");
    // A link is opened in a new tab; a file is handed to whoever opens files.
    expect(all).toContain('href="https://example.com/doc"');
    expect(all).toContain('data-testid="bunny-asset-open"');
    expect(all).toContain("发布说明");
    expect(all).toContain("2小时前");
    // With nobody to hand a file to, the row stays a label rather than a
    // control that does nothing.
    const unopened = detail({ tab: "assets", assets: busy.assets });
    expect(unopened).toContain("发布说明");
    expect(unopened).not.toContain('data-testid="bunny-asset-open"');

    const documents = detail({ tab: "assets", assets: busy.assets, assetFilter: "document" });
    expect(documents).toContain("发布说明");
    expect(documents).not.toContain('href="https://example.com/doc"');

    const none = detail({ tab: "assets", assets: [] });
    expect(none).toContain('data-testid="bunny-assets-empty"');
    expect(none).toContain("这个事项还没有资料");
    const noDocuments = detail({ tab: "assets", assets: busy.assets.filter((asset) => asset.category === "link"), assetFilter: "document" });
    expect(noDocuments).toContain("没有文档类资料");
  });

  it("renames in place", () => {
    const markup = detail({ renaming: true });
    expect(markup).toContain('aria-label="改名：发布"');
    expect(markup).toContain('value="发布"');
    expect(markup).toContain("保存");
  });

  it("says when the brief is still being read, and when it could not be", () => {
    expect(detail({ briefStatus: "loading" })).toContain('data-testid="bunny-detail-loading"');
    const failed = detail({ briefStatus: "error" });
    expect(failed).toContain('data-testid="bunny-detail-error"');
    expect(failed).toContain("读取事项详情失败。");
  });

  it("leaves the goal out when the Space states none", () => {
    const markup = detail({ goal: undefined, progress: "" });
    expect(markup).not.toContain("目标");
    expect(markup).not.toContain("最新进展");
  });
});

describe("task rows and the panel's own tabs", () => {
  it("makes a task row open the task conversation when handed the action", () => {
    const markup = renderToStaticMarkup(
      createElement(BunnyTaskRowView, {
        row: busy.runningTasks[0]!,
        now,
        variant: "detail",
        onOpenTask: () => undefined,
      }),
    );
    expect(markup).toContain('role="link"');
    expect(markup).toContain('tabindex="0"');
    expect(markup).toContain('data-webui-bunny-task-openable="true"');
    expect(markup).toContain('aria-label="打开任务对话：写发布说明"');
    expect(markup).toContain("webui-bunny-task-open-chevron");
  });

  it("opens one tab per task inside the panel, keeps the workbench tab, and dedupes repeats", () => {
    const initial = createWebuiBunnyPanelTabsState();
    expect(webuiBunnyPanelTabEntries(initial)).toEqual([
      { id: "workbench", kind: "workbench", title: "Bunny 工作台", closable: false },
    ]);
    expect(activeWebuiBunnyPanelTask(initial)).toBeUndefined();

    const one = openWebuiBunnyPanelTaskTab(initial, { sessionId: "task-a", title: "任务 A" });
    expect(one.activeTabId).toBe("task:task-a");
    expect(webuiBunnyPanelTabEntries(one).map((tab) => [tab.kind, tab.title])).toEqual([
      ["workbench", "Bunny 工作台"],
      ["task", "任务 A"],
    ]);
    expect(activeWebuiBunnyPanelTask(one)).toEqual({ sessionId: "task-a", title: "任务 A" });

    // 重复点击同一任务只聚焦已有标签，不重复新增，也不新建状态。
    const repeat = openWebuiBunnyPanelTaskTab(one, { sessionId: "task-a", title: "任务 A" });
    expect(repeat).toBe(one);
    expect(repeat.tasks).toHaveLength(1);

    const renamed = openWebuiBunnyPanelTaskTab(one, { sessionId: "task-a", title: "任务 A（改名）" });
    expect(renamed.tasks.map((tab) => tab.title)).toEqual(["任务 A（改名）"]);

    const two = openWebuiBunnyPanelTaskTab(one, { sessionId: "task-b", title: "任务 B" });
    expect(two.tasks).toHaveLength(2);
    expect(two.activeTabId).toBe("task:task-b");

    // 点工作台标签只切回工作台；点任务标签只切到对应任务。
    const back = selectWebuiBunnyPanelTab(two, "workbench");
    expect(back.activeTabId).toBe("workbench");
    expect(activeWebuiBunnyPanelTask(back)).toBeUndefined();
    const again = selectWebuiBunnyPanelTab(back, "task:task-a");
    expect(again.activeTabId).toBe("task:task-a");

    // 关闭非当前任务标签不动当前标签；关闭当前任务标签回到工作台标签。
    const closedInactive = closeWebuiBunnyPanelTaskTab(again, "task-b");
    expect(closedInactive.activeTabId).toBe("task:task-a");
    expect(closedInactive.tasks.map((tab) => tab.sessionId)).toEqual(["task-a"]);
    const closedActive = closeWebuiBunnyPanelTaskTab(closedInactive, "task-a");
    expect(closedActive.activeTabId).toBe("workbench");
    expect(closedActive.tasks).toEqual([]);
    // 工作台标签不可关闭；未知任务关闭不改变状态。
    expect(closeWebuiBunnyPanelTaskTab(closedActive, "task-a")).toBe(closedActive);
  });

  it("draws the panel tab strip with bunny/task glyphs, active state, truncation and close buttons", () => {
    const state = openWebuiBunnyPanelTaskTab(createWebuiBunnyPanelTabsState(), {
      sessionId: "task-a",
      title: "一个很长很长的任务名字用于确认标签会截断显示",
    });
    const markup = renderToStaticMarkup(
      createElement(BunnyPanelTabsView, {
        tabs: webuiBunnyPanelTabEntries(state),
        activeTabId: state.activeTabId,
        onSelect: () => undefined,
        onClose: () => undefined,
      }),
    );
    expect(markup).toContain('data-testid="bunny-panel-tabs"');
    expect(markup).toContain('role="tablist"');
    expect(markup).toContain("Bunny 工作台");
    expect(markup).toContain("一个很长很长的任务名字用于确认标签会截断显示");
    expect(markup).toContain('data-testid="bunny-panel-tab-workbench"');
    expect(markup).toContain('data-testid="bunny-panel-tab-task"');
    expect(markup).toContain("webui-bunny-panel-tab-icon");
    // Active task tab is selected and visibly marked; workbench tab is not.
    expect(markup).toMatch(
      /webui-bunny-panel-tab webui-bunny-panel-tab--active"[^>]*data-webui-bunny-panel-tab-kind="task"/u,
    );
    expect(markup).toMatch(
      /data-webui-bunny-panel-tab-kind="task"[^>]*data-webui-bunny-panel-tab-active="true"/u,
    );
    expect(markup).toMatch(
      /data-webui-bunny-panel-tab-kind="workbench"[^>]*data-webui-bunny-panel-tab-active="false"/u,
    );
    expect(markup.match(/aria-selected="true"/gu)).toHaveLength(1);
    expect(markup.match(/data-testid="bunny-panel-tab-close"/gu)).toHaveLength(1);
    expect(markup).toContain('title="一个很长很长的任务名字用于确认标签会截断显示"');
    // The strip switches tabs in the panel; it never carries session-route links.
    expect(markup).not.toContain("href=");
  });

  it("shows the active task conversation in the panel instead of the 我的事项 view", () => {
    const state = openWebuiBunnyPanelTaskTab(createWebuiBunnyPanelTabsState(), {
      sessionId: "task-a",
      title: "任务 A",
    });
    const taskMarkup = workbench({
      rows,
      panelTabs: webuiBunnyPanelTabEntries(state),
      activePanelTabId: state.activeTabId,
      onSelectPanelTab: () => undefined,
      onClosePanelTab: () => undefined,
      taskConversation: createElement("div", { "data-testid": "fake-task-conversation" }, "任务对话内容"),
      onResizeStart: () => undefined,
    });
    expect(taskMarkup).toContain('data-testid="bunny-panel-tabs"');
    expect(taskMarkup).toContain("Bunny 工作台");
    expect(taskMarkup).toContain("任务 A");
    expect(taskMarkup).toContain('data-testid="fake-task-conversation"');
    expect(taskMarkup).toContain('data-testid="bunny-panel-resize"');
    expect(taskMarkup).not.toContain("我的事项");

    const workbenchMarkup = workbench({
      rows,
      panelTabs: webuiBunnyPanelTabEntries(state),
      activePanelTabId: "workbench",
      taskConversation: createElement("div", { "data-testid": "fake-task-conversation" }, "任务对话内容"),
    });
    expect(workbenchMarkup).toContain("我的事项");
    expect(workbenchMarkup).not.toContain('data-testid="fake-task-conversation"');
  });

  it("renders the task header with 由 Bunny 发送 at the top right", () => {
    const markup = renderToStaticMarkup(
      createElement(BunnyTaskConversationHeader, { title: "回报链路测试任务" }),
    );
    expect(markup).toContain('data-testid="bunny-task-conversation-head"');
    expect(markup).toContain("回报链路测试任务");
    expect(markup).toContain('data-testid="bunny-task-sender"');
    expect(markup).toContain("由 Bunny 发送");
    expect(markup.indexOf("回报链路测试任务")).toBeLessThan(markup.indexOf("由 Bunny 发送"));
  });

  it("renders a task conversation's first message card, duration, thinking block and assistant body", () => {
    const userMessage: WebuiClientMessage = {
      msgId: "task-user-1",
      turnId: "task-turn-1",
      timestamp: now - 5000,
      role: "user",
      msgContent: "查一下发布说明",
      actions: { fork: false, rewind: true, edit: true },
    };
    const assistantMessage: WebuiClientMessage = {
      msgId: "task-assistant-1",
      turnId: "task-turn-1",
      timestamp: now,
      role: "assistant",
      msgContent: "这是助手回答",
      thinkingContent: "先看资料目录",
      thinkingDurationMs: 850,
      usage: { request_duration_ms: 3000, output_tokens: 300 },
      actions: { fork: true, rewind: false, edit: false },
    };
    const view = projectWebuiTranscriptView({
      sessionId: "task-a",
      visiblePage: { messages: [userMessage, assistantMessage] },
      streamMessages: [],
      streamPhase: "done",
      processingStartedAtMs: undefined,
      loading: false,
      error: undefined,
    });
    const markup = renderToStaticMarkup(
      createElement(BunnyTaskMessagesView, {
        sessionId: "task-a",
        view,
        loading: false,
      }),
    );
    expect(markup).toContain('data-testid="bunny-task-messages"');
    expect(markup).toContain('data-webui-bunny-task-first="true"');
    expect(markup).toContain("查一下发布说明");
    expect(markup).toContain("共执行 3 秒");
    expect(markup).toContain("思考过程");
    expect(markup).toContain("这是助手回答");
    // Read-only transcript: copy stays, mutation actions (edit/rewind/fork) are stripped.
    expect(markup).toContain('data-testid="user-message-copy-button"');
    expect(markup).not.toContain('data-testid="user-message-edit-button"');
    expect(markup).not.toContain('data-testid="user-message-rewind-button"');
    expect(markup).not.toContain('data-testid="message-fork-button"');
  });

  it("draws the task composer's plus, shield, model picker, microphone and send controls", () => {
    const base = {
      draft: "",
      onDraftChange: () => undefined,
      onKeyDown: () => undefined,
      onSend: () => undefined,
      onStop: () => undefined,
      sending: false,
      submitBlocked: true,
      attachments: [],
      onRemoveAttachment: () => undefined,
      onOpenAttach: () => undefined,
      permissionMode: "default" as const,
      onPermissionChange: () => undefined,
      models: [],
      onSelectModel: () => undefined,
      onModelSettingChange: () => undefined,
      micListening: false,
      onToggleMic: () => undefined,
    };
    const markup = renderToStaticMarkup(createElement(BunnyTaskComposerView, base));
    expect(markup).toContain('data-testid="bunny-task-composer"');
    expect(markup).toContain('data-testid="bunny-task-input"');
    expect(markup).toContain('data-testid="bunny-task-attach"');
    expect(markup).toContain('data-testid="bunny-task-permission"');
    expect(markup).toContain('aria-label="授权模式：请求批准"');
    expect(markup).toContain('data-webui-model-selector="true"');
    expect(markup).toContain('data-testid="bunny-task-mic"');
    expect(markup).toContain('data-testid="bunny-task-send"');
    expect(markup).toContain("输入消息");
    expect(markup.match(/<button[^>]*data-testid="bunny-task-send"[^>]*>/u)?.[0]).toContain("disabled");

    const ready = renderToStaticMarkup(
      createElement(BunnyTaskComposerView, {
        ...base,
        draft: "继续做",
        submitBlocked: false,
        attachments: [
          {
            id: "a1",
            fileName: "资料.md",
            mimeType: "text/markdown",
            sizeBytes: 12,
            dataUrl: "data:text/markdown;base64,YQ==",
            kind: "file",
          },
        ],
        onRemoveAttachment: () => undefined,
      }),
    );
    expect(ready).toContain("继续做");
    expect(ready).toContain("资料.md");
    expect(ready).toContain('data-testid="bunny-task-attachments"');
    expect(ready.match(/<button[^>]*data-testid="bunny-task-send"[^>]*>/u)?.[0]).not.toContain("disabled");

    const sending = renderToStaticMarkup(
      createElement(BunnyTaskComposerView, { ...base, draft: "继续做", submitBlocked: false, sending: true }),
    );
    expect(sending).toContain('data-testid="bunny-task-stop"');
    expect(sending).not.toContain('data-testid="bunny-task-send"');

    const listening = renderToStaticMarkup(
      createElement(BunnyTaskComposerView, { ...base, micListening: true }),
    );
    expect(listening).toContain("webui-bunny-task-mic--listening");
  });
});
