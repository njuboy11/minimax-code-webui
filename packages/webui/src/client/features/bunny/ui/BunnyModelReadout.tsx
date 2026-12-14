// The composer's read-only model readout, where the model picker would be in a
// Bunny conversation.
//
// A Bunny turn does not run on a model the composer chooses: the main
// conversation runs on the root session's own model — which is what applying a
// preset writes — and the tasks Bunny dispatches run on the root's task model.
// Both are chosen in Bunny's own settings, so where the composer would draw a
// picker that writes this session's model, it draws this instead: what the two
// actually are, as text. There is nothing to press.
//
// The two halves come from different owners and meet here: the session's model
// is the composer's own read (it is the model the picker would have shown), and
// the task model is the Bunny owner's plan. `BunnyModelReadoutView` is a pure
// render of both, so every branch is assertable through `renderToStaticMarkup`;
// this package has no jsdom. `BunnyModelReadout` is the thin part that reads the
// owner.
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

/** What the task slot says while the plan's first read is still out. */
export const WEBUI_BUNNY_READOUT_LOADING = "正在读取模型…";
/** What the task slot says when the plan could not be read. */
export const WEBUI_BUNNY_READOUT_UNREADABLE = "读不到模型方案";
/**
 * What the task slot says when the root has no task model of its own: the
 * runtime then dispatches with its own default, which this surface cannot name.
 */
export const WEBUI_BUNNY_TASK_FOLLOWS_DEFAULT = "跟随默认";
/** What a slot says while the session's own model is not known yet. */
export const WEBUI_BUNNY_MODEL_UNKNOWN = "—";

/** The session's own model, as the composer already names it. */
export interface WebuiBunnySessionModel {
  /** The model's name; empty while the catalogue has not answered. */
  readonly name: string;
  /** The level it runs at, in the scale's own words; empty when it has none. */
  readonly level: string;
}

export interface BunnyModelReadoutViewProps {
  readonly status: WebuiBunnyLoadStatus;
  readonly plans?: WebuiBunnyModelPlans;
  readonly sessionModel: WebuiBunnySessionModel;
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

/** The readout, as a pure render of the session's model and the root's plan. */
export function BunnyModelReadoutView({
  status,
  plans,
  sessionModel,
}: BunnyModelReadoutViewProps): ReactElement {
  const task = webuiBunnyTaskModel(plans);
  const taskName = webuiBunnyModelName(task);
  const taskPlaceholder =
    status === "error"
      ? WEBUI_BUNNY_READOUT_UNREADABLE
      : plans === undefined && (status === "idle" || status === "loading")
        ? WEBUI_BUNNY_READOUT_LOADING
        : WEBUI_BUNNY_TASK_FOLLOWS_DEFAULT;
  const taskText = taskName ? webuiBunnyModelSummary(task) : taskPlaceholder;
  return (
    <span
      className="webui-bunny-model-readout"
      data-testid="bunny-model-readout"
      // The names truncate from the right on a narrow composer; the hover text
      // keeps the whole answer reachable.
      title={`主模型 ${sessionModel.name || WEBUI_BUNNY_MODEL_UNKNOWN} · 任务模型 ${taskText}`}
    >
      <ModelSlot
        label="主模型"
        name={sessionModel.name}
        level={sessionModel.level}
        placeholder={WEBUI_BUNNY_MODEL_UNKNOWN}
      />
      <ModelSlot
        label="任务模型"
        name={taskName}
        level={webuiBunnyEffortLabel(task)}
        placeholder={taskPlaceholder}
      />
    </span>
  );
}

export interface BunnyModelReadoutProps {
  readonly owner: WebuiBunnyOwner;
  readonly sessionModel: WebuiBunnySessionModel;
}

/** The readout, subscribed to the owner that holds the root's plan. */
export function BunnyModelReadout({
  owner,
  sessionModel,
}: BunnyModelReadoutProps): ReactElement | null {
  const snapshot = useWebuiBunnySnapshot(owner);
  // The plan is read here rather than only when the settings dialog opens: this
  // is the surface that says what the next dispatched task runs on.
  useEffect(() => {
    void owner.loadModelPlans();
  }, [owner]);
  if (snapshot.availability !== "available") return null;
  return (
    <BunnyModelReadoutView
      status={snapshot.plansStatus}
      {...(snapshot.plans === undefined ? {} : { plans: snapshot.plans })}
      sessionModel={sessionModel}
    />
  );
}
