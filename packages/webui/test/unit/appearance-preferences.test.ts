import { describe, expect, it } from "vitest";

import {
  applyWebuiAppearancePreferences,
  normalizeWebuiAppearancePreferences,
  readWebuiAppearancePreferences,
  sanitizeWebuiFontFamily,
  WEBUI_APPEARANCE_DEFAULTS,
  WEBUI_APPEARANCE_STORAGE_KEYS,
  writeWebuiAppearancePreferences,
  type WebuiAppearancePreferences,
  type WebuiAppearanceTarget,
} from "../../src/client/platform/appearance-preferences.js";

function fakeElement(): {
  element: WebuiAppearanceTarget;
  attributes: Map<string, string>;
  properties: Map<string, string>;
} {
  const attributes = new Map<string, string>();
  const properties = new Map<string, string>();
  const element: WebuiAppearanceTarget = {
    setAttribute: (name, value) => { attributes.set(name, value); },
    removeAttribute: (name) => { attributes.delete(name); },
    style: {
      setProperty: (name, value) => { properties.set(name, value); },
      removeProperty: (name) => {
        const previous = properties.get(name) ?? "";
        properties.delete(name);
        return previous;
      },
    },
  };
  return { element, attributes, properties };
}

function memoryStorage(initial: Record<string, string> = {}): {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  snapshot: () => Record<string, string>;
} {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); },
    snapshot: () => Object.fromEntries(data),
  };
}

describe("appearance preferences storage", () => {
  it("defaults to comfortable density, standard width and system fonts", () => {
    expect(readWebuiAppearancePreferences(memoryStorage())).toEqual(WEBUI_APPEARANCE_DEFAULTS);
    expect(readWebuiAppearancePreferences(null)).toEqual(WEBUI_APPEARANCE_DEFAULTS);
  });

  it("round-trips valid values and rejects malformed ones field by field", () => {
    const storage = memoryStorage();
    const prefs: WebuiAppearancePreferences = {
      density: "airy",
      chatWidth: "full",
      chatPlacement: "right",
      floatingComposer: true,
      uiFontFamily: "PingFang SC",
      uiFontWeight: "500",
      uiFontSize: "16",
      codeFontFamily: "JetBrains Mono",
      codeFontWeight: "600",
      codeFontSize: "15",
    };
    writeWebuiAppearancePreferences(storage, prefs);
    expect(storage.snapshot()[WEBUI_APPEARANCE_STORAGE_KEYS.density]).toBe("airy");
    expect(storage.snapshot()[WEBUI_APPEARANCE_STORAGE_KEYS.chatPlacement]).toBe("right");
    expect(storage.snapshot()[WEBUI_APPEARANCE_STORAGE_KEYS.floatingComposer]).toBe("true");
    expect(readWebuiAppearancePreferences(storage)).toEqual(prefs);

    const bad = memoryStorage({
      [WEBUI_APPEARANCE_STORAGE_KEYS.density]: "huge",
      [WEBUI_APPEARANCE_STORAGE_KEYS.chatWidth]: "wide",
      [WEBUI_APPEARANCE_STORAGE_KEYS.chatPlacement]: "diagonal",
      [WEBUI_APPEARANCE_STORAGE_KEYS.floatingComposer]: "maybe",
      [WEBUI_APPEARANCE_STORAGE_KEYS.uiFontWeight]: "900",
      [WEBUI_APPEARANCE_STORAGE_KEYS.uiFontSize]: "99",
      [WEBUI_APPEARANCE_STORAGE_KEYS.codeFontSize]: "2",
    });
    expect(readWebuiAppearancePreferences(bad)).toEqual(WEBUI_APPEARANCE_DEFAULTS);
  });

  it("sanitizes font family values before they can reach CSS", () => {
    expect(sanitizeWebuiFontFamily('  "Inter"; color:red  ')).toBe("Inter color:red");
    expect(sanitizeWebuiFontFamily("Noto   Sans SC")).toBe("Noto Sans SC");
    expect(sanitizeWebuiFontFamily(null)).toBe("");
    expect(normalizeWebuiAppearancePreferences({ uiFontFamily: "Bad<Tag>" }).uiFontFamily).toBe("BadTag");
  });
});

