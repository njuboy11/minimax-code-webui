// Unit tests for the composer footer's numbers.
//
// The footer shows what the runtime reported, so these tests are about reading
// it honestly: a sample without timing contributes nothing, a buffered burst is
// not a speed, and a missing summary is not a zero.

import { describe, expect, it } from "vitest";

import {
  formatPercent,
  formatTokenCount,
  formatTokenRate,
  formatTtft,
  hasTurnMetrics,
  readLatestTurnSamples,
  readTurnMetrics,
  readTurnUsageSample,
  withPersistedTimings,
} from "../../src/client/features/composer/projection/turn-metrics.js";
import { readSessionUsageSummary } from "../../src/client/features/composer/projection/session-usage.js";
import type { WebuiClientMessage } from "../../src/client/features/transcript/contracts/message-view.js";
import type { WebuiStreamMessage } from "../../src/client/features/turn/contracts/stream-state.js";

function message(
  id: string,
  role?: "user",
  usage?: Record<string, unknown>,
): WebuiStreamMessage {
  return {
    id,
    answer: "",
    thinking: "",
    ...(role ? { role } : {}),
    ...(usage ? { usage } : {}),
  };
}

describe("readTurnUsageSample", () => {
  it("reads the snake_case wire shape", () => {
    expect(
      readTurnUsageSample({
        output_tokens: 120,
        decode_duration_ms: 1_000,
        request_duration_ms: 3_300,
      }),
    ).toEqual({ outputTokens: 120, decodeDurationMs: 1_000, requestDurationMs: 3_300 });
  });

  it("reads the camelCase persisted shape", () => {
    expect(
      readTurnUsageSample({ outputTokens: 5, decodeDurationMs: 50, requestDurationMs: 80 }),
    ).toEqual({ outputTokens: 5, decodeDurationMs: 50, requestDurationMs: 80 });
  });

  it("has nothing to say about an absent or partial record", () => {
    expect(readTurnUsageSample(undefined)).toEqual({});
    expect(readTurnUsageSample({ output_tokens: 7 })).toEqual({ outputTokens: 7 });
  });

  it("drops a negative duration rather than treating it as a sample", () => {
    expect(readTurnUsageSample({ decode_duration_ms: -1, output_tokens: 3 })).toEqual({
      outputTokens: 3,
    });
  });
});

describe("readTurnMetrics", () => {
  it("reads one request's wait and rate", () => {
    expect(
      readTurnMetrics([{ outputTokens: 117, decodeDurationMs: 1_000, requestDurationMs: 3_300 }]),
    ).toEqual({ ttftMs: 2_300, tokensPerSecond: 117 });
  });

  it("sums a turn's requests and takes the wait from the first one", () => {
    expect(
      readTurnMetrics([
        { outputTokens: 100, decodeDurationMs: 1_000, requestDurationMs: 2_000 },
        { outputTokens: 300, decodeDurationMs: 3_000, requestDurationMs: 5_000 },
      ]),
    ).toEqual({ ttftMs: 1_000, tokensPerSecond: 100 });
  });

  it("keeps a sample without timing out of the rate", () => {
    expect(
      readTurnMetrics([
        { outputTokens: 100, decodeDurationMs: 1_000, requestDurationMs: 2_000 },
        { outputTokens: 900 },
      ]),
    ).toEqual({ ttftMs: 1_000, tokensPerSecond: 100 });
  });

  it("does not call a buffered burst a speed", () => {
    // 500 tokens inside a 100ms decode window of a 3s request is upstream
    // buffering, not a model writing at 5000 token/s.
    expect(
      readTurnMetrics([{ outputTokens: 500, decodeDurationMs: 100, requestDurationMs: 3_000 }]),
    ).toEqual({ ttftMs: 2_900 });
  });

  it("has no TTFT when the first request reports only one of the two durations", () => {
    expect(readTurnMetrics([{ outputTokens: 10, decodeDurationMs: 1_000 }])).toEqual({
      tokensPerSecond: 10,
    });
  });

  it("clamps a decode window that runs past its own request", () => {
    // The bridge's window can span tool waits and retries: 1,880 tokens inside
    // a 66s window of a 24s request is not the model writing at 28 token/s.
    expect(
      readTurnMetrics([
        { outputTokens: 1_880, decodeDurationMs: 66_166, requestDurationMs: 24_068 },
      ]),
    ).toEqual({ tokensPerSecond: 1_880 / 24.068 });
  });

  it("has no TTFT when no request's window fits inside it", () => {
    expect(
      readTurnMetrics([{ outputTokens: 100, decodeDurationMs: 5_000, requestDurationMs: 2_000 }]),
    ).toEqual({ tokensPerSecond: 50 });
  });

  it("takes the wait from the first request that has a measurable one", () => {
    expect(
      readTurnMetrics([
        { outputTokens: 100, decodeDurationMs: 5_000, requestDurationMs: 2_000 },
        { outputTokens: 100, decodeDurationMs: 1_000, requestDurationMs: 3_300 },
      ]),
    ).toEqual({ ttftMs: 2_300, tokensPerSecond: 200 / 3 });
  });

  it("says nothing about an empty turn", () => {
    expect(readTurnMetrics([])).toEqual({});
    expect(readTurnMetrics([{ requestDurationMs: 1_000 }])).toEqual({});
  });
});

