// The composer footer: what the last turn cost in time, and what the session
// has spent.
//
// The desktop client shows the same four numbers under its input box. All of
// them are runtime-reported — the turn's own `TokenUsage` for the speed pair,
// the session usage summary for the spend pair — so this file reads and
// formats, and never measures anything itself.

import { useMemo, type ReactElement } from "react";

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
  readLatestTurnSamples,
  readTurnMetrics,
  withPersistedTimings,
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
  const metrics = useMemo(() => {
    const byId = new Map<string, WebuiStreamMessage>();
    for (const message of (page?.messages ?? []).map(withPersistedTimings)) {
      byId.set(message.id, message);
    }
    for (const message of stream.messages) byId.set(message.id, message);
    return readTurnMetrics(readLatestTurnSamples([...byId.values()]));
  }, [page, stream.messages]);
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
