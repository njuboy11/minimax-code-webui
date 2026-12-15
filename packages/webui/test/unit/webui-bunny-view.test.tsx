// The Bunny projections and the two pure views.
//
// The projections are where the workbench and the settings page agree about the
// same answer; the views are asserted through `renderToStaticMarkup` — this
// package has no jsdom — so the branches that matter are pinned as markup: the
// 暂无动态 empty state, a row with its task count, the collapsed strip, and the
// settings page's empty state when the runtime offers no preset at all.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  webuiBunnyContextSection,
  webuiBunnyCoordinatorModel,
  webuiBunnyEffortLabel,
  webuiBunnyLatestProgress,
  webuiBunnyTaskStatusLabel,
  webuiBunnyTimeLabel,
  webuiBunnyModelKey,
  webuiBunnyModelSummary,
  webuiBunnyPresetLabel,
  webuiBunnyPresetOptions,
  webuiBunnyPresetValue,
  webuiBunnySpaceRows,
  webuiBunnyTaskCountBySpace,
  webuiBunnyTaskModel,
  webuiBunnyTaskModelEntry,
  webuiBunnyTaskModelForKey,
  webuiBunnyTaskModelOptions,
  webuiBunnyTaskModelValue,
  WEBUI_BUNNY_CUSTOM_PRESET_VALUE,
  WEBUI_BUNNY_FOLLOW_PRESET_VALUE,
} from "../../src/client/features/bunny/projection/bunny-view.js";
import {
  parseWebuiBunnyPreference,
  readWebuiBunnyPreferences,
  WEBUI_BUNNY_PREFERENCE_KEYS,
  writeWebuiBunnyPreference,
} from "../../src/client/features/bunny/projection/bunny-preferences.js";
import {
  BunnyWorkbenchView,
  type BunnyWorkbenchViewProps,
} from "../../src/client/features/bunny/ui/BunnyWorkbenchPanel.js";
import type { WebuiBunnySpaceRow } from "../../src/client/features/bunny/projection/bunny-view.js";
import {
  BunnyGeneralSettingsView,
  webuiBunnyTaskModelForPick,
  type BunnyGeneralSettingsViewProps,
} from "../../src/client/features/bunny/ui/BunnySettingsDialog.js";
import {
  BunnyModelReadoutView,
  WEBUI_BUNNY_MODEL_UNKNOWN,
  WEBUI_BUNNY_READOUT_LOADING,
  WEBUI_BUNNY_READOUT_UNREADABLE,
  WEBUI_BUNNY_TASK_FOLLOWS_DEFAULT,
  type BunnyModelReadoutViewProps,
} from "../../src/client/features/bunny/ui/BunnyModelReadout.js";
import type {
  WebuiBunnyAssignment,
  WebuiBunnyModelPlans,
  WebuiBunnyModelPreset,
} from "../../src/shared/contracts/bunny.js";
import type { WebuiArtifact } from "../../src/shared/contracts/artifacts.js";
import type { WebuiModelEntry } from "../../src/shared/contracts/models.js";

const assignments: readonly WebuiBunnyAssignment[] = [
  { sessionId: "a1", title: "写发布说明", state: "running", spaceId: "s1", updatedAtMs: 3 },
  { sessionId: "a2", title: "约面试", state: "queued", spaceId: "s1", updatedAtMs: 2 },
  {
    sessionId: "a4",
    title: "查资料",
    state: "completed",
    spaceId: "s1",
    updatedAtMs: 1,
    completion: { state: "completed", by: "assigner", at: 5, artifacts: ["notes.md"] },
  },
  { sessionId: "a3", title: "没有归类", state: "queued" },
];

const spaces = [
  { id: "s1", name: "发布", updatedAt: 10 },
  { id: "s2", name: "招聘" },
];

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
    deliveredAtMs: 5,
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
    deliveredAtMs: 6,
    spaceId: "s1",
  },
];

const preset = (
  id: string,
  overrides: Partial<WebuiBunnyModelPreset> = {},
): WebuiBunnyModelPreset => ({
  id,
  labels: { "zh-CN": `${id} 预设` },
  coordinator: { providerId: "p", modelId: `${id}-coordinator`, effort: "high" },
  task: { providerId: "p", modelId: `${id}-task`, effort: "low" },
  available: true,
  ...overrides,
});

