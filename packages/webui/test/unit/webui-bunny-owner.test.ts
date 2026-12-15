// The Bunny owner's transitions, against a scripted port.
//
// No jsdom in this package, so the owner is framework-free and every claim here
// is made against the port it was handed. The three rules the workbench depends
// on are the ones pinned: a host without Bunny is `unavailable` (the surface is
// hidden, not empty), an open panel names a Space (the kernel records an open
// panel only when the report carries a `spaceId`), and a plan with nothing to
// choose from answers quietly rather than as a failure.

import { describe, expect, it, vi } from "vitest";

import {
  createWebuiBunnyOwner,
  readWebuiBunnyModelPresets,
  WEBUI_BUNNY_NAME_REQUIRED,
  WEBUI_BUNNY_PIN_UNAVAILABLE,
  WEBUI_BUNNY_NO_PRESETS,
  type WebuiBunnyMutation,
} from "../../src/client/features/bunny/application/bunny-owner.js";
import type { BunnyPort } from "../../src/client/features/bunny/contracts/bunny-port.js";
import type {
  WebuiBunnyModelPlans,
  WebuiBunnySpace,
  WebuiBunnyViewState,
} from "../../src/shared/contracts/bunny.js";

const ROOT = { agentName: "bunny", mainSessionId: "mvs_root" };

function space(id: string, name: string): WebuiBunnySpace {
  return { id, name };
}

function plan(overrides: Partial<WebuiBunnyModelPlans> = {}): WebuiBunnyModelPlans {
  return { modelPresets: [], taskModel: null, ...overrides };
}

const preset = (id: string, available = true) => ({
  id,
  labels: { "zh-CN": `${id} 预设`, en: `${id} preset` },
  coordinator: { providerId: "p", modelId: `${id}-coordinator`, effort: "high" },
  task: { providerId: "p", modelId: `${id}-task`, effort: "low" },
  available,
});

/** A port whose reads answer, and whose writes are recorded. */
function scripted(overrides: Partial<BunnyPort> = {}) {
  const reports: Array<{ panelOpen: boolean; spaceId?: string }> = [];
  const port: BunnyPort = {
    getBunnyRoot: async () => ROOT,
    listBunnySpaces: async () => [space("s1", "发布"), space("s2", "招聘")],
    listBunnyAssignments: async () => [
      { sessionId: "a1", title: "写发布说明", state: "running", spaceId: "s1" },
      { sessionId: "a2", title: "约面试", state: "queued", spaceId: "s2" },
    ],
    getBunnyViewState: async () => undefined,
    reportBunnyViewState: async (request) => {
      reports.push(request);
      return { success: true as const };
    },
    getBunnyModelPlans: async () => plan(),
    applyBunnyModelPreset: async () => ({ success: true as const }),
    changeBunnyTaskModel: async () => ({ success: true }),
    createBunnySpace: async ({ name }) => ({ id: "s3", name }),
    updateBunnySpace: async ({ spaceId, name }) => ({ id: spaceId, name: name ?? "" }),
    ...overrides,
  };
  return { port, reports };
}

describe("a host without Bunny", () => {
  it("is unavailable when the port carries no member at all", async () => {
    const owner = createWebuiBunnyOwner({ port: {} });
    await owner.probe();
    expect(owner.getSnapshot().availability).toBe("unavailable");
    await expect(owner.openRoot()).resolves.toEqual({
      ok: false,
      message: "当前运行时不支持 Bunny。",
    });
  });

  it("is unavailable when the kernel refuses the root", async () => {
    const owner = createWebuiBunnyOwner({
      port: { getBunnyRoot: async () => { throw new Error("当前运行时不支持 Bunny。"); } },
    });
    await owner.probe();
    expect(owner.getSnapshot().availability).toBe("unavailable");
    expect(owner.getSnapshot().root).toBeUndefined();
  });

  it("asks the host once, however many callers probe", async () => {
    const getBunnyRoot = vi.fn(async () => ROOT);
    const owner = createWebuiBunnyOwner({ port: { getBunnyRoot } });
    await Promise.all([owner.probe(), owner.probe(), owner.openRoot()]);
    expect(getBunnyRoot).toHaveBeenCalledTimes(1);
    expect(owner.getSnapshot().availability).toBe("available");
    expect(owner.getSnapshot().root).toEqual(ROOT);
  });
});

