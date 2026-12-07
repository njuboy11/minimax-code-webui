// The panel's FIRST state: the model in use, and its thinking scale.
//
//   ┌───────────────────────────────┐
//   │            高          ↺      │
//   │      GPT-6 Luna  ›            │
//   │  上下文窗口  200K   1M   ✓    │
//   │  ●━━━●━━━◉━━━━○━━━━○           │
//   │ ───────────────────────────── │
//   │  顾问模式              已关闭  │
//   └───────────────────────────────┘
//
// It shows ONE model, because that is the question the panel is opened to
// answer: which model, and how hard. The other models are one click away — the
// model name opens the list state of this same panel, so there is never a
// second popup to dismiss and never a hover to wait out.
//
// The level word names the position the thumb is on, the reset puts the level
// back where the engine decides it, and the context window appears only for a
// model that has windows to choose from.
//
// Below the model sits 顾问模式: a switch, and — once on — a SECOND block that
// is the same three controls asked about the advisor. It is a section of this
// panel rather than a state of its own, so the main model's rows stay exactly
// where they were and the advisor never reads as a setting of the main model.

import { useEffect, useState, type ReactElement } from "react";
import { IconRefresh } from "@tabler/icons-react";
import { WebuiButton, WebuiIconButton } from "../../../ui/button.js";
import { WebuiStack } from "../../../ui/layout-primitives.js";
import { WebuiMotion, WebuiMotionSlot } from "../../../ui/page.js";
import { ToggleSwitch } from "../../../ui/ToggleSwitch.js";

import { WebuiIconChevronRight } from "../../../shell/icons.js";
import type { WebuiAdvisorView } from "../../../../shared/contracts/models.js";
import type {
  WebuiModelPickerDraft,
  WebuiModelPickerEntry,
} from "../contracts/model-view.js";
import {
  currentEffortValue,
  effortResetOption,
  effortScaleFor,
  isBinaryEffort,
} from "../projection/effort-scale.js";
import { effortLabel } from "../projection/thinking-control.public.js";
import { WebuiModelEffortSlider } from "./ModelEffortSlider.js";