describe("the 我的事项 rows", () => {
  it("counts the tasks each Space holds", () => {
    expect([...webuiBunnyTaskCountBySpace(assignments).entries()]).toEqual([
      ["s1", 3],
    ]);
  });

  it("carries the three task lists and what the Space delivered", () => {
    const [row] = webuiBunnySpaceRows(spaces, assignments, assets, "");
    expect(row?.id).toBe("s1");
    expect(row?.updatedAt).toBe(10);
    expect(row?.taskCount).toBe(3);
    expect(row?.todoTasks.map((task) => task.title)).toEqual(["约面试"]);
    expect(row?.runningTasks.map((task) => task.title)).toEqual(["写发布说明"]);
    expect(row?.finishedTasks.map((task) => task.title)).toEqual(["查资料"]);
    expect(row?.assets.map((asset) => asset.id)).toEqual(["f2", "f1"]);
  });

  it("names what a task is doing, and times it by when it closed", () => {
    const [row] = webuiBunnySpaceRows(spaces, assignments, assets, "");
    const finished = row?.finishedTasks[0];
    expect(finished?.statusLabel).toBe("已完成");
    expect(finished?.at).toBe(5);
    expect(row?.todoTasks[0]?.statusLabel).toBe("待办");
    expect(row?.runningTasks[0]?.statusLabel).toBe("进行中");
  });

  it("gives a task the chips of what it delivered, and only a link one is clickable", () => {
    const [row] = webuiBunnySpaceRows(spaces, assignments, assets, "");
    expect(row?.finishedTasks[0]?.links).toEqual([
      { id: "f1", label: "发布说明" },
      { id: "f2", label: "官方文档", href: "https://example.com/doc" },
    ]);
  });

  it("filters by name, ignoring case and the edges of the query", () => {
    expect(webuiBunnySpaceRows(spaces, assignments, assets, "  招 ").map((row) => row.id)).toEqual([
      "s2",
    ]);
    expect(webuiBunnySpaceRows(spaces, assignments, assets, "没有这个")).toEqual([]);
  });

  it("says a task waits for Bunny's own conclusion before its bare state", () => {
    expect(
      webuiBunnyTaskStatusLabel({ sessionId: "x", title: "x", state: "running", awaitingConclusion: true }),
    ).toBe("等 Bunny 核对");
    expect(
      webuiBunnyTaskStatusLabel({ sessionId: "x", title: "x", state: "waiting_approval" }),
    ).toBe("等待授权");
  });

  it("reads the 最新进展 section out of a Space's own context document", () => {
    const summary = [
      "## 最新进展",
      "",
      "模型切换入口已查清：设置 → 通用 → 模型。",
      "",
      "## 推进建议",
      "先做详情页。",
    ].join("\n");
    expect(webuiBunnyLatestProgress(summary)).toBe("模型切换入口已查清：设置 → 通用 → 模型。");
    expect(webuiBunnyContextSection(summary, "推进建议")).toBe("先做详情页。");
    expect(webuiBunnyContextSection(summary, "没有这一节")).toBe("");
    expect(webuiBunnyLatestProgress("")).toBe("");
  });

  it("writes a row's time the way the workbench does", () => {
    const now = new Date(2026, 11, 15, 10, 0, 0).getTime();
    expect(webuiBunnyTimeLabel(now - 30_000, now)).toBe("刚刚");
    expect(webuiBunnyTimeLabel(now - 3 * 3_600_000, now)).toBe("3小时前");
    expect(webuiBunnyTimeLabel(new Date(2026, 11, 14, 21, 7, 0).getTime(), now)).toBe("昨天 21:07");
    expect(webuiBunnyTimeLabel(new Date(2026, 11, 10, 9, 5, 0).getTime(), now)).toBe("12月10日 09:05");
    expect(webuiBunnyTimeLabel(undefined, now)).toBe("");
  });
});

