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
  WebuiBunnyTaskCompletion,
} from "../../../../shared/contracts/bunny.js";
import type { WebuiArtifact } from "../../../../shared/contracts/artifacts.js";
import type { WebuiModelEntry } from "../../../../shared/contracts/models.js";

export const WEBUI_BUNNY_WORKBENCH_TITLE = "Bunny 工作台";
export const WEBUI_BUNNY_SPACES_TITLE = "我的事项";
export const WEBUI_BUNNY_ACTIVITY_TITLE = "动态";
/** What the feed says while no task has moved yet. */
export const WEBUI_BUNNY_EMPTY_TEXT = "暂无动态";
/** How many lines of task activity the workbench's feed shows. */
export const WEBUI_BUNNY_ACTIVITY_LIMIT = 6;
export const WEBUI_BUNNY_SEARCH_LABEL = "搜索事项";
export const WEBUI_BUNNY_NEW_SPACE_LABEL = "新建事项";
export const WEBUI_BUNNY_RENAME_SPACE_LABEL = "改名";
/** What a model slot says when the root matches no preset that names one. */
export const WEBUI_BUNNY_MODEL_UNSET = "未匹配预设";

/** Which list a task belongs to: still to do, running, or closed. */
export type WebuiBunnyTaskGroup = "todo" | "running" | "finished";

/** One thing a task delivered, as a row's chip shows it. */
export interface WebuiBunnyTaskLink {
  readonly id: string;
  readonly label: string;
  /** The http(s) address a link artifact carries; a file has none. */
  readonly href?: string;
}

/** One task, as a row shows it. */
export interface WebuiBunnyTaskRow {
  readonly sessionId: string;
  readonly title: string;
  readonly state: string;
  readonly group: WebuiBunnyTaskGroup;
  /** 待办 / 进行中 / 已完成 / … — what the row says the task is doing. */
  readonly statusLabel: string;
  /** The moment the row's time is: when it closed, else when it last moved. */
  readonly at?: number;
  readonly waitingDetail?: string;
  readonly errorMessage?: string;
  readonly links: readonly WebuiBunnyTaskLink[];
}

/** One row of the 我的事项 list, with what expanding it shows. */
export interface WebuiBunnySpaceRow {
  readonly id: string;
  readonly name: string;
  readonly goal?: string;
  readonly updatedAt?: number;
  /** Every task the Space holds, open and closed alike. */
  readonly taskCount: number;
  readonly todoTasks: readonly WebuiBunnyTaskRow[];
  readonly runningTasks: readonly WebuiBunnyTaskRow[];
  readonly finishedTasks: readonly WebuiBunnyTaskRow[];
  /** What the Space's tasks delivered, newest first. */
  readonly assets: readonly WebuiArtifact[];
}

/**
 * How many tasks each Space holds — open and closed alike, since the list reads
 * every task the runtime still keeps.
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

/** The closed states: a round that ended, whether or not anyone closed the task. */
const FINISHED_STATES: ReadonlySet<string> = new Set(["completed", "failed", "stopped"]);
/** The states that wait for someone rather than run. */
const TODO_STATES: ReadonlySet<string> = new Set([
  "queued",
  "waiting_approval",
  "waiting_answer",
]);

/** Which list a task belongs to. A closed task is finished whatever its last state said. */
export function webuiBunnyTaskGroup(task: WebuiBunnyAssignment): WebuiBunnyTaskGroup {
  if (task.completion || FINISHED_STATES.has(task.state)) return "finished";
  if (TODO_STATES.has(task.state)) return "todo";
  return "running";
}

/** What a row says the task is doing. */
export function webuiBunnyTaskStatusLabel(task: WebuiBunnyAssignment): string {
  const completion = task.completion;
  if (completion) {
    if (completion.state === "completed") return "已完成";
    if (completion.state === "cancelled") return "已取消";
    if (completion.state === "taken_over") return "已接管";
    return "已结束";
  }
  // The flags say what the reader is waiting for, which the bare state cannot.
  if (task.awaitingConclusion) return "等 Bunny 核对";
  if (task.verdictReviewing) return "正在检查结果";
  if (task.reviewing) return "Bunny 核对中";
  if (task.state === "queued") return "待办";
  if (task.state === "running") return "进行中";
  if (task.state === "waiting_approval") return "等待授权";
  if (task.state === "waiting_answer") return "等待回答";
  if (task.state === "completed") return "已完成";
  if (task.state === "failed") return "失败";
  if (task.state === "stopped") return "已停止";
  if (task.state === "review_failed") return "核对失败";
  return task.state;
}

/** What a task delivered, as its row's chips: the catalog's entries for that Session. */
export function webuiBunnyTaskLinks(
  task: WebuiBunnyAssignment,
  assets: readonly WebuiArtifact[],
): readonly WebuiBunnyTaskLink[] {
  return assets
    .filter((asset) => asset.sessionId === task.sessionId)
    .map((asset) => ({
      id: asset.id,
      label: asset.name,
      ...(asset.category === "link" && /^https?:/i.test(asset.path) ? { href: asset.path } : {}),
    }));
}

