// The composer footer's per-turn numbers: how long the model took to start
// answering, and how fast it wrote.
//
// Both are read from the runtime's own `TokenUsage`, which the WebUI already
// receives on every assistant message (`request_duration_ms` /
// `decode_duration_ms` / `output_tokens` — the runtime only publishes the two
// durations when detailed usage is on, and the WebUI is not a command-line
// owner, so it is). Nothing here asks the runtime for anything new, and
// nothing is recomputed from the wall clock: a number this footer shows is a
// number the provider reported.

import {
  projectWebuiMessageToStreamMessage,
  readMessageUsage,
  readUsageNumber,
} from "../../transcript/contracts/message-stream.js";
import type { WebuiClientMessage } from "../../transcript/contracts/message-view.js";
import type { WebuiStreamMessage } from "../../turn/contracts/stream-state.js";

/** One assistant message's provider-reported timings. */
export interface TurnUsageSample {
  readonly outputTokens?: number;
  readonly decodeDurationMs?: number;
  readonly requestDurationMs?: number;
}

export interface TurnMetrics {
  readonly ttftMs?: number;
  readonly tokensPerSecond?: number;
}

/** Whether a computed pair carries anything the footer can show. */
export function hasTurnMetrics(metrics: TurnMetrics): boolean {
  return metrics.ttftMs !== undefined || metrics.tokensPerSecond !== undefined;
}

/** A duration or a token count is never negative; a negative one is not a sample. */
function nonNegative(value: number | undefined): number | undefined {
  return value !== undefined && value >= 0 ? value : undefined;
}

/** Read one message's usage record, tolerating both spellings on the wire. */
export function readTurnUsageSample(
  usage: Record<string, unknown> | undefined,
): TurnUsageSample {
  const outputTokens = nonNegative(readUsageNumber(usage, "output_tokens", "outputTokens"));
  const decodeDurationMs = nonNegative(
    readUsageNumber(usage, "decode_duration_ms", "decodeDurationMs"),
  );
  const requestDurationMs = nonNegative(
    readUsageNumber(usage, "request_duration_ms", "requestDurationMs"),
  );
  return {
    ...(outputTokens !== undefined ? { outputTokens } : {}),
    ...(decodeDurationMs !== undefined ? { decodeDurationMs } : {}),
    ...(requestDurationMs !== undefined ? { requestDurationMs } : {}),
  };
}

/** Buffered upstream output arrives in one burst; its decode window says nothing about model speed. */
const BURST_MIN_TOKENS_PER_SECOND = 1_000;
const BURST_MAX_DECODE_SHARE = 0.1;

function bufferedBurst(sample: TurnUsageSample): boolean {
  const { outputTokens, decodeDurationMs, requestDurationMs } = sample;
  if (outputTokens === undefined || decodeDurationMs === undefined) return false;
  if (requestDurationMs === undefined) return false;
  if (decodeDurationMs >= requestDurationMs * BURST_MAX_DECODE_SHARE) return false;
  return outputTokens > (decodeDurationMs / 1_000) * BURST_MIN_TOKENS_PER_SECOND;
}

/**
 * A generation window can never be longer than the request that produced it.
 *
 * The two numbers come from different anchors in the runtime — the request
 * duration from the LLM call's own clock, the decode window from the event
 * bridge's first-token observation — and the bridge's window regularly runs
 * past its request: a message re-opened around its tool calls, a retried
 * call, a message end observed after the call settled. Such a window measures
 * the gap between two observations, not the model writing, so it is clamped to
 * the request. Without the clamp a long turn's summed window is inflated two to
 * three times and its rate collapses (a turn that wrote at ~80 token/s reads
 * as 26).
 */
function withinRequest(sample: TurnUsageSample): TurnUsageSample {
  const { decodeDurationMs, requestDurationMs } = sample;
  if (decodeDurationMs === undefined || requestDurationMs === undefined) return sample;
  if (decodeDurationMs <= requestDurationMs) return sample;
  return { ...sample, decodeDurationMs: requestDurationMs };
}

