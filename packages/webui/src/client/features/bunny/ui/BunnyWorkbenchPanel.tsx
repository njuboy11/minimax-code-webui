// The Bunny 工作台: the panel beside a Bunny conversation.
//
// The view is a pure render of what it is handed — the rows, the selection and
// the two forms' visibility — so every branch (the empty 暂无动态, a row with its
// task count, the collapsed strip) is assertable through `renderToStaticMarkup`;
// this package has no jsdom. `BunnyWorkbenchPanel` is the thin part that reads
// the owner and holds the search text.
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
} from "react";
import {
  IconLayoutSidebarRightCollapse,
  IconLayoutSidebarRightExpand,
  IconPencil,
  IconPlus,
  IconSearch,
  IconSettings,
} from "@tabler/icons-react";

import { WebuiButton, WebuiIconButton } from "../../../ui/button.js";
import { WebuiFieldError, WebuiSearchField, WebuiTextInput } from "../../../ui/field.js";
import { FeedbackEmpty, FeedbackSkeleton } from "../../../ui/feedback.js";
import { useWebuiToast, useWebuiToastError } from "../../../ui/toast.js";
import { useWebuiBunnySnapshot } from "../bindings/use-bunny-snapshot.js";
import {
  WEBUI_BUNNY_NAME_REQUIRED,
  type WebuiBunnyMutation,
  type WebuiBunnyOwner,
} from "../application/bunny-owner.js";
import {
  WEBUI_BUNNY_EMPTY_TEXT,
  WEBUI_BUNNY_NEW_SPACE_LABEL,
  WEBUI_BUNNY_RENAME_SPACE_LABEL,
  WEBUI_BUNNY_SEARCH_LABEL,
  WEBUI_BUNNY_SPACES_TITLE,
  WEBUI_BUNNY_WORKBENCH_TITLE,
  webuiBunnySpaceRows,
  type WebuiBunnySpaceRow,
} from "../projection/bunny-view.js";
import { BunnyAvatar } from "./BunnyAvatar.js";

/** One name, typed. Used for both the create row and a rename in place. */
function SpaceNameForm({
  label,
  initialValue,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  readonly label: string;
  readonly initialValue: string;
  readonly submitLabel: string;
  readonly onSubmit: (name: string) => Promise<boolean>;
  readonly onCancel: () => void;
}): ReactElement {
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const inputId = useId();
  const errorId = `${inputId}-error`;
  const submit = async (): Promise<void> => {
    const name = value.trim();
    // A field's own validation error stays with the field: it is true until
    // the reader fixes it, and a toast would have left the row behind.
    if (!name) {
      setError(WEBUI_BUNNY_NAME_REQUIRED);
      return;
    }
    setBusy(true);
    const saved = await onSubmit(name);
    setBusy(false);
    if (saved) onCancel();
  };
  return (
    <div className="webui-bunny-space-form">
      <WebuiTextInput
        id={inputId}
        controlSize="compact"
        aria-label={label}
        {...(error ? { "aria-describedby": errorId, "aria-invalid": true } : {})}
        value={value}
        autoFocus
        onChange={(event) => {
          setValue(event.target.value);
          if (error) setError(undefined);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            void submit();
            return;
          }
          if (event.key !== "Escape") return;
          event.preventDefault();
          onCancel();
        }}
      />
      {error ? <WebuiFieldError id={errorId} message={error} /> : null}
      <div className="webui-bunny-space-form-actions">
        <WebuiButton variant="primary" size="compact" loading={busy} onClick={() => void submit()}>
          {submitLabel}
        </WebuiButton>
        <WebuiButton variant="quiet-secondary" size="compact" onClick={onCancel}>
          取消
        </WebuiButton>
      </div>
    </div>
  );
}