describe("the workbench lists", () => {
  it("keeps the previous rows when a re-read fails", async () => {
    let fail = false;
    const { port } = scripted({
      listBunnySpaces: async () => {
        if (fail) throw new Error("读取失败");
        return [space("s1", "发布")];
      },
    });
    const owner = createWebuiBunnyOwner({ port });
    await owner.probe();
    await owner.loadWorkbench();
    expect(owner.getSnapshot().spaces).toEqual([space("s1", "发布")]);
    fail = true;
    await owner.loadWorkbench();
    const snapshot = owner.getSnapshot();
    expect(snapshot.status).toBe("error");
    expect(snapshot.error).toBe("读取失败");
    expect(snapshot.spaces).toEqual([space("s1", "发布")]);
  });

  it("writes a Space and re-reads what the runtime stored", async () => {
    const createBunnySpace = vi.fn(async ({ name }: { name: string }) => ({ id: "s3", name }));
    const { port } = scripted({
      createBunnySpace,
      listBunnySpaces: async () => [space("s3", "新事项")],
    });
    const owner = createWebuiBunnyOwner({ port });
    await owner.probe();
    await expect(owner.createSpace("  新事项  ")).resolves.toEqual({
      ok: true,
      space: { id: "s3", name: "新事项" },
    });
    expect(createBunnySpace).toHaveBeenCalledWith({ name: "新事项" });
    expect(owner.getSnapshot().spaces).toEqual([space("s3", "新事项")]);
  });

  it("refuses an empty name without asking the host", async () => {
    const createBunnySpace = vi.fn(async ({ name }: { name: string }) => ({ id: "s3", name }));
    const { port } = scripted({ createBunnySpace });
    const owner = createWebuiBunnyOwner({ port });
    await owner.probe();
    const outcome = await owner.createSpace("   ");
    expect(outcome).toEqual({ ok: false, message: WEBUI_BUNNY_NAME_REQUIRED, kind: "failed" });
    expect(createBunnySpace).not.toHaveBeenCalled();
  });

  it("renames through the update operation", async () => {
    const updateBunnySpace = vi.fn(async () => ({ id: "s1", name: "发布 2" }));
    const { port } = scripted({ updateBunnySpace });
    const owner = createWebuiBunnyOwner({ port });
    await owner.probe();
    await expect(owner.updateSpace("s1", { name: " 发布 2 " })).resolves.toEqual({
      ok: true,
      space: { id: "s1", name: "发布 2" },
    });
    expect(updateBunnySpace).toHaveBeenCalledWith({ spaceId: "s1", name: "发布 2" });
  });
});

describe("the panel's own state", () => {
  it("names a Space when an open panel has none selected", async () => {
    const { port, reports } = scripted();
    const owner = createWebuiBunnyOwner({ port });
    await owner.probe();
    await owner.loadWorkbench();
    owner.setPanelOpen(false);
    owner.setPanelOpen(true);
    // The kernel records an open panel only with a `spaceId`, so the panel that
    // is open with nothing selected adopts the first Space it has.
    expect(owner.getSnapshot().spaceId).toBe("s1");
    expect(reports.at(-1)).toEqual({ panelOpen: true, spaceId: "s1" });
  });

  it("reports a Space switch and a collapse with the selection it has", async () => {
    const { port, reports } = scripted();
    const owner = createWebuiBunnyOwner({ port });
    await owner.probe();
    await owner.loadWorkbench();
    owner.selectSpace("s2");
    expect(reports.at(-1)).toEqual({ panelOpen: true, spaceId: "s2" });
    owner.setPanelOpen(false);
    expect(reports.at(-1)).toEqual({ panelOpen: false, spaceId: "s2" });
    expect(owner.getSnapshot().panelOpen).toBe(false);
  });

  it("has nothing to name when Bunny keeps no Space", async () => {
    const { port, reports } = scripted({ listBunnySpaces: async () => [] });
    const owner = createWebuiBunnyOwner({ port });
    await owner.probe();
    await owner.loadWorkbench();
    owner.setPanelOpen(false);
    owner.setPanelOpen(true);
    // The report carries no `spaceId`, and the kernel will read it as closed.
    // The owner does not pretend otherwise; the panel stays open here.
    expect(reports.at(-1)).toEqual({ panelOpen: true });
    expect(owner.getSnapshot().panelOpen).toBe(true);
    expect(owner.getSnapshot().spaceId).toBeUndefined();
  });

  it("adopts the host's answer when the panel is entered", async () => {
    const state: WebuiBunnyViewState = { panelOpen: false, spaceId: "s2", reportedAtMs: 1 };
    const { port } = scripted({ getBunnyViewState: async () => state });
    const owner = createWebuiBunnyOwner({ port });
    await owner.probe();
    await owner.restoreViewState();
    expect(owner.getSnapshot().panelOpen).toBe(false);
    expect(owner.getSnapshot().spaceId).toBe("s2");
    expect(owner.getSnapshot().viewStateRestored).toBe(true);
  });

  it("drops a Space the runtime no longer keeps", async () => {
    const state: WebuiBunnyViewState = { panelOpen: true, spaceId: "gone", reportedAtMs: 1 };
    const { port } = scripted({ getBunnyViewState: async () => state });
    const owner = createWebuiBunnyOwner({ port });
    await owner.probe();
    await owner.restoreViewState();
    await owner.loadWorkbench();
    // `s1` is the first Space the list kept, and the panel is open, so that is
    // what the open panel names now.
    expect(owner.getSnapshot().spaceId).toBe("s1");
  });
});