describe("what a model reads as", () => {
  it("names the model and its reasoning effort, in the runtime's own words", () => {
    const model = { providerId: "p", modelId: "sonnet", variant: "2026", effort: "max" };
    expect(webuiBunnyModelKey(model)).toBe("p/sonnet/2026/max");
    expect(webuiBunnyModelSummary(model)).toBe("sonnet · 2026 · 推理强度 max");
    // The scale is not translated: the composer's picker shows the same words
    // for the same effort, and one effort must not read as two.
    expect(webuiBunnyEffortLabel({ providerId: "p", modelId: "m", effort: "weird" })).toBe("weird");
    expect(webuiBunnyEffortLabel({ providerId: "p", modelId: "m" })).toBe("");
    expect(webuiBunnyModelSummary(undefined)).toBe("");
  });

  it("takes a preset's own label, in the reader's locale where there is one", () => {
    expect(webuiBunnyPresetLabel(preset("fast"), "zh-CN")).toBe("fast 预设");
    expect(webuiBunnyPresetLabel(preset("fast"), "en")).toBe("fast 预设");
    expect(
      webuiBunnyPresetLabel(preset("fast", { labels: { en: "Fast" } }), "en-US"),
    ).toBe("Fast");
    expect(webuiBunnyPresetLabel(preset("fast", { labels: {} }), "en")).toBe("fast");
  });
});

describe("the model plans", () => {
  const plans: WebuiBunnyModelPlans = {
    modelPresets: [preset("fast"), preset("deep", { available: false })],
    modelPresetId: "fast",
  };

  it("answers the coordinator and the task model of the matched preset", () => {
    expect(webuiBunnyCoordinatorModel(plans)?.modelId).toBe("fast-coordinator");
    expect(webuiBunnyTaskModel(plans)?.modelId).toBe("fast-task");
  });

  it("lets the root's own task model win over the preset's", () => {
    const override = { providerId: "p", modelId: "override", effort: "medium" };
    const overridden: WebuiBunnyModelPlans = { ...plans, taskModel: override };
    expect(webuiBunnyTaskModel(overridden)).toEqual(override);
    expect(webuiBunnyTaskModelValue(overridden)).toBe(webuiBunnyModelKey(override));
  });

  it("has nothing to name when no preset matches", () => {
    const custom: WebuiBunnyModelPlans = { modelPresets: plans.modelPresets };
    expect(webuiBunnyCoordinatorModel(custom)).toBeUndefined();
    expect(webuiBunnyTaskModel(custom)).toBeUndefined();
    expect(webuiBunnyPresetValue(custom)).toBe(WEBUI_BUNNY_CUSTOM_PRESET_VALUE);
    const options = webuiBunnyPresetOptions(custom, "zh-CN");
    expect(options.at(-1)).toEqual({
      value: WEBUI_BUNNY_CUSTOM_PRESET_VALUE,
      label: "自定义（未匹配预设）",
      inert: true,
    });
  });

  it("says which preset is not in this runtime's catalogue", () => {
    const options = webuiBunnyPresetOptions(plans, "zh-CN");
    expect(options[0]?.label).toBe("fast 预设");
    expect(options[1]?.label).toBe("deep 预设（当前运行时不可用）");
    expect(webuiBunnyPresetOptions(plans, "zh-CN").some((option) => option.inert)).toBe(false);
  });

  it("offers the task models the presets name, and a way back to the preset's", () => {
    const options = webuiBunnyTaskModelOptions(plans);
    expect(options[0]).toEqual({ value: WEBUI_BUNNY_FOLLOW_PRESET_VALUE, label: "跟随模型模式" });
    expect(options.map((option) => option.value)).toContain(webuiBunnyModelKey(plans.modelPresets[0]!.task));
    expect(webuiBunnyTaskModelValue(plans)).toBe(WEBUI_BUNNY_FOLLOW_PRESET_VALUE);
    expect(webuiBunnyTaskModelForKey(plans, WEBUI_BUNNY_FOLLOW_PRESET_VALUE)).toBeUndefined();
    expect(webuiBunnyTaskModelForKey(plans, webuiBunnyModelKey(plans.modelPresets[1]!.task))?.modelId).toBe(
      "deep-task",
    );
    expect(webuiBunnyTaskModelForKey(plans, "p/unknown")).toBeUndefined();
  });

  it("offers nothing when the runtime sent no preset and no override", () => {
    const empty: WebuiBunnyModelPlans = { modelPresets: [], taskModel: null };
    expect(webuiBunnyTaskModelOptions(empty)).toEqual([
      { value: WEBUI_BUNNY_FOLLOW_PRESET_VALUE, label: "跟随模型模式" },
    ]);
    expect(webuiBunnyPresetOptions(empty, "zh-CN")).toEqual([
      { value: WEBUI_BUNNY_CUSTOM_PRESET_VALUE, label: "自定义（未匹配预设）", inert: true },
    ]);
  });
});

