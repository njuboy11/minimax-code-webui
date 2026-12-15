// The task conversation's own input bar: the composer at the bottom of a task
// tab in the workbench panel.
//
// It is deliberately separate from the main conversation's composer: that
// composer submits to the selected session and keeps its draft in one shared
// slot, so reusing it would send into the main conversation or overwrite its
// draft. This bar sends to the task session it is given, holds its draft in the
// panel, and never touches the main conversation's selection or draft.
//
// The pure view is exported separately so its markup is assertable through
// `renderToStaticMarkup`; the connected component wires sending, model choice,
// permission mode, attachments and voice input.
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from "react";
import { IconMicrophone, IconPlayerStopFilled } from "@tabler/icons-react";

import { WebuiButton, WebuiIconButton } from "../../../ui/button.js";
import { WebuiDropdown } from "../../../ui/Dropdown.js";
import { WebuiFileInput, WebuiTextarea } from "../../../ui/field.js";
import { WebuiMenuItem } from "../../../ui/menu-item.js";
import { useWebuiToast, useWebuiToastError } from "../../../ui/toast.js";
import {
  useWebuiModelsWorkflows,
  useWebuiModelsWorkflowsState,
  useWebuiSettingsWorkflows,
  useWebuiSettingsWorkflowsState,
} from "../../../bindings/use-query-state.js";
import {
  useWebuiSessionCommands,
  useWebuiSessionSending,
} from "../../../bindings/use-session-state.js";
import type { WebuiAttachmentInput } from "../../../../shared/contracts/messages.js";
import type { WebuiModelEntry } from "../../../../shared/contracts/models.js";
import type { WebuiPermissionMode } from "../../settings/contracts/settings-port.js";
import { WebuiModelPicker } from "../../models/ui/ModelPicker.public.js";
import type {
  WebuiModelPickerDraft,
  WebuiModelPickerEntry,
} from "../../models/contracts/model-view.js";
import { buildWebuiModelSelectionRequest } from "../../models/contracts/model-selection.js";
import {
  chipLevelLabel,
  resolveEffortOptions,
} from "../../models/projection/thinking-control.public.js";
import {
  WebuiIconAttach,
  WebuiIconPermissionAuto,
  WebuiIconPermissionFull,
  WebuiIconPermissionRequest,
  WebuiIconSend,
  type WebuiIconProps,
} from "../../../shell/icons.js";

/** Same limits the main composer enforces for staged files. */
export const WEBUI_BUNNY_TASK_ATTACHMENT_LIMIT = 10;
export const WEBUI_BUNNY_TASK_ATTACHMENT_TOTAL_BYTES = 70 * 1024 * 1024;

export const WEBUI_BUNNY_TASK_INPUT_LABEL = "给任务发消息";
export const WEBUI_BUNNY_TASK_PLACEHOLDER = "输入消息…（Enter 发送，Shift+Enter 换行）";

/** One file staged for the task's next message. */
export interface WebuiBunnyTaskAttachment {
  readonly id: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly dataUrl: string;
  readonly kind: "image" | "file";
}

interface PermissionOption {
  readonly mode: WebuiPermissionMode;
  readonly label: string;
  readonly description: string;
  readonly Icon: (props: WebuiIconProps) => ReactElement;
}

const PERMISSION_OPTIONS: readonly PermissionOption[] = [
  {
    mode: "default",
    label: "请求批准",
    description: "编辑外部文件和使用互联网时始终询问",
    Icon: WebuiIconPermissionRequest,
  },
  {
    mode: "auto",
    label: "帮我批准",
    description: "仅对检测到的风险操作请求批准",
    Icon: WebuiIconPermissionAuto,
  },
  {
    mode: "bypassPermissions",
    label: "完全访问权限",
    description: "可不受限制地访问互联网和这台电脑上的任何文件",
    Icon: WebuiIconPermissionFull,
  },
];

