// The Bunny settings: 通用 / 远程 / 插件.
//
// The 通用 page is where Bunny's two models are chosen — the assistant model
// (the Bunny root session's own model, with its thinking level) and the task
// model (what a dispatched task runs on, with its own level). Both are free
// picks from the runtime's catalogue, exactly as the official settings offer
// them; the preset row above them is only a shortcut the runtime ships when it
// has presets to offer.
//
// The 通用 page is a pure render of the plan plus the two controls it is handed,
// so its branches are assertable through `renderToStaticMarkup` — including the
// one the runtime is in today, where no preset is offered at all. The two other
// tabs are the client's existing panels, handed in as nodes: this business does
// not reach into another one for them.
import { useEffect, useId, useState, type ReactElement, type ReactNode } from "react";

import { WebuiButton } from "../../../ui/button.js";
import { WebuiSelectMenu } from "../../../ui/field.js";
import { FeedbackBusy, FeedbackEmpty } from "../../../ui/feedback.js";
import { WebuiSegmentedControl, type WebuiSegmentedControlOption } from "../../../ui/segmented-control.js";
import {
  SettingsDivider,
  SettingsPage,
  SettingsRow,
  SettingsSection,
} from "../../../ui/settings-layout.js";
import { ToggleSwitch } from "../../../ui/ToggleSwitch.js";
import { WebuiDialog } from "../../../ui/dialog.js";
import { useWebuiToast } from "../../../ui/toast.js";
import { useWebuiModelsWorkflows, useWebuiModelsWorkflowsState } from "../../../bindings/use-query-state.js";
import { WebuiModelPicker } from "../../models/ui/ModelPicker.public.js";
import { buildWebuiModelSelectionRequest } from "../../models/contracts/model-selection.js";
import type { WebuiModelPickerDraft } from "../../models/contracts/model-view.js";
import { chipLevelLabel, resolveEffortOptions } from "../../models/projection/thinking-control.public.js";
import type { WebuiModelEntry } from "../../../../shared/contracts/models.js";
import { useWebuiBunnySnapshot } from "../bindings/use-bunny-snapshot.js";
import {
  readWebuiBunnyModelPresets,
  type WebuiBunnyLoadStatus,
  type WebuiBunnyMutation,
  type WebuiBunnyOwner,
} from "../application/bunny-owner.js";
import type {
  WebuiBunnyModelPlans,
  WebuiBunnyModelRef,
} from "../../../../shared/contracts/bunny.js";
import type {
  WebuiBunnyPreferenceKey,
  WebuiBunnyPreferences,
} from "../projection/bunny-preferences.js";
import {
  WEBUI_BUNNY_CUSTOM_PRESET_VALUE,
  WEBUI_BUNNY_MODEL_UNSET,
  webuiBunnyEffortLabel,
  webuiBunnyModelSummary,
  webuiBunnyPresetOptions,
  webuiBunnyPresetValue,
  webuiBunnyTaskModel,
} from "../projection/bunny-view.js";

export type WebuiBunnySettingsTab = "general" | "remote" | "plugins";

const TABS: readonly WebuiSegmentedControlOption<WebuiBunnySettingsTab>[] = [
  { value: "general", label: "通用" },
  { value: "remote", label: "远程" },
  { value: "plugins", label: "插件" },
];

/** What the task-model control shows when nothing is saved. */
export const WEBUI_BUNNY_TASK_MODEL_UNSET = "跟随默认";
/** What the task-model control shows when the saved model could not be read. */
export const WEBUI_BUNNY_TASK_MODEL_UNREADABLE = "读不到模型方案";

/**
 * The task model a pick stands for: the catalogue model with the draft's own
 * choices applied, in the shape the runtime saves.
 */
export function webuiBunnyTaskModelForPick(
  model: WebuiModelEntry,
  draft: WebuiModelPickerDraft = {},
): WebuiBunnyModelRef {
  const variant = draft.variant !== undefined ? draft.variant : model.variant;
  const contextLimit =
    draft.contextLimit !== undefined
      ? draft.contextLimit
      : typeof model.contextLimit === "number"
        ? model.contextLimit
        : undefined;
  // `null` is the picker's "back to the model's own default", and a task model
  // without a level takes the runtime's own task rule.
  const effort =
    draft.thinkingEffort === undefined
      ? model.thinking?.effort
      : (draft.thinkingEffort ?? undefined);
  return {
    providerId: model.providerId,
    modelId: model.modelId,
    ...(variant !== undefined ? { variant } : {}),
    ...(contextLimit !== undefined ? { contextLimit } : {}),
    ...(effort ? { effort } : {}),
  };
}

export interface BunnyGeneralSettingsViewProps {
  readonly status: WebuiBunnyLoadStatus;
  readonly plans?: WebuiBunnyModelPlans;
  /** The reader's locale, for a preset's own display text. */
  readonly locale: string;
  readonly preferences: WebuiBunnyPreferences;
  readonly onPreferenceChange: (key: WebuiBunnyPreferenceKey, value: boolean) => void;
  readonly onApplyPreset: (presetId: string) => void;
  readonly onReload: () => void;
  /** The Bunny 助手模型 control: the root session's own model and its level. */
  readonly coordinatorPicker?: ReactNode;
  /** The 任务模型 control: the model a dispatched task runs on, and its level. */
  readonly taskModelPicker?: ReactNode;
  /** Clears the saved task model, so tasks follow the runtime's own default. */
  readonly onClearTaskModel?: () => void;
}