describe("appearance preferences application", () => {
  it("sets density and chat width attributes and removes font overrides when at defaults", () => {
    const { element, attributes, properties } = fakeElement();
    applyWebuiAppearancePreferences(element, WEBUI_APPEARANCE_DEFAULTS);
    expect(attributes.get("data-webui-density")).toBe("comfortable");
    expect(attributes.get("data-webui-chat-width")).toBe("standard");
    expect(attributes.get("data-webui-chat-placement")).toBe("center");
    expect(attributes.has("data-webui-floating-composer")).toBe(false);
    expect(attributes.has("data-webui-ui-font-family")).toBe(false);
    expect(attributes.has("data-webui-ui-font-weight")).toBe(false);
    expect(attributes.has("data-webui-ui-font-size")).toBe(false);
    expect(attributes.has("data-webui-code-font-family")).toBe(false);
    expect(properties.size).toBe(0);
  });

  it("applies custom fonts, weights and sizes through custom properties", () => {
    const { element, attributes, properties } = fakeElement();
    applyWebuiAppearancePreferences(element, {
      density: "compact",
      chatWidth: "full",
      uiFontFamily: "Inter",
      uiFontWeight: "600",
      uiFontSize: "16",
      codeFontFamily: "JetBrains Mono",
      codeFontWeight: "500",
      codeFontSize: "15",
    });
    expect(attributes.get("data-webui-density")).toBe("compact");
    expect(attributes.get("data-webui-chat-width")).toBe("full");
    expect(attributes.get("data-webui-ui-font-family")).toBe("true");
    expect(properties.get("--webui-ui-font-family")).toMatch(/^"Inter",/);
    expect(attributes.get("data-webui-ui-font-weight")).toBe("true");
    expect(properties.get("--webui-ui-font-weight")).toBe("600");
    expect(properties.get("--weight_regular")).toBe("600");
    expect(properties.get("--weight_medium")).toBe("600");
    expect(attributes.get("data-webui-ui-font-size")).toBe("true");
    expect(properties.get("--webui-ui-font-size")).toBe("16px");
    expect(properties.get("--size_14")).toBe("16px");
    expect(properties.get("--size_12")).toBe("13.71px");
    expect(attributes.get("data-webui-code-font-family")).toBe("true");
    expect(properties.get("--webui-code-font-family")).toMatch(/^"JetBrains Mono",.*"Hack"/);
    expect(attributes.get("data-webui-code-font-weight")).toBe("true");
    expect(properties.get("--webui-code-font-weight")).toBe("500");
    expect(attributes.get("data-webui-code-font-size")).toBe("true");
    expect(properties.get("--webui-code-font-size")).toBe("15px");
  });

  it("clears the previous overrides when returning to defaults", () => {
    const { element, attributes, properties } = fakeElement();
    applyWebuiAppearancePreferences(element, {
      ...WEBUI_APPEARANCE_DEFAULTS,
      uiFontFamily: "Inter",
      uiFontWeight: "700",
      uiFontSize: "12",
      codeFontFamily: "Hack",
      codeFontWeight: "700",
      codeFontSize: "16",
    });
    applyWebuiAppearancePreferences(element, WEBUI_APPEARANCE_DEFAULTS);
    expect(attributes.has("data-webui-ui-font-family")).toBe(false);
    expect(attributes.has("data-webui-ui-font-weight")).toBe(false);
    expect(attributes.has("data-webui-ui-font-size")).toBe(false);
    expect(attributes.has("data-webui-code-font-family")).toBe(false);
    expect(attributes.has("data-webui-code-font-weight")).toBe(false);
    expect(attributes.has("data-webui-code-font-size")).toBe(false);
    expect(properties.size).toBe(0);
  });

  it("applies the conversation placement and the floating composer as data attributes", () => {
    const { element, attributes } = fakeElement();
    applyWebuiAppearancePreferences(element, {
      ...WEBUI_APPEARANCE_DEFAULTS,
      chatPlacement: "fullscreen",
      floatingComposer: true,
    });
    expect(attributes.get("data-webui-chat-placement")).toBe("fullscreen");
    expect(attributes.get("data-webui-floating-composer")).toBe("true");
    applyWebuiAppearancePreferences(element, WEBUI_APPEARANCE_DEFAULTS);
    expect(attributes.get("data-webui-chat-placement")).toBe("center");
    expect(attributes.has("data-webui-floating-composer")).toBe(false);
  });

  it("does nothing without a document element", () => {
    expect(() => applyWebuiAppearancePreferences(null, WEBUI_APPEARANCE_DEFAULTS)).not.toThrow();
  });
});
