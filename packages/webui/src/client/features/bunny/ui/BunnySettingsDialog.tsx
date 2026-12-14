// The Bunny settings: 通用 / 远程 / 插件.
//
// The 通用 page is a pure render of the plan the owner holds, so both of its
// states are assertable through `renderToStaticMarkup` — including the one the
// runtime is in today, where no preset is offered at all: an empty dropdown is
// not drawn, and nothing on the page can ask the host for a preset it never
// sent. The two other tabs are the client's existing panels, handed in as
// nodes: this business does not reach into another one for them.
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
import { useWebuiBunnySnapshot } from "../bindings/use-bunny-snapshot.js";
import {
  readWebuiBunnyModelPresets,
  WEBUI_BUNNY_NO_PRESETS,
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
  WEBUI_BUNNY_FOLLOW_PRESET_VALUE,
  WEBUI_BUNNY_MODEL_UNSET,
  webuiBunnyCoordinatorModel,
  webuiBunnyModelSummary,
  webuiBunnyPresetOptions,
  webuiBunnyPresetValue,
  webuiBunnyTaskModel,
  webuiBunnyTaskModelForKey,
  webuiBunnyTaskModelOptions,
  webuiBunnyTaskModelValue,
} from "../projection/bunny-view.js";

export type WebuiBunnySettingsTab = "general" | "remote" | "plugins";

const TABS: readonly WebuiSegmentedControlOption<WebuiBunnySettingsTab>[] = [
  { value: "general", label: "通用" },
  { value: "remote", label: "远程" },
  { value: "plugins", label: "插件" },
];

export interface BunnyGeneralSettingsViewProps {
  readonly status: WebuiBunnyLoadStatus;
  readonly plans?: WebuiBunnyModelPlans;
  /** The reader's locale, for a preset's own display text. */
  readonly locale: string;
  readonly preferences: WebuiBunnyPreferences;
  readonly onPreferenceChange: (key: WebuiBunnyPreferenceKey, value: boolean) => void;
  readonly onApplyPreset: (presetId: string) => void;
  readonly onChangeTaskModel: (model: WebuiBunnyModelRef | null) => void;
  readonly onReload: () => void;
}

/** The 通用 page, as a pure render of a plan and two preferences. */
export function BunnyGeneralSettingsView(props: BunnyGeneralSettingsViewProps): ReactElement {
  const base = useId();
  const presetLabelId = `${base}-preset-label`;
  const taskLabelId = `${base}-task-label`;
  const plans = props.plans;
  const presets = readWebuiBunnyModelPresets(plans);
  const loading = props.status === "idle" || props.status === "loading";
  const unreadable = props.status === "error";
  const coordinator = webuiBunnyCoordinatorModel(plans);
  const taskModel = webuiBunnyTaskModel(plans);
  const override = plans?.taskModel ?? null;
  // A control is drawn only when the runtime offers something to choose. With
  // no preset and no override there is nothing to pick, and an empty dropdown
  // would invite a press the host can only refuse.
  const presetChoices = presets.length > 0;
  const taskChoices = presets.length > 0 || override !== null;
  const taskOptions = webuiBunnyTaskModelOptions(plans);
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
        ) : (
          <SettingsRow
            title={<span id={presetLabelId}>模型模式</span>}
            description={presetChoices ? "Bunny 与它派发的任务共用这一组模型" : WEBUI_BUNNY_NO_PRESETS}
            testId="bunny-preset-row"
          >
            {presetChoices ? (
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
            ) : (
              // The row's own description already says there is nothing to pick; the control
              // slot keeps the same placeholder the 助手模型 row uses rather than repeating it.
              <span className="webui-bunny-note">—</span>
            )}
          </SettingsRow>
        )}
        <SettingsDivider />
        <SettingsRow
          title="Bunny 助手模型"
          description={coordinator ? "Bunny 自己对话用的模型" : WEBUI_BUNNY_MODEL_UNSET}
          testId="bunny-coordinator-row"
        >
          <span className="webui-bunny-note">
            {coordinator ? webuiBunnyModelSummary(coordinator) : "—"}
          </span>
        </SettingsRow>
        <SettingsDivider />
        <SettingsRow
          title={<span id={taskLabelId}>任务模型</span>}
          description={
            taskChoices
              ? taskModel
                ? `当前：${webuiBunnyModelSummary(taskModel)}`
                : "当前：跟随模型模式"
              : WEBUI_BUNNY_NO_PRESETS
          }
          testId="bunny-task-model-row"
        >
          {taskChoices ? (
            <WebuiSelectMenu
              id={`${base}-task-select`}
              labelId={taskLabelId}
              options={taskOptions}
              value={webuiBunnyTaskModelValue(plans)}
              onChange={(value) => {
                if (value === WEBUI_BUNNY_FOLLOW_PRESET_VALUE) {
                  props.onChangeTaskModel(null);
                  return;
                }
                const model = webuiBunnyTaskModelForKey(plans, value);
                if (model) props.onChangeTaskModel(model);
              }}
              className="webui-bunny-select"
            />
          ) : (
            <span className="webui-bunny-note">—</span>
          )}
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
  const { show } = useWebuiToast();
  const [tab, setTab] = useState<WebuiBunnySettingsTab>("general");
  useEffect(() => {
    if (open) void owner.loadModelPlans();
  }, [open, owner]);
  if (!portalTarget) return null;

  const announce = (outcome: WebuiBunnyMutation): void => {
    if (outcome.ok) return;
    show({ tone: outcome.kind === "unavailable" ? "info" : "error", message: outcome.message });
  };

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
              onChangeTaskModel={(model) => void owner.changeTaskModel(model).then(announce)}
              onReload={() => void owner.loadModelPlans()}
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
