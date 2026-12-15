// One task's full conversation, shown inside the workbench panel's task tab.
//
// The panel reads the task's history directly through the transcript port and
// follows its live stream through the per-session store; it never calls the
// main transcript's presentation-scoped history owner, so opening a task leaves
// the main conversation's page, selection, scroll position and draft alone.
// The messages themselves are the transcript's own renderer (published through
// `MessageItem.public.tsx`), so the task's user bubble, duration, thinking
// disclosure and assistant body look exactly like the conversation's.
import { useEffect, useMemo, useRef, type ReactElement } from "react";

import { FeedbackBusy, FeedbackEmpty } from "../../../ui/feedback.js";
import { useWebuiToastError } from "../../../ui/toast.js";
import { useWebuiApplicationOptional } from "../../../bindings/application-context.js";
import {
  useWebuiSessionCommands,
  useWebuiSessionRefusal,
  useWebuiSessionStream,
  useWebuiSessionTranscript,
} from "../../../bindings/use-session-state.js";
import {
  projectWebuiTranscriptView,
  type WebuiTranscriptView,
} from "../../transcript/projection/transcript-view-model.public.js";
import { WebuiTranscriptMessageItem } from "../../transcript/ui/MessageItem.public.js";
import { BunnyTaskComposer } from "./BunnyTaskComposer.js";

/** The label on the top-right of a task conversation. */
export const WEBUI_BUNNY_TASK_SENDER = "由 Bunny 发送";

/** The task conversation's top line: its title and who sent it. */
export function BunnyTaskConversationHeader({
  title,
}: {
  readonly title: string;
}): ReactElement {
  return (
    <div className="webui-bunny-task-head" data-testid="bunny-task-conversation-head">
      <span className="webui-bunny-task-head-title" title={title}>
        {title}
      </span>
      <span className="webui-bunny-task-sender" data-testid="bunny-task-sender">
        {WEBUI_BUNNY_TASK_SENDER}
      </span>
    </div>
  );
}

type WebuiTranscriptRenderEntry = WebuiTranscriptView["renderGroups"][number];

/** A read-only copy of one render group: the panel reads the conversation, so
 *  the per-message edit/rewind/fork actions have no command set to call. */
function withoutMessageActions(entry: WebuiTranscriptRenderEntry): WebuiTranscriptRenderEntry {
  const messageView = entry.view;
  if (
    !messageView ||
    messageView.source !== "historical" ||
    !("actions" in messageView)
  ) {
    return entry;
  }
  const { actions: _actions, ...rest } = messageView;
  return { ...entry, view: rest };
}

export interface BunnyTaskMessagesViewProps {
  readonly sessionId: string;
  readonly view: WebuiTranscriptView;
  readonly loading: boolean;
}

/** The task's messages, as a pure render of a projected transcript view. */
export function BunnyTaskMessagesView({
  sessionId,
  view,
  loading,
}: BunnyTaskMessagesViewProps): ReactElement {
  const entries = view.renderGroups.map(withoutMessageActions);
  return (
    <div
      className="webui-bunny-task-messages"
      data-testid="bunny-task-messages"
      data-session-id={sessionId}
    >
      {loading && entries.length === 0 ? (
        <FeedbackBusy label="正在读取任务对话" testId="bunny-task-loading" />
      ) : null}
      {view.showEmptyState ? (
        <FeedbackEmpty title="这个任务还没有消息" testId="bunny-task-empty" />
      ) : null}
      {entries.map(({ group, view: messageView }, index) =>
        messageView ? (
          <div
            key={messageView.renderKey ?? group.messageId}
            className="webui-bunny-task-message"
            data-webui-bunny-task-first={index === 0 ? "true" : undefined}
          >
            <WebuiTranscriptMessageItem
              view={messageView}
              wallClockDurationMs={group.wallClockDurationMs}
            />
          </div>
        ) : null,
      )}
    </div>
  );
}

export interface BunnyTaskConversationProps {
  readonly sessionId: string;
  readonly title: string;
  /** The panel's own draft for this task session. */
  readonly draft: string;
  readonly onDraftChange: (value: string) => void;
  /** The host accepted the draft; the panel clears this session's draft. */
  readonly onConsumeDraft: () => void;
}

