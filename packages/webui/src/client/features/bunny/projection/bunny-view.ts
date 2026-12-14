// The workbench and the settings page's read models.
//
// Pure projections over the wire shapes: no React, no DOM, no port. Everything
// here answers one of three questions the two surfaces ask — which rows the
// 我的事项 list shows, what a model reads as, and which choices a plan offers —
// so both surfaces cannot disagree about the same answer.
import type {
  WebuiBunnyAssignment,
  WebuiBunnyModelPlans,
  WebuiBunnyModelPreset,
  WebuiBunnyModelRef,
  WebuiBunnySpace,
} from "../../../../shared/contracts/bunny.js";

export const WEBUI_BUNNY_WORKBENCH_TITLE = "Bunny 工作台";
export const WEBUI_BUNNY_SPACES_TITLE = "我的事项";
/** What the list says when Bunny keeps no Space yet. */
export const WEBUI_BUNNY_EMPTY_TEXT = "暂无动态";
export const WEBUI_BUNNY_SEARCH_LABEL = "搜索事项";
export const WEBUI_BUNNY_NEW_SPACE_LABEL = "新建事项";
export const WEBUI_BUNNY_RENAME_SPACE_LABEL = "改名";
/** What a model slot says when the root matches no preset that names one. */
export const WEBUI_BUNNY_MODEL_UNSET = "未匹配预设";

/** One row of the 我的事项 list. */
export interface WebuiBunnySpaceRow {
  readonly id: string;
  readonly name: string;
  /** The open tasks Bunny filed under this Space. */
  readonly taskCount: number;
}

/**
 * How many open tasks each Space holds.
 *
 * An assignment without a `spaceId` belongs to no Space, so it is counted
 * nowhere: a Space row that claimed a task the runtime filed nowhere else would
 * be a number the list cannot explain.
 */
export function webuiBunnyTaskCountBySpace(
  assignments: readonly WebuiBunnyAssignment[],
): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const assignment of assignments) {
    const spaceId = assignment.spaceId;
    if (!spaceId) continue;
    counts.set(spaceId, (counts.get(spaceId) ?? 0) + 1);
  }
  return counts;
}

/** The rows the list shows for a search text; an empty text shows every Space. */
export function webuiBunnySpaceRows(
  spaces: readonly WebuiBunnySpace[],
  assignments: readonly WebuiBunnyAssignment[],
  query: string,
): readonly WebuiBunnySpaceRow[] {
  const counts = webuiBunnyTaskCountBySpace(assignments);
  const needle = query.trim().toLowerCase();
  return spaces
    .filter((space) => !needle || space.name.toLowerCase().includes(needle))
    .map((space) => ({
      id: space.id,
      name: space.name,
      taskCount: counts.get(space.id) ?? 0,
    }));
}

/** A model reference's stable identity, for a control's option value. */
export function webuiBunnyModelKey(model: WebuiBunnyModelRef | null | undefined): string {
  if (!model) return "";
  return [model.providerId, model.modelId, model.variant ?? "", model.effort ?? ""].join("/");
}

/** The model's own name, as the catalogue spells it. */
export function webuiBunnyModelName(model: WebuiBunnyModelRef | undefined): string {
  if (!model) return "";
  return model.variant ? `${model.modelId} · ${model.variant}` : model.modelId;
}

/**
 * The reasoning effort a model runs with, as the runtime spells it.
 *
 * The scale's own words, not a translated table: the composer's picker shows
 * `default / low / medium / high / xhigh / max` for the same scale (the reader
 * asked for exactly that on 2026-12-10), and a Bunny surface translating it
 * would make one effort read as two different ones.
 */
export function webuiBunnyEffortLabel(model: WebuiBunnyModelRef | undefined): string {
  return model?.effort ?? "";
}

/** The model and its effort as one line, for a read-only row. */
export function webuiBunnyModelSummary(model: WebuiBunnyModelRef | undefined): string {
  if (!model) return "";
  const effort = webuiBunnyEffortLabel(model);
  return effort ? `${webuiBunnyModelName(model)} · 推理强度 ${effort}` : webuiBunnyModelName(model);
}

/** The preset the root currently matches, when it matches one. */
export function webuiBunnyCurrentPreset(
  plans: WebuiBunnyModelPlans | undefined,
): WebuiBunnyModelPreset | undefined {
  const id = plans?.modelPresetId;
  if (!id) return undefined;
  return plans?.modelPresets.find((preset) => preset.id === id);
}

/** The model Bunny itself talks with: the matched preset's coordinator. */
export function webuiBunnyCoordinatorModel(
  plans: WebuiBunnyModelPlans | undefined,
): WebuiBunnyModelRef | undefined {
  return webuiBunnyCurrentPreset(plans)?.coordinator;
}

