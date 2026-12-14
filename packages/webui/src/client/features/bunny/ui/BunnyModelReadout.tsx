// The composer's read-only model readout, where the model picker would be in a
// Bunny conversation.
//
// A Bunny turn does not run on a model the composer chooses. Bunny's own
// conversation runs on the **root session's** model — applying a preset writes
// it there, and Bunny's settings pick it directly — and the tasks Bunny
// dispatches run on the root's **task model**. Both are chosen in Bunny's own
// settings, so where the composer would draw a picker that writes *this*
// session's model, it draws what the two actually are. There is nothing to
// press.
//
// Both halves are live, which is the whole point of drawing them: the task
// model is the Bunny owner's plan, which republishes after every write the
// settings page makes, and the coordinator is the models owner's entry for the
// root session, which re-reads after its own write. Nothing here waits for a
// refresh.
//
// `BunnyModelReadoutView` is a pure render of the two, so every branch is
// assertable through `renderToStaticMarkup`; this package has no jsdom.
// `BunnyModelReadout` is the thin part that reads the two owners.
import { useEffect, type ReactElement } from "react";

import type { WebuiBunnyLoadStatus, WebuiBunnyOwner } from "../application/bunny-owner.js";
import { useWebuiBunnySnapshot } from "../bindings/use-bunny-snapshot.js";
import type { WebuiBunnyModelPlans } from "../../../../shared/contracts/bunny.js";
import {
  webuiBunnyEffortLabel,
  webuiBunnyModelName,
  webuiBunnyModelSummary,
  webuiBunnyTaskModel,
} from "../projection/bunny-view.js";
import { useWebuiModelsWorkflows, useWebuiModelsWorkflowsState } from "../../../bindings/use-query-state.js";
import { chipLevelLabel, resolveEffortOptions } from "../../models/projection/thinking-control.public.js";

/** What the task slot says while the plan's first read is still out. */
export const WEBUI_BUNNY_READOUT_LOADING = "正在读取模型…";
/** What the task slot says when the plan could not be read. */
export const WEBUI_BUNNY_READOUT_UNREADABLE = "读不到模型方案";
/**
 * What the task slot says when no task model is saved: the runtime then
 * dispatches with its own default, which this surface cannot name.
 */
export const WEBUI_BUNNY_TASK_FOLLOWS_DEFAULT = "跟随默认";
/** What a slot says while its model is not known yet. */
export const WEBUI_BUNNY_MODEL_UNKNOWN = "—";

/** One model, as the readout names it. */
export interface WebuiBunnyReadoutModel {
  /** The model's name; empty while it is not known yet. */
  readonly name: string;
  /** The level it runs at, in the scale's own words; empty when it has none. */
  readonly level: string;
}

export interface BunnyModelReadoutViewProps {
  readonly status: WebuiBunnyLoadStatus;
  readonly plans?: WebuiBunnyModelPlans;
  /** The root session's own model — Bunny's assistant model. */
  readonly coordinator: WebuiBunnyReadoutModel;
  /**
   * The catalogue's own name for the task model, when it has one. The wire
   * carries the model id, and the settings picker shows the catalogue's name;
   * one model must not read as two.
   */
  readonly taskName?: string;
}

/** One slot: the label, then the model and its level — or why there is none. */
function ModelSlot({
  label,
  name,
  level,
  placeholder,
}: {
  readonly label: string;
  readonly name: string;
  readonly level: string;
  readonly placeholder: string;
}): ReactElement {
  return (
    <span className="webui-bunny-model-readout-item">
      <span className="webui-bunny-model-readout-label">{label}</span>
      {name ? (
        <>
          <span className="webui-bunny-model-readout-name">{name}</span>
          {level ? <span className="webui-bunny-model-readout-effort">{level}</span> : null}
        </>
      ) : (
        <span className="webui-bunny-model-readout-unset">{placeholder}</span>
      )}
    </span>
  );
}

/** The readout, as a pure render of the root's two models. */
export function BunnyModelReadoutView({
  status,
  plans,
  coordinator,
  taskName,
}: BunnyModelReadoutViewProps): ReactElement {
  const task = webuiBunnyTaskModel(plans);
  const taskKnown = webuiBunnyModelName(task);
  const taskDisplay = taskKnown ? (taskName ?? taskKnown) : "";
  const taskPlaceholder =
    status === "error"
      ? WEBUI_BUNNY_READOUT_UNREADABLE
      : plans === undefined && (status === "idle" || status === "loading")
        ? WEBUI_BUNNY_READOUT_LOADING
        : WEBUI_BUNNY_TASK_FOLLOWS_DEFAULT;
  const taskText = taskKnown ? webuiBunnyModelSummary(task) : taskPlaceholder;
  return (
    <span
      className="webui-bunny-model-readout"
      data-testid="bunny-model-readout"
      // The names truncate from the right on a narrow composer; the hover text
      // keeps the whole answer reachable.
      title={`主模型 ${coordinator.name || WEBUI_BUNNY_MODEL_UNKNOWN} · 任务模型 ${taskText}`}
    >
      <ModelSlot
        label="主模型"
        name={coordinator.name}
        level={coordinator.level}
        placeholder={WEBUI_BUNNY_MODEL_UNKNOWN}
      />
      <ModelSlot
        label="任务模型"
        name={taskDisplay}
        level={webuiBunnyEffortLabel(task)}
        placeholder={taskPlaceholder}
      />
    </span>
  );
}

export interface BunnyModelReadoutProps {
  readonly owner: WebuiBunnyOwner;
}

/** The readout, subscribed to the two owners that hold the root's models. */
export function BunnyModelReadout({ owner }: BunnyModelReadoutProps): ReactElement | null {
  const snapshot = useWebuiBunnySnapshot(owner);
  const modelsWorkflows = useWebuiModelsWorkflows();
  // The subscription, not the value: the models owner publishes on every
  // catalogue commit, and this reads the root session's own entry below.
  useWebuiModelsWorkflowsState();
  const rootSessionId = snapshot.root?.mainSessionId;
  // The plan is read here rather than only when the settings dialog opens: this
  // is the surface that says what the next dispatched task runs on.
  useEffect(() => {
    void owner.loadModelPlans();
  }, [owner]);
  useEffect(() => {
    if (rootSessionId) void modelsWorkflows?.acquireModels(rootSessionId);
  }, [modelsWorkflows, rootSessionId]);
  if (snapshot.availability !== "available") return null;
  const catalogue = rootSessionId ? (modelsWorkflows?.readModelsFor(rootSessionId).value ?? []) : [];
  const entry = catalogue.find((model) => model.selected);
  const task = webuiBunnyTaskModel(snapshot.plans);
  const taskEntry = task
    ? catalogue.find(
        (model) => model.providerId === task.providerId && model.modelId === task.modelId,
      )
    : undefined;
  const coordinator: WebuiBunnyReadoutModel = {
    name: entry ? (entry.displayName ?? `${entry.providerId}/${entry.modelId}`) : "",
    level: entry ? chipLevelLabel(resolveEffortOptions(entry), entry.thinking?.effort) : "",
  };
  return (
    <BunnyModelReadoutView
      status={snapshot.plansStatus}
      {...(snapshot.plans === undefined ? {} : { plans: snapshot.plans })}
      coordinator={coordinator}
      {...(taskEntry?.displayName === undefined ? {} : { taskName: taskEntry.displayName })}
    />
  );
}
