// The composer footer's session-level numbers: what the session has spent,
// and how much of its prompt came from cache.
//
// Both are read from the runtime's own session usage summary
// (`getSessionUsage` → `summary`), so the footer never sums a transcript page
// it might only have half of.

import { readUsageNumber } from "../../transcript/contracts/message-stream.js";

export interface SessionUsageSummary {
  readonly totalTokens?: number;
  /** The cached share of the session's prompt tokens, 0..1. */
  readonly cacheHitRate?: number;
}

function recordValue(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/**
 * Read the session usage summary the runtime publishes.
 *
 * The cache hit rate is the cached share of the prompt tokens:
 * `cacheRead / (input + cacheRead + cacheWrite)`. `input` counts fresh prompt
 * tokens only — a fully cached prompt reports `input` as 0 — so the three
 * buckets together are the prompt, and the read bucket is the part that was
 * served from cache. A session with no prompt tokens has no rate rather than
 * a zero one.
 */
export function readSessionUsageSummary(
  result: Record<string, unknown> | undefined,
): SessionUsageSummary {
  const summary = recordValue(result?.summary);
  if (!summary) return {};
  const input = readUsageNumber(summary, "inputTokens", "input_tokens");
  const output = readUsageNumber(summary, "outputTokens", "output_tokens");
  const cacheRead = readUsageNumber(summary, "cacheReadTokens", "cache_read_tokens");
  const cacheWrite = readUsageNumber(summary, "cacheWriteTokens", "cache_write_tokens");
  const reportedTotal = readUsageNumber(summary, "totalTokens", "total_tokens");
  const buckets = [input, output, cacheRead, cacheWrite].filter(
    (value): value is number => value !== undefined,
  );
  const totalTokens =
    reportedTotal ?? (buckets.length > 0 ? buckets.reduce((sum, value) => sum + value, 0) : undefined);
  const promptTokens = (input ?? 0) + (cacheRead ?? 0) + (cacheWrite ?? 0);
  const cacheHitRate =
    cacheRead !== undefined && promptTokens > 0 ? cacheRead / promptTokens : undefined;
  return {
    ...(totalTokens !== undefined && totalTokens > 0 ? { totalTokens } : {}),
    ...(cacheHitRate !== undefined ? { cacheHitRate } : {}),
  };
}