describe("the layout preferences", () => {
  it("reads only the exact string `true` as on", () => {
    expect(parseWebuiBunnyPreference("true")).toBe(true);
    expect(parseWebuiBunnyPreference("false")).toBe(false);
    expect(parseWebuiBunnyPreference(null)).toBe(false);
    expect(parseWebuiBunnyPreference("TRUE")).toBe(false);
  });

  it("round-trips through storage", () => {
    const stored = new Map<string, string>();
    const read = (key: string) => stored.get(key) ?? null;
    const write = (key: string, value: string) => void stored.set(key, value);
    expect(readWebuiBunnyPreferences(read)).toEqual({
      collapseRailOnEnter: false,
      showTasksInRail: false,
    });
    writeWebuiBunnyPreference(write, "showTasksInRail", true);
    expect(stored.get(WEBUI_BUNNY_PREFERENCE_KEYS.showTasksInRail)).toBe("true");
    expect(readWebuiBunnyPreferences(read)).toEqual({
      collapseRailOnEnter: false,
      showTasksInRail: true,
    });
  });
});

/** One list row, as the projection hands the panel one. */
function row(id: string, name: string, taskCount: number): WebuiBunnySpaceRow {
  return {
    id,
    name,
    taskCount,
    todoTasks: [],
    runningTasks: [],
    finishedTasks: [],
    assets: [],
  };
}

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
      now: 0,
      ...overrides,
    }),
  );
}

describe("the workbench panel", () => {
  it("starts with the 动态 row folded and says 暂无动态 only when expanded", () => {
    const markup = workbench();
    expect(markup).toContain("Bunny 工作台");
    expect(markup).toContain("我的事项");
    expect(markup).toContain('data-testid="bunny-activity-toggle"');
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).toContain('data-testid="bunny-activity-count"');
    expect(markup).toContain("· 0");
    expect(markup).not.toContain("暂无动态");
    expect(workbench({ activityExpanded: true })).toContain("暂无动态");
    expect(markup).toContain('aria-label="Bunny 设置"');
    expect(markup).toContain('aria-label="收起工作台"');
    expect(markup).toContain('aria-label="新建事项"');
    expect(markup).toContain('aria-label="搜索事项"');
  });

  it("shows each Space with the tasks it holds, and names the one selected", () => {
    const markup = workbench({
      rows: [row("s1", "发布", 2), row("s2", "招聘", 0)],
      selectedSpaceId: "s1",
    });
    expect(markup).toContain("发布");
    expect(markup).toContain("招聘");
    // The count is the row's own chip; a Space with none carries no chip.
    expect(markup).toContain('title="2 个任务"');
    expect(markup).not.toContain('title="0 个任务"');
    expect(markup).toContain('aria-current="page"');
    // Renaming lives on the Space's own page now; the row carries its menu.
    expect(markup).toContain('data-testid="bunny-space-menu"');
  });

  it("keeps its header and drops its body when it is collapsed", () => {
    const markup = workbench({ open: false, rows: [row("s1", "发布", 1)] });
    expect(markup).toContain('data-webui-bunny-open="false"');
    expect(markup).toContain('aria-label="展开工作台"');
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).not.toContain("我的事项");
    expect(markup).not.toContain("发布");
  });

  it("shows the shape the list will arrive in while the first read is out", () => {
    const markup = workbench({ loading: true });
    expect(markup).toContain('data-testid="bunny-spaces-loading"');
    expect(markup).not.toContain("暂无动态");
  });

  it("opens a name field for a new Space", () => {
    const creating = workbench({ creating: true });
    expect(creating).toContain('aria-label="新建事项"');
    expect(creating).toContain("创建");
    expect(creating).toContain("取消");
  });
});

function general(overrides: Partial<BunnyGeneralSettingsViewProps> = {}): string {
  return renderToStaticMarkup(
    createElement(BunnyGeneralSettingsView, {
      preferences: { collapseRailOnEnter: false, showTasksInRail: false },
      onPreferenceChange: () => undefined,
      ...overrides,
    }),
  );
}