describe("readLatestTurnSamples", () => {
  it("reads the newest turn back to its user line", () => {
    const samples = readLatestTurnSamples([
      message("a1", undefined, { output_tokens: 10, decode_duration_ms: 100 }),
      message("u1", "user"),
      message("a2", undefined, { output_tokens: 20, decode_duration_ms: 200 }),
      message("a3", undefined, { output_tokens: 30, decode_duration_ms: 300 }),
    ]);
    expect(samples).toEqual([
      { outputTokens: 20, decodeDurationMs: 200 },
      { outputTokens: 30, decodeDurationMs: 300 },
    ]);
  });

  it("keeps the previous turn while a new one has no finished reply", () => {
    const samples = readLatestTurnSamples([
      message("a1", undefined, { output_tokens: 10, decode_duration_ms: 100 }),
      message("u1", "user"),
      message("a2", undefined, { output_tokens: 20, decode_duration_ms: 200 }),
      message("u2", "user"),
    ]);
    expect(samples).toEqual([{ outputTokens: 20, decodeDurationMs: 200 }]);
  });

  it("moves to the new turn as soon as it reports", () => {
    const samples = readLatestTurnSamples([
      message("a2", undefined, { output_tokens: 20, decode_duration_ms: 200 }),
      message("u2", "user"),
      message("a3", undefined, { output_tokens: 30, decode_duration_ms: 300 }),
    ]);
    expect(samples).toEqual([{ outputTokens: 30, decodeDurationMs: 300 }]);
  });

  it("has nothing to read from a turn that reported no timings", () => {
    expect(readLatestTurnSamples([message("a1", undefined, { output_tokens: 4 })])).toEqual([]);
  });

  it("has nothing to read from an empty list", () => {
    expect(readLatestTurnSamples([])).toEqual([]);
  });
});

describe("withPersistedTimings", () => {
  it("folds the stored record's durations into the projected usage", () => {
    // What a reloaded session looks like: the wire projection carries the
    // counts, the durations stay in the message's own JSON.
    const message = {
      msgId: "m1",
      role: "assistant",
      msgContent: "hi",
      usage: { totalTokens: 9_881, inputTokens: 9_626, outputTokens: 127, cacheRead: 128 },
      rawJson: JSON.stringify({
        usage: {
          total_tokens: 9_881,
          output_tokens: 127,
          decode_duration_ms: 1_000,
          request_duration_ms: 2_300,
        },
      }),
    } as unknown as WebuiClientMessage;
    expect(readTurnUsageSample(withPersistedTimings(message).usage)).toEqual({
      outputTokens: 127,
      decodeDurationMs: 1_000,
      requestDurationMs: 2_300,
    });
  });

  it("leaves a message with no stored record as it was", () => {
    const message = {
      msgId: "m2",
      role: "assistant",
      msgContent: "",
      usage: { outputTokens: 5 },
    } as unknown as WebuiClientMessage;
    expect(readTurnUsageSample(withPersistedTimings(message).usage)).toEqual({ outputTokens: 5 });
  });
});

