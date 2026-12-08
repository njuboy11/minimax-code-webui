// What the Subagent view says about a child Session, derived from what the
// runtime and the progress projection answer.
//
// The view is a reader, not an owner: every value here is a pure function of
// records that arrive from somewhere else — the progress projection's row, the
// child's own session record, its message page — so a view that cannot answer
// says nothing rather than inventing a value. It is the same rule the panel's
// other contents follow: an absent fact is an absent row, never a placeholder.

import type { WebuiWorkspaceSubagent } from "../../turn/contracts/stream-state.js";
import type { WebuiClientMessagePage } from "../../transcript/contracts/message-view.js";

/** The keys a runtime record may carry a model under, in the order they are trusted. */
const MODEL_KEYS = ["model", "modelId", "model_id", "modelName", "model_name", "currentModel"] as const;
/** A model carried as an object rather than a string names itself with one of these. */
const NESTED_MODEL_KEYS = ["id", "name", "modelId", "displayName"] as const;

function textOf(value: unknown): string | undefined {
  if (typeof value === "string") {
    const text = value.trim();
    return text.length > 0 ? text : undefined;
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    for (const key of NESTED_MODEL_KEYS) {
      const text = textOf(record[key]);
      if (text) return text;
    }
  }
  return undefined;
}

/**
 * The model one runtime record names, or `undefined` when it names none.
 *
 * The session record and the message envelopes are open records: which key
 * carries the model is the runtime's, and this reads the ones the runtime has
 * used rather than declaring a shape it may not have.
 */
export function readWebuiSubagentModel(source: unknown): string | undefined {
  if (!source || typeof source !== "object") return undefined;
  const record = source as Record<string, unknown>;
  for (const key of MODEL_KEYS) {
    const text = textOf(record[key]);
    if (text) return text;
  }
  return undefined;
}

/** The model the child's own messages name — the answer when the session record has none. */
export function readWebuiSubagentModelFromPage(page: WebuiClientMessagePage | undefined): string | undefined {
  for (const message of page?.messages ?? []) {
    for (const record of [message.usage, message.contextUsage, message.meta]) {
      const model = readWebuiSubagentModel(record);
      if (model) return model;
    }
  }
  return undefined;
}

/** How long a run took, in words. `undefined` when there is no span to report. */
export function formatWebuiSubagentDuration(durationMs: number | undefined): string | undefined {
  if (durationMs === undefined || !Number.isFinite(durationMs) || durationMs < 0) return undefined;
  const totalSeconds = Math.round(durationMs / 1000);
  if (totalSeconds < 60) return `${totalSeconds} 秒`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) return seconds > 0 ? `${minutes} 分 ${seconds} 秒` : `${minutes} 分`;
  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  return restMinutes > 0 ? `${hours} 小时 ${restMinutes} 分` : `${hours} 小时`;
}

/** What the view says about a child whose row the projection does not carry. */
export type WebuiSubagentRunStatus = "running" | "completed" | "error" | "unknown";

export interface WebuiSubagentMeta {
  readonly agentName?: string;
  readonly title?: string;
  readonly status: WebuiSubagentRunStatus;
  readonly model?: string;
  readonly startedAtMs?: number;
  readonly endedAtMs?: number;
  /** How long the child ran, or has been running. Absent when either end is unknown. */
  readonly durationMs?: number;
}

function numberOf(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/**
 * The child's own facts, from the three places that can answer.
 *
 * Precedence is the reader's, not the runtime's: the progress projection's row
 * is what the sidebar shows, so the view must not contradict it — the row wins
 * for the agent, the title, the status and the timestamps, and the session
 * record fills what the row leaves out.
 *
 * `live` is this client's own stream for the child: a row that says `running`
 * while the client holds no stream is still running, and a row that says
 * `completed` is completed whether or not this client watched it.
 */
export function projectWebuiSubagentMeta(input: {
  readonly record?: WebuiWorkspaceSubagent;
  readonly content?: { readonly agentName?: string; readonly title?: string };
  readonly session?: Record<string, unknown>;
  readonly page?: WebuiClientMessagePage;
  readonly nowMs: number;
}): WebuiSubagentMeta {
  const record = input.record;
  const session = input.session;
  const agentName = record?.agentName ?? textOf(session?.agentName) ?? input.content?.agentName;
  const title = record?.title ?? textOf(session?.title) ?? input.content?.title;
  const startedAtMs = record?.createdAt ?? numberOf(session?.createdAt);
  const endedAtMs = record?.updatedAt ?? numberOf(session?.updatedAt);
  const status: WebuiSubagentRunStatus = record?.status ?? "unknown";
  const model = readWebuiSubagentModel(session) ?? readWebuiSubagentModelFromPage(input.page);
  // A running child has no end yet, so its span is measured against now; a
  // finished one is measured against the record's own last touch.
  const end = status === "running" ? input.nowMs : endedAtMs;
  const durationMs = startedAtMs !== undefined && end !== undefined && end >= startedAtMs
    ? end - startedAtMs
    : undefined;
  return {
    ...(agentName ? { agentName } : {}),
    ...(title ? { title } : {}),
    status,
    ...(model ? { model } : {}),
    ...(startedAtMs !== undefined ? { startedAtMs } : {}),
    ...(endedAtMs !== undefined ? { endedAtMs } : {}),
    ...(durationMs !== undefined ? { durationMs } : {}),
  };
}