/** The 通用 page, as a pure render of a plan, two controls and two preferences. */
export function BunnyGeneralSettingsView(props: BunnyGeneralSettingsViewProps): ReactElement {
  const base = useId();
  const presetLabelId = `${base}-preset-label`;
  const plans = props.plans;
  const presets = readWebuiBunnyModelPresets(plans);
  const loading = props.status === "idle" || props.status === "loading";
  const unreadable = props.status === "error";
  // A preset row is drawn only when the runtime offers one to apply: an empty
  // dropdown would invite a press the host can only refuse.
  const presetChoices = presets.length > 0;
  const taskModel = webuiBunnyTaskModel(plans);
  return (
    <SettingsPage testId="bunny-settings-general">
      <SettingsSection title="模型" testId="bunny-settings-models">
        {loading ? (
          <SettingsRow title="模型模式" description="正在读取模型方案">
            <FeedbackBusy label="正在读取模型方案" />
          </SettingsRow>
        ) : unreadable ? (
          <SettingsRow title="模型模式" description="暂时读不到模型方案">
            <WebuiButton variant="quiet-secondary" size="compact" onClick={props.onReload}>
              重新读取
            </WebuiButton>
          </SettingsRow>
        ) : presetChoices ? (
          <SettingsRow
            title={<span id={presetLabelId}>模型模式</span>}
            description="一次套用总控与任务两组模型"
            testId="bunny-preset-row"
          >
            <WebuiSelectMenu
              id={`${base}-preset-select`}
              labelId={presetLabelId}
              options={webuiBunnyPresetOptions(plans, props.locale)}
              value={webuiBunnyPresetValue(plans)}
              onChange={(value) => {
                if (value === WEBUI_BUNNY_CUSTOM_PRESET_VALUE) return;
                props.onApplyPreset(value);
              }}
              className="webui-bunny-select"
            />
          </SettingsRow>
        ) : null}
        {presetChoices || loading || unreadable ? <SettingsDivider /> : null}
        <SettingsRow
          title="Bunny 助手模型"
          description="Bunny 自己对话用的模型"
          testId="bunny-coordinator-row"
        >
          {props.coordinatorPicker ?? <span className="webui-bunny-note">{WEBUI_BUNNY_MODEL_UNSET}</span>}
        </SettingsRow>
        <SettingsDivider />
        <SettingsRow
          title="任务模型"
          description="Bunny 派发的任务用的模型"
          testId="bunny-task-model-row"
        >
          <span className="webui-bunny-task-model-control">
            {props.taskModelPicker ?? <span className="webui-bunny-note">{WEBUI_BUNNY_TASK_MODEL_UNSET}</span>}
            {taskModel && props.onClearTaskModel ? (
              <WebuiButton variant="quiet-secondary" size="compact" onClick={props.onClearTaskModel}>
                恢复默认
              </WebuiButton>
            ) : null}
          </span>
        </SettingsRow>
      </SettingsSection>
      <SettingsSection title="布局" testId="bunny-settings-layout">
        <SettingsRow title="进入 Bunny 时收起左侧栏" description="把更多空间留给对话">
          <ToggleSwitch
            checked={props.preferences.collapseRailOnEnter}
            label="进入 Bunny 时收起左侧栏"
            testId="bunny-collapse-rail"
            onChange={(checked) => props.onPreferenceChange("collapseRailOnEnter", checked)}
          />
        </SettingsRow>
        <SettingsDivider />
        <SettingsRow title="在左侧栏显示 Bunny 任务" description="在 Bunny 条目下列出进行中的任务">
          <ToggleSwitch
            checked={props.preferences.showTasksInRail}
            label="在左侧栏显示 Bunny 任务"
            testId="bunny-rail-tasks"
            onChange={(checked) => props.onPreferenceChange("showTasksInRail", checked)}
          />
        </SettingsRow>
      </SettingsSection>
    </SettingsPage>
  );
}

export interface BunnySettingsDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly owner: WebuiBunnyOwner;
  readonly portalTarget: HTMLElement | null;
  readonly preferences: WebuiBunnyPreferences;
  readonly onPreferenceChange: (key: WebuiBunnyPreferenceKey, value: boolean) => void;
  /** The 接入 IM panel, as the shell already renders it. */
  readonly remotePanel?: ReactNode;
  /** The plugin management panel, as the shell already renders it. */
  readonly pluginsPanel?: ReactNode;
  readonly locale?: string;
}

