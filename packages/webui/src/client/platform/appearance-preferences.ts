// Interface density, conversation width, UI/code typography.
//
// These are client-local visual preferences (the runtime has no notion of
// them), kept in browser storage beside the other remembered choices. The
// values reach the document through data attributes and custom properties on
// the root element; the stylesheet rules that read them live in
// `styles/shell.css`.

export type WebuiDensity = "compact" | "comfortable" | "airy";
export type WebuiChatWidth = "standard" | "full";
/** Where the conversation flow sits; `fullscreen` also hides the left rail. */
export type WebuiChatPlacement = "center" | "left" | "right" | "fullscreen";
export type WebuiFontWeightValue = "" | "400" | "500" | "600" | "700";

export interface WebuiAppearancePreferences {
  readonly density: WebuiDensity;
  readonly chatWidth: WebuiChatWidth;
  readonly chatPlacement: WebuiChatPlacement;
  readonly floatingComposer: boolean;
  /** Empty means the system/default sans stack. */
  readonly uiFontFamily: string;
  readonly uiFontWeight: WebuiFontWeightValue;
  /** A px number as a string, or the default when unset. */
  readonly uiFontSize: string;
  /** Empty means the system/default mono stack. */
  readonly codeFontFamily: string;
  readonly codeFontWeight: WebuiFontWeightValue;
  readonly codeFontSize: string;
}

export const WEBUI_APPEARANCE_STORAGE_KEYS = {
  density: "webui-density",
  chatWidth: "webui-chat-width",
  chatPlacement: "webui-chat-placement",
  floatingComposer: "webui-floating-composer",
  uiFontFamily: "webui-ui-font-family",
  uiFontWeight: "webui-ui-font-weight",
  uiFontSize: "webui-ui-font-size",
  codeFontFamily: "webui-code-font-family",
  codeFontWeight: "webui-code-font-weight",
  codeFontSize: "webui-code-font-size",
} as const;

export const WEBUI_DENSITY_OPTIONS = [
  { value: "compact", label: "紧凑" },
  { value: "comfortable", label: "舒适" },
  { value: "airy", label: "宽松" },
] as const satisfies readonly { readonly value: WebuiDensity; readonly label: string }[];

export const WEBUI_CHAT_WIDTH_OPTIONS = [
  { value: "standard", label: "标准" },
  { value: "full", label: "平铺" },
] as const satisfies readonly { readonly value: WebuiChatWidth; readonly label: string }[];

export const WEBUI_CHAT_PLACEMENT_OPTIONS = [
  { value: "center", label: "居中" },
  { value: "left", label: "居左" },
  { value: "right", label: "居右" },
  { value: "fullscreen", label: "全屏" },
] as const satisfies readonly { readonly value: WebuiChatPlacement; readonly label: string }[];

export const WEBUI_UI_FONT_FAMILIES = [
  { value: "", label: "系统默认" },
  { value: "HarmonyOS Sans", label: "HarmonyOS Sans" },
  { value: "PingFang SC", label: "苹方 PingFang SC" },
  { value: "Microsoft Yahei", label: "微软雅黑 Microsoft Yahei" },
  { value: "Noto Sans SC", label: "思源黑体 Noto Sans SC" },
  { value: "Segoe UI", label: "Segoe UI" },
  { value: "Inter", label: "Inter" },
] as const;

export const WEBUI_CODE_FONT_FAMILIES = [
  { value: "", label: "系统等宽" },
  { value: "Hack", label: "Hack" },
  { value: "JetBrains Mono", label: "JetBrains Mono" },
  { value: "Fira Code", label: "Fira Code" },
  { value: "SF Mono", label: "SF Mono" },
  { value: "Menlo", label: "Menlo" },
  { value: "Consolas", label: "Consolas" },
  { value: "Cascadia Code", label: "Cascadia Code" },
] as const;

export const WEBUI_FONT_WEIGHT_OPTIONS = [
  { value: "", label: "默认" },
  { value: "400", label: "常规 (400)" },
  { value: "500", label: "中等 (500)" },
  { value: "600", label: "半粗 (600)" },
  { value: "700", label: "粗体 (700)" },
] as const satisfies readonly { readonly value: WebuiFontWeightValue; readonly label: string }[];

