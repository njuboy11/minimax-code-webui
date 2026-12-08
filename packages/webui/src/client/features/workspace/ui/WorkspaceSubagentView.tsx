// A Subagent's own conversation, read beside the Session that spawned it.
//
// This view exists because the panel is a *second view of a Session*, not a
// navigation: opening a child from the Subagents section used to select the
// child's session, which replaced the conversation the person was reading and
// lost the place they were at. Everything here is therefore read-only and
// local to the panel.
//
// It reads the child's history through the transcript port **itself**, and not
// through the transcript history owner: `loadPage` is presentation-scoped, so a
// second reader would move the presentation slot away from the Session on
// screen and the main transcript's later page reads would be refused as stale.
// The child's live frames are read from the store instead, which is per-Session
// and costs the main transcript nothing.

import { useCallback, useEffect, useMemo, useState, type ReactElement } from "react";
import { IconChevronUp } from "@tabler/icons-react";

import { useWebuiPortSlice } from "../../../bindings/port-slices-context.js";
import { useWebuiSessionStream } from "../../../bindings/use-session-state.js";
import { mergeOlderTranscriptPage } from "../../../conversation/transcript-request-ownership.js";
import type { WebuiClientMessagePage } from "../../transcript/contracts/message-view.js";
import { projectWebuiTranscriptView } from "../../transcript/projection/transcript-view-model.js";
import { MessageItem } from "../../transcript/ui/MessageItem.js";
import type { WebuiWorkspaceSubagent } from "../../turn/contracts/stream-state.js";
import { WebuiAgentAvatar } from "../../../ui/agent-avatar.js";
import { WebuiButton } from "../../../ui/button.js";
import { FeedbackEmpty, FeedbackLiveRegion } from "../../../ui/feedback.js";
import { WebuiInline, WebuiStack } from "../../../ui/layout-primitives.js";
import { useWebuiToastError } from "../../../ui/toast.js";
import { formatWebuiSubagentDuration, projectWebuiSubagentMeta } from "../projection/subagent-view.js";

const SUBAGENT_COPY = {
  empty: "这个 Subagent 还没有消息",
  loading: "正在读取对话…",
  loadOlder: "加载更早消息",
  loadingOlder: "正在加载…",
  openInConversation: "在对话中打开",
  running: "运行中",
  completed: "已完成",
  error: "出错",
  unknown: "状态未知",
} as const;

/** The status word the header shows, from the row the sidebar already shows. */
function statusLabel(status: "running" | "completed" | "error" | "unknown"): string {
  switch (status) {
    case "running":
      return SUBAGENT_COPY.running;
    case "completed":
      return SUBAGENT_COPY.completed;
    case "error":
      return SUBAGENT_COPY.error;
    default:
      return SUBAGENT_COPY.unknown;
  }
}