/** One task as a row shows it. */
export function webuiBunnyTaskRow(
  task: WebuiBunnyAssignment,
  assets: readonly WebuiArtifact[],
): WebuiBunnyTaskRow {
  return {
    sessionId: task.sessionId,
    title: task.title,
    state: task.state,
    group: webuiBunnyTaskGroup(task),
    statusLabel: webuiBunnyTaskStatusLabel(task),
    ...(task.completion?.at ?? task.turnEndedAt ?? task.updatedAtMs
      ? { at: task.completion?.at ?? task.turnEndedAt ?? task.updatedAtMs }
      : {}),
    ...(task.waitingDetail === undefined ? {} : { waitingDetail: task.waitingDetail }),
    ...(task.errorMessage === undefined ? {} : { errorMessage: task.errorMessage }),
    links: webuiBunnyTaskLinks(task, assets),
  };
}

/** Tasks newest first, by the moment their row is timed at. */
function byRowTime(
  left: WebuiBunnyTaskRow,
  right: WebuiBunnyTaskRow,
): number {
  return (right.at ?? 0) - (left.at ?? 0);
}

/**
 * The rows the list shows for a search text; an empty text shows every Space.
 *
 * A row carries what expanding it shows — the Space's three task lists and what
 * its tasks delivered — so the panel renders a row without a second read per
 * Space. The Space's own brief (goal + summary) is the detail read's answer and
 * is not here.
 */
export function webuiBunnySpaceRows(
  spaces: readonly WebuiBunnySpace[],
  assignments: readonly WebuiBunnyAssignment[],
  assets: readonly WebuiArtifact[],
  query: string,
): readonly WebuiBunnySpaceRow[] {
  const needle = query.trim().toLowerCase();
  return spaces
    .filter((space) => !needle || space.name.toLowerCase().includes(needle))
    .map((space) => {
      const mine = assignments.filter((task) => task.spaceId === space.id);
      const rows = mine.map((task) => webuiBunnyTaskRow(task, assets));
      const spaceAssets = assets
        .filter((asset) => asset.spaceId === space.id)
        .slice()
        .sort((left, right) => right.deliveredAtMs - left.deliveredAtMs);
      return {
        id: space.id,
        name: space.name,
        ...(space.goal === undefined ? {} : { goal: space.goal }),
        ...(space.updatedAt === undefined ? {} : { updatedAt: space.updatedAt }),
        taskCount: mine.length,
        todoTasks: rows.filter((row) => row.group === "todo").sort(byRowTime),
        runningTasks: rows.filter((row) => row.group === "running").sort(byRowTime),
        finishedTasks: rows.filter((row) => row.group === "finished").sort(byRowTime),
        assets: spaceAssets,
      };
    });
}

/** The context.md heading whose section a row and a detail page show as the Space's progress. */
export const WEBUI_BUNNY_PROGRESS_HEADING = "最新进展";

/**
 * One `## ` section of a Space's context summary, trimmed; `""` when it has none.
 *
 * The summary is Bunny's own document — sections in its own order, some of them
 * empty — so a surface that shows one section reads it out rather than rendering
 * the whole file.
 */
export function webuiBunnyContextSection(summary: string, heading: string): string {
  const lines = summary.split(/\r?\n/);
  const collected: string[] = [];
  let inside = false;
  for (const line of lines) {
    const match = /^##\s+(.*)$/.exec(line.trim());
    if (match) {
      if (inside) break;
      inside = (match[1] ?? "").trim() === heading;
      continue;
    }
    if (inside) collected.push(line);
  }
  return collected.join("\n").trim();
}

/** The Space's own account of where it stands. */
export function webuiBunnyLatestProgress(summary: string): string {
  return webuiBunnyContextSection(summary, WEBUI_BUNNY_PROGRESS_HEADING);
}

/**
 * One entry in the workbench's 动态 feed.
 *
 * The feed reads the lifecycle moments each task already carries — when it was
 * dispatched, when its round started and ended, and when it was closed — so it
 * is real state rather than a placeholder, and it needs no second read.
 */
export interface WebuiBunnyActivityItem {
  readonly id: string;
  readonly kind: "dispatched" | "started" | "ended" | "closed";
  readonly at: number;
  readonly sessionId: string;
  readonly title: string;
  readonly spaceId?: string;
  readonly spaceName?: string;
  readonly text: string;
}

function bunnyCompletionActivityLabel(completion: WebuiBunnyTaskCompletion): string {
  if (completion.state === "completed") return "已完成";
  if (completion.state === "cancelled") return "已取消";
  if (completion.state === "taken_over") return "已接管";
  return "已结束";
}