function permissionOption(mode: WebuiPermissionMode | undefined): PermissionOption | undefined {
  return PERMISSION_OPTIONS.find((option) => option.mode === mode);
}

/** The task composer's shield: the runtime's permission mode, read and written
 *  through the settings owner (the same one the main composer's shield uses). */
export function BunnyTaskPermissionControl({
  mode,
  busy,
  unavailable,
  onChange,
}: {
  readonly mode: WebuiPermissionMode | undefined;
  readonly busy: boolean;
  readonly unavailable: boolean;
  readonly onChange: (mode: WebuiPermissionMode) => void;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const option = permissionOption(mode);
  const label = option?.label;
  return (
    <WebuiDropdown
      open={open}
      onOpen={() => setOpen(true)}
      onClose={() => setOpen(false)}
      managed
      role="menu"
      ariaLabel="授权模式"
      side="top"
      align="start"
      className="webui-bunny-permission-menu"
      trigger={(triggerProps) => {
        const { ref, ...rest } = triggerProps;
        const Icon = option?.Icon ?? WebuiIconPermissionRequest;
        return (
          <WebuiIconButton
            {...rest}
            ref={ref}
            tone="bare"
            size="compact"
            className="webui-bunny-task-permission"
            label={mode ? `授权模式：${label ?? mode}` : "授权模式"}
            title={
              unavailable
                ? "授权模式当前不可用"
                : mode
                  ? `授权模式：${label ?? mode}`
                  : undefined
            }
            data-testid="bunny-task-permission"
            disabled={unavailable || busy || !mode}
          >
            <Icon className="webui-bunny-task-permission-icon" />
          </WebuiIconButton>
        );
      }}
    >
      {PERMISSION_OPTIONS.map((entry) => {
        const active = mode === entry.mode;
        const Icon = entry.Icon;
        return (
          <WebuiMenuItem
            key={entry.mode}
            className="webui-bunny-permission-item"
            role="menuitemradio"
            aria-checked={active}
            icon={<Icon className="webui-bunny-task-permission-icon" />}
            data-testid={`bunny-task-permission-${entry.mode}`}
            onClick={() => {
              setOpen(false);
              onChange(entry.mode);
            }}
          >
            <span className="webui-bunny-permission-copy">
              <span className="webui-bunny-permission-label">{entry.label}</span>
              <span className="webui-bunny-permission-description">{entry.description}</span>
            </span>
          </WebuiMenuItem>
        );
      })}
    </WebuiDropdown>
  );
}

export interface BunnyTaskComposerViewProps {
  readonly draft: string;
  readonly onDraftChange: (value: string) => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  readonly onSend: () => void;
  readonly onStop: () => void;
  /** A turn is running on this task; the send button becomes stop. */
  readonly sending: boolean;
  /** Nothing to send, or this host cannot send. */
  readonly submitBlocked: boolean;
  /** This host has no send capability at all. */
  readonly disabled?: boolean;
  readonly placeholder?: string;
  readonly attachments: readonly WebuiBunnyTaskAttachment[];
  readonly onRemoveAttachment: (id: string) => void;
  readonly onOpenAttach: () => void;
  readonly attachmentBusy?: boolean;
  readonly permissionMode?: WebuiPermissionMode;
  readonly permissionBusy?: boolean;
  readonly permissionUnavailable?: boolean;
  readonly onPermissionChange?: (mode: WebuiPermissionMode) => void;
  readonly models: readonly WebuiModelPickerEntry[];
  readonly selectedModel?: WebuiModelEntry;
  readonly onSelectModel: (model: WebuiModelEntry, draft: WebuiModelPickerDraft) => void;
  readonly onModelSettingChange: (model: WebuiModelEntry, draft: WebuiModelPickerDraft) => void;
  readonly triggerLevel?: string;
  readonly micListening: boolean;
  readonly onToggleMic: () => void;
}

/** The task conversation's input bar, as a pure render of its state. */
export function BunnyTaskComposerView({
  draft,
  onDraftChange,
  onKeyDown,
  onSend,
  onStop,
  sending,
  submitBlocked,
  disabled = false,
  placeholder = WEBUI_BUNNY_TASK_PLACEHOLDER,
  attachments,
  onRemoveAttachment,
  onOpenAttach,
  attachmentBusy = false,
  permissionMode,
  permissionBusy = false,
  permissionUnavailable = false,
  onPermissionChange,
  models,
  selectedModel,
  onSelectModel,
  onModelSettingChange,
  triggerLevel,
  micListening,
  onToggleMic,
}: BunnyTaskComposerViewProps): ReactElement {
  return (
    <div className="webui-bunny-task-composer" data-testid="bunny-task-composer">
      {attachments.length > 0 ? (
        <ul className="webui-bunny-task-attachments" data-testid="bunny-task-attachments">
          {attachments.map((attachment) => (
            <li
              key={attachment.id}
              className="webui-bunny-task-attachment"
              data-testid="bunny-task-attachment"
            >
              <span className="webui-bunny-task-attachment-name" title={attachment.fileName}>
                {attachment.fileName}
              </span>
              <WebuiIconButton
                tone="bare"
                size="micro"
                className="webui-bunny-task-attachment-remove"
                label={`移除附件：${attachment.fileName}`}
                data-testid="bunny-task-attachment-remove"
                onClick={() => onRemoveAttachment(attachment.id)}
              >
                ×
              </WebuiIconButton>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="webui-bunny-task-composer-card">
        <WebuiTextarea
          controlSize="regular"
          value={draft}
          rows={2}
          aria-label={WEBUI_BUNNY_TASK_INPUT_LABEL}
          placeholder={placeholder}
          className="webui-bunny-task-composer-input"
          data-testid="bunny-task-input"
          disabled={disabled}
          onChange={(event) => onDraftChange(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <div className="webui-bunny-task-composer-toolbar" data-webui-composer-toolbar="true">
          <WebuiIconButton
            tone="bare"
            size="compact"
            className="webui-bunny-task-composer-add"
            label="添加文件或图片"
            data-testid="bunny-task-attach"
            disabled={disabled || attachmentBusy}
            onClick={onOpenAttach}
          >
            <WebuiIconAttach />
          </WebuiIconButton>
          <BunnyTaskPermissionControl
            mode={permissionMode}
            busy={permissionBusy}
            unavailable={permissionUnavailable}
            onChange={(mode) => onPermissionChange?.(mode)}
          />
          <div className="webui-bunny-task-composer-actions">
            <WebuiModelPicker
              models={models}
              selected={selectedModel}
              triggerLabel="模型"
              {...(triggerLevel ? { triggerLevel } : {})}
              onSelect={(model, modelDraft) => onSelectModel(model as WebuiModelEntry, modelDraft)}
              onSettingChange={(model, modelDraft) =>
                onModelSettingChange(model as WebuiModelEntry, modelDraft)
              }
            />
            <WebuiIconButton
              tone="bare"
              size="compact"
              className={
                micListening
                  ? "webui-bunny-task-mic webui-bunny-task-mic--listening"
                  : "webui-bunny-task-mic"
              }
              label={micListening ? "停止语音输入" : "语音输入"}
              title={micListening ? "停止语音输入" : "语音输入"}
              aria-pressed={micListening}
              data-testid="bunny-task-mic"
              disabled={disabled}
              onClick={onToggleMic}
            >
              <IconMicrophone aria-hidden="true" size={16} stroke={1.7} />
            </WebuiIconButton>
            {sending ? (
              <WebuiButton
                variant="send-action"
                size="composer-action"
                aria-label="停止"
                data-testid="bunny-task-stop"
                onClick={onStop}
              >
                <IconPlayerStopFilled aria-hidden="true" size={14} />
              </WebuiButton>
            ) : (
              <WebuiButton
                variant="send-action"
                size="composer-action"
                type="button"
                disabled={submitBlocked || disabled}
                data-testid="bunny-task-send"
                aria-label="发送"
                data-webui-composer-submit="true"
                onClick={onSend}
              >
                <WebuiIconSend />
              </WebuiButton>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface SpeechRecognitionAlternativeLike {
  readonly transcript?: string;
}
interface SpeechRecognitionResultLike {
  readonly 0?: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  readonly results?: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { readonly error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort?: () => void;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function speechRecognitionCtor(): SpeechRecognitionCtor | undefined {
  if (typeof window === "undefined") return undefined;
  const carrier = window as unknown as {
    readonly SpeechRecognition?: SpeechRecognitionCtor;
    readonly webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return carrier.SpeechRecognition ?? carrier.webkitSpeechRecognition;
}

function readBrowserFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error(`无法读取文件：${file.name}`));
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new Error(`无法读取文件：${file.name}`));
    reader.readAsDataURL(file);
  });
}

let nextAttachmentId = 0;

export interface BunnyTaskComposerProps {
  readonly sessionId: string;
  readonly draft: string;
  readonly onDraftChange: (value: string) => void;
  /** The host accepted the draft: the panel clears it. */
  readonly onConsumeDraft: () => void;
}

/** The connected task composer: sends to this task session only. */
export function BunnyTaskComposer({
  sessionId,
  draft,
  onDraftChange,
  onConsumeDraft,
}: BunnyTaskComposerProps): ReactElement {
  const { show } = useWebuiToast();
  const commands = useWebuiSessionCommands(sessionId);
  const sending = useWebuiSessionSending(sessionId);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | undefined>(undefined);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [attachments, setAttachments] = useState<readonly WebuiBunnyTaskAttachment[]>([]);
  const [attachmentBusy, setAttachmentBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [permissionError, setPermissionError] = useState<string>();
  const [modelsError, setModelsError] = useState<string>();
  const [permissionBusy, setPermissionBusy] = useState(false);
  const [permissionUnavailable, setPermissionUnavailable] = useState(false);
  useWebuiToastError(permissionError);
  useWebuiToastError(modelsError);

  // Permission mode is a runtime setting shared by every session; read it
  // through the settings owner, and write it back through the same owner.
  const settingsWorkflows = useWebuiSettingsWorkflows();
  const settingsSnapshot = useWebuiSettingsWorkflowsState();
  const permissionMode = settingsSnapshot.permissionMode.value;
  useEffect(() => {
    if (!settingsWorkflows) return undefined;
    if (!settingsWorkflows.canReadPermissionMode) {
      setPermissionUnavailable(true);
      return undefined;
    }
    let cancelled = false;
    void settingsWorkflows.loadPermissionMode().then(
      (outcome) => {
        if (cancelled) return;
        if (outcome.status === "ready") {
          setPermissionUnavailable(false);
          setPermissionError(undefined);
        } else if (outcome.status === "failed") {
          setPermissionUnavailable(true);
        }
      },
      (error: unknown) => {
        if (cancelled) return;
        setPermissionUnavailable(true);
        setPermissionError(error instanceof Error ? error.message : String(error));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [settingsWorkflows]);

  const changePermission = useCallback(
    (next: WebuiPermissionMode) => {
      if (!settingsWorkflows?.canWritePermissionMode) return;
      setPermissionBusy(true);
      setPermissionError(undefined);
      void settingsWorkflows
        .savePermissionMode(next)
        .then((settled) => {
          if (settled !== next) throw new Error("授权模式未能保存，请重试");
          setPermissionUnavailable(false);
        })
        .catch((error: unknown) => {
          setPermissionError(error instanceof Error ? error.message : String(error));
        })
        .finally(() => setPermissionBusy(false));
    },
    [settingsWorkflows],
  );

  // The task session's own model catalogue: acquired under this session's key
  // (never selected), so the main conversation's picked catalogue is untouched.
  const modelsWorkflows = useWebuiModelsWorkflows();
  useWebuiModelsWorkflowsState();
  const models: readonly WebuiModelEntry[] =
    modelsWorkflows?.readModelsFor(sessionId).value ?? [];
  useEffect(() => {
    if (!modelsWorkflows) return;
    void modelsWorkflows.acquireModels(sessionId);
  }, [modelsWorkflows, sessionId]);
  const selectedModel = models.find((model) => model.selected);
  const thinkingOptions = selectedModel ? resolveEffortOptions(selectedModel) : [];
  const triggerLevel = selectedModel
    ? chipLevelLabel(thinkingOptions, selectedModel.thinking?.effort)
    : "";
  const selectModel = useCallback(
    (model: WebuiModelEntry, modelDraft: WebuiModelPickerDraft) => {
      if (!modelsWorkflows) return;
      setModelsError(undefined);
      void modelsWorkflows
        .selectModel(buildWebuiModelSelectionRequest(model, modelDraft, sessionId))
        .catch((error: unknown) => {
          setModelsError(error instanceof Error ? error.message : String(error));
        });
    },
    [modelsWorkflows, sessionId],
  );

  // Attachments: the same browser read + limit the main composer applies.
  const addFiles = async (filesLike: FileList | readonly File[] | null): Promise<void> => {
    const files = filesLike ? Array.from(filesLike) : [];
    if (files.length === 0) return;
    if (attachments.length + files.length > WEBUI_BUNNY_TASK_ATTACHMENT_LIMIT) {
      show({
        tone: "error",
        message: `最多添加 ${WEBUI_BUNNY_TASK_ATTACHMENT_LIMIT} 个文件`,
      });
      return;
    }
    const totalBytes = [...attachments, ...files.map((file) => ({ sizeBytes: file.size }))].reduce(
      (sum, item) => sum + item.sizeBytes,
      0,
    );
    if (totalBytes > WEBUI_BUNNY_TASK_ATTACHMENT_TOTAL_BYTES) {
      show({ tone: "error", message: "附件总大小不能超过 70 MB" });
      return;
    }
    setAttachmentBusy(true);
    try {
      const additions = await Promise.all(
        files.map(async (file): Promise<WebuiBunnyTaskAttachment> => {
          const dataUrl = await readBrowserFile(file);
          nextAttachmentId += 1;
          return {
            id: `bunny-task-attachment-${nextAttachmentId}`,
            fileName: file.name,
            mimeType: file.type || "application/octet-stream",
            sizeBytes: file.size,
            dataUrl,
            kind: file.type.startsWith("image/") ? "image" : "file",
          };
        }),
      );
      setAttachments((current) => [...current, ...additions]);
    } catch (error) {
      show({
        tone: "error",
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setAttachmentBusy(false);
    }
  };

  const removeAttachment = (id: string): void => {
    setAttachments((current) => current.filter((attachment) => attachment.id !== id));
  };

  const trimmed = draft.trim();
  const hasInput = trimmed.length > 0 || attachments.length > 0;
  const submitBlocked = !hasInput || commands === undefined || attachmentBusy;

  const submit = (): void => {
    if (submitBlocked || !commands) return;
    const wireAttachments: readonly WebuiAttachmentInput[] = attachments.map((attachment) => ({
      meta: {
        attachmentType: attachment.kind,
        fileName: attachment.fileName,
        mimeType: attachment.mimeType,
        sizeBytes: attachment.sizeBytes,
      },
      local: { dataUrl: attachment.dataUrl },
    }));
    let ticket: ReturnType<typeof commands.send>;
    try {
      ticket = commands.send({
        message: trimmed,
        ...(wireAttachments.length > 0 ? { attachments: wireAttachments } : {}),
      });
    } catch (error) {
      show({
        tone: "error",
        message: error instanceof Error ? error.message : "发送失败",
      });
      return;
    }
    if (!ticket) {
      show({ tone: "error", message: "消息为空，未发送。" });
      return;
    }
    if (ticket.admission.kind === "dispatching" || ticket.admission.kind === "queued") {
      onConsumeDraft();
      setAttachments([]);
    } else if (ticket.admission.kind === "busy") {
      show({ tone: "info", message: "任务正在处理中，请稍后再发送。" });
    } else if (ticket.admission.kind === "unsupported") {
      show({ tone: "error", message: "当前环境不支持发送消息。" });
    } else {
      show({ tone: "error", message: "任务会话不存在，无法发送。" });
    }
    void ticket.completion.then((completion) => {
      if (completion.kind === "failed" || completion.kind === "creation-failed") {
        show({ tone: "error", message: `发送失败：${completion.error}` });
      } else if (completion.kind === "busy") {
        show({ tone: "info", message: "任务正在处理中，请稍后再发送。" });
      } else if (completion.kind === "unsupported") {
        show({ tone: "error", message: "当前环境不支持发送消息。" });
      } else if (completion.kind === "needs-session") {
        show({ tone: "error", message: "任务会话不存在，无法发送。" });
      }
    });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key !== "Enter" || event.shiftKey) return;
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    submit();
  };

  const stop = (): void => {
    if (!commands) return;
    void commands.stop().catch((error: unknown) => {
      show({
        tone: "error",
        message: error instanceof Error ? error.message : "停止失败",
      });
    });
  };

  const toggleMic = (): void => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = speechRecognitionCtor();
    if (!Ctor) {
      show({ tone: "info", message: "当前浏览器不支持语音输入" });
      return;
    }
    try {
      const recognition = new Ctor();
      recognition.lang = "zh-CN";
      recognition.interimResults = false;
      recognition.continuous = false;
      recognition.onresult = (event) => {
        const results = event.results;
        let transcript = "";
        if (results) {
          for (let index = 0; index < results.length; index += 1) {
            const text = results[index]?.[0]?.transcript;
            if (text) transcript += text;
          }
        }
        const text = transcript.trim();
        if (!text) return;
        const current = draftRef.current;
        onDraftChange(current ? `${current}${/\s$/u.test(current) ? "" : " "}${text}` : text);
      };
      recognition.onerror = () => {
        setListening(false);
        recognitionRef.current = undefined;
        show({ tone: "info", message: "语音输入未识别到内容或不可用" });
      };
      recognition.onend = () => {
        setListening(false);
        recognitionRef.current = undefined;
      };
      recognitionRef.current = recognition;
      setListening(true);
      recognition.start();
    } catch {
      setListening(false);
      recognitionRef.current = undefined;
      show({ tone: "info", message: "语音输入启动失败" });
    }
  };

  useEffect(
    () => () => {
      recognitionRef.current?.abort?.();
      recognitionRef.current = undefined;
    },
    [],
  );

  return (
    <>
      <WebuiFileInput
        ref={fileInputRef}
        multiple
        aria-label="添加文件或图片"
        data-testid="bunny-task-file-input"
        onChange={(event) => {
          void addFiles(event.currentTarget.files);
          event.currentTarget.value = "";
        }}
      />
      <BunnyTaskComposerView
        draft={draft}
        onDraftChange={onDraftChange}
        onKeyDown={handleKeyDown}
        onSend={submit}
        onStop={stop}
        sending={sending}
        submitBlocked={submitBlocked}
        disabled={commands === undefined}
        attachments={attachments}
        onRemoveAttachment={removeAttachment}
        onOpenAttach={() => fileInputRef.current?.click()}
        attachmentBusy={attachmentBusy}
        {...(permissionMode === undefined ? {} : { permissionMode })}
        permissionBusy={permissionBusy}
        permissionUnavailable={permissionUnavailable}
        onPermissionChange={changePermission}
        models={models}
        {...(selectedModel === undefined ? {} : { selectedModel })}
        onSelectModel={selectModel}
        onModelSettingChange={selectModel}
        {...(triggerLevel ? { triggerLevel } : {})}
        micListening={listening}
        onToggleMic={toggleMic}
      />
    </>
  );
}
