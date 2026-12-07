/**
 * Composer-side model picker: ONE popup with TWO states.
 *
 *   ┌─ panel ──────────────┐      ┌─ list ─────────────────┐
 *   │            高    ↺    │      │ 选择模型                │
 *   │      GPT-6 Luna  ›    │  →   │ ── OpenAI ──            │
 *   │  ●━━━●━━━◉━━━○━━━○     │  ←   │   GPT-6.1 Sol            │
 *   └───────────────────────┘      │   GPT-6 Luna        ✓    │
 *                                  └─────────────────────────┘
 *
 * The two states are the same popup with its content swapped, not a popup
 * beside a popup. That is the fix for the picker feeling broken: the cascade
 * had two popups, each with the shared skeleton's own dismissal listener, so a
 * pointerdown on a model row was claimed by the fly-out first — it retracted a
 * layer, the DOM was rebuilt, and the click landed on whatever had taken the
 * row's place. The user saw a control that did nothing, and the only thing
 * that brought it back was a reload.
 *
 * One popup means one dismissal, one Escape ladder and one place the list can
 * be: the state that swaps content cannot be reordered under the pointer,
 * because the content is a snapshot taken when the popup opened.
 *
 * The chip names the model and its level. The panel owns the level: it is the
 * one place a thinking level is set, and it is set by a slider whose stops are
 * the model's own.
 */
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
} from "react";

import type { WebuiAdvisorView } from "../../../../shared/contracts/models.js";
import { WebuiIconChevronDown, WebuiIconModel } from "../../../shell/icons.js";
import { WebuiDropdown } from "../../../ui/Dropdown.js";
import { WebuiButton } from "../../../ui/button.js";
import { WebuiMotionSlot } from "../../../ui/page.js";
import { WebuiInline } from "../../../ui/layout-primitives.js";
import type {
  WebuiModelPickerDraft,
  WebuiModelPickerEntry,
  WebuiModelProviderGroup,
} from "../contracts/model-view.js";
import { resolveModelDraftSelection } from "../projection/model-draft.js";
import { effortResetOption } from "../projection/effort-scale.js";
import { groupModelsByProvider } from "../projection/model-picker-rows.js";
import { WebuiModelListPanel } from "./ModelListPanel.js";
import { WebuiModelPanel } from "./ModelPanel.js";

// Re-export so existing importers keep their import path stable.
export type {
  WebuiModelPickerDraft,
  WebuiModelPickerEntry,
  WebuiModelProviderGroup,
};

export interface ModelPickerProps {
  readonly models: readonly WebuiModelPickerEntry[];
  readonly selected: WebuiModelPickerEntry | undefined;
  readonly onSelect: (
    model: WebuiModelPickerEntry,
    draft: WebuiModelPickerDraft,
  ) => void;
  readonly onSettingChange: (
    model: WebuiModelPickerEntry,
    draft: WebuiModelPickerDraft,
  ) => void;
  readonly triggerLabel?: string;
  /**
   * The thinking level the chip names beside the model, or `undefined`.
   *
   * Passed in rather than derived here because "which shape is this model's
   * thinking" is a fact about the model CONTRACT, and it is already resolved
   * once for the composer's chip — deriving it a second time here would give
   * two places to disagree about whether this model has a depth scale, and the
   * disagreement would show as a chip claiming a level the panel says nothing
   * about.
   */
  readonly triggerLevel?: string;
  /**
   * The advisor this Session would consult (顾问模型).
   *
   * `undefined` — the runtime has no advisor — hides the panel's advisor row
   * and its list state entirely. `{ enabled: false }` still draws both: the
   * user can bind one.
   */
  readonly advisor?: WebuiAdvisorView;
  /** Bind this model as the Session's advisor. */
  readonly onSelectAdvisor?: (model: WebuiModelPickerEntry) => void;
  /** Turn the advisor off, keeping the stored model. */
  readonly onClearAdvisor?: () => void;
  /**
   * Commit one of the advisor's own settings (thinking level, context window)
   * without re-picking its model.
   */
  readonly onUpdateAdvisor?: (
    model: WebuiModelPickerEntry,
    draft: WebuiModelPickerDraft,
  ) => void;
}