export interface BunnyWorkbenchViewProps {
  /** Whether the body is expanded. A collapsed panel keeps its header strip. */
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly onOpenSettings: () => void;
  readonly query: string;
  readonly onQueryChange: (value: string) => void;
  readonly rows: readonly WebuiBunnySpaceRow[];
  readonly selectedSpaceId?: string;
  readonly onSelectSpace: (spaceId: string) => void;
  /** The first read has not answered yet and there is nothing to show. */
  readonly loading: boolean;
  readonly creating: boolean;
  readonly onStartCreate: () => void;
  readonly onCancelCreate: () => void;
  readonly onCreate: (name: string) => Promise<boolean>;
  /** The Space being renamed, when one is. The row's own name seeds the form. */
  readonly renamingId?: string;
  readonly onStartRename: (spaceId: string) => void;
  readonly onCancelRename: () => void;
  readonly onRename: (spaceId: string, name: string) => Promise<boolean>;
}

/** The panel, as a pure render of its props. */
export function BunnyWorkbenchView(props: BunnyWorkbenchViewProps): ReactElement {
  const { open } = props;
  return (
    <aside
      className="webui-bunny-panel"
      data-webui-bunny-panel="true"
      data-webui-bunny-open={open ? "true" : "false"}
      aria-label={WEBUI_BUNNY_WORKBENCH_TITLE}
    >
      <header className="webui-bunny-panel-header">
        <BunnyAvatar />
        {open ? <h2 className="webui-bunny-panel-title">{WEBUI_BUNNY_WORKBENCH_TITLE}</h2> : null}
        <div className="webui-bunny-panel-actions">
          <WebuiIconButton
            tone="bare"
            size="compact"
            label="Bunny 设置"
            data-testid="bunny-settings-trigger"
            onClick={props.onOpenSettings}
          >
            <IconSettings aria-hidden="true" size={18} stroke={1.7} />
          </WebuiIconButton>
          <WebuiIconButton
            tone="bare"
            size="compact"
            label={open ? "收起工作台" : "展开工作台"}
            aria-expanded={open}
            data-testid="bunny-panel-toggle"
            onClick={props.onToggle}
          >
            {open ? (
              <IconLayoutSidebarRightCollapse aria-hidden="true" size={18} stroke={1.7} />
            ) : (
              <IconLayoutSidebarRightExpand aria-hidden="true" size={18} stroke={1.7} />
            )}
          </WebuiIconButton>
        </div>
      </header>
      {open ? (
        <div className="webui-bunny-panel-body">
          <div className="webui-bunny-section-head">
            <h3>{WEBUI_BUNNY_SPACES_TITLE}</h3>
            <WebuiIconButton
              tone="bare"
              size="compact"
              label={WEBUI_BUNNY_NEW_SPACE_LABEL}
              data-testid="bunny-space-create"
              onClick={props.onStartCreate}
            >
              <IconPlus aria-hidden="true" size={18} stroke={1.7} />
            </WebuiIconButton>
          </div>
          <WebuiSearchField
            icon={<IconSearch aria-hidden="true" size={16} stroke={1.7} />}
            label={WEBUI_BUNNY_SEARCH_LABEL}
            placeholder={WEBUI_BUNNY_SEARCH_LABEL}
            value={props.query}
            onChange={(event) => props.onQueryChange(event.target.value)}
          />
          {props.creating ? (
            <SpaceNameForm
              label={WEBUI_BUNNY_NEW_SPACE_LABEL}
              initialValue=""
              submitLabel="创建"
              onSubmit={props.onCreate}
              onCancel={props.onCancelCreate}
            />
          ) : null}
          {props.rows.length > 0 ? (
            <ul className="webui-bunny-space-list">
              {props.rows.map((row) => (
                <li key={row.id} className="webui-bunny-space-row">
                  {props.renamingId === row.id ? (
                    <SpaceNameForm
                      label={`${WEBUI_BUNNY_RENAME_SPACE_LABEL}：${row.name}`}
                      initialValue={row.name}
                      submitLabel="保存"
                      onSubmit={(name) => props.onRename(row.id, name)}
                      onCancel={props.onCancelRename}
                    />
                  ) : (
                    <>
                      <WebuiButton
                        variant="selectable-row"
                        size="regular"
                        className="webui-bunny-space-select"
                        aria-current={props.selectedSpaceId === row.id ? "page" : undefined}
                        data-testid="bunny-space-row"
                        onClick={() => props.onSelectSpace(row.id)}
                      >
                        <span className="webui-bunny-space-name">{row.name}</span>
                        <span className="webui-bunny-space-count">{row.taskCount} 个任务</span>
                      </WebuiButton>
                      <WebuiIconButton
                        tone="bare"
                        size="compact"
                        className="webui-bunny-space-rename"
                        label={`${WEBUI_BUNNY_RENAME_SPACE_LABEL}：${row.name}`}
                        onClick={() => props.onStartRename(row.id)}
                      >
                        <IconPencil aria-hidden="true" size={16} stroke={1.7} />
                      </WebuiIconButton>
                    </>
                  )}
                </li>
              ))}
            </ul>
          ) : props.loading ? (
            <FeedbackSkeleton rows={3} label="正在加载事项" testId="bunny-spaces-loading" />
          ) : (
            <FeedbackEmpty title={WEBUI_BUNNY_EMPTY_TEXT} testId="bunny-spaces-empty" />
          )}
        </div>
      ) : null}
    </aside>
  );
}

