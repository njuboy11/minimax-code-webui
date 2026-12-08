import { describe, expect, it } from "vitest";

import {
  formatWebuiSubagentDuration,
  projectWebuiSubagentMeta,
  readWebuiSubagentModel,
  readWebuiSubagentModelFromPage,
} from "../../src/client/features/workspace/projection/subagent-view.js";
import type { WebuiWorkspaceSubagent } from "../../src/client/features/turn/contracts/stream-state.js";

const NOW = 1_700_000_000_000;

describe("a Subagent's own facts", () => {
  it("reads a model from the shapes a runtime record may use", () => {
    expect(readWebuiSubagentModel({ model: "MiniMax-M4" })).toBe("MiniMax-M4");
    expect(readWebuiSubagentModel({ modelId: "MiniMax-M4" })).toBe("MiniMax-M4");
    expect(readWebuiSubagentModel({ model_name: "MiniMax-M4" })).toBe("MiniMax-M4");
    // A model carried as an object names itself.
    expect(readWebuiSubagentModel({ model: { id: "MiniMax-M4" } })).toBe("MiniMax-M4");
    expect(readWebuiSubagentModel({ currentModel: { displayName: "MiniMax M4" } })).toBe("MiniMax M4");
    // Nothing to say is not a placeholder.
    expect(readWebuiSubagentModel({})).toBeUndefined();
    expect(readWebuiSubagentModel({ model: "  " })).toBeUndefined();
    expect(readWebuiSubagentModel(undefined)).toBeUndefined();
    expect(readWebuiSubagentModel("MiniMax-M4")).toBeUndefined();
  });

  it("falls back to the model the child's own messages name", () => {
    expect(
      readWebuiSubagentModelFromPage({
        messages: [
          { msgId: "m1" },
          { msgId: "m2", usage: { model: "MiniMax-M4" } },
        ],
      }),
    ).toBe("MiniMax-M4");
    expect(readWebuiSubagentModelFromPage({ messages: [{ msgId: "m1" }] })).toBeUndefined();
    expect(readWebuiSubagentModelFromPage(undefined)).toBeUndefined();
  });

  it("says how long a run took, and nothing when there is no span", () => {
    expect(formatWebuiSubagentDuration(0)).toBe("0 秒");
    expect(formatWebuiSubagentDuration(12_400)).toBe("12 秒");
    expect(formatWebuiSubagentDuration(83_000)).toBe("1 分 23 秒");
    expect(formatWebuiSubagentDuration(120_000)).toBe("2 分");
    expect(formatWebuiSubagentDuration(3_720_000)).toBe("1 小时 2 分");
    expect(formatWebuiSubagentDuration(7_200_000)).toBe("2 小时");
    expect(formatWebuiSubagentDuration(undefined)).toBeUndefined();
    expect(formatWebuiSubagentDuration(-1)).toBeUndefined();
  });

  it("takes the sidebar's own row as the answer", () => {
    const record: WebuiWorkspaceSubagent = {
      sessionId: "child-1",
      agentName: "explore",
      title: "查链路",
      status: "completed",
      createdAt: NOW - 90_000,
      updatedAt: NOW - 30_000,
    };
    expect(
      projectWebuiSubagentMeta({
        record,
        content: { agentName: "other", title: "other" },
        session: { agentName: "other", title: "other", model: "MiniMax-M4" },
        nowMs: NOW,
      }),
    ).toEqual({
      agentName: "explore",
      title: "查链路",
      status: "completed",
      model: "MiniMax-M4",
      startedAtMs: NOW - 90_000,
      endedAtMs: NOW - 30_000,
      durationMs: 60_000,
    });
  });

  it("measures a running child against now", () => {
    expect(
      projectWebuiSubagentMeta({
        record: {
          sessionId: "child-1",
          agentName: "explore",
          status: "running",
          createdAt: NOW - 45_000,
        },
        nowMs: NOW,
      }),
    ).toEqual({
      agentName: "explore",
      status: "running",
      startedAtMs: NOW - 45_000,
      durationMs: 45_000,
    });
  });

  it("says less rather than inventing what nothing answers", () => {
    expect(projectWebuiSubagentMeta({ nowMs: NOW })).toEqual({ status: "unknown" });
    expect(
      projectWebuiSubagentMeta({
        content: { agentName: "explore", title: "查链路" },
        nowMs: NOW,
      }),
    ).toEqual({ agentName: "explore", title: "查链路", status: "unknown" });
    // A record whose span runs backwards has no duration to report.
    expect(
      projectWebuiSubagentMeta({
        record: {
          sessionId: "child-1",
          agentName: "explore",
          status: "completed",
          createdAt: NOW,
          updatedAt: NOW - 1_000,
        },
        nowMs: NOW,
      }).durationMs,
    ).toBeUndefined();
  });
});