/** Which of the popup's two states is on screen. */
type PickerView = "panel" | "list" | "advisor";

/**
 * The advisor mark: a lollipop swirl riding the left of the model name while
 * this Session has an advisor on. Drawn inline rather than as an icon-font
 * glyph so it keeps its colours at 18px and never inherits icon metrics.
 */
function WebuiAdvisorLollipop(): ReactElement {
  return (
    <svg
      className="webui-advisor-lollipop"
      viewBox="0 0 20 20"
      width={18}
      height={18}
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="10" cy="10" r="9" fill="#FF6FA9" />
      <path
        d="M9.75 10.76 L9.51 10.83 L9.23 10.82 L8.93 10.73 L8.64 10.54 L8.40 10.25 L8.21 9.89 L8.12 9.45 L8.14 8.98 L8.29 8.49 L8.56 8.02 L8.96 7.60 L9.48 7.27 L10.09 7.06 L10.77 6.99 L11.49 7.08 L12.19 7.35 L12.85 7.79 L13.41 8.39 L13.84 9.14 L14.10 10.00 L14.16 10.93 L14.01 11.89 L13.63 12.82 L13.03 13.67 L12.24 14.39 L11.27 14.93 L10.17 15.25 L8.98 15.32 L7.78 15.13 L6.62 14.65 L5.56 13.91 L4.67 12.93 L4.00 11.74 L3.60 10.40 L3.51 8.97 L3.73 7.52 L4.29 6.12 L5.16 4.85 L6.32 3.77 L7.71 2.96"
        fill="none"
        stroke="#FFD84D"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M10.80 10.00 L10.94 10.21 L11.02 10.48 L11.02 10.79 L10.93 11.12 L10.74 11.45 L10.45 11.73 L10.06 11.95 L9.60 12.08 L9.09 12.10 L8.56 11.98 L8.04 11.73 L7.56 11.34 L7.17 10.82 L6.90 10.20 L6.77 9.49 L6.80 8.73 L7.02 7.97 L7.42 7.25 L8.00 6.61 L8.73 6.10 L9.60 5.75 L10.56 5.60 L11.56 5.68 L12.55 5.98 L13.48 6.52 L14.30 7.27 L14.94 8.22 L15.38 9.32 L15.56 10.53 L15.47 11.78 L15.09 13.01 L14.43 14.16 L13.51 15.17 L12.36 15.96 L11.03 16.49 L9.58 16.73 L8.07 16.63 L6.59 16.20 L5.22 15.43 L4.01 14.35"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="10" cy="10" r="9" fill="none" stroke="#E24C8E" strokeWidth="1" />
    </svg>
  );
}

