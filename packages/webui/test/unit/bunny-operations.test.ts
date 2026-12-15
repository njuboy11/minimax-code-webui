// Body validation for the Bunny operations.
//
// Only the wire contract lives here. Two rules are the point: a read takes
// nothing (an object body is tolerated and ignored, anything else is refused),
// and a write accepts exactly the fields it owns — an accepted sibling key
// would be a second write this surface never declared.

import { describe, expect, it } from "vitest";

import { WebuiErrorCode } from "../../src/shared/envelope.js";
import {
  applyBunnyModelPresetOperation,
  changeBunnyTaskModelOperation,
  createBunnySpaceOperation,
  getBunnyModelPlansOperation,
  getBunnyPinnedSpacesOperation,
  getBunnyRootOperation,
  getBunnySpaceOperation,
  getBunnyViewStateOperation,
  listBunnyAssignmentsOperation,
  listBunnySpacesOperation,
  reportBunnyViewStateOperation,
  setBunnyPinnedSpacesOperation,
  updateBunnySpaceOperation,
} from "../../src/server/operation/bunny.js";

describe("body-less Bunny reads", () => {
  const reads = [
    ["getBunnyRoot", getBunnyRootOperation],
    ["listBunnySpaces", listBunnySpacesOperation],
    ["getBunnyViewState", getBunnyViewStateOperation],
    ["getBunnyPinnedSpaces", getBunnyPinnedSpacesOperation],
  ] as const;

  it("accepts an absent body and an object body", () => {
    for (const [, operation] of reads) {
      expect(operation.validate(undefined)).toEqual({ ok: true, body: undefined });
      expect(operation.validate({})).toEqual({ ok: true, body: undefined });
    }
  });

  it("rejects a non-object body", () => {
    for (const [name, operation] of reads) {
      const rejection = {
        ok: false,
        code: WebuiErrorCode.invalidBody,
        message: `${name} does not take a body`,
      };
      expect(operation.validate(null)).toEqual(rejection);
      expect(operation.validate([])).toEqual(rejection);
      expect(operation.validate("nope")).toEqual(rejection);
      expect(operation.validate(42)).toEqual(rejection);
    }
  });
});

describe("getBunnySpaceOperation validation", () => {
  it("requires a space id and strips the rest", () => {
    expect(getBunnySpaceOperation.validate({ spaceId: "s-1", extra: 1 })).toEqual({
      ok: true,
      body: { spaceId: "s-1" },
    });
    expect(getBunnySpaceOperation.validate({})).toEqual({
      ok: false,
      code: WebuiErrorCode.invalidBody,
      message: "getBunnySpace body requires a non-empty spaceId",
    });
    expect(getBunnySpaceOperation.validate({ spaceId: "  " })).toEqual({
      ok: false,
      code: WebuiErrorCode.invalidBody,
      message: "getBunnySpace body requires a non-empty spaceId",
    });
  });
});

describe("listBunnyAssignmentsOperation validation", () => {
  it("takes an absent body, and strips what it does not own", () => {
    expect(listBunnyAssignmentsOperation.validate(undefined)).toEqual({ ok: true, body: {} });
    expect(
      listBunnyAssignmentsOperation.validate({ agentName: "bunny", limit: 5, extra: 1 }),
    ).toEqual({ ok: true, body: { agentName: "bunny", limit: 5 } });
  });

  it("rejects a non-string agent and a limit that is not a positive integer", () => {
    expect(listBunnyAssignmentsOperation.validate({ agentName: 7 })).toEqual({
      ok: false,
      code: WebuiErrorCode.invalidBody,
      message: "listBunnyAssignments agentName must be a string",
    });
    for (const limit of [0, -1, 1.5, "5"]) {
      expect(listBunnyAssignmentsOperation.validate({ limit })).toEqual({
        ok: false,
        code: WebuiErrorCode.invalidBody,
        message: "listBunnyAssignments limit must be a positive integer",
      });
    }
  });
});

describe("reportBunnyViewStateOperation validation", () => {
  it("passes the panel state through and strips the rest", () => {
    expect(
      reportBunnyViewStateOperation.validate({ panelOpen: true, spaceId: "s-1", other: 1 }),
    ).toEqual({ ok: true, body: { panelOpen: true, spaceId: "s-1" } });
    expect(reportBunnyViewStateOperation.validate({ panelOpen: false })).toEqual({
      ok: true,
      body: { panelOpen: false },
    });
  });

  it("rejects a missing or non-boolean panelOpen", () => {
    const rejection = {
      ok: false,
      code: WebuiErrorCode.invalidBody,
      message: "reportBunnyViewState panelOpen must be a boolean",
    };
    expect(reportBunnyViewStateOperation.validate({})).toEqual(rejection);
    expect(reportBunnyViewStateOperation.validate({ panelOpen: "true" })).toEqual(rejection);
  });
});