/** The dialog, subscribed to the owner that holds the plan. */
export function BunnySettingsDialog(props: BunnySettingsDialogProps): ReactElement | null {
  const { open, onClose, owner, portalTarget } = props;
  const snapshot = useWebuiBunnySnapshot(owner);
  const modelsWorkflows = useWebuiModelsWorkflows();
  // The subscription, not the value: the models owner publishes on every
  // catalogue commit, and this reads the root session's own entry below.
  useWebuiModelsWorkflowsState();
  const { show } = useWebuiToast();
  const [tab, setTab] = useState<WebuiBunnySettingsTab>("general");
  useEffect(() => {
    if (open) void owner.loadModelPlans();
  }, [open, owner]);
  const rootSessionId = snapshot.root?.mainSessionId;
  useEffect(() => {
    if (open && rootSessionId) void modelsWorkflows?.acquireModels(rootSessionId);
  }, [open, modelsWorkflows, rootSessionId]);
  if (!portalTarget) return null;

  const announce = (outcome: WebuiBunnyMutation): void => {
    if (outcome.ok) return;
    show({ tone: outcome.kind === "unavailable" ? "info" : "error", message: outcome.message });
  };

  // The catalogue of Bunny's own conversation: the assistant model is that
  // session's model, so its list is the one the picker offers.
  const models = rootSessionId ? (modelsWorkflows?.readModelsFor(rootSessionId).value ?? []) : [];
  const enabledModels = models.filter((model) => model.enabled !== false);
  const selected = models.find((model) => model.selected);
  const taskModel = webuiBunnyTaskModel(snapshot.plans);
  const taskEntry = taskModel
    ? enabledModels.find(
        (model) => model.providerId === taskModel.providerId && model.modelId === taskModel.modelId,
      )
    : undefined;
  const taskTriggerLabel =
    snapshot.plansStatus === "error"
      ? WEBUI_BUNNY_TASK_MODEL_UNREADABLE
      : taskModel
        ? webuiBunnyModelSummary(taskModel)
        : WEBUI_BUNNY_TASK_MODEL_UNSET;

  const pickCoordinator = async (
    model: WebuiModelEntry,
    draft: WebuiModelPickerDraft,
  ): Promise<void> => {
    if (!modelsWorkflows || !rootSessionId) return;
    try {
      // The owner checks the runtime's own success flag and re-reads the
      // catalogue, so the trigger follows the write.
      await modelsWorkflows.selectModel(
        buildWebuiModelSelectionRequest(model, draft, rootSessionId),
      );
    } catch (error) {
      show({ tone: "error", message: error instanceof Error ? error.message : String(error) });
      return;
    }
    // The plan reads the root's model to say whether a preset still matches, so
    // a new assistant model can change what the task model follows.
    await owner.loadModelPlans();
  };
  const pickTaskModel = async (
    model: WebuiModelEntry,
    draft: WebuiModelPickerDraft,
  ): Promise<void> => {
    announce(await owner.changeTaskModel(webuiBunnyTaskModelForPick(model, draft)));
  };

  const coordinatorPicker = (
    <WebuiModelPicker
      models={enabledModels}
      selected={selected}
      triggerLevel={selected ? chipLevelLabel(resolveEffortOptions(selected), selected.thinking?.effort) : ""}
      onSelect={(model, draft) => void pickCoordinator(model, draft)}
      onSettingChange={(model, draft) => void pickCoordinator(model, draft)}
    />
  );
  const taskModelPicker = (
    <WebuiModelPicker
      models={enabledModels}
      selected={taskEntry}
      triggerLabel={taskTriggerLabel}
      triggerLevel={webuiBunnyEffortLabel(taskModel)}
      onSelect={(model, draft) => void pickTaskModel(model, draft)}
      onSettingChange={(model, draft) => void pickTaskModel(model, draft)}
    />
  );

  return (
    <WebuiDialog
      open={open}
      onClose={onClose}
      portalTarget={portalTarget}
      title="Bunny 设置"
      width="wide"
      dismissOnEscape
      testId="bunny-settings-dialog"
      bodyClassName="webui-bunny-settings-body"
    >
      <div className="webui-bunny-settings">
        <WebuiSegmentedControl
          options={TABS}
          value={tab}
          onChange={setTab}
          ariaLabel="Bunny 设置"
          testId="bunny-settings-tabs"
          itemTestIdPrefix="bunny-settings-tab"
        />
        <div className="webui-bunny-settings-content">
          {tab === "general" ? (
            <BunnyGeneralSettingsView
              status={snapshot.plansStatus}
              {...(snapshot.plans === undefined ? {} : { plans: snapshot.plans })}
              locale={props.locale ?? "zh-CN"}
              preferences={props.preferences}
              onPreferenceChange={props.onPreferenceChange}
              onApplyPreset={(presetId) => void owner.applyPreset(presetId).then(announce)}
              onReload={() => void owner.loadModelPlans()}
              coordinatorPicker={coordinatorPicker}
              taskModelPicker={taskModelPicker}
              onClearTaskModel={() => void owner.changeTaskModel(null).then(announce)}
            />
          ) : null}
          {tab === "remote"
            ? (props.remotePanel ?? <FeedbackEmpty title="当前连接没有可用的渠道面板" />)
            : null}
          {tab === "plugins"
            ? (props.pluginsPanel ?? <FeedbackEmpty title="当前连接没有可用的插件面板" />)
            : null}
        </div>
      </div>
    </WebuiDialog>
  );
}