export function WebuiModelPicker({
  models,
  selected,
  onSelect,
  onSettingChange,
  triggerLabel,
  triggerLevel,
  advisor,
  onSelectAdvisor,
  onClearAdvisor,
  onUpdateAdvisor,
}: ModelPickerProps): ReactElement {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<PickerView>("panel");
  const [isViewTransitioning, setIsViewTransitioning] = useState(false);
  /**
   * The catalogue as it was when the popup opened.
   *
   * A snapshot, not a live projection: the catalogue is re-read in the
   * background, and a list that re-orders while it is open moves the row a
   * pointer was on. The snapshot is taken when the popup opens and released
   * when it closes.
   */
  const [groups, setGroups] = useState<readonly WebuiModelProviderGroup[]>([]);
  /** The settings being edited, when they differ from the model's own. */
  const [draft, setDraft] = useState<WebuiModelPickerDraft>({});
  const triggerId = useId();
  const escapeRef = useRef(false);

  const close = useCallback(() => {
    setOpen(false);
    // The dropdown keeps this popup mounted while its exit animation runs.
    // Preserve the current view during that window; resetting to the panel
    // here makes an outside dismissal flash the first-level content before
    // the popup disappears. `handleOpen` starts the next visit at the panel.
    setIsViewTransitioning(false);
    setDraft({});
  }, []);

  const handleOpen = useCallback(() => {
    setGroups(groupModelsByProvider(models));
    setView("panel");
    setIsViewTransitioning(false);
    setOpen(true);
  }, [models]);

  /**
   * One dismissal, two answers.
   *
   * A press outside ends the visit; an Escape walks back one step, from the
   * list to the panel and from the panel to nothing. The ladder is inside ONE
   * popup, so there is no second listener that could answer the same key
   * first.
   */
  const handleDismiss = useCallback(() => {
    // The Escape is consumed here, whatever this dismissal answers: a mark
    // left behind would make the NEXT press outside look like an Escape, and
    // the list would step back to the panel instead of closing.
    const wasEscape = escapeRef.current;
    escapeRef.current = false;
    if (wasEscape && view !== "panel") {
      setView("panel");
      setIsViewTransitioning(true);
      return;
    }
    close();
  }, [close, view]);

  /**
   * Commit a level.
   *
   * ONE write: the model in use is re-selected with the new level, which is
   * the same `selectModel` the model list uses. The old cascade fired that
   * write twice — once as a settings change and once as a selection — and two
   * answers to one press is how a panel ends up showing a level nobody chose.
   */
  const handleEffortChange = useCallback(
    (option: string) => {
      if (!selected) return;
      const resolution = resolveModelDraftSelection({
        model: selected,
        draft,
        change: { kind: "thinking", option },
      });
      setDraft(resolution.draft);
      onSettingChange(selected, resolution.draft);
    },
    [draft, onSettingChange, selected],
  );

  /**
   * Put the level back where it rests by default.
   *
   * The default is a position, not the absence of one: a depth scale returns
   * to "the engine decides", and a switch returns to the position the runtime
   * itself declares. Committing "default" to a switch would move nothing —
   * the switch's state is the variant, and the default stop is not one of its
   * two.
   */
  const handleResetEffort = useCallback(() => {
    if (!selected) return;
    const resolution = resolveModelDraftSelection({
      model: selected,
      draft,
      change: { kind: "thinking", option: effortResetOption(selected) },
    });
    setDraft(resolution.draft);
    onSettingChange(selected, resolution.draft);
  }, [draft, onSettingChange, selected]);

  /**
   * Commit a context window.
   *
   * A window is a commitment rather than a level: it ends the visit, the same
   * way it did in the fly-out, so a user who picks a window is not left
   * wondering whether it took.
   */
  const handleContextLimitChange = useCallback(
    (contextLimit: number) => {
      if (!selected) return;
      const resolution = resolveModelDraftSelection({
        model: selected,
        draft,
        change: { kind: "context", value: contextLimit },
      });
      setDraft(resolution.draft);
      onSettingChange(selected, resolution.draft);
      close();
    },
    [close, draft, onSettingChange, selected],
  );

  /** Choose a model from the list. */
  const handleSelectModel = useCallback(
    (model: WebuiModelPickerEntry) => {
      const resolution = resolveModelDraftSelection({
        model,
        draft: {},
        change: { kind: "select" },
      });
      setDraft(resolution.draft);
      onSelect(model, resolution.draft);
      close();
    },
    [close, onSelect],
  );

  /**
   * The catalogue row that IS this Session's advisor, so the list can tick it.
   *
   * Resolved from the catalogue rather than synthesised from the advisor view:
   * the list's rows are catalogue entries, and a synthesised one would carry no
   * display name and tick against a key no row has.
   */
  const advisorSelected = useMemo(() => {
    if (!advisor?.enabled || !advisor.modelId) return undefined;
    return models.find(
      (model) =>
        model.providerId === advisor.providerId &&
        model.modelId === advisor.modelId,
    );
  }, [advisor, models]);

  /** The advisor's settings being edited, on top of what the view reports. */
  const [advisorDraft, setAdvisorDraft] = useState<WebuiModelPickerDraft>({});
  // A new advisor answer describes a different advisor than the draft was
  // written against, so the draft goes with it.
  useEffect(() => {
    setAdvisorDraft({});
  }, [advisor]);

  /**
   * What the advisor panel renders: the edited draft where the user has moved
   * something, the bound advisor's own values elsewhere.
   */
  const advisorDraftView = useMemo<WebuiModelPickerDraft>(
    () => ({
      ...advisorDraft,
      contextLimit: advisorDraft.contextLimit ?? advisor?.contextLimit,
      thinkingEffort:
        advisorDraft.thinkingEffort !== undefined
          ? advisorDraft.thinkingEffort
          : (advisor?.thinking?.effort ?? null),
    }),
    [advisor, advisorDraft],
  );

  const handleAdvisorEffortChange = useCallback(
    (option: string) => {
      if (!advisorSelected) return;
      const resolution = resolveModelDraftSelection({
        model: advisorSelected,
        draft: advisorDraftView,
        change: { kind: "thinking", option },
      });
      setAdvisorDraft(resolution.draft);
      onUpdateAdvisor?.(advisorSelected, resolution.draft);
    },
    [advisorDraftView, advisorSelected, onUpdateAdvisor],
  );

  const handleAdvisorResetEffort = useCallback(() => {
    if (!advisorSelected) return;
    const resolution = resolveModelDraftSelection({
      model: advisorSelected,
      draft: advisorDraftView,
      change: { kind: "thinking", option: effortResetOption(advisorSelected) },
    });
    setAdvisorDraft(resolution.draft);
    onUpdateAdvisor?.(advisorSelected, resolution.draft);
  }, [advisorDraftView, advisorSelected, onUpdateAdvisor]);

  const handleAdvisorContextLimitChange = useCallback(
    (contextLimit: number) => {
      if (!advisorSelected) return;
      const resolution = resolveModelDraftSelection({
        model: advisorSelected,
        draft: advisorDraftView,
        change: { kind: "context", value: contextLimit },
      });
      setAdvisorDraft(resolution.draft);
      onUpdateAdvisor?.(advisorSelected, resolution.draft);
      // The advisor's block is a section of the panel rather than a state of
      // its own, so a window commits without ending the visit — the main
      // model's list and this one are one popup.
    },
    [advisorDraftView, advisorSelected, onUpdateAdvisor],
  );

  const handleSelectAdvisor = useCallback(
    (model: WebuiModelPickerEntry) => {
      onSelectAdvisor?.(model);
      // Back to the panel, whose 顾问模式 section now shows this model with its
      // own level and window. Closing here would hide the settings the user
      // picked the model in order to reach.
      setAdvisorDraft({});
      setView("panel");
      setIsViewTransitioning(true);
    },
    [onSelectAdvisor],
  );

  const handleClearAdvisor = useCallback(() => {
    onClearAdvisor?.();
    close();
  }, [close, onClearAdvisor]);

  const triggerText =
    selected?.displayName ??
    (selected ? `${selected.providerId}/${selected.modelId}` : undefined) ??
    triggerLabel ??
    "Model";

  const popup = useMemo(() => {
    if (view === "list") {
      return (
        <WebuiModelListPanel
          groups={groups}
          selected={selected}
          animate={isViewTransitioning}
          onSelect={handleSelectModel}
        />
      );
    }
    if (view === "advisor") {
      // The same catalogue, asked a different question: which model advises.
      // The default row turns the advisor off while keeping the stored model,
      // which is the runtime's own rule for `enabled: false`.
      return (
        <WebuiModelListPanel
          groups={groups}
          selected={advisorSelected}
          animate={isViewTransitioning}
          onSelect={handleSelectAdvisor}
          defaultOption={{
            label: "不使用顾问",
            active: !advisor?.enabled,
            onSelect: handleClearAdvisor,
          }}
        />
      );
    }
    return (
      <WebuiModelPanel
        model={selected}
        draft={draft}
        animate={isViewTransitioning}
        advisor={advisor}
        advisorModel={advisorSelected}
        advisorDraft={advisorDraftView}
        onOpenAdvisorList={() => {
          setView("advisor");
          setIsViewTransitioning(true);
        }}
        onAdvisorEffortChange={handleAdvisorEffortChange}
        onAdvisorResetEffort={handleAdvisorResetEffort}
        onAdvisorContextLimitChange={handleAdvisorContextLimitChange}
        onAdvisorOff={onClearAdvisor}
        onOpenList={() => {
          setView("list");
          setIsViewTransitioning(true);
        }}
        onEffortChange={handleEffortChange}
        onResetEffort={handleResetEffort}
        onContextLimitChange={handleContextLimitChange}
      />
    );
  }, [
    advisor,
    advisorDraftView,
    advisorSelected,
    draft,
    groups,
    handleAdvisorContextLimitChange,
    handleAdvisorEffortChange,
    handleAdvisorResetEffort,
    handleContextLimitChange,
    handleEffortChange,
    handleResetEffort,
    handleSelectAdvisor,
    handleSelectModel,
    onClearAdvisor,
    selected,
    view,
  ]);

  return (
    <div className="webui-model-selector" data-webui-model-selector="true">
      <WebuiDropdown
        open={open}
        onOpen={handleOpen}
        onClose={handleDismiss}
        // Managed (ADR 0028 § Overlay coordination). The popup keeps its ladder of
        // its own, and the ladder is driven by the event rather than by a route of
        // its own: a dismissal aimed at this layer arrives as `request-close`, and
        // the layer reads the event to decide whether that press was the Escape key
        // (walk back one step) or a press outside (end the visit).
        managed
        managedLayerId="model-picker"
        onManagedRoute={(route, event) => {
          if (route !== "request-close") return;
          if (event?.kind === "escape" && view !== "panel") {
            // One step back: the list returns to the panel without closing.
            setView("panel");
            setIsViewTransitioning(true);
            return;
          }
          // The panel is the last step, and a press outside skips the ladder.
          escapeRef.current = false;
          close();
        }}
        role="dialog"
        // The panel is named by the control that opens it, which is the same
        // one the skeleton's trigger props name — `id` below is this id, so
        // there is one id and not two that could disagree.
        labelledBy={triggerId}
        // Above the trigger, centred on it, twelve pixels of air: where
        // the panel has always opened. `flip` opens it downwards when there is
        // no room above, so a trigger near the top of the window still shows
        // its panel.
        side="top"
        align="center"
        offset={12}
        placementKey={view}
        collision="flip"
        className="webui-model-menu"
        popupDataAttributes={{
          "data-webui-model-menu": "true",
          "data-webui-model-view": view,
          "data-webui-model-transitioning": isViewTransitioning
            ? "true"
            : "false",
        }}
        trigger={(triggerProps) => {
          // The popup is measured against this button by default, and every
          // trigger prop is spread onto it: they are all DOM attributes, or
          // the ref the skeleton focuses when Escape closes the menu.
          const buttonProps = triggerProps;
          return (
            <WebuiButton
              variant="plain"
              size="regular"
              {...buttonProps}
              id={triggerId}
              className="webui-model-selector-trigger"
              aria-label="Model"
              // The trigger's narrow form is a glyph, so the model it stands
              // for has to stay reachable: the hover affordance carries the
              // name the visible label would have carried (ADR 0025).
              title={selected ? triggerText : undefined}
            >
              <span className="webui-model-trigger-icon">
                <WebuiIconModel />
              </span>
              {/*
                The advisor mark sits where the eye already goes to read the
                model name: immediately left of it, not out past the chevron.
                It only shows while the advisor is on, so its appearance is
                itself the state.
              */}
              {advisor?.enabled ? <WebuiAdvisorLollipop /> : null}
              <WebuiInline as="span" gap="compact" align="baseline" className="min-w-0">
                <span className="webui-model-trigger-label min-w-0 truncate whitespace-nowrap">
                  {triggerText}
                </span>
                {/*
                  The level, named where the model is named. A depth scale has a
                  POSITION to state and a colour cannot state one, so the word
                  rides the model name in the muted colour instead of a second
                  copy of it sitting two controls away. The name truncates and
                  this does not: a long provider-prefixed name losing its tail is
                  fine, a level word half-clipped is not.
                */}
                {triggerLevel ? (
                  <WebuiMotionSlot kind="feedback">
                  <span
                    className="shrink-0 text-icon_default_tertiary"
                    data-ultra={triggerLevel === "Ultra" ? "true" : "false"}
                    data-webui-model-chip-level="true"
                  >
                    {triggerLevel}
                  </span>
                  </WebuiMotionSlot>
                ) : null}
              </WebuiInline>
              <WebuiIconChevronDown className="webui-model-trigger-chevron flex-shrink-0 text-icon_default_tertiary" />
            </WebuiButton>
          );
        }}
      >
        <div
          className="webui-model-popup"
          data-webui-model-popup="true"
        >
          {popup}
        </div>
      </WebuiDropdown>
    </div>
  );
}