/** The window's size, as it is written on the button: `200K`, `1M`. */
export function formatContextWindow(value: number): string {
  if (value >= 1_000_000) return `${value / 1_000_000}M`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}K`;
  return String(value);
}

interface ModelSettingsBlockProps {
  /** The model these settings describe. */
  readonly model: WebuiModelPickerEntry | undefined;
  /** The settings being edited, when they differ from the model's own. */
  readonly draft: WebuiModelPickerDraft;
  /** Open the list state that picks this block's model. */
  readonly onOpenList: () => void;
  /** Commit a level. */
  readonly onEffortChange: (option: string) => void;
  /** Put the level back where the engine decides it. */
  readonly onResetEffort: () => void;
  /** Commit a context window. */
  readonly onContextLimitChange: (contextLimit: number) => void;
  /**
   * Which of the two blocks this is, for the test hooks.
   *
   * The classes are the SAME for both on purpose: the advisor's block has to
   * look like the main model's, and a second set of styles would drift. Only
   * the data hooks differ, so a test can still tell the two apart.
   */
  readonly block: "main" | "advisor";
}

/**
 * One model's three controls: which model, which window, how hard.
 *
 * Rendered twice by the panel — once for the Session's model, once for its
 * advisor. The slider's preview lives here rather than in the panel because
 * each block previews independently: dragging the advisor's thumb must not
 * move the main model's level word.
 */
function ModelSettingsBlock({
  model,
  draft,
  onOpenList,
  onEffortChange,
  onResetEffort,
  onContextLimitChange,
  block,
}: ModelSettingsBlockProps): ReactElement {
  const [previewLevel, setPreviewLevel] = useState<string | undefined>();
  const scale = effortScaleFor(model);
  const currentLevel = currentEffortValue(model, draft);
  const level = previewLevel ?? currentLevel;
  const levelLabel = scale.disabled ? "" : effortLabel(level);
  const contextOptions = model?.contextWindowOptions ?? [];
  const recordedContext = draft.contextLimit ?? model?.contextLimit;
  const modelName =
    model?.displayName ??
    (model ? `${model.providerId}/${model.modelId}` : "未选择模型");
  // The reset is only meaningful where there is something to reset: a level
  // that already sits where the reset would put it has nothing to put back.
  const canReset = !scale.disabled && level !== effortResetOption(model);
  const hook = (name: string): string | undefined =>
    block === "main" ? `true` : undefined;
  const advisorHook = (name: string): string | undefined =>
    block === "advisor" ? "true" : undefined;

  return (
    <WebuiStack gap="small" className="webui-model-panel-block">
      <div className="webui-model-panel-head">
        <WebuiMotionSlot kind="feedback">
          <span
            className="webui-model-panel-level"
            data-ultra={level === "max" ? "true" : "false"}
            data-webui-model-panel-level={hook("level")}
            data-webui-advisor-level={advisorHook("level")}
          >
            {levelLabel}
          </span>
        </WebuiMotionSlot>
        <WebuiIconButton
          tone="bare"
          size="compact"
          className="webui-model-panel-reset"
          data-webui-model-panel-reset={hook("reset")}
          data-webui-advisor-reset={advisorHook("reset")}
          label="重置思考等级"
          title="重置思考等级"
          disabled={!canReset}
          onClick={onResetEffort}
        >
          <IconRefresh aria-hidden="true" size={16} stroke={1.4} />
        </WebuiIconButton>
      </div>

      <WebuiButton
        variant="plain"
        size="regular"
        className="webui-model-panel-model"
        data-webui-model-panel-model={hook("model")}
        data-webui-advisor-model={advisorHook("model")}
        onClick={onOpenList}
      >
        <span className="webui-model-panel-model-name">{modelName}</span>
        <WebuiIconChevronRight className="webui-model-panel-model-chevron" />
      </WebuiButton>

      {contextOptions.length > 0 ? (
        <div
          className="webui-model-panel-context"
          data-webui-model-panel-context={hook("context")}
          data-webui-advisor-context={advisorHook("context")}
        >
          <span className="webui-model-panel-context-label">上下文窗口</span>
          {contextOptions.map((value) => {
            const active =
              typeof recordedContext === "number" && recordedContext === value;
            // The catalog's word for a window that bills as the heavier
            // choice. The hint is keyed by the option's own value, so it can
            // only ever annotate a size the row already shows — and a model
            // whose catalog states none renders the size alone.
            const higherUsage =
              model?.contextWindowOptionHints?.[String(value)] ===
              "higher_usage";
            return (
              <WebuiButton
                variant="selectable-row"
                size="inline-tiny"
                key={String(value)}
                type="button"
                className={`webui-model-panel-context-option ${active ? "is-active" : ""}`}
                data-webui-model-context-option={
                  block === "main" ? String(value) : undefined
                }
                data-webui-advisor-context-option={
                  block === "advisor" ? String(value) : undefined
                }
                aria-pressed={active}
                onClick={() => onContextLimitChange(value)}
              >
                {formatContextWindow(value)}
                {higherUsage ? (
                  <span className="webui-model-panel-context-option-hint">
                    较高用量
                  </span>
                ) : null}
              </WebuiButton>
            );
          })}
        </div>
      ) : null}

      <WebuiModelEffortSlider
        scale={scale}
        value={currentLevel}
        binary={isBinaryEffort(model)}
        onCommit={onEffortChange}
        onPreviewChange={setPreviewLevel}
      />
    </WebuiStack>
  );
}

export interface WebuiModelPanelProps {
  /** The model in use. */
  readonly model: WebuiModelPickerEntry | undefined;
  /** The settings being edited, when they differ from the model's own. */
  readonly draft: WebuiModelPickerDraft;
  /** Open the list state of this panel. */
  readonly onOpenList: () => void;
  /** Commit a level. */
  readonly onEffortChange: (option: string) => void;
  /** Put the level back where the engine decides it. */
  readonly onResetEffort: () => void;
  /** Commit a context window. */
  readonly onContextLimitChange: (contextLimit: number) => void;
  /**
   * The advisor this Session would consult (顾问模式).
   *
   * `undefined` means the runtime has no advisor at all and draws no section;
   * `{ enabled: false }` is a runtime that has one and this Session has not
   * turned it on, which still draws the section and its switch.
   */
  readonly advisor?: WebuiAdvisorView;
  /** The catalogue row that is this Session's advisor, when one is bound. */
  readonly advisorModel?: WebuiModelPickerEntry;
  /** The advisor's settings being edited. */
  readonly advisorDraft?: WebuiModelPickerDraft;
  /** Open the list state that picks the advisor. */
  readonly onOpenAdvisorList?: () => void;
  readonly onAdvisorEffortChange?: (option: string) => void;
  readonly onAdvisorResetEffort?: () => void;
  readonly onAdvisorContextLimitChange?: (contextLimit: number) => void;
  /** Turn the advisor off, keeping the stored model. */
  readonly onAdvisorOff?: () => void;
  readonly animate?: boolean;
}

export function WebuiModelPanel({
  model,
  draft,
  onOpenList,
  onEffortChange,
  onResetEffort,
  onContextLimitChange,
  advisor,
  advisorModel,
  advisorDraft,
  onOpenAdvisorList,
  onAdvisorEffortChange,
  onAdvisorResetEffort,
  onAdvisorContextLimitChange,
  onAdvisorOff,
  animate = false,
}: WebuiModelPanelProps): ReactElement {
  // The switch is this panel's own state: turning it on only OPENS the section
  // so a model can be chosen, and the binding happens when one is. Following
  // the runtime's answer keeps the two in step when another client changes it.
  const [advisorOpen, setAdvisorOpen] = useState(advisor?.enabled ?? false);
  useEffect(() => {
    setAdvisorOpen(advisor?.enabled ?? false);
  }, [advisor]);

  const handleAdvisorToggle = (checked: boolean): void => {
    setAdvisorOpen(checked);
    // Turning it off is the only side that tells the runtime: turning it on
    // just opens the section, because there is nothing to bind until a model
    // is picked.
    if (!checked) onAdvisorOff?.();
  };

  return (
    <WebuiMotion as="div" kind="surface" state={animate ? "enter" : undefined} direction="right" className="webui-stack webui-stack--gap-small webui-stack--align-stretch webui-stack--justify-start webui-model-panel" data-webui-model-panel="true">
      <ModelSettingsBlock
        model={model}
        draft={draft}
        onOpenList={onOpenList}
        onEffortChange={onEffortChange}
        onResetEffort={onResetEffort}
        onContextLimitChange={onContextLimitChange}
        block="main"
      />

      {advisor !== undefined ? (
        <div
          className="webui-model-panel-advisor-section"
          data-webui-model-panel-advisor-section="true"
        >
          <div className="webui-model-panel-advisor-head">
            <span className="webui-model-panel-advisor-title">顾问模式</span>
            <ToggleSwitch
              checked={advisorOpen}
              label="顾问模式"
              testId="advisor-toggle"
              className="webui-model-panel-advisor-toggle"
              onChange={handleAdvisorToggle}
            />
          </div>

          {advisorOpen ? (
            <ModelSettingsBlock
              model={advisorModel}
              draft={advisorDraft ?? {}}
              onOpenList={onOpenAdvisorList ?? (() => {})}
              onEffortChange={onAdvisorEffortChange ?? (() => {})}
              onResetEffort={onAdvisorResetEffort ?? (() => {})}
              onContextLimitChange={onAdvisorContextLimitChange ?? (() => {})}
              block="advisor"
            />
          ) : null}
        </div>
      ) : null}
    </WebuiMotion>
  );
}
