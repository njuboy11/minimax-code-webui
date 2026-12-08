// The session's cumulative token usage, read through the sessions port.
//
// The composer footer shows what a session has spent, which the transcript
// page cannot answer: a page is one page. The summary is refetched when the
// session changes, whenever a turn settles, and whenever the transcript grows
// outside a live turn — a live turn's own numbers are still moving, so asking
// mid-turn would only cost a round trip.
//
// The footer is a fixed row, so its numbers never blink: a read that comes
// back with nothing is not treated as an answer, an unwired port is not an
// answer either, and the last answer for a session is remembered outside
// React — a remount, or a transport that has not wired the port yet, shows
// what was already known instead of an empty row. Only a session nobody has
// read yet starts empty.

import { useEffect, useMemo, useState } from "react";

import { isTurnLive } from "../features/turn/contracts/stream-state.js";
import {
  readSessionUsageSummary,
  type SessionUsageSummary,
} from "../features/composer/projection/session-usage.js";
import { useWebuiPortSlice } from "./port-slices-context.js";
import {
  useWebuiSessionStream,
  useWebuiSessionTranscriptPage,
} from "./use-session-state.js";

const EMPTY: SessionUsageSummary = {};

/** How many sessions' last answers are kept; more than one footer will revisit. */
const REMEMBERED_SESSIONS = 24;

/** The last answer per session, so a remount never blanks the footer. */
const lastKnown = new Map<string, SessionUsageSummary>();

function recall(sessionId: string | undefined): SessionUsageSummary {
  return sessionId === undefined ? EMPTY : (lastKnown.get(sessionId) ?? EMPTY);
}

function remember(sessionId: string, summary: SessionUsageSummary): void {
  lastKnown.delete(sessionId);
  lastKnown.set(sessionId, summary);
  while (lastKnown.size > REMEMBERED_SESSIONS) {
    const oldest = lastKnown.keys().next();
    if (oldest.done) break;
    lastKnown.delete(oldest.value);
  }
}

interface Held {
  readonly sessionId: string | undefined;
  readonly summary: SessionUsageSummary;
}

function lastMessageId(messages: readonly { readonly id: string }[] | undefined): string {
  if (!messages || messages.length === 0) return "";
  return messages[messages.length - 1]?.id ?? "";
}

/** The transcript page's own messages carry `msgId`; the live stream's carry `id`. */
function lastPageMessageId(messages: readonly { readonly msgId: string }[] | undefined): string {
  if (!messages || messages.length === 0) return "";
  return messages[messages.length - 1]?.msgId ?? "";
}

export function useWebuiSessionUsageSummary(
  sessionId: string | undefined,
): SessionUsageSummary {
  const getSessionUsageSummary =
    useWebuiPortSlice("sessions")?.getSessionUsageSummary;
  const stream = useWebuiSessionStream(sessionId);
  const page = useWebuiSessionTranscriptPage(sessionId);
  const phase = stream.phase;
  // A settled turn and a transcript that grew from another client both change
  // this key, so the summary is re-read without waiting for a phase flip.
  const latestKey = useMemo(
    () => `${lastPageMessageId(page?.messages)}|${lastMessageId(stream.messages)}`,
    [page, stream.messages],
  );
  const [held, setHeld] = useState<Held>(() => ({ sessionId, summary: recall(sessionId) }));

  // Another session's totals are never shown: the new session starts from its
  // own last answer, which is empty only when nobody has read it yet.
  useEffect(() => {
    setHeld((current) =>
      current.sessionId === sessionId ? current : { sessionId, summary: recall(sessionId) },
    );
  }, [sessionId]);

  useEffect(() => {
    // An unwired port is not an answer: keep whatever the footer already shows.
    if (!sessionId || !getSessionUsageSummary) return;
    // A live turn has not settled its own usage yet; keep the last answer.
    if (isTurnLive(phase)) return;
    let cancelled = false;
    void getSessionUsageSummary({ id: sessionId }).then(
      (result) => {
        if (cancelled) return;
        const next = readSessionUsageSummary(result);
        // A reply with no summary in it is not a session that spent nothing.
        if (next.totalTokens === undefined && next.cacheHitRate === undefined) return;
        remember(sessionId, next);
        setHeld({ sessionId, summary: next });
      },
      // A read that failed is not a session that spent nothing.
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [sessionId, getSessionUsageSummary, phase, latestKey]);

  // A different session's totals are never shown while its own read is in flight.
  return held.sessionId === sessionId ? held.summary : recall(sessionId);
}