export const WEBUI_UI_FONT_SIZE_OPTIONS = [
  { value: "12", label: "12 px" },
  { value: "13", label: "13 px" },
  { value: "14", label: "14 px（默认）" },
  { value: "15", label: "15 px" },
  { value: "16", label: "16 px" },
] as const;

export const WEBUI_CODE_FONT_SIZE_OPTIONS = [
  { value: "11", label: "11 px" },
  { value: "12", label: "12 px" },
  { value: "13", label: "13 px（默认）" },
  { value: "14", label: "14 px" },
  { value: "15", label: "15 px" },
  { value: "16", label: "16 px" },
] as const;

const UI_FONT_SIZES = WEBUI_UI_FONT_SIZE_OPTIONS.map((option) => option.value);
const CODE_FONT_SIZES = WEBUI_CODE_FONT_SIZE_OPTIONS.map((option) => option.value);

export const WEBUI_UI_FONT_FALLBACK_STACK =
  '"HarmonyOS Sans", "Segoe UI", "SF Pro Display", -apple-system, BlinkMacSystemFont, Roboto, "Helvetica Neue", "HarmonyOS Sans SC", "PingFang SC", "Hiragino Sans GB", "Microsoft Yahei", "Noto Sans SC", sans-serif';
export const WEBUI_CODE_FONT_FALLBACK_STACK =
  '"Hack", ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "HarmonyOS Sans SC", "PingFang SC", monospace';

export const WEBUI_APPEARANCE_DEFAULTS: WebuiAppearancePreferences = Object.freeze({
  density: "comfortable",
  chatWidth: "standard",
  chatPlacement: "center",
  floatingComposer: false,
  uiFontFamily: "",
  uiFontWeight: "",
  uiFontSize: "14",
  codeFontFamily: "",
  codeFontWeight: "",
  codeFontSize: "13",
});

export function parseWebuiDensity(value: unknown): WebuiDensity {
  return value === "compact" || value === "comfortable" || value === "airy"
    ? value
    : WEBUI_APPEARANCE_DEFAULTS.density;
}

export function parseWebuiChatWidth(value: unknown): WebuiChatWidth {
  return value === "standard" || value === "full"
    ? value
    : WEBUI_APPEARANCE_DEFAULTS.chatWidth;
}

export function parseWebuiChatPlacement(value: unknown): WebuiChatPlacement {
  return value === "center" || value === "left" || value === "right" || value === "fullscreen"
    ? value
    : WEBUI_APPEARANCE_DEFAULTS.chatPlacement;
}

export function parseWebuiFontWeight(value: unknown): WebuiFontWeightValue {
  return value === "400" || value === "500" || value === "600" || value === "700" ? value : "";
}

function parseFontSize(value: unknown, allowed: readonly string[], fallback: string): string {
  return typeof value === "string" && allowed.includes(value) ? value : fallback;
}

/** Keep a font family a safe single CSS font-family token. */
export function sanitizeWebuiFontFamily(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f;{}<>"'\\]/gu, "")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, 80);
}

export function normalizeWebuiAppearancePreferences(
  raw: { readonly [K in keyof WebuiAppearancePreferences]?: unknown } | null | undefined,
): WebuiAppearancePreferences {
  return {
    density: parseWebuiDensity(raw?.density),
    chatWidth: parseWebuiChatWidth(raw?.chatWidth),
    chatPlacement: parseWebuiChatPlacement(raw?.chatPlacement),
    floatingComposer: typeof raw?.floatingComposer === "boolean"
      ? raw.floatingComposer
      : WEBUI_APPEARANCE_DEFAULTS.floatingComposer,
    uiFontFamily: sanitizeWebuiFontFamily(raw?.uiFontFamily),
    uiFontWeight: parseWebuiFontWeight(raw?.uiFontWeight),
    uiFontSize: parseFontSize(raw?.uiFontSize, UI_FONT_SIZES, WEBUI_APPEARANCE_DEFAULTS.uiFontSize),
    codeFontFamily: sanitizeWebuiFontFamily(raw?.codeFontFamily),
    codeFontWeight: parseWebuiFontWeight(raw?.codeFontWeight),
    codeFontSize: parseFontSize(raw?.codeFontSize, CODE_FONT_SIZES, WEBUI_APPEARANCE_DEFAULTS.codeFontSize),
  };
}