describe("the workbench pins", () => {
  it("reads the user's pins from the host", async () => {
    const { port } = scripted({
      getBunnyPinnedSpaces: async () => ["s2", "s2", "s1"],
    });
    const owner = createWebuiBunnyOwner({ port });
    await owner.probe();
    await owner.loadPinnedSpaces();
    expect(owner.getSnapshot().pinnedSpaceIds).toEqual(["s2", "s1"]);
  });

  it("writes a toggle to the host, not to this browser", async () => {
    const setBunnyPinnedSpaces = vi.fn(async ({ spaceIds }: { spaceIds: readonly string[] }) => spaceIds);
    const { port } = scripted({
      getBunnyPinnedSpaces: async () => ["s1"],
      setBunnyPinnedSpaces,
    });
    const owner = createWebuiBunnyOwner({ port });
    await owner.probe();
    await owner.loadPinnedSpaces();
    await expect(owner.togglePinnedSpace("s2")).resolves.toEqual({ ok: true });
    expect(setBunnyPinnedSpaces).toHaveBeenCalledWith({ spaceIds: ["s1", "s2"] });
    expect(owner.getSnapshot().pinnedSpaceIds).toEqual(["s1", "s2"]);
    await expect(owner.togglePinnedSpace("s1")).resolves.toEqual({ ok: true });
    expect(setBunnyPinnedSpaces).toHaveBeenLastCalledWith({ spaceIds: ["s2"] });
    expect(owner.getSnapshot().pinnedSpaceIds).toEqual(["s2"]);
  });

  it("rolls a failed pin write back, and says a host without the operation cannot save", async () => {
    const { port } = scripted({
      getBunnyPinnedSpaces: async () => ["s1"],
      setBunnyPinnedSpaces: async () => {
        throw new Error("写入失败");
      },
    });
    const owner = createWebuiBunnyOwner({ port });
    await owner.probe();
    await owner.loadPinnedSpaces();
    await expect(owner.togglePinnedSpace("s2")).resolves.toEqual({
      ok: false,
      message: "写入失败",
      kind: "failed",
    });
    expect(owner.getSnapshot().pinnedSpaceIds).toEqual(["s1"]);

    const unwired = createWebuiBunnyOwner({ port: scripted().port });
    await unwired.probe();
    await expect(unwired.togglePinnedSpace("s1")).resolves.toEqual({
      ok: false,
      message: WEBUI_BUNNY_PIN_UNAVAILABLE,
      kind: "unavailable",
    });
  });
});

