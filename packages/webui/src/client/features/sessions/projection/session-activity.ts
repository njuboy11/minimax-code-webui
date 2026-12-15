// Per-session activity for the session rail: when each session last did
// something, and which ones are running right now.
//
// The runtime already runs sessions in parallel -- `queue.dispatcher.ts` keeps
// one drain loop per session id -- so a turn keeps going after the user
// switches away. Nothing in the client showed that. The rail listed sessions
// with no hint of which were busy or when they were last touched, so a task
// that finished ten minutes ago looks identical to one that never ran.
//
// This module is the state half of that fix. It is deliberately pure: the
// host owns the subscription, the probe and the tick, and calls in here.
//
// Three inputs, because no single one is enough:
//
//   - `seedWebuiSessionActivity` from the session list. Without it the rail is
//     blank on first paint, and a page that was open for an hour shows nothing
//     for the sessions that ran during that hour.
//   - `reduceWebuiSessionActivity` from the event stream. The stream is global
//     -- `watchEvents` takes no session id -- so one subscription covers every
//     row, and the reducer is where events get attributed.
//   - `applyWebuiActiveTurn` from `getActiveTurn`. A `session.start` that
//     arrived before the client finished subscribing, or during a reconnect,
//     is simply never seen. `SessionComposer` already documents this gap and
//     probes the server for exactly this reason; the rail has the same gap and
//     needs the same probe, once, for the sessions it is about to draw.
//
// What this does not claim: that `updatedAt` is the last *conversation* time.
// It is the session record's own timestamp and can move for reasons that have
// nothing to do with a turn. It is a starting value to be corrected by the
// event stream, not a claim about when the user last talked to the agent.

import type { WebuiRuntimeEvent } from "../../../../shared/contracts/stream.js";
import type { WebuiActiveTurn } from "../../../../shared/contracts/session.js";
import type { WebuiClientSession } from "../contracts/session-view.js";
import { matchesWebuiTurnIdentity } from "../../turn/contracts/stream-state.js";
import { resolveWebuiInteractionIntent, type WebuiInteractionEventIntent } from "../../../projection/common/event-kinds.js";

export interface WebuiSessionBusy {
  readonly turnId: string;
  readonly busyReason: WebuiActiveTurn["busyReason"];
}

/**
 * A pending prompt that is waiting for the user.
 *
 * The rail only needs to say that a row wants attention; the request id keeps
 * two overlapping asks apart and lets a resolution clear exactly the ask it
 * belongs to, instead of clearing the whole badge when one of two prompts is
 * answered.
 */
export interface WebuiSessionNeedsInput {
  readonly kind: "permission" | "questionnaire";
  readonly requestId: string;
}

export interface WebuiSessionActivity {
  /** Epoch ms of the newest thing this session is known to have done. */
  readonly lastActivityAt: number;
  /** Present only while a turn holds the session. */
  readonly busy?: WebuiSessionBusy;
  /**
   * Pending interaction asks for this session. Absent when nothing is waiting;
   * the rail shows its "needs input" mark from this list.
   */
  readonly needsInput?: readonly WebuiSessionNeedsInput[];
}

export type WebuiSessionActivityMap = Readonly<Record<string, WebuiSessionActivity>>;

export const initialWebuiSessionActivity: WebuiSessionActivityMap = {};

/**
 * Turn-start events. `session.start` is the only one that makes a session busy.
 *
 * A compaction also occupies the session -- `getActiveTurn` reports it as
 * `busyReason: "compaction"` -- but it produces no transcript and this list has
 * no entry for it. Rather than guess at an event name that may not exist, the
 * compaction case is left to the probe, which reads the authoritative reason
 * off the server. The event path claims only what it can actually observe.
 */
const BUSY_START_EVENT_TYPES: ReadonlySet<string> = new Set(["session.start"]);

/**
 * Turn-end events. `session.finish` is the clean exit; the other three are the
 * ways a turn stops without finishing, and a session left spinning after an
 * abort is worse than one that never showed a spinner.
 */
const BUSY_END_EVENT_TYPES: ReadonlySet<string> = new Set([
  "session.finish",
  "session.error",
  "session.abort",
  "session.aborted",
]);

/**
 * Events that count as "this session did something". `session.status_updated`
 * is in because a status change is activity the user would expect the row to
 * reflect. Nothing else is: an event that names no session cannot be
 * attributed, and a `todo_updated` for a subagent would otherwise stamp the
 * parent's row with a time the parent was not active at.
 */
const ACTIVITY_EVENT_TYPES: ReadonlySet<string> = new Set([
  ...BUSY_START_EVENT_TYPES,
  ...BUSY_END_EVENT_TYPES,
  "session.status_updated",
]);

/**
 * The session an event is about, or `undefined` when it names none.
 *
 * A missing id is not an error to report and not a reason to ignore the event
 * silently in the log -- it simply cannot be attributed to a row, so the
 * reducer returns its input unchanged. `effect-reducer.ts` makes the same call
 * for the same reason when it drops an event that is not addressed to the
 * session it is rendering.
 */