describe("the 通用 settings page", () => {
  it("hands both model controls to the page, and says what each one picks", () => {
    const markup = general({
      plans: { modelPresets: [], taskModel: null },
      coordinatorPicker: createElement("span", { "data-testid": "coordinator-picker" }, "M4 max"),
      taskModelPicker: createElement("span", { "data-testid": "task-model-picker" }, "M3.1-Flash high"),
    });
    expect(markup).toContain("Bunny 助手模型");
    expect(markup).toContain("Bunny 自己对话用的模型");
    expect(markup).toContain("任务模型");
    expect(markup).toContain("Bunny 派发的任务用的模型");
    expect(markup).toContain('data-testid="coordinator-picker"');
    expect(markup).toContain('data-testid="task-model-picker"');
    // The two pickers are the whole model section: no preset control the
    // official settings do not have, and nothing else that could write a model.
    expect(markup).not.toContain("模型模式");
    expect(markup).not.toContain('role="combobox"');
  });

  it("offers the way back to the default only while a task model is saved", () => {
    const saved = general({
      plans: {
        modelPresets: [],
        taskModel: { providerId: "p", modelId: "override", effort: "medium" },
      },
      onClearTaskModel: () => undefined,
    });
    expect(saved).toContain("恢复默认");
    const unset = general({
      plans: { modelPresets: [], taskModel: null },
      onClearTaskModel: () => undefined,
    });
    expect(unset).not.toContain("恢复默认");
  });

  it("carries the two layout switches as named controls", () => {
    const markup = general({
      plans: { modelPresets: [], taskModel: null },
      preferences: { collapseRailOnEnter: true, showTasksInRail: false },
    });
    expect(markup).toContain('aria-label="进入 Bunny 时收起左侧栏"');
    expect(markup).toContain('aria-label="在左侧栏显示 Bunny 任务"');
    expect(markup).toContain('aria-checked="true"');
    expect(markup).toContain('aria-checked="false"');
  });
});

describe("the task model a pick stands for", () => {
  it("carries the model's own fields, with the draft's choices applied", () => {
    const model = {
      providerId: "p",
      modelId: "m",
      variant: "thinking",
      contextLimit: 200_000,
      thinking: { effort: "low" },
    } as unknown as Parameters<typeof webuiBunnyTaskModelForPick>[0];
    expect(webuiBunnyTaskModelForPick(model)).toEqual({
      providerId: "p",
      modelId: "m",
      variant: "thinking",
      contextLimit: 200_000,
      effort: "low",
    });
    expect(webuiBunnyTaskModelForPick(model, { thinkingEffort: "max", contextLimit: 400_000 })).toEqual({
      providerId: "p",
      modelId: "m",
      variant: "thinking",
      contextLimit: 400_000,
      effort: "max",
    });
    // `null` is the picker's "back to the model's own default": no level is
    // saved, and the runtime applies its own task rule.
    const reset = webuiBunnyTaskModelForPick(model, { thinkingEffort: null });
    expect(reset).not.toHaveProperty("effort");
  });

  it("overlays the saved task model's effort and context limit onto its catalogue entry", () => {
    const catalogue = [
      {
        providerId: "minimax",
        modelId: "MiniMax-M4",
        displayName: "M4",
        selected: true,
        enabled: true,
        variant: "thinking",
        thinking: { effort: "max" },
        contextLimit: 400_000,
        effortOptions: ["low", "medium", "high", "xhigh", "max", "default"],
        contextWindowOptions: [400_000, 1_000_000],
      },
      {
        providerId: "minimax",
        modelId: "DeepSeek-Flash",
        displayName: "DeepSeek-Flash-1214",
        enabled: true,
        variant: "thinking",
        contextLimit: 400_000,
        effortOptions: ["low", "medium", "high", "xhigh", "max", "default"],
        contextWindowOptions: [400_000, 1_000_000],
      },
    ] as unknown as readonly WebuiModelEntry[];
    const entry = webuiBunnyTaskModelEntry(catalogue, {
      providerId: "minimax",
      modelId: "DeepSeek-Flash",
      variant: "thinking",
      effort: "max",
      contextLimit: 1_000_000,
    });
    expect(entry?.displayName).toBe("DeepSeek-Flash-1214");
    expect(entry?.thinking).toEqual({ effort: "max" });
    expect(entry?.contextLimit).toBe(1_000_000);
    expect(entry?.variant).toBe("thinking");
    // The base catalogue row still supplies the option lists the picker draws.
    expect(entry?.contextWindowOptions).toEqual([400_000, 1_000_000]);
    expect(entry?.effortOptions).toEqual(["low", "medium", "high", "xhigh", "max", "default"]);

    // Picking one dimension keeps the other from the saved task model.
    expect(
      webuiBunnyTaskModelForPick(entry!, { contextLimit: 400_000 }),
    ).toMatchObject({ effort: "max", contextLimit: 400_000 });
    expect(
      webuiBunnyTaskModelForPick(entry!, { thinkingEffort: "high" }),
    ).toMatchObject({ effort: "high", contextLimit: 1_000_000 });

    // A task model without saved effort/context must not inherit the root
    // selection's stored values.
    const bare = webuiBunnyTaskModelEntry(catalogue, {
      providerId: "minimax",
      modelId: "DeepSeek-Flash",
    });
    expect(bare?.thinking).toBeUndefined();
    expect(bare?.contextLimit).toBeUndefined();
    expect(
      webuiBunnyTaskModelEntry(catalogue, { providerId: "p", modelId: "missing" }),
    ).toBeUndefined();
  });
});