/**
 * The turn's headline numbers.
 *
 * `samples` are one turn's assistant messages, oldest first.
 *
 * - TTFT is the first request's wait before its first token: the runtime
 *   reports the whole request (`request_duration_ms`) and the window after the
 *   first token (`decode_duration_ms`), so the wait is the difference. A
 *   clamped sample has no measurable wait and is passed over, and a turn with
 *   no measurable wait at all has no TTFT — it is not guessed from the others.
 * - The rate is the turn's output tokens over the turn's summed decode time,
 *   which is what the TUI reports (`TuiTurnOutputRate`). A sample with no
 *   timing contributes nothing rather than a zero-duration one.
 */
export function readTurnMetrics(samples: readonly TurnUsageSample[]): TurnMetrics {
  let ttftMs: number | undefined;
  let tokens = 0;
  let decodeMs = 0;
  let counted = false;
  for (const reported of samples) {
    const sample = withinRequest(reported);
    if (
      ttftMs === undefined &&
      sample.requestDurationMs !== undefined &&
      sample.decodeDurationMs !== undefined
    ) {
      const wait = sample.requestDurationMs - sample.decodeDurationMs;
      if (wait > 0) ttftMs = wait;
    }
    if (sample.outputTokens === undefined || sample.decodeDurationMs === undefined) continue;
    if (bufferedBurst(sample)) continue;
    tokens += sample.outputTokens;
    decodeMs += sample.decodeDurationMs;
    counted = true;
  }
  const rate = counted && decodeMs > 0 ? tokens / (decodeMs / 1_000) : undefined;
  return {
    ...(ttftMs !== undefined ? { ttftMs } : {}),
    ...(rate !== undefined && Number.isFinite(rate) && rate > 0 ? { tokensPerSecond: rate } : {}),
  };
}

/**
 * A history message as a stream message, with the persisted record's timings
 * folded into its usage.
 *
 * The wire projection of a stored message carries the token counts
 * (`totalTokens` / `inputTokens` / `outputTokens` / `cacheRead`) and leaves the
 * two durations in the message's own JSON, so a reloaded session would
 * otherwise show no speed at all. A live frame carries the durations itself,
 * so this only ever adds.
 */
export function withPersistedTimings(message: WebuiClientMessage): WebuiStreamMessage {
  const projected = projectWebuiMessageToStreamMessage(message);
  const persisted = readMessageUsage({ rawJson: message.rawJson } as unknown as WebuiClientMessage);
  if (!persisted) return projected;
  return { ...projected, usage: { ...persisted, ...(projected.usage ?? {}) } };
}

/** A completed LLM call: a message whose usage carries a decode window. */
function reportsTimings(usage: Record<string, unknown> | undefined): boolean {
  return readTurnUsageSample(usage).decodeDurationMs !== undefined;
}

/**
 * The samples of the newest turn that has reported anything.
 *
 * The turn is anchored on the newest message that carries timings, and read
 * back to the user line before it, so a turn that ran several requests (tool
 * calls, retries) contributes all of them.
 *
 * Anchoring on the newest *reported* message is what keeps the footer steady:
 * while a new turn is running — its prompt already replayed, no reply finished
 * yet — the newest reported message still belongs to the previous turn, so the
 * footer keeps showing that turn's numbers and only moves when the new turn
 * reports its own.
 */
export function readLatestTurnSamples(
  messages: readonly WebuiStreamMessage[],
): readonly TurnUsageSample[] {
  let anchor = -1;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message && message.role !== "user" && reportsTimings(message.usage)) {
      anchor = index;
      break;
    }
  }
  if (anchor < 0) return [];
  const samples: TurnUsageSample[] = [];
  for (let index = anchor; index >= 0; index -= 1) {
    const message = messages[index];
    if (!message || message.role === "user") break;
    samples.unshift(readTurnUsageSample(message.usage));
  }
  return samples;
}

/** `2.3s` — one decimal, the way the desktop reads a wait this short. */
export function formatTtft(ms: number): string {
  return `${(ms / 1_000).toFixed(1)}s`;
}

/** `117 token/s`. */
export function formatTokenRate(tokensPerSecond: number): string {
  return `${Math.round(tokensPerSecond)} token/s`;
}

/** `27.9K tok`. */
export function formatTokenCount(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M tok`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}K tok`;
  return `${Math.round(tokens)} tok`;
}

/** `19%`. */
export function formatPercent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}