describe("formatting", () => {
  it("reads a wait in seconds with one decimal", () => {
    expect(formatTtft(2_300)).toBe("2.3s");
    expect(formatTtft(450)).toBe("0.5s");
  });

  it("rounds a rate to whole tokens", () => {
    expect(formatTokenRate(117.4)).toBe("117 token/s");
  });

  it("abbreviates a token count", () => {
    expect(formatTokenCount(27_900)).toBe("27.9K tok");
    expect(formatTokenCount(1_250_000)).toBe("1.3M tok");
    expect(formatTokenCount(812)).toBe("812 tok");
  });

  it("rounds a ratio to a whole percent", () => {
    expect(formatPercent(0.19)).toBe("19%");
    expect(formatPercent(0)).toBe("0%");
  });
});

describe("readSessionUsageSummary", () => {
  it("sums every billed bucket and reads the cached share of the prompt", () => {
    expect(
      readSessionUsageSummary({
        summary: {
          inputTokens: 1_000,
          outputTokens: 2_000,
          cacheReadTokens: 3_000,
          cacheWriteTokens: 1_000,
          totalTokens: 7_000,
        },
      }),
    ).toEqual({ totalTokens: 7_000, cacheHitRate: 0.6 });
  });

  it("adds the buckets up when no total is reported", () => {
    expect(
      readSessionUsageSummary({
        summary: { inputTokens: 100, outputTokens: 50, cacheReadTokens: 100 },
      }),
    ).toEqual({ totalTokens: 250, cacheHitRate: 0.5 });
  });

  it("counts the cache-read bucket the runtime's own total leaves out", () => {
    // The runtime's `totalTokens` adds input + output + reasoning only, so a
    // session whose prompt is almost entirely cached would look frozen.
    expect(
      readSessionUsageSummary({
        summary: {
          inputTokens: 1_000,
          outputTokens: 2_000,
          reasoningTokens: 0,
          cacheReadTokens: 574_000_000,
          cacheWriteTokens: 0,
          totalTokens: 3_000,
        },
      }),
    ).toEqual({
      totalTokens: 574_003_000,
      cacheHitRate: 574_000_000 / 574_001_000,
    });
  });

  it("falls back to the reported total when no bucket is present", () => {
    expect(readSessionUsageSummary({ summary: { totalTokens: 123 } })).toEqual({
      totalTokens: 123,
    });
  });

  it("reads a summary-only reply that carries the buckets at the top level", () => {
    expect(
      readSessionUsageSummary({ inputTokens: 10, outputTokens: 5, cacheReadTokens: 90 }),
    ).toEqual({ totalTokens: 105, cacheHitRate: 0.9 });
  });

  it("has no rate for a session that spent no prompt tokens", () => {
    expect(readSessionUsageSummary({ summary: { outputTokens: 40, totalTokens: 40 } })).toEqual({
      totalTokens: 40,
    });
  });

  it("says nothing without a summary", () => {
    expect(readSessionUsageSummary(undefined)).toEqual({});
    expect(readSessionUsageSummary({})).toEqual({});
    expect(readSessionUsageSummary({ summary: null })).toEqual({});
  });
});

describe("hasTurnMetrics", () => {
  it("is false only for a pair that carries neither number", () => {
    expect(hasTurnMetrics({})).toBe(false);
    expect(hasTurnMetrics({ ttftMs: 1_200 })).toBe(true);
    expect(hasTurnMetrics({ tokensPerSecond: 42 })).toBe(true);
  });
});