function readout(overrides: Partial<BunnyModelReadoutViewProps> = {}): string {
  return renderToStaticMarkup(
    createElement(BunnyModelReadoutView, {
      status: "ready",
      coordinator: { name: "M4", level: "max" },
      ...overrides,
    }),
  );
}

describe("the composer's model readout", () => {
  it("names the root's own model and its task model, and draws nothing to press", () => {
    const markup = readout({
      plans: {
        modelPresets: [],
        taskModel: { providerId: "p", modelId: "override", effort: "high" },
      },
    });
    expect(markup).toContain("主模型");
    expect(markup).toContain("任务模型");
    expect(markup).toContain("M4");
    expect(markup).toContain("max");
    expect(markup).toContain("override");
    expect(markup).toContain("high");
    // It replaces a picker: no control, nothing that opens.
    expect(markup).not.toContain("<button");
    expect(markup).not.toContain('role="combobox"');
  });

  it("shows the word alone, and keeps the two models for the hover bubble", () => {
    const markup = readout({
      plans: {
        modelPresets: [],
        taskModel: { providerId: "p", modelId: "m", effort: "high" },
      },
    });
    // The toolbar shows the word; the answer is one hover away, so it is hidden
    // until the pointer (or the keyboard) lands on it.
    expect(markup).toContain('class="webui-bunny-model-readout-word">模型<');
    expect(markup).toContain('data-webui-tooltip-visible="false"');
    // The same answer is named for anyone who is not looking at the bubble.
    expect(markup).toContain('aria-label="主模型 M4 max，任务模型 m high"');
  });

  it("names the task model the way the catalogue does, when it has a name", () => {
    const markup = readout({
      plans: {
        modelPresets: [],
        taskModel: { providerId: "p", modelId: "MiniMax-M4", variant: "thinking" },
      },
      taskName: "M4",
    });
    expect(markup).toContain(">M4<");
    expect(markup).not.toContain(">MiniMax-M4<");
  });

  it("takes the task model from the matched preset when the root saved none", () => {
    const markup = readout({ plans: { modelPresets: [preset("fast")], modelPresetId: "fast" } });
    expect(markup).toContain("fast-task");
  });

  it("says the task model follows the default when none is saved", () => {
    const markup = readout({ plans: { modelPresets: [], taskModel: null } });
    expect(markup).toContain(WEBUI_BUNNY_TASK_FOLLOWS_DEFAULT);
    // The root's own model is still named: only the task slot has nothing.
    expect(markup).toContain("M4");
  });

  it("says a first read that is still out, keeps a plan through a refresh, and says a failure", () => {
    expect(readout({ status: "idle" })).toContain(WEBUI_BUNNY_READOUT_LOADING);
    expect(readout({ status: "loading" })).toContain(WEBUI_BUNNY_READOUT_LOADING);
    const refreshing = readout({
      status: "loading",
      plans: { modelPresets: [preset("fast")], modelPresetId: "fast" },
    });
    expect(refreshing).toContain("fast-task");
    expect(refreshing).not.toContain(WEBUI_BUNNY_READOUT_LOADING);
    expect(readout({ status: "error" })).toContain(WEBUI_BUNNY_READOUT_UNREADABLE);
  });

  it("says the root's model is not known yet, without dropping the task model", () => {
    const markup = readout({
      coordinator: { name: "", level: "" },
      plans: { modelPresets: [preset("fast")], modelPresetId: "fast" },
    });
    expect(markup).toContain(WEBUI_BUNNY_MODEL_UNKNOWN);
    expect(markup).toContain("fast-task");
  });
});