/** How many lifecycle entries the feed has in total; the collapsed line counts all of them. */
export function webuiBunnyActivityCount(
  assignments: readonly WebuiBunnyAssignment[],
): number {
  let count = 0;
  for (const task of assignments) {
    if (task.createdAtMs !== undefined) count += 1;
    if (task.turnStartedAt !== undefined) count += 1;
    if (task.turnEndedAt !== undefined) count += 1;
    if (task.completion?.at !== undefined) count += 1;
  }
  return count;
}

/** The task activity the 动态 feed shows, newest first, capped at `limit`. */
export function webuiBunnyActivity(
  spaces: readonly WebuiBunnySpace[],
  assignments: readonly WebuiBunnyAssignment[],
  limit = WEBUI_BUNNY_ACTIVITY_LIMIT,
): readonly WebuiBunnyActivityItem[] {
  const spaceNames = new Map(spaces.map((space) => [space.id, space.name] as const));
  const items: WebuiBunnyActivityItem[] = [];
  for (const task of assignments) {
    const title = task.title || task.sessionId;
    const spaceId = task.spaceId;
    const spaceName = spaceId ? spaceNames.get(spaceId) : undefined;
    const base = {
      sessionId: task.sessionId,
      title,
      ...(spaceId ? { spaceId } : {}),
      ...(spaceName ? { spaceName } : {}),
    };
    if (task.createdAtMs !== undefined) {
      items.push({
        ...base,
        id: `${task.sessionId}:dispatched`,
        kind: "dispatched",
        at: task.createdAtMs,
        text: `派发了任务「${title}」`,
      });
    }
    if (task.turnStartedAt !== undefined) {
      items.push({
        ...base,
        id: `${task.sessionId}:started`,
        kind: "started",
        at: task.turnStartedAt,
        text: `开始执行任务「${title}」`,
      });
    }
    if (task.turnEndedAt !== undefined) {
      items.push({
        ...base,
        id: `${task.sessionId}:ended`,
        kind: "ended",
        at: task.turnEndedAt,
        text: `任务「${title}」结束一轮`,
      });
    }
    if (task.completion?.at !== undefined) {
      items.push({
        ...base,
        id: `${task.sessionId}:closed`,
        kind: "closed",
        at: task.completion.at,
        text: `结案：任务「${title}」${bunnyCompletionActivityLabel(task.completion)}`,
      });
    }
  }
  return items
    .sort((left, right) => right.at - left.at || left.id.localeCompare(right.id))
    .slice(0, Math.max(0, limit));
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/**
 * A row's time, the way the workbench writes it: an age while the moment is
 * today ("3小时前"), "昨天 21:07" for yesterday, and a date once it is older.
 *
 * The day is the calendar's, not a 24-hour window: a task that closed at 21:07
 * yesterday reads as "昨天 21:07" this morning, however few hours ago that was.
 * A clock skewed behind the timestamp reads as "刚刚" rather than as a negative
 * age.
 */
export function webuiBunnyTimeLabel(at: number | undefined, now: number): string {
  if (at === undefined) return "";
  const age = now - at;
  if (age < MINUTE_MS) return "刚刚";
  const date = new Date(at);
  if (isSameDay(date, new Date(now))) {
    if (age < HOUR_MS) return `${Math.floor(age / MINUTE_MS)}分钟前`;
    return `${Math.floor(age / HOUR_MS)}小时前`;
  }
  const clock = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  if (isSameDay(date, new Date(now - DAY_MS))) return `昨天 ${clock}`;
  return `${date.getMonth() + 1}月${date.getDate()}日 ${clock}`;
}

function isSameDay(left: Date, right: Date): boolean {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  );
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

/**
 * The catalogue entry a task-model picker shows, overlaid with the saved task
 * model's own variant, effort and context limit.
 *
 * The catalogue entry the picker receives is the root session's view: only its
 * selected model carries the session's stored thinking and context window, so a
 * task model that is not the root's model would otherwise read as `default`
 * with the catalogue's default context window. Overlaying the task model's own
 * fields makes the picker show what the task will actually run with; the base
 * entry still supplies the display name and the model's option lists.
 */
export function webuiBunnyTaskModelEntry(
  models: readonly WebuiModelEntry[],
  taskModel: WebuiBunnyModelRef | undefined,
): WebuiModelEntry | undefined {
  if (!taskModel) return undefined;
  const base = models.find(
    (model) => model.providerId === taskModel.providerId && model.modelId === taskModel.modelId,
  );
  if (!base) return undefined;
  const {
    variant: _baseVariant,
    thinking: _baseThinking,
    contextLimit: _baseContextLimit,
    ...rest
  } = base;
  return {
    ...rest,
    ...(taskModel.variant !== undefined ? { variant: taskModel.variant } : {}),
    ...(taskModel.effort !== undefined ? { thinking: { effort: taskModel.effort } } : {}),
    ...(taskModel.contextLimit !== undefined ? { contextLimit: taskModel.contextLimit } : {}),
  };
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