describe("the model plans", () => {
  it("reads a plan whose presets the runtime did not send", async () => {
    const { port } = scripted({
      getBunnyModelPlans: async () => ({ presets: [preset("fast")] } as unknown as WebuiBunnyModelPlans),
    });
    const owner = createWebuiBunnyOwner({ port });
    await owner.probe();
    await owner.loadModelPlans();
    expect(readWebuiBunnyModelPresets(owner.getSnapshot().plans).map((entry) => entry.id)).toEqual([
      "fast",
    ]);
  });

  it("never applies a preset the runtime never offered", async () => {
    const applyBunnyModelPreset = vi.fn(async () => ({ success: true as const }));
    const { port } = scripted({ applyBunnyModelPreset });
    const owner = createWebuiBunnyOwner({ port });
    await owner.probe();
    await owner.loadModelPlans();
    const outcome = await owner.applyPreset("fast");
    expect(outcome).toEqual({ ok: false, message: WEBUI_BUNNY_NO_PRESETS, kind: "unavailable" });
    expect(applyBunnyModelPreset).not.toHaveBeenCalled();
  });

  it("says the host's own refusal the same quiet way", async () => {
    const { port } = scripted({
      getBunnyModelPlans: async () => plan({ modelPresets: [preset("fast")], modelPresetId: "fast" }),
      applyBunnyModelPreset: async () => {
        throw new Error("Model preset is unavailable");
      },
    });
    const owner = createWebuiBunnyOwner({ port });
    await owner.probe();
    await owner.loadModelPlans();
    const outcome: WebuiBunnyMutation = await owner.applyPreset("fast");
    expect(outcome).toEqual({ ok: false, message: WEBUI_BUNNY_NO_PRESETS, kind: "unavailable" });
  });

  it("applies a preset the runtime did offer, and re-reads the plan", async () => {
    const applyBunnyModelPreset = vi.fn(async () => ({ success: true as const }));
    const { port } = scripted({
      applyBunnyModelPreset,
      getBunnyModelPlans: async () => plan({ modelPresets: [preset("fast")], modelPresetId: "fast" }),
    });
    const owner = createWebuiBunnyOwner({ port });
    await owner.probe();
    await owner.loadModelPlans();
    await expect(owner.applyPreset("fast")).resolves.toEqual({ ok: true });
    expect(applyBunnyModelPreset).toHaveBeenCalledWith({
      sessionId: ROOT.mainSessionId,
      presetId: "fast",
    });
  });

  it("reads a task-model `success: false` as nothing to choose from, not as a failure", async () => {
    const { port } = scripted({ changeBunnyTaskModel: async () => ({ success: false }) });
    const owner = createWebuiBunnyOwner({ port });
    await owner.probe();
    await owner.loadModelPlans();
    const outcome = await owner.changeTaskModel(null);
    expect(outcome).toEqual({ ok: false, message: WEBUI_BUNNY_NO_PRESETS, kind: "unavailable" });
  });

  it("reports a task-model write that did not land as a failure", async () => {
    const { port } = scripted({
      changeBunnyTaskModel: async () => {
        throw new Error("写入失败");
      },
    });
    const owner = createWebuiBunnyOwner({ port });
    await owner.probe();
    await owner.loadModelPlans();
    const outcome = await owner.changeTaskModel(null);
    expect(outcome).toEqual({ ok: false, message: "写入失败", kind: "failed" });
  });

  it("re-reads the plans after a task-model write even when an earlier read was in flight", async () => {
    let resolveFirst: ((value: WebuiBunnyModelPlans) => void) | undefined;
    let calls = 0;
    const savedTaskModel = {
      providerId: "minimax",
      modelId: "DeepSeek-Flash",
      variant: "thinking",
      effort: "max",
      contextLimit: 1_000_000,
    };
    const getBunnyModelPlans = vi.fn(async () => {
      calls += 1;
      if (calls === 1) {
        return new Promise<WebuiBunnyModelPlans>((resolve) => {
          resolveFirst = resolve;
        });
      }
      return plan({ taskModel: savedTaskModel });
    });
    const changeBunnyTaskModel = vi.fn(async () => ({ success: true as const }));
    const { port } = scripted({ getBunnyModelPlans, changeBunnyTaskModel });
    const owner = createWebuiBunnyOwner({ port });
    await owner.probe();
    const initial = owner.loadModelPlans();
    const changed = owner.changeTaskModel(savedTaskModel);
    // Let the write settle while the first plans read is still in flight.
    await new Promise((resolve) => setTimeout(resolve, 0));
    resolveFirst?.(plan({ taskModel: { providerId: "p", modelId: "old", effort: "low" } }));
    await initial;
    await expect(changed).resolves.toEqual({ ok: true });
    expect(getBunnyModelPlans).toHaveBeenCalledTimes(2);
    expect(owner.getSnapshot().plans?.taskModel).toEqual(savedTaskModel);
  });
});
