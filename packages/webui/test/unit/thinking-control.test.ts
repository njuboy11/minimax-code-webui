// The model's thinking contract, as the controls read it.
//
// The suite drives the PRODUCT functions in
// `projection/thinking-control.public.ts`. The assertions are about the
// mapping between the wire and the interface: which shape a model's thinking
// has, which word names a level, and what a choice writes onto the wire.
import { describe, expect, it } from "vitest";

import {
  chipLevelLabel,
  effortLabel,
  resolveEffortOptions,
  thinkingControlShape,
  thinkingDraftPatch,
  variantForEffort,
} from "../../src/client/features/models/projection/thinking-control.public.js";
import type { WebuiModelPickerEntry } from "../../src/client/features/models/contracts/model-view.js";

const BINARY = ["off", "on"];
const DEPTH = ["low", "medium", "high"];

function entry(overrides: Partial<WebuiModelPickerEntry>): WebuiModelPickerEntry {
  return { providerId: "minimax", modelId: "M3", ...overrides };
}

describe("thinking control — which shape renders", () => {
  it("gives a two-state model a switch, in either order", () => {
    expect(thinkingControlShape(BINARY)).toBe("switch");
    expect(thinkingControlShape(["on", "off"])).toBe("switch");
  });

  it("gives a depth scale a radio group", () => {
    // A switch cannot express "medium", so anything that is not exactly the
    // off/on pair is a scale.
    expect(thinkingControlShape(DEPTH)).toBe("radiogroup");
    expect(thinkingControlShape(["default", "low", "high"])).toBe("radiogroup");
  });

  it("renders NO control for an empty option list", () => {
    // A no-op control is worse than none: it invites a click that changes
    // nothing, and it is a control the user cannot make sense of.
    expect(thinkingControlShape([])).toBeNull();
  });
});

describe("thinking control — the level the model chip names", () => {
  it("names the level for a depth scale, in the wire's own words", () => {
    // The chip carries the level beside the model name, so the word on it is
    // the word the scale shows: one language across the whole control.
    expect(chipLevelLabel(DEPTH, "high")).toBe("high");
    expect(chipLevelLabel(DEPTH, "low")).toBe("low");
    expect(chipLevelLabel(DEPTH, "medium")).toBe("medium");
    // A level that is genuinely on offer. The real depth models name theirs
    // `max`, which is also the case that catches an implementation reading a
    // label off the record without checking it against the list.
    expect(chipLevelLabel(["default", "max"], "max")).toBe("max");
  });

  it("names NOTHING for a binary model", () => {
    // A switch has no position on a scale. The word would say the same thing
    // the switch says, two controls apart.
    expect(chipLevelLabel(BINARY, "on")).toBe("");
    expect(chipLevelLabel(BINARY, "off")).toBe("");
    expect(chipLevelLabel([], undefined)).toBe("");
  });

  it("echoes the default for an absent or stale depth record", () => {
    // The model panel puts the thumb at the engine-controlled default when no
    // valid level is recorded, so the bottom chip must name that same state.
    expect(chipLevelLabel(DEPTH, "")).toBe("default");
    expect(chipLevelLabel(DEPTH, undefined)).toBe("default");
    expect(chipLevelLabel(DEPTH, "turbo")).toBe("default");
  });
});

describe("thinking control — the level's label", () => {
  it("shows every level as the wire names it", () => {
    // One language end to end: a translated scale with one untranslatable
    // level in the middle (低/中/高/xhigh/最高) reads worse than none.
    expect(effortLabel("default")).toBe("default");
    expect(effortLabel("off")).toBe("off");
    expect(effortLabel("on")).toBe("on");
    expect(effortLabel("minimal")).toBe("minimal");
    expect(effortLabel("low")).toBe("low");
    expect(effortLabel("medium")).toBe("medium");
    expect(effortLabel("high")).toBe("high");
    expect(effortLabel("xhigh")).toBe("xhigh");
    expect(effortLabel("max")).toBe("max");
  });

  it("shows a level it has never heard of as it arrived", () => {
    // The runtime's levels are its own; inventing a word for one would be a
    // claim the interface cannot back.
    expect(effortLabel("turbo")).toBe("turbo");
  });
});

describe("thinking control — what a choice writes onto the wire", () => {
  it("writes a depth level as the effort", () => {
    const model = entry({ effortOptions: DEPTH });
    expect(thinkingDraftPatch(model, "high")).toEqual({ thinkingEffort: "high" });
  });

  it("writes the default as an explicit null, which is not 'off'", () => {
    // null means "no override, the engine picks". "off" would be a different
    // claim, and the two are different requests.
    const model = entry({ effortOptions: DEPTH });
    expect(thinkingDraftPatch(model, "default")).toEqual({ thinkingEffort: null });
  });

  it("writes a switch as the VARIANT, and leaves the effort alone", () => {
    // A two-state model has no depth to record, so the state lives in the
    // variant — the field the switch actually writes.
    const model = entry({ effortOptions: BINARY });
    expect(thinkingDraftPatch(model, "on")).toEqual({ variant: "thinking" });
    expect(thinkingDraftPatch(model, "off")).toEqual({ variant: "" });
  });

  it("derives the variant only for a model that offers the off/on pair", () => {
    const depth = entry({ effortOptions: DEPTH });
    expect(variantForEffort(depth, "high")).toBeUndefined();
    const binary = entry({ effortOptions: BINARY });
    expect(variantForEffort(binary, "on")).toBe("thinking");
    expect(variantForEffort(binary, "off")).toBe("");
  });
});

describe("thinking control — the option list a model offers", () => {
  it("puts the default in front of an explicit depth list", () => {
    expect(resolveEffortOptions(entry({ effortOptions: DEPTH }))).toEqual([
      "default",
      "low",
      "medium",
      "high",
    ]);
  });

  it("does not put the default in front twice", () => {
    expect(
      resolveEffortOptions(entry({ effortOptions: ["default", "max"] })),
    ).toEqual(["default", "max"]);
  });

  it("treats a switchable model as a two-state toggle", () => {
    expect(
      resolveEffortOptions(
        entry({
          thinkingConfig: { mode: "switchable" },
          supportedVariants: ["", "thinking"],
        }),
      ),
    ).toEqual(["off", "on"]);
  });

  it("offers nothing for a model with no thinking at all", () => {
    expect(resolveEffortOptions(entry({}))).toEqual([]);
  });
});
