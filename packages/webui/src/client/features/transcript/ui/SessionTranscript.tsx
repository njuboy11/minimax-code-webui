// SessionTranscript — the per-session message log: groups, projectWebuiMessage
// flattening, history paging, streaming loader, and the embedded
// WebuiQuestionnaireResponse renderer for historical questionnaire answers.

import { Fragment, memo, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { IconChevronDown, IconChevronUp, IconX } from "@tabler/icons-react";
import { ChatSkeleton } from "./TranscriptSkeletons.js";
import { ActivityIndicator, MessageAfterQueryStreamingPlaceholder } from "./ActivityIndicator.js";
import { TurnNavigator, type TurnNavigatorPreview } from "./TurnNavigator.js";
import { MessageItem } from "./MessageItem.js";
import { formatWebuiMessageTimestamp } from "../projection/message-timestamp.js";
import { useWebuiSessionQuestionnaire, useWebuiSessionTranscript, useWebuiSessionStream, useWebuiTranscriptHistoryOwner, useWebuiTranscriptSettlementOwner } from "../../../bindings/use-session-state.js";
import { isWebuiPlanReviewRequest } from "../../interactions/contracts/plan-mode.js";
import { WebuiTranscriptPlanDelivery } from "./PlanDelivery.js";
import { WebuiQuestionnaireResponse } from "./QuestionnaireResponse.js";
import type { WebuiClientMessagePage } from "../contracts/message-view.js";
import type { WebuiTranscriptItem } from "../contracts/transcript-view.js";
import type { WebuiTranscriptCommands } from "../contracts/session-read-port.js";
import type { WebuiQuestionnaireRequest } from "../../../../shared/contracts/interactions.js";
import { scrollWebuiTargetIntoView } from "../../../bindings/browser-effects.js";
import { useWebuiBrowserCapabilities } from "../../../bindings/browser-capabilities.js";
import { WebuiInline, WebuiStack } from "../../../ui/layout-primitives.js";
import { useWebuiToastError } from "../../../ui/toast.js";

import type { WebuiMessageFileReference } from "../projection/message-file-reference.js";
import type { WorkspacePanelCommand } from "../../workspace/contracts/panel-command.js";
import {
  type WebuiTranscriptGroup,
} from "../projection/transcript-projection.js";
import { projectWebuiTranscriptView } from "../projection/transcript-view-model.js";
import {
  transcriptViewport,
  useWebuiTranscriptScroll,
} from "../bindings/use-transcript-scroll.js";
import { WebuiWorkspaceFileUrlProvider } from "./markdown.public.js";
import { WebuiButton, WebuiIconButton } from "../../../ui/button.js";
import { searchWebuiTranscriptGroups } from "../projection/transcript-search.js";
import { createWebuiTranscriptScrollMemory } from "../../../platform/scroll-memory.js";
import { buildWebuiQuoteContext } from "../projection/chat-selection.js";

import { FeedbackBusy, FeedbackEmpty, FeedbackLiveRegion } from "../../../ui/feedback.js";
const EMPTY_TRANSCRIPT_PAGE: WebuiClientMessagePage = {};


// --- TurnNavigator integration ------------------------------------------------
//
// `TurnNavigator` is the presentational seam and defers hover, scroll and jump
// to this integrator. The helpers below are that integration's pure halves,
// exported so the node-environment suite can assert them without a DOM: which
// message a tick anchors to, what one turn's hover preview shows, and what a
// reveal does to its target. The mouse wiring itself (setState on hover,
// querySelector on activate) stays in the component and is the boundary SSR
// cannot reach.

/** Every rendered message root carries `data-message-id` (MessageItem), so a
 *  tick reuses that attribute as its anchor instead of a second anchor
 *  system. Quotes and backslashes are escaped so a message id cannot close
 *  the attribute selector. */
export function turnNavigatorAnchorSelector(turnId: string): string {
  return `[data-message-id="${turnId.replace(/["\\]/g, "\\$&")}"]`;
}

export const TURN_NAVIGATOR_FLASH_CLASS = "webui-turn-jump-flash";
const TURN_NAVIGATOR_FLASH_MS = 1200;

export interface WebuiTurnRevealTarget {
  scrollIntoView(options?: ScrollIntoViewOptions): void;
  readonly classList: { add(token: string): void; remove(token: string): void };
}

/** Reveal one turn after a tick activation: center it in the transcript
 *  viewport and flash it so the destination is findable. The class is removed
 *  after `flashMs` so the highlight stays transient. */
export function revealTurnNavigatorAnchor(
  target: WebuiTurnRevealTarget,
  flashMs = TURN_NAVIGATOR_FLASH_MS,
): void {
  scrollWebuiTargetIntoView(target, { block: "center" });
  target.classList.add(TURN_NAVIGATOR_FLASH_CLASS);
  setTimeout(() => target.classList.remove(TURN_NAVIGATOR_FLASH_CLASS), flashMs);
}

const TURN_NAVIGATOR_RESPONSE_MAX_CHARS = 120;

/** The preview's one-line answer summary: the first non-empty line, capped. */
function firstTurnSummaryLine(text: string): string {
  const line = text.split("\n").find((candidate) => candidate.trim().length > 0) ?? "";
  return line.length > TURN_NAVIGATOR_RESPONSE_MAX_CHARS
    ? `${line.slice(0, TURN_NAVIGATOR_RESPONSE_MAX_CHARS - 1)}…`
    : line;
}

function hasAssistantItems(group: WebuiTranscriptGroup): boolean {
  return group.items.some((item) => item.kind === "assistant");
}

function turnUserQuery(
  groups: readonly WebuiTranscriptGroup[],
  fromIndex: number,
  step: 1 | -1,
): string | undefined {
  for (let index = fromIndex; index >= 0 && index < groups.length; index += step) {
    const userItem = groups[index]?.items.find(
      (item): item is Extract<WebuiTranscriptItem, { text: string }> => item.kind === "user",
    );
    if (userItem) return userItem.text;
  }
  return undefined;
}

/** The hover preview for one tick: the turn's 1-based number among the
 *  assistant blocks the strip lists, its first answer line as the summary, the
 *  group's own timestamp, framed by the user queries on both sides. Returns
 *  null when the id is not one of the assistant turns the strip lists — the
 *  numbering and membership mirror `projectTurnRows`. */
export function projectTurnNavigatorPreview(input: {
  readonly turnId: string;
  readonly groups: readonly WebuiTranscriptGroup[];
}): TurnNavigatorPreview | null {
  const assistantGroups = input.groups.filter(hasAssistantItems);
  const tickIndex = assistantGroups.findIndex((group) => group.messageId === input.turnId);
  if (tickIndex < 0) return null;
  const group = assistantGroups[tickIndex]!;
  const groupIndex = input.groups.indexOf(group);
  const answer = group.items.find(
    (item): item is Extract<WebuiTranscriptItem, { text: string }> =>
      item.kind === "assistant" && item.text.trim().length > 0,
  );
  const time = formatWebuiMessageTimestamp(
    group.items.find((item) => typeof item.timestamp === "number")?.timestamp,
  );
  const previousQuery = groupIndex > 0 ? turnUserQuery(input.groups, groupIndex - 1, -1) : undefined;
  const nextQuery =
    groupIndex >= 0 && groupIndex < input.groups.length - 1
      ? turnUserQuery(input.groups, groupIndex + 1, 1)
      : undefined;
  return {
    title: `第 ${tickIndex + 1} 轮`,
    ...(time ? { time } : {}),
    ...(previousQuery ? { previousQuery } : {}),
    ...(nextQuery ? { nextQuery } : {}),
    ...(answer ? { response: firstTurnSummaryLine(answer.text) } : {}),
  };
}

function WebuiSessionTranscriptView({
  sessionId,
  initialMessages,
  transcriptCommands,
  compactionRunning = false,
  compactionOutput,
  answerPlanBuild,
  workspaceDir,
  workspaceFileUrl,
  onOpenFile,
  onOpenTurnReview,
  onOpenPlanFile,
  onQuote,
}: {
  readonly sessionId: string;
  readonly initialMessages?: WebuiClientMessagePage;
  readonly compactionRunning?: boolean;
  readonly compactionOutput?: string;
  readonly workspaceDir?: string;
  /** Serves a workspace file's bytes, so a linked image or clip can be drawn in place. */
  readonly workspaceFileUrl?: (input: { readonly workspaceDir: string; readonly path: string }) => string;
  readonly onOpenFile?: (input: { readonly sessionId: string; readonly workspaceDir: string; readonly reference: WebuiMessageFileReference }) => void;
  readonly onOpenTurnReview?: (command: Extract<WorkspacePanelCommand, { type: "open-turn-review" }>) => void;
  readonly onOpenPlanFile?: (input: { readonly sessionId: string; readonly path: string; readonly content: string }) => void;
  /** A selected excerpt (optionally commented) to bring back to the composer. */
  readonly onQuote?: (context: string) => void;
  readonly answerPlanBuild?: (request: WebuiQuestionnaireRequest) => Promise<void>;
  readonly transcriptCommands?: WebuiTranscriptCommands;
}): ReactElement {
  const historyOwner = useWebuiTranscriptHistoryOwner();
  const settlementOwner = useWebuiTranscriptSettlementOwner();
  const transcriptState = useWebuiSessionTranscript(sessionId);
  const hasCanonicalPage = transcriptState.page.messages !== undefined;
  const visiblePage = hasCanonicalPage
    ? transcriptState.page
    : initialMessages ?? transcriptState.page ?? EMPTY_TRANSCRIPT_PAGE;
  const loading = hasCanonicalPage
    ? transcriptState.loading
    : initialMessages
      ? false
      : transcriptState.loading;
  const error = transcriptState.error;
  // The load failure is said once and it leaves the layout alone: the list
  // below is either empty or already drawn, and a notice that takes room
  // from it is a state pretending to be a message.
  useWebuiToastError(error === undefined ? undefined : `Unable to load messages: ${error}`);
  const transcriptRef = useRef<HTMLElement | null>(null);
  const { dom: browserDom, storage: browserStorage } = useWebuiBrowserCapabilities();
  const stream = useWebuiSessionStream(sessionId);
  const streamPhase = stream.phase;
  // The plan file is a MESSAGE in the transcript, not a floating card: the
  // it is rendered as the footer of the turn that wrote the plan. It lives
  // on the pending questionnaire, so the transcript reads the same channel the
  // composer does and anchors the card to `request.tool.messageId`.
  //
  // The composer keeps its own copy for the decision; this read only decides
  // whether a plan card belongs in the message column.
  const pendingQuestionnaire = useWebuiSessionQuestionnaire(sessionId);
  const planReview = isWebuiPlanReviewRequest(pendingQuestionnaire)
    ? pendingQuestionnaire
    : undefined;
  // The card is a MESSAGE in the transcript, not a floating card: it anchors to
  // the turn that wrote the plan.
  const planAnchorMessageId = planReview?.tool?.messageId;
  // History and stream frames feed one transcript projection. The live
  // records update the same message identities in this list while history
  // supplies the persisted fields and older messages.
  useEffect(() => {
    if (initialMessages) historyOwner?.seed(sessionId, initialMessages);
    void historyOwner?.loadPage(sessionId);
  }, [historyOwner, initialMessages, sessionId]);
  // One view model, derived in one place (`projection/transcript-view-model.ts`);
  // this component renders what it returns.
  const view = useMemo(
    () =>
      projectWebuiTranscriptView({
        sessionId,
        visiblePage,
        streamMessages: stream.messages,
        retainedMessages: transcriptState.retainedMessages,
        queueSends: transcriptState.queueSends,
        streamPhase,
        messageSource: stream.messageSource,
        processingStartedAtMs: stream.processingStartedAtMs,
        loading,
        error,
      }),
    [
      error,
      loading,
      sessionId,
      stream.messages,
      stream.processingStartedAtMs,
      streamPhase,
      stream.messageSource,
      transcriptState.retainedMessages,
      transcriptState.queueSends,
      visiblePage,
    ],
  );
  const {
    groups,
    renderGroups,
    turnLive,
    showThinking,
    showAfterQuery,
    turns,
    showEmptyState,
  } = view;
  const compactionSummary = compactionOutput?.replace(/\s*\r?\n\s*/gu, " · ").trim();
  // The scroll binding owns the viewport, the auto-follow policy and the pin.
  const scrollMemory = useMemo(
    () => createWebuiTranscriptScrollMemory(browserStorage),
    [browserStorage],
  );
  const { releaseAutoFollow } = useWebuiTranscriptScroll({
    transcriptRef,
    sessionId,
    turnLive,
    memory: scrollMemory,
  });
  // The navigator's tick interactions: hover decides which turn the preview
  // card describes, activation jumps the viewport to that turn's message root.
  // `TurnNavigator` renders; this integrator owns the state and the DOM.
  const [hoveredTurnId, setHoveredTurnId] = useState<string>();
  const navigatorPreview = useMemo(
    () =>
      hoveredTurnId
        ? projectTurnNavigatorPreview({ turnId: hoveredTurnId, groups })
        : null,
    [groups, hoveredTurnId],
  );
  // In-conversation search (⌘/Ctrl+F): find a query across the rendered
  // messages, step through matches, and bring the active message into sight.
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchIndex, setSearchIndex] = useState(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchMatches = useMemo(
    () => searchWebuiTranscriptGroups(groups, searchQuery),
    [groups, searchQuery],
  );
  const activeSearchIndex = searchMatches.length > 0
    ? Math.min(Math.max(searchIndex, 0), searchMatches.length - 1)
    : 0;
  const activeSearchMatch = searchMatches[activeSearchIndex];
  const closeSearch = () => {
    setSearchOpen(false);
    setSearchQuery("");
    setSearchIndex(0);
  };
  const stepSearch = (step: 1 | -1) => {
    if (searchMatches.length === 0) return;
    setSearchIndex((current) => {
      const base = Math.min(Math.max(current, 0), searchMatches.length - 1);
      return (base + step + searchMatches.length) % searchMatches.length;
    });
  };
  useEffect(() => {
    setSearchOpen(false);
    setSearchQuery("");
    setSearchIndex(0);
  }, [sessionId]);
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "f") {
        const active = typeof document !== "undefined" ? document.activeElement : null;
        const section = transcriptRef.current;
        const outsideTranscript = active && active !== document.body &&
          section && !section.contains(active) &&
          !(active as HTMLElement).closest?.('[data-webui-session-header="true"]');
        if (outsideTranscript) return;
        event.preventDefault();
        setSearchOpen(true);
        requestAnimationFrame(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        });
        return;
      }
      if (event.key === "Escape" && searchOpen) {
        const active = typeof document !== "undefined" ? document.activeElement : null;
        const section = transcriptRef.current;
        if (active === searchInputRef.current || (active && section?.contains(active)) || active === document.body) {
          event.preventDefault();
          closeSearch();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [searchOpen]);
  useEffect(() => {
    const section = transcriptRef.current;
    if (!section) return undefined;
    const token = "webui-transcript-search-active";
    const clear = () => {
      section.querySelectorAll(`.${token}`).forEach((element) => element.classList.remove(token));
    };
    clear();
    if (!searchOpen || !activeSearchMatch) return clear;
    const escaped = activeSearchMatch.groupId.replace(/["\\]/g, "\\$&");
    const anchor = section.querySelector<HTMLElement>(`[data-message-id="${escaped}"]`);
    const target = anchor?.closest<HTMLElement>("[data-webui-message-root]") ?? anchor;
    if (!target) return clear;
    target.classList.add(token);
    releaseAutoFollow();
    scrollWebuiTargetIntoView(target, { block: "center" });
    return clear;
  }, [activeSearchMatch?.key, releaseAutoFollow, searchOpen]);
  // Selected-text quoting: a selection inside the transcript raises a small
  // floating toolbar with 「引用到对话」 and 「评论」. The selection text and its
  // viewport rectangle are read on selectionchange/pointerup; the toolbar sits
  // in fixed coordinates so scrolling the transcript cannot detach it from the
  // selection it acts on.
  const [quoteToolbar, setQuoteToolbar] = useState<{
    readonly text: string;
    readonly top: number;
    readonly left: number;
  }>();
  const [commentMode, setCommentMode] = useState(false);
  const [commentText, setCommentText] = useState("");
  // Opening the comment field moves focus into it, which clears the document
  // selection; the draft must not be dismissed by the selection it no longer
  // needs. A ref is read at event time, so the autoFocus selectionchange that
  // lands before the effect re-subscribes sees the draft as open.
  const commentOpenRef = useRef(false);
  useEffect(() => {
    if (!onQuote || typeof window === "undefined") return undefined;
    const section = transcriptRef.current;
    const dismiss = () => {
      setQuoteToolbar(undefined);
      setCommentMode(false);
      setCommentText("");
    };
    const measure = () => {
      if (commentOpenRef.current) return;
      const selection = window.getSelection();
      if (!selection || selection.rangeCount === 0 || selection.isCollapsed || !section) {
        dismiss();
        return;
      }
      const range = selection.getRangeAt(0);
      const anchor = range.commonAncestorContainer;
      const node = anchor.nodeType === 1 ? (anchor as Element) : anchor.parentElement;
      if (!node || !section.contains(node)) {
        dismiss();
        return;
      }
      const text = selection.toString().trim();
      if (!text) {
        dismiss();
        return;
      }
      const rect = range.getBoundingClientRect();
      const viewportWidth = window.innerWidth || 1024;
      const viewportHeight = window.innerHeight || 768;
      const left = Math.min(Math.max(rect.left + rect.width / 2, 110), Math.max(110, viewportWidth - 110));
      const above = rect.top - 52 >= 8;
      const top = above ? rect.top - 52 : Math.min(rect.bottom + 12, viewportHeight - 52);
      setQuoteToolbar((current) =>
        current && current.text === text && Math.abs(current.top - top) < 1 && Math.abs(current.left - left) < 1
          ? current
          : { text, top, left },
      );
    };
    let frame = 0;
    const schedule = () => {
      // The DOM selection updates around the pointer event; measuring on the
      // next frame sees the final range.
      if (frame) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    };
    const stopSelectionWatch = browserDom.listenForSelectionChange(schedule);
    section?.addEventListener("pointerup", schedule);
    section?.addEventListener("keyup", schedule);
    const onScroll = () => {
      // A fixed toolbar over a scrolled-away selection is a toolbar pointing at
      // text that is no longer there; an open comment draft keeps its anchor.
      if (commentOpenRef.current) return;
      dismiss();
    };
    section?.addEventListener("scroll", onScroll, true);
    return () => {
      stopSelectionWatch();
      if (frame) window.cancelAnimationFrame(frame);
      section?.removeEventListener("pointerup", schedule);
      section?.removeEventListener("keyup", schedule);
      section?.removeEventListener("scroll", onScroll, true);
    };
  }, [onQuote, browserDom]);
  const clearSelection = () => {
    commentOpenRef.current = false;
    if (typeof window !== "undefined") window.getSelection()?.removeAllRanges();
    setQuoteToolbar(undefined);
    setCommentMode(false);
    setCommentText("");
  };
  const submitQuote = (comment?: string) => {
    if (!quoteToolbar || !onQuote) return;
    const context = buildWebuiQuoteContext({
      text: quoteToolbar.text,
      ...(comment ? { comment } : {}),
    });
    if (context) onQuote(context);
    clearSelection();
  };
  const activateNavigatorTick = (turnId: string) => {
    const anchor = transcriptRef.current?.querySelector<HTMLElement>(
      turnNavigatorAnchorSelector(turnId),
    );
    if (!anchor) return;
    // 跳转是读者主动离开贴底跟随：先交还控制权，否则后续内容增长会把
    // 视口从落点拽回底部（loadOlder 出于同一原因先释放）。
    releaseAutoFollow();
    revealTurnNavigatorAnchor(anchor);
  };
  const loadOlder = visiblePage.hasMore && visiblePage.nextCursor
    ? () => {
        if (loading) return;
        const requestedCursor = visiblePage.nextCursor;
        if (!requestedCursor) return;
        // 翻历史是用户主动往上走：交还控制权，否则更早消息并进来之后
        // 贴底跟随会把他从正在读的位置拽回末尾。
        releaseAutoFollow();
        const viewport = transcriptViewport(transcriptRef.current);
        const previousScrollTop = viewport?.scrollTop;
        void historyOwner?.loadOlder(sessionId, requestedCursor).then((outcome) => {
          requestAnimationFrame(() => {
            if (
              outcome.status === "applied" &&
              historyOwner.isCurrentPage(outcome.page) &&
              transcriptRef.current?.dataset.webuiTranscript === sessionId &&
              viewport?.isConnected &&
              previousScrollTop !== undefined
            ) {
              viewport.scrollTop = previousScrollTop;
            }
          });
        });
      }
    : undefined;
  // A new function each render is fine: the media elements it feeds only reload
  // when the URL itself changes.
  const buildFileUrl = workspaceFileUrl && workspaceDir
    ? (path: string) => workspaceFileUrl({ workspaceDir, path })
    : undefined;

  return (
    <WebuiWorkspaceFileUrlProvider build={buildFileUrl}>
    <section
      ref={transcriptRef}
      aria-label="Transcript"
      data-webui-transcript={sessionId}
      data-webui-transcript-synchronization={transcriptState.synchronization?.phase}
      data-webui-transcript-empty={showEmptyState ? "true" : undefined}
      className="message-container-viewport scrollbar-hide webui-session-transcript-scroll relative flex w-full flex-col"
      data-webui-session-transcript-scroll="true"
    >
      {searchOpen ? (
        <div
          className="webui-transcript-search"
          data-testid="transcript-search-bar"
          role="search"
          aria-label="在对话中搜索"
        >
          <div className="webui-transcript-search-row">
            <input
              ref={searchInputRef}
              className="webui-transcript-search-input"
              data-testid="transcript-search-input"
              aria-label="在对话中搜索"
              placeholder="在对话中搜索"
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setSearchIndex(0);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  stepSearch(event.shiftKey ? -1 : 1);
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  closeSearch();
                }
              }}
            />
            <span className="webui-transcript-search-count" data-testid="transcript-search-count">
              {searchQuery.trim()
                ? searchMatches.length === 0
                  ? "无匹配"
                  : `${activeSearchIndex + 1} / ${searchMatches.length}`
                : ""}
            </span>
            <WebuiIconButton
              tone="bare"
              size="micro"
              label="上一个匹配"
              data-testid="transcript-search-prev"
              disabled={searchMatches.length === 0}
              onClick={() => stepSearch(-1)}
            >
              <IconChevronUp aria-hidden="true" size={16} stroke={1.7} />
            </WebuiIconButton>
            <WebuiIconButton
              tone="bare"
              size="micro"
              label="下一个匹配"
              data-testid="transcript-search-next"
              disabled={searchMatches.length === 0}
              onClick={() => stepSearch(1)}
            >
              <IconChevronDown aria-hidden="true" size={16} stroke={1.7} />
            </WebuiIconButton>
            <WebuiIconButton
              tone="bare"
              size="micro"
              label="关闭搜索"
              data-testid="transcript-search-close"
              onClick={closeSearch}
            >
              <IconX aria-hidden="true" size={16} stroke={1.7} />
            </WebuiIconButton>
          </div>
          {activeSearchMatch ? (
            <p className="webui-transcript-search-snippet" data-testid="transcript-search-snippet">
              <span className="webui-transcript-search-snippet-role">
                {activeSearchMatch.role === "user" ? "你" : activeSearchMatch.role === "assistant" ? "助手" : "消息"}
              </span>
              {activeSearchMatch.snippet}
            </p>
          ) : null}
        </div>
      ) : null}
      <WebuiStack
        gap="small"
        className="message-list w-full"
        data-webui-message-list="true"
      >
        {!turnLive && loading && renderGroups.length === 0 ? <ChatSkeleton /> : null}
        {showEmptyState ? (
          <FeedbackEmpty
            className="webui-transcript-empty-state"
            title="当前会话暂无消息"
            testId="transcript-empty-state"
          />
        ) : null}
        {transcriptState.synchronization?.phase === "failed" ? (
          <WebuiInline gap="small" data-webui-transcript-sync="failed">
            {/* The synchronization notice is said through the shared live
                region: the family owns how a message is announced, and this
                surface keeps the words, the place and the way out. */}
            <FeedbackLiveRegion>回复内容已保留，历史记录尚未同步。</FeedbackLiveRegion>
            <WebuiButton variant="plain" size="regular" onClick={() => settlementOwner?.retry(sessionId)}>重试同步</WebuiButton>
          </WebuiInline>
        ) : null}
        {loadOlder ? (
          <WebuiInline align="stretch" justify="center" className="w-full py-1">
            <WebuiButton variant="grouped" size="pill" onClick={loadOlder}
              disabled={loading}
              aria-label={loading ? "正在加载更早消息" : "加载更早消息"}
            >
              <IconChevronUp aria-hidden="true" className="size-4 flex-none" size={16} stroke={1.7} />
              <span>{loading ? "正在加载…" : "加载更早消息"}</span>
            </WebuiButton>
          </WebuiInline>
        ) : null}
        {renderGroups.map(({ group, view: messageView, questionnaire }) => (
          <Fragment key={messageView?.renderKey ?? group.messageId}>
            {questionnaire ? (
              <WebuiQuestionnaireResponse
                key={`${group.messageId}-questionnaire`}
                messageId={group.messageId}
                summary={questionnaire.summary}
                timestamp={questionnaire.timestamp}
              />
            ) : null}
            {messageView ? (
              <MessageItem
                view={messageView}
                wallClockDurationMs={group.wallClockDurationMs}
                transcriptCommands={transcriptCommands}
                workspaceDir={workspaceDir}
                onOpenFile={onOpenFile}
                onOpenTurnReview={onOpenTurnReview}
              />
            ) : null}
              {messageView?.role === "assistant" && planAnchorMessageId !== undefined &&
              group.items.some((item) => item.messageId === planAnchorMessageId) ? (
                <div
                  key={`${group.messageId}-plan`}
                  className="webui-plan-inline"
                  data-testid="plan-inline-anchor"
                >
                  {planReview ? (
                    <WebuiTranscriptPlanDelivery
                      sessionId={sessionId}
                      request={planReview}
                      answerPlanBuild={answerPlanBuild}
                      onOpenPlanFile={onOpenPlanFile}
                    />
                  ) : null}
                </div>
              ) : null}
          </Fragment>
        ))}
        {showAfterQuery ? <MessageAfterQueryStreamingPlaceholder /> : null}
        {showThinking ? (
          <div className="webui-session-stream-status" data-webui-live-thinking="true">
            <ActivityIndicator showLabel labelOverride="思考中…" />
          </div>
        ) : null}
        {compactionRunning ? (
          // The row is the suite's marker; the announcement belongs to the shared
          // busy family, which owns the live region and the spinner.
          <div
            className="mt-2 w-full min-w-0 text-text_default_secondary text-size_13 leading-line_height_20"
            data-webui-command-running="true"
          >
            <FeedbackBusy label="正在压缩会话…" />
          </div>
        ) : compactionSummary ? (
          <div className="mt-2 w-full min-w-0" data-webui-compaction-result="true">
            <div
              role="separator"
              aria-orientation="horizontal"
              className="mb-2 h-px w-full bg-border_default"
            />
            <p
              className="w-full truncate text-text_default_secondary text-size_12 leading-line_height_16"
              data-webui-command-output="true"
              title={compactionSummary}
            >
              {compactionSummary}
            </p>
          </div>
        ) : null}
      </WebuiStack>
      <TurnNavigator
        turns={turns}
        preview={navigatorPreview}
        onTickHover={(turnId) => setHoveredTurnId(turnId)}
        onTickLeave={(turnId) =>
          setHoveredTurnId((current) => (current === turnId ? undefined : current))
        }
        onTickActivate={(turnId) => activateNavigatorTick(turnId)}
      />
      {quoteToolbar && onQuote ? (
        <div
          className="webui-chat-selection-toolbar"
          data-webui-chat-selection-toolbar="true"
          role="toolbar"
          aria-label="选中文字的引用操作"
          style={{ top: `${quoteToolbar.top}px`, left: `${quoteToolbar.left}px` }}
          onMouseDown={(event) => event.preventDefault()}
        >
          {commentMode ? (
            <>
              <input
                className="webui-chat-selection-comment"
                data-webui-chat-selection-comment="true"
                aria-label="评论"
                placeholder="添加评论…"
                value={commentText}
                autoFocus
                onChange={(event) => setCommentText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    submitQuote(commentText);
                  }
                  if (event.key === "Escape") {
                    event.preventDefault();
                    commentOpenRef.current = false;
                    setCommentMode(false);
                    setCommentText("");
                  }
                }}
              />
              <WebuiButton
                variant="primary"
                size="inline"
                data-testid="chat-selection-comment-submit"
                onClick={() => submitQuote(commentText)}
              >
                引用
              </WebuiButton>
              <WebuiButton
                variant="plain"
                size="inline"
                onClick={() => {
                  commentOpenRef.current = false;
                  setCommentMode(false);
                  setCommentText("");
                }}
              >
                取消
              </WebuiButton>
            </>
          ) : (
            <>
              <WebuiButton
                variant="secondary"
                size="inline"
                data-testid="chat-selection-quote"
                onClick={() => submitQuote()}
              >
                引用到对话
              </WebuiButton>
              <WebuiButton
                variant="plain"
                size="inline"
                data-testid="chat-selection-comment"
                onClick={() => {
                  commentOpenRef.current = true;
                  setCommentMode(true);
                }}
              >
                评论
              </WebuiButton>
            </>
          )}
        </div>
      ) : null}
    </section>
    </WebuiWorkspaceFileUrlProvider>
  );
}

export const WebuiSessionTranscript = memo(WebuiSessionTranscriptView);
