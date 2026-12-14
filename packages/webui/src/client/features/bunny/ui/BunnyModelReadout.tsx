// The composer's model readout, where the model picker would be in a Bunny
// conversation.
//
// A Bunny turn does not run on a model the composer chooses. Bunny's own
// conversation runs on the **root session's** model — applying a preset writes
// it there, and Bunny's settings pick it directly — and the tasks Bunny
// dispatches run on the root's **task model**. Both are chosen in Bunny's own
// settings, so where the composer would draw a picker that writes *this*
// session's model, it draws the word 模型 and says what the two are when the
// pointer (or the keyboard) lands on it. There is nothing to press.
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
import { useEffect, useState, type ReactElement } from "react";

import { WebuiTooltip } from "../../../ui/page.js";
import type { WebuiBunnyLoadStatus, WebuiBunnyOwner } from "../application/bunny-owner.js";
import { useWebuiBunnySnapshot } from "../bindings/use-bunny-snapshot.js";
import type { WebuiBunnyModelPlans } from "../../../../shared/contracts/bunny.js";
import {
  webuiBunnyEffortLabel,
  webuiBunnyModelName,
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
/** The word the composer shows; the two models are one hover away. */
export const WEBUI_BUNNY_READOUT_WORD = "模型";

export interface BunnyModelReadoutViewProps {
  readonly status: WebuiBunnyLoadStatus;
  readonly plans?: WebuiBunnyModelPlans;
  /** The root session's own model — Bunny's assistant model. */
  readonly coordinator: { readonly name: string; readonly level: string };
  /**
   * The catalogue's own name for the task model, when it has one. The wire
   * carries the model id, and the settings picker shows the catalogue's name;
   * one model must not read as two.
   */
  readonly taskName?: string;
}

/** One line of the bubble: what the slot is, and what it runs. */
function ReadoutRow({ label, value }: { readonly label: string; readonly value: string }): ReactElement {
  return (
    <span className="webui-bunny-model-readout-row">
      <span className="webui-bunny-model-readout-key">{label}</span>
      <span className="webui-bunny-model-readout-value">{value}</span>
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
  const [hovered, setHovered] = useState(false);
  const task = webuiBunnyTaskModel(plans);
  const taskKnown = webuiBunnyModelName(task);
  const taskText = taskKnown
    ? [taskName ?? taskKnown, webuiBunnyEffortLabel(task)].filter(Boolean).join(" ")
    : status === "error"
      ? WEBUI_BUNNY_READOUT_UNREADABLE
      : plans === undefined && (status === "idle" || status === "loading")
        ? WEBUI_BUNNY_READOUT_LOADING
        : WEBUI_BUNNY_TASK_FOLLOWS_DEFAULT;
  const coordinatorText = coordinator.name
    ? [coordinator.name, coordinator.level].filter(Boolean).join(" ")
    : WEBUI_BUNNY_MODEL_UNKNOWN;
  return (
    <span
      className="webui-bunny-model-readout"
      data-testid="bunny-model-readout"
      // Hover answers, and so does focus: the answer is not only for a pointer.
      tabIndex={0}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      // The bubble is the visible answer; this is the same answer for anyone
      // who is not looking at it.
      aria-label={`主模型 ${coordinatorText}，任务模型 ${taskText}`}
    >
      <span className="webui-bunny-model-readout-word">{WEBUI_BUNNY_READOUT_WORD}</span>
      <WebuiTooltip
        as="span"
        visible={hovered}
        className="webui-bunny-model-readout-bubble"
        aria-hidden="true"
      >
        <ReadoutRow label="主模型" value={coordinatorText} />
        <ReadoutRow label="任务模型" value={taskText} />
      </WebuiTooltip>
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
  return (
    <BunnyModelReadoutView
      status={snapshot.plansStatus}
      {...(snapshot.plans === undefined ? {} : { plans: snapshot.plans })}
      coordinator={{
        name: entry ? (entry.displayName ?? `${entry.providerId}/${entry.modelId}`) : "",
        level: entry ? chipLevelLabel(resolveEffortOptions(entry), entry.thinking?.effort) : "",
      }}
      {...(taskEntry?.displayName === undefined ? {} : { taskName: taskEntry.displayName })}
    />
  );
}
