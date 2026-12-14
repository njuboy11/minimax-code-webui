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
  webuiBunnyCoordinatorModel,
  webuiBunnyEffortLabel,
  webuiBunnyModelKey,
  webuiBunnyModelSummary,
  webuiBunnyPresetLabel,
  webuiBunnyPresetOptions,
  webuiBunnyPresetValue,
  webuiBunnySpaceRows,
  webuiBunnyTaskCountBySpace,
  webuiBunnyTaskModel,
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

const assignments: readonly WebuiBunnyAssignment[] = [
  { sessionId: "a1", title: "写发布说明", state: "running", spaceId: "s1" },
  { sessionId: "a2", title: "约面试", state: "queued", spaceId: "s1" },
  { sessionId: "a3", title: "没有归类", state: "queued" },
];

const spaces = [
  { id: "s1", name: "发布" },
  { id: "s2", name: "招聘" },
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
  it("counts the open tasks each Space holds", () => {
    expect([...webuiBunnyTaskCountBySpace(assignments).entries()]).toEqual([
      ["s1", 2],
    ]);
    expect(webuiBunnySpaceRows(spaces, assignments, "")).toEqual([
      { id: "s1", name: "发布", taskCount: 2 },
      { id: "s2", name: "招聘", taskCount: 0 },
    ]);
  });

  it("filters by name, ignoring case and the edges of the query", () => {
    expect(webuiBunnySpaceRows(spaces, assignments, "  招 ")).toEqual([
      { id: "s2", name: "招聘", taskCount: 0 },
    ]);
    expect(webuiBunnySpaceRows(spaces, assignments, "没有这个")).toEqual([]);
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
      onStartRename: () => undefined,
      onCancelRename: () => undefined,
      onRename: async () => true,
      ...overrides,
    }),
  );
}

describe("the workbench panel", () => {
  it("says 暂无动态 when Bunny keeps no Space", () => {
    const markup = workbench();
    expect(markup).toContain("Bunny 工作台");
    expect(markup).toContain("我的事项");
    expect(markup).toContain("暂无动态");
    expect(markup).toContain('aria-label="Bunny 设置"');
    expect(markup).toContain('aria-label="收起工作台"');
    expect(markup).toContain('aria-label="新建事项"');
    expect(markup).toContain('aria-label="搜索事项"');
  });

  it("shows each Space with the tasks it holds, and names the one selected", () => {
    const markup = workbench({
      rows: [
        { id: "s1", name: "发布", taskCount: 2 },
        { id: "s2", name: "招聘", taskCount: 0 },
      ],
      selectedSpaceId: "s1",
    });
    expect(markup).toContain("发布");
    expect(markup).toContain("2 个任务");
    expect(markup).toContain("0 个任务");
    expect(markup).toContain('aria-current="page"');
    expect(markup).toContain('aria-label="改名：发布"');
    expect(markup).not.toContain("暂无动态");
  });

  it("keeps its header and drops its body when it is collapsed", () => {
    const markup = workbench({ open: false, rows: [{ id: "s1", name: "发布", taskCount: 1 }] });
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

  it("opens a name field for a new Space, and for a rename in place", () => {
    const creating = workbench({ creating: true });
    expect(creating).toContain('aria-label="新建事项"');
    expect(creating).toContain("创建");
    expect(creating).toContain("取消");
    const renaming = workbench({
      rows: [{ id: "s1", name: "发布", taskCount: 0 }],
      renamingId: "s1",
    });
    expect(renaming).toContain('aria-label="改名：发布"');
    expect(renaming).toContain('value="发布"');
    expect(renaming).toContain("保存");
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
