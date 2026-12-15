// The browser panel's device preview (移动端预览).
//
// The panel's picture is a live image of a window; a device preset is a
// request to make that window the shape of a phone or tablet, and to show the
// picture at its own size instead of stretching it to the panel. The presets
// and the copy are the official file-panel strings; the state is browser-local
// so the chosen device survives a reload.

export interface WebuiBrowserDevicePreset {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  /** Absent for the responsive preset: the panel's own size is used. */
  readonly width?: number;
  readonly height?: number;
  readonly group: "responsive" | "desktop" | "tablet" | "phone";
}

export const WEBUI_BROWSER_DEVICE_PRESETS: readonly WebuiBrowserDevicePreset[] = [
  { id: "responsive", label: "自适应", description: "自适应尺寸", group: "responsive" },
  { id: "desktop", label: "桌面", description: "1440 × 900 · 适应窗口", width: 1440, height: 900, group: "desktop" },
  { id: "iphone-xr", label: "iPhone XR", description: "414 × 896", width: 414, height: 896, group: "phone" },
  { id: "mobile", label: "手机", description: "375 × 812", width: 375, height: 812, group: "phone" },
  { id: "tablet", label: "平板", description: "768 × 1024", width: 768, height: 1024, group: "tablet" },
];

export const WEBUI_BROWSER_PREVIEW_CUSTOM_ID = "custom";
export const WEBUI_BROWSER_PREVIEW_MIN_WIDTH = 240;
export const WEBUI_BROWSER_PREVIEW_MAX_WIDTH = 4096;
export const WEBUI_BROWSER_PREVIEW_MIN_HEIGHT = 160;
export const WEBUI_BROWSER_PREVIEW_MAX_HEIGHT = 4096;
export const WEBUI_BROWSER_PREVIEW_INVALID_SIZE =
  "宽度需为 240–4096，高度需为 160–4096 的整数";

export const WEBUI_BROWSER_DEVICE_PREVIEW_STORAGE_KEY = "webui-browser-device-preview:v1";

export type WebuiBrowserPreviewZoom = "fit" | number;

export interface WebuiBrowserDevicePreviewState {
  /** A preset id, or `custom` when the size was typed by hand. */
  readonly preset: string;
  readonly width: number;
  readonly height: number;
  readonly rotated: boolean;
  readonly zoom: WebuiBrowserPreviewZoom;
}

export const DEFAULT_WEBUI_BROWSER_DEVICE_PREVIEW: WebuiBrowserDevicePreviewState = {
  preset: "responsive",
  width: 1440,
  height: 900,
  rotated: false,
  zoom: "fit",
};

export interface WebuiBrowserDeviceViewport {
  readonly width: number;
  readonly height: number;
}

export function isValidWebuiBrowserPreviewSize(width: number, height: number): boolean {
  return (
    Number.isInteger(width) &&
    Number.isInteger(height) &&
    width >= WEBUI_BROWSER_PREVIEW_MIN_WIDTH &&
    width <= WEBUI_BROWSER_PREVIEW_MAX_WIDTH &&
    height >= WEBUI_BROWSER_PREVIEW_MIN_HEIGHT &&
    height <= WEBUI_BROWSER_PREVIEW_MAX_HEIGHT
  );
}

export function webuiBrowserDevicePreset(id: string): WebuiBrowserDevicePreset | undefined {
  return WEBUI_BROWSER_DEVICE_PRESETS.find((preset) => preset.id === id);
}

/**
 * The browser viewport the preview asks for, or `undefined` when the panel's
 * own measured surface is the viewport (the responsive preset).
 */
export function webuiBrowserDeviceViewport(
  state: WebuiBrowserDevicePreviewState,
): WebuiBrowserDeviceViewport | undefined {
  const preset = webuiBrowserDevicePreset(state.preset);
  const width = preset?.width ?? state.width;
  const height = preset?.height ?? state.height;
  if (state.preset === "responsive") return undefined;
  if (!isValidWebuiBrowserPreviewSize(width, height)) return undefined;
  return state.rotated
    ? { width: height, height: width }
    : { width, height };
}

/** The device size shown in the controls, in logical (unrotated) orientation. */
export function webuiBrowserPreviewLogicalSize(
  state: WebuiBrowserDevicePreviewState,
): WebuiBrowserDeviceViewport {
  const preset = webuiBrowserDevicePreset(state.preset);
  return { width: preset?.width ?? state.width, height: preset?.height ?? state.height };
}

export function parseWebuiBrowserDevicePreview(raw: string | null): WebuiBrowserDevicePreviewState {
  if (!raw) return DEFAULT_WEBUI_BROWSER_DEVICE_PREVIEW;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return DEFAULT_WEBUI_BROWSER_DEVICE_PREVIEW;
    const record = value as Record<string, unknown>;
    const preset =
      typeof record.preset === "string" &&
      (record.preset === WEBUI_BROWSER_PREVIEW_CUSTOM_ID || webuiBrowserDevicePreset(record.preset))
        ? record.preset
        : DEFAULT_WEBUI_BROWSER_DEVICE_PREVIEW.preset;
    const width = typeof record.width === "number" && Number.isInteger(record.width)
      ? record.width
      : DEFAULT_WEBUI_BROWSER_DEVICE_PREVIEW.width;
    const height = typeof record.height === "number" && Number.isInteger(record.height)
      ? record.height
      : DEFAULT_WEBUI_BROWSER_DEVICE_PREVIEW.height;
    const rotated = record.rotated === true;
    const zoom: WebuiBrowserPreviewZoom =
      typeof record.zoom === "number" && Number.isFinite(record.zoom) && record.zoom > 0
        ? record.zoom
        : "fit";
    return { preset, width, height, rotated, zoom };
  } catch {
    return DEFAULT_WEBUI_BROWSER_DEVICE_PREVIEW;
  }
}

export function readWebuiBrowserDevicePreview(
  storage: { readonly getItem: (key: string) => string | null } | undefined,
): WebuiBrowserDevicePreviewState {
  try {
    return parseWebuiBrowserDevicePreview(storage?.getItem(WEBUI_BROWSER_DEVICE_PREVIEW_STORAGE_KEY) ?? null);
  } catch {
    return DEFAULT_WEBUI_BROWSER_DEVICE_PREVIEW;
  }
}

export function writeWebuiBrowserDevicePreview(
  storage: { readonly setItem: (key: string, value: string) => void } | undefined,
  state: WebuiBrowserDevicePreviewState,
): WebuiBrowserDevicePreviewState {
  try {
    storage?.setItem(WEBUI_BROWSER_DEVICE_PREVIEW_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // The preview still works for this page load; only the memory is lost.
  }
  return state;
}

/** The displayed scale of a device viewport inside the stage. */
export function webuiBrowserPreviewScale(
  viewport: WebuiBrowserDeviceViewport,
  stage: WebuiBrowserDeviceViewport,
  zoom: WebuiBrowserPreviewZoom,
): number {
  if (typeof zoom === "number") return Math.min(4, Math.max(0.1, zoom));
  if (stage.width <= 0 || stage.height <= 0 || viewport.width <= 0 || viewport.height <= 0) {
    return 1;
  }
  return Math.min(stage.width / viewport.width, stage.height / viewport.height, 1);
}

export function nextWebuiBrowserPreviewZoom(
  current: WebuiBrowserPreviewZoom,
  currentScale: number,
  direction: 1 | -1,
): number {
  const base = typeof current === "number" ? current : currentScale;
  const step = 0.1;
  const next = direction === 1 ? base + step : base - step;
  return Math.round(Math.min(3, Math.max(0.25, next)) * 100) / 100;
}