export function readWebuiEventSessionId(event: WebuiRuntimeEvent): string | undefined {
  const sessionId = event.payload.sessionId;
  return typeof sessionId === "string" && sessionId !== "" ? sessionId : undefined;
}

/**
 * First-paint values from the session list.
 *
 * `updatedAt` seeds `lastActivityAt`; it never invents a `busy`, because the
 * list carries no turn id and a stale "running" row is a lie the user acts on.
 * Only `reduceWebuiSessionActivity` and `applyWebuiActiveTurn` may set `busy`.
 *
 * A session the event stream already knows more about is left alone. The list
 * can arrive *after* the events -- a refresh racing a live turn would otherwise
 * stamp `updatedAt` over a turn that started a second ago and make a running
 * session look idle.
 */
export function seedWebuiSessionActivity(
  previous: WebuiSessionActivityMap,
  sessions: readonly Pick<WebuiClientSession, "sessionId" | "updatedAt">[],
): WebuiSessionActivityMap {
  if (sessions.length === 0) return previous;
  let changed = false;
  const next: Record<string, WebuiSessionActivity> = { ...previous };
  for (const session of sessions) {
    const current = next[session.sessionId];
    if (current && current.lastActivityAt >= session.updatedAt) continue;
    next[session.sessionId] = {
      lastActivityAt: session.updatedAt,
      ...(current?.busy ? { busy: current.busy } : {}),
      ...(current?.needsInput?.length ? { needsInput: current.needsInput } : {}),
    };
    changed = true;
  }
  return changed ? next : previous;
}

/**
 * Fold one runtime event into the map.
 *
 * Returns the *same object* when the event changes nothing, so the host can
 * skip a re-render on the high-volume events that are not about a session.
 */
function withActivityState(
  current: WebuiSessionActivity | undefined,
  lastActivityAt: number,
  needsInput: readonly WebuiSessionNeedsInput[],
  options: { readonly keepBusy?: boolean } = {},
): WebuiSessionActivity {
  const keepBusy = options.keepBusy !== false;
  return {
    lastActivityAt,
    ...(keepBusy && current?.busy ? { busy: current.busy } : {}),
    ...(needsInput.length > 0 ? { needsInput } : {}),
  };
}

function sameNeedsInput(
  left: readonly WebuiSessionNeedsInput[],
  right: readonly WebuiSessionNeedsInput[],
): boolean {
  return left.length === right.length && left.every((item, index) => {
    const other = right[index];
    return other !== undefined && other.kind === item.kind && other.requestId === item.requestId;
  });
}

function addNeedsInput(
  current: readonly WebuiSessionNeedsInput[],
  next: WebuiSessionNeedsInput,
): readonly WebuiSessionNeedsInput[] {
  if (current.some((item) => item.kind === next.kind && item.requestId === next.requestId)) return current;
  return [...current, next];
}

function readInteractionRequestId(event: WebuiRuntimeEvent): string | undefined {
  const payload = event.payload as Record<string, unknown>;
  if (typeof payload.requestId === "string" && payload.requestId !== "") return payload.requestId;
  const request = payload.request;
  if (request && typeof request === "object" && !Array.isArray(request)) {
    const id = (request as Record<string, unknown>).id;
    if (typeof id === "string" && id !== "") return id;
  }
  return undefined;
}

function readKeepRequestId(event: WebuiRuntimeEvent): string | undefined {
  const value = event.payload.keepRequestId;
  return typeof value === "string" && value !== "" ? value : undefined;
}

function reduceInteractionActivity(
  previous: WebuiSessionActivityMap,
  sessionId: string,
  current: WebuiSessionActivity | undefined,
  intent: WebuiInteractionEventIntent,
  event: WebuiRuntimeEvent,
  lastActivityAt: number,
): WebuiSessionActivityMap {
  const prior = current?.needsInput ?? [];
  const requestId = readInteractionRequestId(event);
  let next: readonly WebuiSessionNeedsInput[] = prior;
  if (intent === "permission-ask") {
    if (!requestId) return previous;
    next = addNeedsInput(prior, { kind: "permission", requestId });
  } else if (intent === "permission-resolved") {
    if (!requestId) return previous;
    next = prior.filter((item) => !(item.kind === "permission" && item.requestId === requestId));
  } else if (intent === "questionnaire-ask") {
    if (!requestId) return previous;
    next = addNeedsInput(prior, { kind: "questionnaire", requestId });
  } else if (intent === "questionnaire-dismiss") {
    if (!requestId) return previous;
    next = prior.filter((item) => item.requestId !== requestId);
  } else if (intent === "questionnaire-superseded") {
    const keepRequestId = readKeepRequestId(event);
    const withoutSuperseded = requestId
      ? prior.filter((item) => item.requestId !== requestId)
      : prior;
    next = keepRequestId
      ? addNeedsInput(withoutSuperseded, { kind: "questionnaire", requestId: keepRequestId })
      : withoutSuperseded;
  }
  const changed = lastActivityAt !== (current?.lastActivityAt ?? 0) || !sameNeedsInput(prior, next);
  if (!changed) return previous;
  return {
    ...previous,
    [sessionId]: withActivityState(current, lastActivityAt, next),
  };
}