describe("setBunnyPinnedSpacesOperation validation", () => {
  it("keeps the ordered distinct ids and strips the rest", () => {
    expect(
      setBunnyPinnedSpacesOperation.validate({ spaceIds: ["s2", "s1", "s2"], extra: 1 }),
    ).toEqual({ ok: true, body: { spaceIds: ["s2", "s1"] } });
    expect(setBunnyPinnedSpacesOperation.validate({ spaceIds: [] })).toEqual({
      ok: true,
      body: { spaceIds: [] },
    });
  });

  it("rejects a list that is not non-empty strings", () => {
    const rejection = {
      ok: false,
      code: WebuiErrorCode.invalidBody,
      message: "setBunnyPinnedSpaces spaceIds must be an array of non-empty strings",
    };
    expect(setBunnyPinnedSpacesOperation.validate({})).toEqual(rejection);
    expect(setBunnyPinnedSpacesOperation.validate({ spaceIds: "s1" })).toEqual(rejection);
    expect(setBunnyPinnedSpacesOperation.validate({ spaceIds: ["s1", 7] })).toEqual(rejection);
    expect(setBunnyPinnedSpacesOperation.validate({ spaceIds: ["s1", "  "] })).toEqual(rejection);
  });
});

describe("model plan operations validation", () => {
  it("requires a session id and strips the rest", () => {
    expect(getBunnyModelPlansOperation.validate({ sessionId: "s-1", extra: 1 })).toEqual({
      ok: true,
      body: { sessionId: "s-1" },
    });
    expect(getBunnyModelPlansOperation.validate({})).toEqual({
      ok: false,
      code: WebuiErrorCode.invalidBody,
      message: "getBunnyModelPlans body requires a non-empty sessionId",
    });
  });

  it("keeps an empty preset id, which is the runtime's clear answer", () => {
    expect(applyBunnyModelPresetOperation.validate({ sessionId: "s-1", presetId: "" })).toEqual({
      ok: true,
      body: { sessionId: "s-1", presetId: "" },
    });
    expect(applyBunnyModelPresetOperation.validate({ sessionId: "s-1" })).toEqual({
      ok: false,
      code: WebuiErrorCode.invalidBody,
      message: "applyBunnyModelPreset presetId must be a string",
    });
  });

  it("reads a task model reference, and refuses a half one", () => {
    expect(changeBunnyTaskModelOperation.validate({})).toEqual({ ok: true, body: { model: null } });
    expect(changeBunnyTaskModelOperation.validate({ model: null })).toEqual({
      ok: true,
      body: { model: null },
    });
    expect(
      changeBunnyTaskModelOperation.validate({
        model: { providerId: "minimax", modelId: "m-1", effort: "high", extra: 1 },
      }),
    ).toEqual({
      ok: true,
      body: { model: { providerId: "minimax", modelId: "m-1", effort: "high" } },
    });
    expect(changeBunnyTaskModelOperation.validate({ model: { modelId: "m-1" } })).toEqual({
      ok: false,
      code: WebuiErrorCode.invalidBody,
      message: "changeBunnyTaskModel body requires a non-empty providerId",
    });
  });
});

describe("space write operations validation", () => {
  it("requires a name to create, and strips the rest", () => {
    expect(createBunnySpaceOperation.validate({ name: "排查", goal: "g", extra: 1 })).toEqual({
      ok: true,
      body: { name: "排查", goal: "g" },
    });
    expect(createBunnySpaceOperation.validate({})).toEqual({
      ok: false,
      code: WebuiErrorCode.invalidBody,
      message: "createBunnySpace body requires a non-empty name",
    });
  });

  it("requires a space id to update, and may change neither field", () => {
    expect(updateBunnySpaceOperation.validate({ spaceId: "w-1" })).toEqual({
      ok: true,
      body: { spaceId: "w-1" },
    });
    expect(updateBunnySpaceOperation.validate({ spaceId: "w-1", name: "新名字" })).toEqual({
      ok: true,
      body: { spaceId: "w-1", name: "新名字" },
    });
    expect(updateBunnySpaceOperation.validate({ name: "新名字" })).toEqual({
      ok: false,
      code: WebuiErrorCode.invalidBody,
      message: "updateBunnySpace body requires a non-empty spaceId",
    });
  });
});
