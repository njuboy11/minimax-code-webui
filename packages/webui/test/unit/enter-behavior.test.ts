import { describe, expect, it } from "vitest";

import {
  parseWebuiEnterBehavior,
  WEBUI_ENTER_BEHAVIOR_DEFAULT,
} from "../../src/client/platform/enter-behavior.js";
import { resolveWebuiComposerShortcutAction } from "../../src/client/features/composer/projection/composer-state.js";
import { DEFAULT_SHORTCUT_BINDINGS, type ShortcutKeyEvent } from "../../src/client/projection/common/shortcuts.js";

const key = (overrides: Partial<ShortcutKeyEvent> = {}): ShortcutKeyEvent => ({
  key: "Enter",
  code: "Enter",
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...overrides,
});

const resolve = (event: ShortcutKeyEvent, enterBehavior: "send" | "newline", submitBlocked = false) =>
  resolveWebuiComposerShortcutAction({
    event,
    isComposing: false,
    submitBlocked,
    bindings: DEFAULT_SHORTCUT_BINDINGS,
    enterBehavior,
  });

describe("enter behavior preference", () => {
  it("defaults to send and rejects unknown values", () => {
    expect(parseWebuiEnterBehavior(null)).toBe(WEBUI_ENTER_BEHAVIOR_DEFAULT);
    expect(parseWebuiEnterBehavior("nonsense")).toBe("send");
    expect(parseWebuiEnterBehavior("newline")).toBe("newline");
    expect(parseWebuiEnterBehavior("send")).toBe("send");
  });

  it("makes Enter and Shift+Enter break the line in newline mode", () => {
    expect(resolve(key(), "newline")).toBe("newline");
    expect(resolve(key({ shiftKey: true }), "newline")).toBe("newline");
  });

  it("submits on Ctrl/Cmd+Enter in newline mode unless submitting is blocked", () => {
    expect(resolve(key({ ctrlKey: true }), "newline")).toBe("submit");
    expect(resolve(key({ metaKey: true }), "newline")).toBe("submit");
    expect(resolve(key({ ctrlKey: true }), "newline", true)).toBe("ignore");
  });

  it("keeps the send behavior as the default", () => {
    expect(resolve(key(), "send")).toBe("submit");
    expect(resolve(key({ shiftKey: true }), "send")).toBe("newline");
    expect(resolve(key({ ctrlKey: true }), "send")).toBe("ignore");
  });
});
