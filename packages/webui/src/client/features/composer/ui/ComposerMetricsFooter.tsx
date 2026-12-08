// The composer footer: what the last turn cost in time, and what the session
// has spent.
//
// The desktop client shows the same four numbers under its input box. All of
// them are runtime-reported — the turn's own `TokenUsage` for the speed pair,
// the session usage summary for the spend pair — so this file reads and
// formats, and never measures anything itself.

import { useEffect, useMemo, useState, type ReactElement } from "react";

import { useWebuiSessionUsageSummary } from "../../../bindings/use-session-usage.js";
import {
  useWebuiSessionStream,
  useWebuiSessionTranscriptPage,
} from "../../../bindings/use-session-state.js";
import { WebuiIconMetricsSpeed, WebuiIconMetricsTokens } from "../../../shell/icons.js";
import type { WebuiStreamMessage } from "../../turn/contracts/stream-state.js";
import {
  formatPercent,
  formatTokenCount,
  formatTokenRate,
  formatTtft,
  hasTurnMetrics,
  readLatestTurnSamples,
  readTurnMetrics,
  withPersistedTimings,
  type TurnMetrics,
} from "../projection/turn-metrics.js";

/** The readout itself: four numbers, each shown only when it is known. */
export function ComposerMetricsFooter({
  ttftMs,
  tokensPerSecond,
  totalTokens,
  cacheHitRate,
}: {
  readonly ttftMs?: number;
  readonly tokensPerSecond?: number;
  readonly totalTokens?: number;
  readonly cacheHitRate?: number;
}): ReactElement | null {
  const hasSpeed = ttftMs !== undefined || tokensPerSecond !== undefined;
  const hasSpend = totalTokens !== undefined || cacheHitRate !== undefined;
  if (!hasSpeed && !hasSpend) return null;
  return (
    <div className="webui-composer-metrics" data-testid="composer-metrics">
      {hasSpeed ? (
        <span className="webui-composer-metrics-group">
          <WebuiIconMetricsSpeed className="webui-composer-metrics-icon" />
          {ttftMs !== undefined ? <span>TTFT {formatTtft(ttftMs)}</span> : null}
          {ttftMs !== undefined && tokensPerSecond !== undefined ? (
            <span aria-hidden="true">·</span>
          ) : null}
          {tokensPerSecond !== undefined ? <span>{formatTokenRate(tokensPerSecond)}</span> : null}
        </span>
      ) : null}
      {hasSpend ? (
        <span className="webui-composer-metrics-group">
          <WebuiIconMetricsTokens className="webui-composer-metrics-icon" />
          {totalTokens !== undefined ? <span>{formatTokenCount(totalTokens)}</span> : null}
          {totalTokens !== undefined && cacheHitRate !== undefined ? (
            <span aria-hidden="true">·</span>
          ) : null}
          {cacheHitRate !== undefined ? <span>缓存命中 {formatPercent(cacheHitRate)}</span> : null}
        </span>
      ) : null}
    </div>
  );
}

/** How many sessions' last speed pairs are kept; more than one footer will revisit. */
const REMEMBERED_SESSIONS = 24;

/**
 * The last speed pair per session.
 *
 * The pair is read from the messages on screen, and a long turn can briefly
 * leave none of them carrying timings — a transcript page being replaced, a
 * stream a reconnect reset, a window that has moved past the last reported
 * call. The footer is a fixed row, so an empty read is not an answer: the last
 * pair stays until a new one is computed, and only a session nobody has read
 * yet starts empty.
 */
const lastSpeed = new Map<string, TurnMetrics>();

function recallSpeed(sessionId: string | undefined): TurnMetrics {
  return sessionId === undefined ? {} : (lastSpeed.get(sessionId) ?? {});
}

function rememberSpeed(sessionId: string, metrics: TurnMetrics): void {
  lastSpeed.delete(sessionId);
  lastSpeed.set(sessionId, metrics);
  while (lastSpeed.size > REMEMBERED_SESSIONS) {
    const oldest = lastSpeed.keys().next();
    if (oldest.done) break;
    lastSpeed.delete(oldest.value);
  }
}

interface HeldSpeed {
  readonly sessionId: string | undefined;
  readonly metrics: TurnMetrics;
}

/** The computed pair, or this session's last one while the view carries no timings. */
function useHeldTurnMetrics(
  sessionId: string | undefined,
  computed: TurnMetrics,
): TurnMetrics {
  const [held, setHeld] = useState<HeldSpeed>(() => ({
    sessionId,
    metrics: recallSpeed(sessionId),
  }));
  const answered = hasTurnMetrics(computed);

  useEffect(() => {
    if (answered) {
      if (sessionId !== undefined) rememberSpeed(sessionId, computed);
      setHeld({ sessionId, metrics: computed });
      return;
    }
    setHeld((current) =>
      current.sessionId === sessionId
        ? current
        : { sessionId, metrics: recallSpeed(sessionId) },
    );
    // The two numbers, not the object: a fresh object with the same pair must
    // not re-run this and re-set state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, computed.ttftMs, computed.tokensPerSecond]);

  // A fresh pair shows at once; an empty read falls back to what was last seen
  // for this session, never to another session's numbers.
  if (answered) return computed;
  return held.sessionId === sessionId ? held.metrics : recallSpeed(sessionId);
}

/**
 * The footer wired to one session.
 *
 * The turn's samples come from the transcript page and the live stream
 * together: a reloaded session has only the page, a running turn has only the
 * stream, and a session that has just settled has both. The live message wins
 * when both carry the same id, because it is the fresher record.
 */
export function SessionComposerMetrics({
  sessionId,
}: {
  readonly sessionId: string | undefined;
}): ReactElement | null {
  const stream = useWebuiSessionStream(sessionId);
  const page = useWebuiSessionTranscriptPage(sessionId);
  const summary = useWebuiSessionUsageSummary(sessionId);
  const computed = useMemo(() => {
    const byId = new Map<string, WebuiStreamMessage>();
    for (const message of (page?.messages ?? []).map(withPersistedTimings)) {
      byId.set(message.id, message);
    }
    for (const message of stream.messages) byId.set(message.id, message);
    return readTurnMetrics(readLatestTurnSamples([...byId.values()]));
  }, [page, stream.messages]);
  const metrics = useHeldTurnMetrics(sessionId, computed);
  return (
    <ComposerMetricsFooter
      {...(metrics.ttftMs !== undefined ? { ttftMs: metrics.ttftMs } : {})}
      {...(metrics.tokensPerSecond !== undefined
        ? { tokensPerSecond: metrics.tokensPerSecond }
        : {})}
      {...(summary.totalTokens !== undefined ? { totalTokens: summary.totalTokens } : {})}
      {...(summary.cacheHitRate !== undefined ? { cacheHitRate: summary.cacheHitRate } : {})}
    />
  );
}
