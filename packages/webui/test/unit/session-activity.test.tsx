import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import {
  applyWebuiActiveTurn,
  reduceWebuiSessionActivity,
  seedWebuiSessionActivity,
  type WebuiSessionActivityMap,
} from "../../src/client/features/sessions/projection/session-activity.js";
import { SessionActivityMeta } from "../../src/client/features/sessions/ui/session-activity-meta.js";
import type { WebuiRuntimeEvent } from "../../src/shared/contracts/stream.js";
import type { WebuiClientSession } from "../../src/client/features/sessions/contracts/session-view.js";

function event(type: string, payload: Record<string, unknown>, timestamp = 1_000): WebuiRuntimeEvent {
  return { type, payload, timestamp, source: "test" };
}

const baseSession: WebuiClientSession = { sessionId: "s1", agentName: "agent", createdAt: 0, updatedAt: 500 };

describe("session activity needs-input tracking", () => {
  it("marks a session from a permission ask and clears it on resolution", () => {
    const asked = reduceWebuiSessionActivity({}, event("permission.ask", { sessionId: "s1", requestId: "p1" }, 1_000));
    expect(asked.s1?.needsInput).toEqual([{ kind: "permission", requestId: "p1" }]);
    expect(asked.s1?.lastActivityAt).toBe(1_000);

    const resolved = reduceWebuiSessionActivity(asked, event("permission.resolved", { sessionId: "s1", requestId: "p1" }, 2_000));
    expect(resolved.s1?.needsInput).toBeUndefined();
    expect(resolved.s1?.lastActivityAt).toBe(2_000);
  });

  it("keeps the permission ask until its own request resolves", () => {
    const asked = reduceWebuiSessionActivity({}, event("permission.ask", { sessionId: "s1", requestId: "p1" }, 1_000));
    const other = reduceWebuiSessionActivity(asked, event("permission.resolved", { sessionId: "s1", requestId: "other" }, 2_000));
    expect(other.s1?.needsInput).toEqual([{ kind: "permission", requestId: "p1" }]);
  });

  it("marks a questionnaire ask from the nested request id and dismisses it", () => {
    const asked = reduceWebuiSessionActivity(
      {},
      event("questionnaire.ask", { sessionId: "s1", requestId: "q1", request: { id: "q1", schemaVersion: 1, steps: [] } }, 1_000),
    );
    expect(asked.s1?.needsInput).toEqual([{ kind: "questionnaire", requestId: "q1" }]);

    const dismissed = reduceWebuiSessionActivity(asked, event("questionnaire.dismiss", { sessionId: "s1", requestId: "q1", status: "dismissed" }, 2_000));
    expect(dismissed.s1?.needsInput).toBeUndefined();
  });

  it("replaces a superseded questionnaire with its kept request", () => {
    const asked = reduceWebuiSessionActivity(
      {},
      event("questionnaire.ask", { sessionId: "s1", requestId: "q2", request: { id: "q2", schemaVersion: 1, steps: [] } }, 1_000),
    );
    const superseded = reduceWebuiSessionActivity(
      asked,
      event("questionnaire.superseded", { sessionId: "s1", requestId: "q2", keepRequestId: "q1", supersededAt: 2_000 }, 2_000),
    );
    expect(superseded.s1?.needsInput).toEqual([{ kind: "questionnaire", requestId: "q1" }]);
  });

  it("clears pending asks when a turn ends or a new one starts", () => {
    const permission = reduceWebuiSessionActivity({}, event("permission.ask", { sessionId: "s1", requestId: "p1" }, 1_000));
    const started = reduceWebuiSessionActivity(permission, event("session.start", { sessionId: "s1", turnId: "t2" }, 2_000));
    expect(started.s1?.busy).toEqual({ turnId: "t2", busyReason: "turn" });
    expect(started.s1?.needsInput).toBeUndefined();

    const askedAgain = reduceWebuiSessionActivity(started, event("permission.ask", { sessionId: "s1", requestId: "p2" }, 3_000));
    const finished = reduceWebuiSessionActivity(askedAgain, event("session.finish", { sessionId: "s1", turnId: "t2" }, 4_000));
    expect(finished.s1?.busy).toBeUndefined();
    expect(finished.s1?.needsInput).toBeUndefined();
  });

  it("ignores interaction events without a session id or request id", () => {
    expect(reduceWebuiSessionActivity({}, event("permission.ask", { requestId: "p1" }, 1_000))).toEqual({});
    expect(reduceWebuiSessionActivity({}, event("permission.ask", { sessionId: "s1" }, 1_000))).toEqual({});
  });

  it("preserves pending asks across seeding and active-turn probes", () => {
    const asked = reduceWebuiSessionActivity({}, event("permission.ask", { sessionId: "s1", requestId: "p1" }, 1_000));
    const seeded = seedWebuiSessionActivity(asked, [{ sessionId: "s1", updatedAt: 5_000 }]);
    expect(seeded.s1?.needsInput).toEqual([{ kind: "permission", requestId: "p1" }]);

    const busy = applyWebuiActiveTurn(seeded, "s1", { turnId: "t1", busyReason: "turn", locallyOwned: false }, 6_000);
    expect(busy.s1?.needsInput).toEqual([{ kind: "permission", requestId: "p1" }]);
    expect(busy.s1?.busy?.turnId).toBe("t1");

    const idle = applyWebuiActiveTurn(busy, "s1", undefined, 7_000);
    expect(idle.s1?.busy).toBeUndefined();
    expect(idle.s1?.needsInput).toEqual([{ kind: "permission", requestId: "p1" }]);
  });

  it("keeps pending asks when unrelated activity updates the timestamp", () => {
    const asked = reduceWebuiSessionActivity({}, event("permission.ask", { sessionId: "s1", requestId: "p1" }, 1_000));
    const status = reduceWebuiSessionActivity(asked, event("session.status_updated", { sessionId: "s1" }, 2_000));
    expect(status.s1?.needsInput).toEqual([{ kind: "permission", requestId: "p1" }]);
    expect(status.s1?.lastActivityAt).toBe(2_000);
  });
});

describe("SessionActivityMeta needs-input mark", () => {
  const activity: WebuiSessionActivityMap = {
    s1: { lastActivityAt: 1_000, needsInput: [{ kind: "permission", requestId: "p1" }] },
  };

  it("renders the badge for a waiting session", () => {
    const markup = renderToStaticMarkup(<SessionActivityMeta session={baseSession} activity={activity} now={61_000} />);
    expect(markup).toContain('data-webui-needs-input="true"');
    expect(markup).toContain("需要输入");
    expect(markup).toContain('title="需要用户输入"');
  });

  it("names the questionnaire variant in its title", () => {
    const markup = renderToStaticMarkup(
      <SessionActivityMeta
        session={baseSession}
        activity={{ s1: { lastActivityAt: 1_000, needsInput: [{ kind: "questionnaire", requestId: "q1" }] } }}
        now={61_000}
      />,
    );
    expect(markup).toContain('title="智能体需要你的回答"');
    expect(markup).toContain('data-webui-needs-input-kind="questionnaire"');
  });

  it("keeps existing rows byte-identical when there is no activity", () => {
    expect(renderToStaticMarkup(<SessionActivityMeta session={baseSession} now={61_000} />)).not.toContain("data-webui-needs-input");
  });
});