export interface BunnyWorkbenchPanelProps {
  readonly owner: WebuiBunnyOwner;
  readonly onOpenSettings: () => void;
}

/** The panel, subscribed to the owner that holds Bunny's state. */
export function BunnyWorkbenchPanel({
  owner,
  onOpenSettings,
}: BunnyWorkbenchPanelProps): ReactElement | null {
  const snapshot = useWebuiBunnySnapshot(owner);
  const { show } = useWebuiToast();
  // A read that did not come back is said once, through the toast; the rows the
  // panel still has stay on screen.
  useWebuiToastError(snapshot.error, { testId: "bunny-workbench-read-error" });
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<{ readonly id: string }>();
  // The host's own view state is read once per mount, and before the list: an
  // open panel adopts the first Space it has, and adopting before the restore
  // would record a state the reader never chose.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    void (async () => {
      await owner.restoreViewState();
      await owner.loadWorkbench();
    })();
  }, [owner]);
  // Re-opening the panel re-reads the list: Bunny dispatches work while the
  // panel is closed, and a stale list is the first thing the reader would see.
  const wasOpen = useRef(snapshot.panelOpen);
  useEffect(() => {
    if (snapshot.panelOpen && !wasOpen.current) void owner.loadWorkbench();
    wasOpen.current = snapshot.panelOpen;
  }, [owner, snapshot.panelOpen]);

  if (snapshot.availability !== "available") return null;

  const announce = (outcome: WebuiBunnyMutation): boolean => {
    if (outcome.ok) return true;
    // "Nothing to choose from yet" is not a failure, and is said as quietly as
    // a confirmation would be.
    show({ tone: outcome.kind === "unavailable" ? "info" : "error", message: outcome.message });
    return false;
  };

  return (
    <BunnyWorkbenchView
      open={snapshot.panelOpen}
      onToggle={() => owner.setPanelOpen(!snapshot.panelOpen)}
      onOpenSettings={onOpenSettings}
      query={query}
      onQueryChange={setQuery}
      rows={webuiBunnySpaceRows(snapshot.spaces, snapshot.assignments, query)}
      {...(snapshot.spaceId === undefined ? {} : { selectedSpaceId: snapshot.spaceId })}
      onSelectSpace={(spaceId) => owner.selectSpace(spaceId)}
      loading={snapshot.status === "loading" || snapshot.status === "idle"}
      creating={creating}
      onStartCreate={() => setCreating(true)}
      onCancelCreate={() => setCreating(false)}
      onCreate={async (name) => announce(await owner.createSpace(name))}
      {...(renaming === undefined ? {} : { renamingId: renaming.id })}
      onStartRename={(id) => setRenaming({ id })}
      onCancelRename={() => setRenaming(undefined)}
      onRename={async (spaceId, name) => announce(await owner.updateSpace(spaceId, { name }))}
    />
  );
}