/** The connected task conversation: history, live stream, messages, composer. */
export function BunnyTaskConversation({
  sessionId,
  title,
  draft,
  onDraftChange,
  onConsumeDraft,
}: BunnyTaskConversationProps): ReactElement {
  const application = useWebuiApplicationOptional();
  const commands = useWebuiSessionCommands(sessionId);
  const stream = useWebuiSessionStream(sessionId);
  const transcriptState = useWebuiSessionTranscript(sessionId);
  const refusal = useWebuiSessionRefusal(sessionId);
  const loading = transcriptState.loading;
  const error = transcriptState.error;
  useWebuiToastError(error === undefined ? undefined : `读取任务对话失败：${error}`);
  useWebuiToastError(refusal === undefined ? undefined : `任务发送失败：${refusal}`);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const followRef = useRef(true);
  const lastSessionRef = useRef(sessionId);

  // While the tab is open the task session is interesting to the application:
  // a secondary lease keeps its events and live turn observable without
  // selecting it or moving the main conversation's selected-view lease.
  useEffect(() => {
    const scope = application?.sessionScope;
    if (!scope) return undefined;
    return scope.acquire(sessionId, "secondary", `bunny-panel-task:${sessionId}`);
  }, [application, sessionId]);

  // Opening a task that is already running attaches to its active turn; an
  // idle task's probe settles without changing any visible state.
  useEffect(() => {
    commands?.recover();
  }, [commands]);

  // Read the task's history through the history owner's presentation-free
  // synchronize path: unlike loadPage, it never moves the main transcript's
  // presentation slot, and it commits the page into the task's own session
  // record (keyed by session), so the main conversation's page is untouched.
  const synchronizePage = application?.transcriptHistory.synchronizePage;
  useEffect(() => {
    if (!synchronizePage) return;
    void synchronizePage(sessionId);
  }, [synchronizePage, sessionId]);

  const view = useMemo(
    () =>
      projectWebuiTranscriptView({
        sessionId,
        visiblePage: transcriptState.page,
        streamMessages: stream.messages,
        ...(transcriptState.retainedMessages === undefined
          ? {}
          : { retainedMessages: transcriptState.retainedMessages }),
        ...(transcriptState.queueSends === undefined
          ? {}
          : { queueSends: transcriptState.queueSends }),
        streamPhase: stream.phase,
        ...(stream.messageSource ? { messageSource: stream.messageSource } : {}),
        processingStartedAtMs: stream.processingStartedAtMs,
        loading,
        error,
      }),
    [
      sessionId,
      transcriptState.page,
      transcriptState.retainedMessages,
      transcriptState.queueSends,
      stream.messages,
      stream.phase,
      stream.messageSource,
      stream.processingStartedAtMs,
      loading,
      error,
    ],
  );

  // Follow the end of the task conversation when it opens and while the reader
  // stays at the bottom; a reader who scrolled up keeps their place.
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    if (lastSessionRef.current !== sessionId) {
      lastSessionRef.current = sessionId;
      followRef.current = true;
    }
    if (followRef.current) element.scrollTop = element.scrollHeight;
  }, [sessionId, view]);

  return (
    <div
      className="webui-bunny-task-conversation"
      data-testid="bunny-task-conversation"
      data-session-id={sessionId}
    >
      <BunnyTaskConversationHeader title={title} />
      <div
        ref={scrollRef}
        className="webui-bunny-task-scroll"
        data-testid="bunny-task-scroll"
        onScroll={(event) => {
          const element = event.currentTarget;
          followRef.current =
            element.scrollHeight - element.scrollTop - element.clientHeight < 120;
        }}
      >
        <BunnyTaskMessagesView sessionId={sessionId} view={view} loading={loading} />
      </div>
      <BunnyTaskComposer
        sessionId={sessionId}
        draft={draft}
        onDraftChange={onDraftChange}
        onConsumeDraft={onConsumeDraft}
      />
    </div>
  );
}