/**
 * The model a dispatched task takes: the root's override when it has one, and
 * the matched preset's task model otherwise.
 */
export function webuiBunnyTaskModel(
  plans: WebuiBunnyModelPlans | undefined,
): WebuiBunnyModelRef | undefined {
  const override = plans?.taskModel;
  if (override) return override;
  return webuiBunnyCurrentPreset(plans)?.task;
}

/** A preset's own display text, in the reader's locale where the runtime has one. */
export function webuiBunnyPresetLabel(
  preset: WebuiBunnyModelPreset,
  locale: string,
): string {
  const labels = preset.labels;
  const candidates = [locale, locale.split("-")[0] ?? "", "zh-CN", "zh", "en"];
  for (const candidate of candidates) {
    const label = labels[candidate];
    if (typeof label === "string" && label.trim()) return label;
  }
  const first = Object.values(labels).find((label) => typeof label === "string" && label.trim());
  return first ?? preset.id;
}

/** The option value that names "the root matches no preset". Never sent. */
export const WEBUI_BUNNY_CUSTOM_PRESET_VALUE = "__custom__";
/** The option value that names "dispatch with the preset's task model". */
export const WEBUI_BUNNY_FOLLOW_PRESET_VALUE = "__preset__";

export interface WebuiBunnyOption {
  readonly value: string;
  readonly label: string;
  /** A choice that names a state rather than a change; the control does not send it. */
  readonly inert?: boolean;
}

/**
 * The 模型模式 choices: one per preset the runtime offers, plus — only while
 * the root matches none — the option that names that state, so the trigger
 * never reads as an empty box.
 */
export function webuiBunnyPresetOptions(
  plans: WebuiBunnyModelPlans | undefined,
  locale: string,
): readonly WebuiBunnyOption[] {
  const options: WebuiBunnyOption[] = (plans?.modelPresets ?? []).map((preset) => ({
    value: preset.id,
    label: preset.available
      ? webuiBunnyPresetLabel(preset, locale)
      : `${webuiBunnyPresetLabel(preset, locale)}（当前运行时不可用）`,
  }));
  if (!plans?.modelPresetId) {
    options.push({
      value: WEBUI_BUNNY_CUSTOM_PRESET_VALUE,
      label: "自定义（未匹配预设）",
      inert: true,
    });
  }
  return options;
}

/** What the 模型模式 control shows: the matched preset, or the custom marker. */
export function webuiBunnyPresetValue(plans: WebuiBunnyModelPlans | undefined): string {
  return plans?.modelPresetId || WEBUI_BUNNY_CUSTOM_PRESET_VALUE;
}

/**
 * The 任务模型 choices: follow the preset, or one of the task models the presets
 * name. The wire carries no task-model catalogue of its own, so these are the
 * only models this control can offer.
 */
export function webuiBunnyTaskModelOptions(
  plans: WebuiBunnyModelPlans | undefined,
): readonly WebuiBunnyOption[] {
  const options: WebuiBunnyOption[] = [
    { value: WEBUI_BUNNY_FOLLOW_PRESET_VALUE, label: "跟随模型模式" },
  ];
  const seen = new Set<string>();
  for (const preset of plans?.modelPresets ?? []) {
    const key = webuiBunnyModelKey(preset.task);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    options.push({ value: key, label: webuiBunnyModelSummary(preset.task) });
  }
  const override = plans?.taskModel;
  if (override) {
    const key = webuiBunnyModelKey(override);
    if (key && !seen.has(key)) {
      seen.add(key);
      options.push({ value: key, label: webuiBunnyModelSummary(override) });
    }
  }
  return options;
}

/** What the 任务模型 control shows: the override's key, or "follow the preset". */
export function webuiBunnyTaskModelValue(plans: WebuiBunnyModelPlans | undefined): string {
  return webuiBunnyModelKey(plans?.taskModel) || WEBUI_BUNNY_FOLLOW_PRESET_VALUE;
}

/** The preset's task model for an option key, so a choice carries a whole reference. */
export function webuiBunnyTaskModelForKey(
  plans: WebuiBunnyModelPlans | undefined,
  key: string,
): WebuiBunnyModelRef | undefined {
  if (!key || key === WEBUI_BUNNY_FOLLOW_PRESET_VALUE) return undefined;
  for (const preset of plans?.modelPresets ?? []) {
    if (webuiBunnyModelKey(preset.task) === key) return preset.task;
  }
  const override = plans?.taskModel;
  return override && webuiBunnyModelKey(override) === key ? override : undefined;
}