export function WebuiSubagentView({
  sessionId,
  agentName,
  title,
  record,
  workspaceDir,
  onOpenSession,
}: {
  readonly sessionId: string;
  readonly agentName?: string;
  readonly title?: string;
  /** The progress projection's own row for this child, when the sidebar has one. */
  readonly record?: WebuiWorkspaceSubagent;
  readonly workspaceDir?: string;
  /** Leaves the panel and reads the child as the conversation — an explicit choice. */
  readonly onOpenSession?: (sessionId: string) => void;
}): ReactElement {
  const transcriptPort = useWebuiPortSlice("transcript");
  const sessionsPort = useWebuiPortSlice("sessions");
  const loadMessages = transcriptPort?.loadMessages;
  const getSession = sessionsPort?.getSession;
  const stream = useWebuiSessionStream(sessionId);
  const [page, setPage] = useState<WebuiClientMessagePage>();
  const [sessionRecord, setSessionRecord] = useState<Record<string, unknown>>();
  const [loading, setLoading] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<string>();
  // A running child's duration is measured against now, so the header has to
  // tick; a finished child's span never moves and the interval never runs.
  const running = record?.status === "running";
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  // The failure is said once, as a toast, and is not drawn in the view's layout.
  useWebuiToastError(error === undefined ? undefined : `读取 Subagent 对话失败：${error}`);

  useEffect(() => {
    if (!loadMessages) return undefined;
    let cancelled = false;
    setLoading(true);
    setError(undefined);
    void loadMessages({ id: sessionId })
      .then((next) => {
        if (cancelled) return;
        setPage(next);
        setLoading(false);
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        setError(reason instanceof Error ? reason.message : String(reason));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadMessages, sessionId]);

  // The child's own session record: the model it runs on and the span of its
  // life are facts the message page does not carry. A host that cannot answer
  // leaves the record undefined and the header says less.
  useEffect(() => {
    if (!getSession) return undefined;
    let cancelled = false;
    void getSession({ id: sessionId })
      .then((result) => {
        if (cancelled) return;
        setSessionRecord(result?.session as Record<string, unknown> | undefined);
      })
      .catch(() => {
        // The record is a supplement, not the view: a refusal leaves the header
        // with what the projection's row already says.
      });
    return () => {
      cancelled = true;
    };
  }, [getSession, sessionId]);

  const meta = useMemo(
    () => projectWebuiSubagentMeta({
      ...(record ? { record } : {}),
      content: {
        ...(agentName ? { agentName } : {}),
        ...(title ? { title } : {}),
      },
      ...(sessionRecord ? { session: sessionRecord } : {}),
      ...(page ? { page } : {}),
      nowMs,
    }),
    [record, agentName, title, sessionRecord, page, nowMs],
  );

  const view = useMemo(
    () =>
      projectWebuiTranscriptView({
        sessionId,
        visiblePage: page ?? {},
        streamMessages: stream.messages,
        streamPhase: stream.phase,
        ...(stream.messageSource ? { messageSource: stream.messageSource } : {}),
        processingStartedAtMs: stream.processingStartedAtMs,
        loading,
        error,
      }),
    [page, stream.messages, stream.phase, stream.messageSource, stream.processingStartedAtMs, loading, error, sessionId],
  );

  const loadOlder = useCallback(() => {
    const cursor = page?.nextCursor;
    if (!loadMessages || !cursor || loadingOlder) return;
    setLoadingOlder(true);
    void loadMessages({ id: sessionId, before: cursor })
      .then((older) => {
        setPage((current) => {
          if (!current) return older;
          const merged = mergeOlderTranscriptPage(
            { ownerSessionId: sessionId, generation: 0, page: current, loading: false },
            older,
            cursor,
          );
          if (merged.error) setError(merged.error);
          return merged.state.page;
        });
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)))
      .finally(() => setLoadingOlder(false));
  }, [loadMessages, page?.nextCursor, loadingOlder, sessionId]);

  const duration = formatWebuiSubagentDuration(meta.durationMs);
  const heading = meta.title?.trim() || meta.agentName || "Subagent";

  return (
    <div
      className="webui-subagent-view"
      data-testid="workspace-subagent-view"
      data-session-id={sessionId}
    >
      <div className="webui-subagent-view-header">
        <WebuiAgentAvatar {...(meta.agentName ? { agentName: meta.agentName } : {})} size="compact" />
        <div className="webui-subagent-view-heading">
          <span className="webui-subagent-view-title" title={heading}>{heading}</span>
          <span className="webui-subagent-view-facts">
            <span className={`webui-subagent-view-status webui-subagent-view-status--${meta.status}`}>
              {statusLabel(meta.status)}
            </span>
            {meta.model ? <span data-testid="workspace-subagent-model">{meta.model}</span> : null}
            {duration ? <span data-testid="workspace-subagent-duration">{duration}</span> : null}
          </span>
        </div>
        {onOpenSession ? (
          <WebuiButton
            variant="quiet-secondary"
            size="compact"
            className="webui-subagent-view-open"
            onClick={() => onOpenSession(sessionId)}
          >
            {SUBAGENT_COPY.openInConversation}
          </WebuiButton>
        ) : null}
      </div>
      <div className="webui-subagent-view-body message-container-viewport scrollbar-hide">
        <WebuiStack gap="small" className="message-list w-full" data-webui-message-list="true">
          {page?.hasMore && page.nextCursor ? (
            <WebuiInline align="stretch" justify="center" className="w-full py-1">
              <WebuiButton
                variant="grouped"
                size="pill"
                onClick={loadOlder}
                disabled={loadingOlder}
                aria-label={loadingOlder ? SUBAGENT_COPY.loadingOlder : SUBAGENT_COPY.loadOlder}
              >
                <IconChevronUp aria-hidden="true" className="size-4 flex-none" size={16} stroke={1.7} />
                <span>{loadingOlder ? SUBAGENT_COPY.loadingOlder : SUBAGENT_COPY.loadOlder}</span>
              </WebuiButton>
            </WebuiInline>
          ) : null}
          {loading && view.renderGroups.length === 0 ? (
            <FeedbackLiveRegion className="webui-subagent-view-status">{SUBAGENT_COPY.loading}</FeedbackLiveRegion>
          ) : null}
          {view.showEmptyState ? (
            <FeedbackEmpty className="webui-subagent-view-empty" title={SUBAGENT_COPY.empty} />
          ) : null}
          {view.renderGroups.map(({ group, view: messageView, questionnaire }) =>
            messageView ? (
              <MessageItem
                key={messageView.renderKey ?? group.messageId}
                view={messageView}
                wallClockDurationMs={group.wallClockDurationMs}
                {...(workspaceDir ? { workspaceDir } : {})}
              />
            ) : null,
          )}
        </WebuiStack>
      </div>
    </div>
  );
}