export function reduceWebuiSessionActivity(
  previous: WebuiSessionActivityMap,
  event: WebuiRuntimeEvent,
): WebuiSessionActivityMap {
  const interactionIntent = resolveWebuiInteractionIntent(event.type);
  if (!ACTIVITY_EVENT_TYPES.has(event.type) && !interactionIntent) return previous;
  const sessionId = readWebuiEventSessionId(event);
  if (!sessionId) return previous;

  const current = previous[sessionId];
  const lastActivityAt = Math.max(current?.lastActivityAt ?? 0, event.timestamp);

  if (interactionIntent) {
    return reduceInteractionActivity(previous, sessionId, current, interactionIntent, event, lastActivityAt);
  }

  if (BUSY_START_EVENT_TYPES.has(event.type)) {
    const rawTurnId = event.payload.turnId;
    const busy: WebuiSessionBusy = {
      turnId: typeof rawTurnId === "string" ? rawTurnId : "",
      busyReason: "turn",
    };
    // A new turn clears prompts the previous turn left behind.
    const clearedNeeds = current?.needsInput?.length ?? 0;
    if (current?.busy?.turnId === busy.turnId && current.lastActivityAt === lastActivityAt && clearedNeeds === 0) {
      return previous;
    }
    return {
      ...previous,
      [sessionId]: {
        lastActivityAt,
        busy,
      },
    };
  }

  if (BUSY_END_EVENT_TYPES.has(event.type)) {
    const turnId = typeof event.payload.turnId === "string" ? event.payload.turnId : undefined;
    const priorNeeds = current?.needsInput?.length ?? 0;
    if (!matchesWebuiTurnIdentity(current?.busy, turnId)) {
      if (!current) {
        return { ...previous, [sessionId]: { lastActivityAt } };
      }
      if (current.lastActivityAt === lastActivityAt && priorNeeds === 0) return previous;
      const { needsInput: _needsInput, ...rest } = current;
      return { ...previous, [sessionId]: { ...rest, lastActivityAt } };
    }
    if (!current) {
      // An end for a session the rail has not seen start -- a turn that began
      // before this client subscribed. Recording it is what lets the probe tell
      // "finished long ago" from "running": without an entry there is nothing
      // for the probe to clear.
      return { ...previous, [sessionId]: { lastActivityAt } };
    }
    if (!current.busy && current.lastActivityAt === lastActivityAt && priorNeeds === 0) {
      return previous;
    }
    return { ...previous, [sessionId]: { lastActivityAt } };
  }

  // `session.status_updated` and friends: activity, no change of busy or needs-input state.
  if (current && current.lastActivityAt === lastActivityAt) return previous;
  return {
    ...previous,
    [sessionId]: withActivityState(current, lastActivityAt, current?.needsInput ?? []),
  };
}

/**
 * Apply one `getActiveTurn` answer.
 *
 * This is the authoritative path and it can contradict the event stream, which
 * is the point: the probe exists to repair the events this client never saw.
 * `undefined` means the server says nothing is running, so any `busy` the event
 * stream left behind is dropped -- a stale spinner outlives its turn otherwise.
 */
export function applyWebuiActiveTurn(
  previous: WebuiSessionActivityMap,
  sessionId: string,
  active: WebuiActiveTurn | undefined,
  observedAt: number,
): WebuiSessionActivityMap {
  const current = previous[sessionId];
  if (!active) {
    if (!current?.busy) return previous;
    const { busy: _busy, ...rest } = current;
    return { ...previous, [sessionId]: rest };
  }
  const busy: WebuiSessionBusy = { turnId: active.turnId, busyReason: active.busyReason };
  if (current?.busy?.turnId === busy.turnId && current.busy.busyReason === busy.busyReason) {
    return previous;
  }
  // Only `busy` is the probe's to write; its answer can land after the turn it
  // describes has already finished, so preserve the newer activity timestamp.
  return {
    ...previous,
    [sessionId]: {
      lastActivityAt: current?.lastActivityAt ?? 0,
      busy,
      ...(current?.needsInput?.length ? { needsInput: current.needsInput } : {}),
    },
  };
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/**
 * Compact age, the form the rail has room for.
 *
 * Units rather than `Intl.RelativeTimeFormat`: that renders "21分钟前" in zh,
 * which does not fit beside a truncated session name, and the rail's other
 * badges are already terse.
 *
 * A clock skewed behind the timestamp yields a negative age; that is rendered
 * as "now" rather than as a negative number, because a row reading "-3m" is a
 * bug report waiting to happen and the difference it hides is under a minute.
 */
export function formatWebuiSessionAge(lastActivityAt: number, now: number): string {
  const age = now - lastActivityAt;
  if (age < MINUTE_MS) return "now";
  if (age < HOUR_MS) return `${Math.floor(age / MINUTE_MS)}m`;
  if (age < DAY_MS) return `${Math.floor(age / HOUR_MS)}h`;
  if (age < 30 * DAY_MS) return `${Math.floor(age / DAY_MS)}d`;
  return new Date(lastActivityAt).toISOString().slice(0, 10);
}