export interface WebuiAppearanceStorageReader {
  readonly getItem: (key: string) => string | null;
}

export interface WebuiAppearanceStorageWriter {
  readonly setItem: (key: string, value: string) => void;
}

/** Read the remembered appearance, falling back per field on bad data. */
export function readWebuiAppearancePreferences(
  storage?: WebuiAppearanceStorageReader | null,
): WebuiAppearancePreferences {
  const read = (key: string): string | null => {
    try {
      return storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  };
  return normalizeWebuiAppearancePreferences({
    density: read(WEBUI_APPEARANCE_STORAGE_KEYS.density) ?? undefined,
    chatWidth: read(WEBUI_APPEARANCE_STORAGE_KEYS.chatWidth) ?? undefined,
    chatPlacement: read(WEBUI_APPEARANCE_STORAGE_KEYS.chatPlacement) ?? undefined,
    floatingComposer:
      read(WEBUI_APPEARANCE_STORAGE_KEYS.floatingComposer) === "true"
        ? true
        : read(WEBUI_APPEARANCE_STORAGE_KEYS.floatingComposer) === "false"
          ? false
          : undefined,
    uiFontFamily: read(WEBUI_APPEARANCE_STORAGE_KEYS.uiFontFamily) ?? undefined,
    uiFontWeight: read(WEBUI_APPEARANCE_STORAGE_KEYS.uiFontWeight) ?? undefined,
    uiFontSize: read(WEBUI_APPEARANCE_STORAGE_KEYS.uiFontSize) ?? undefined,
    codeFontFamily: read(WEBUI_APPEARANCE_STORAGE_KEYS.codeFontFamily) ?? undefined,
    codeFontWeight: read(WEBUI_APPEARANCE_STORAGE_KEYS.codeFontWeight) ?? undefined,
    codeFontSize: read(WEBUI_APPEARANCE_STORAGE_KEYS.codeFontSize) ?? undefined,
  });
}

/** Remember every field. A storage that refuses is not fatal. */
export function writeWebuiAppearancePreferences(
  storage: WebuiAppearanceStorageWriter | null | undefined,
  preferences: WebuiAppearancePreferences,
): void {
  if (!storage) return;
  const prefs = normalizeWebuiAppearancePreferences(preferences);
  try {
    storage.setItem(WEBUI_APPEARANCE_STORAGE_KEYS.density, prefs.density);
    storage.setItem(WEBUI_APPEARANCE_STORAGE_KEYS.chatWidth, prefs.chatWidth);
    storage.setItem(WEBUI_APPEARANCE_STORAGE_KEYS.chatPlacement, prefs.chatPlacement);
    storage.setItem(WEBUI_APPEARANCE_STORAGE_KEYS.floatingComposer, prefs.floatingComposer ? "true" : "false");
    storage.setItem(WEBUI_APPEARANCE_STORAGE_KEYS.uiFontFamily, prefs.uiFontFamily);
    storage.setItem(WEBUI_APPEARANCE_STORAGE_KEYS.uiFontWeight, prefs.uiFontWeight);
    storage.setItem(WEBUI_APPEARANCE_STORAGE_KEYS.uiFontSize, prefs.uiFontSize);
    storage.setItem(WEBUI_APPEARANCE_STORAGE_KEYS.codeFontFamily, prefs.codeFontFamily);
    storage.setItem(WEBUI_APPEARANCE_STORAGE_KEYS.codeFontWeight, prefs.codeFontWeight);
    storage.setItem(WEBUI_APPEARANCE_STORAGE_KEYS.codeFontSize, prefs.codeFontSize);
  } catch {
    // Preferences are best-effort; the live document keeps the applied values.
  }
}

/** The subset of a document element this module writes to. */
export interface WebuiAppearanceTarget {
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  readonly style: {
    setProperty(name: string, value: string): void;
    removeProperty(name: string): string;
  };
}

function quoteFontFamily(name: string): string {
  return `"${sanitizeWebuiFontFamily(name)}"`;
}

function px(value: number): string {
  return `${Math.round(value * 100) / 100}px`;
}

/**
 * Put the appearance on the document element through data attributes and
 * custom properties. Every off-state removes both, so switching a custom font
 * or size back to the default restores the stylesheet's own tokens.
 */
export function applyWebuiAppearancePreferences(
  element: WebuiAppearanceTarget | null | undefined,
  preferences: WebuiAppearancePreferences,
): void {
  if (!element || typeof element.setAttribute !== "function" || !element.style || typeof element.style.setProperty !== "function") return;
  const prefs = normalizeWebuiAppearancePreferences(preferences);
  element.setAttribute("data-webui-density", prefs.density);
  element.setAttribute("data-webui-chat-width", prefs.chatWidth);
  element.setAttribute("data-webui-chat-placement", prefs.chatPlacement);
  if (prefs.floatingComposer) element.setAttribute("data-webui-floating-composer", "true");
  else element.removeAttribute("data-webui-floating-composer");

  if (prefs.uiFontFamily) {
    element.setAttribute("data-webui-ui-font-family", "true");
    element.style.setProperty("--webui-ui-font-family", `${quoteFontFamily(prefs.uiFontFamily)}, ${WEBUI_UI_FONT_FALLBACK_STACK}`);
  } else {
    element.removeAttribute("data-webui-ui-font-family");
    element.style.removeProperty("--webui-ui-font-family");
  }

  if (prefs.uiFontWeight) {
    element.setAttribute("data-webui-ui-font-weight", "true");
    element.style.setProperty("--webui-ui-font-weight", prefs.uiFontWeight);
    element.style.setProperty("--weight_regular", prefs.uiFontWeight);
    element.style.setProperty("--weight_medium", prefs.uiFontWeight);
  } else {
    element.removeAttribute("data-webui-ui-font-weight");
    element.style.removeProperty("--webui-ui-font-weight");
    element.style.removeProperty("--weight_regular");
    element.style.removeProperty("--weight_medium");
  }

  const uiSizeOn = prefs.uiFontSize !== WEBUI_APPEARANCE_DEFAULTS.uiFontSize;
  if (uiSizeOn) {
    element.setAttribute("data-webui-ui-font-size", "true");
    element.style.setProperty("--webui-ui-font-size", `${prefs.uiFontSize}px`);
    const scale = Number(prefs.uiFontSize) / 14;
    for (const token of [12, 14, 16, 20]) {
      element.style.setProperty(`--size_${token}`, px(token * scale));
    }
  } else {
    element.removeAttribute("data-webui-ui-font-size");
    element.style.removeProperty("--webui-ui-font-size");
    for (const token of [12, 14, 16, 20]) element.style.removeProperty(`--size_${token}`);
  }

  if (prefs.codeFontFamily) {
    element.setAttribute("data-webui-code-font-family", "true");
    element.style.setProperty("--webui-code-font-family", `${quoteFontFamily(prefs.codeFontFamily)}, ${WEBUI_CODE_FONT_FALLBACK_STACK}`);
  } else {
    element.removeAttribute("data-webui-code-font-family");
    element.style.removeProperty("--webui-code-font-family");
  }

  if (prefs.codeFontWeight) {
    element.setAttribute("data-webui-code-font-weight", "true");
    element.style.setProperty("--webui-code-font-weight", prefs.codeFontWeight);
  } else {
    element.removeAttribute("data-webui-code-font-weight");
    element.style.removeProperty("--webui-code-font-weight");
  }

  const codeSizeOn = prefs.codeFontSize !== WEBUI_APPEARANCE_DEFAULTS.codeFontSize;
  if (codeSizeOn) {
    element.setAttribute("data-webui-code-font-size", "true");
    element.style.setProperty("--webui-code-font-size", `${prefs.codeFontSize}px`);
  } else {
    element.removeAttribute("data-webui-code-font-size");
    element.style.removeProperty("--webui-code-font-size");
  }
}
