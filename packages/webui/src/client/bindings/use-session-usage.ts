// The session's cumulative token usage, read through the sessions port.
//
// The composer footer shows what a session has spent, which the transcript
// page cannot answer: a page is one page. The summary is refetched when the
// session changes and whenever a turn settles — a live turn's own numbers are
// still moving, so asking mid-turn would only cost a round trip.
//
// The footer is a fixed row, so a read that comes back with nothing is not
// treated as an answer: a failed call, or a reply with no summary in it, keeps
// whatever the footer already showed. Only a session change clears it.

import { useEffect, useState } from "react";

import { isTurnLive } from "../features/turn/contracts/stream-state.js";
import {
  readSessionUsageSummary,
  type SessionUsageSummary,
} from "../features/composer/projection/session-usage.js";
import { useWebuiPortSlice } from "./port-slices-context.js";
import { useWebuiSessionStream } from "./use-session-state.js";

const EMPTY: SessionUsageSummary = {};

interface Held {
  readonly sessionId: string | undefined;
  readonly summary: SessionUsageSummary;
}

export function useWebuiSessionUsageSummary(
  sessionId: string | undefined,
): SessionUsageSummary {
  const getSessionUsage = useWebuiPortSlice("sessions")?.getSessionUsage;
  const phase = useWebuiSessionStream(sessionId).phase;
  const [held, setHeld] = useState<Held>({ sessionId: undefined, summary: EMPTY });

  useEffect(() => {
    if (!sessionId || !getSessionUsage) {
      setHeld({ sessionId, summary: EMPTY });
      return;
    }
    // A live turn has not settled its own usage yet; keep the last answer.
    if (isTurnLive(phase)) return;
    let cancelled = false;
    void getSessionUsage({ id: sessionId }).then(
      (result) => {
        if (cancelled) return;
        const next = readSessionUsageSummary(result);
        const answered = next.totalTokens !== undefined || next.cacheHitRate !== undefined;
        setHeld((current) => ({
          sessionId,
          summary: answered
            ? next
            : current.sessionId === sessionId
              ? current.summary
              : EMPTY,
        }));
      },
      // A read that failed is not a session that spent nothing.
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [sessionId, getSessionUsage, phase]);

  // A different session's totals are never shown while its own read is in flight.
  return held.sessionId === sessionId ? held.summary : EMPTY;
}
