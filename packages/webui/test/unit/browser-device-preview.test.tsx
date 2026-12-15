// The browser panel's device preview (移动端预览).
//
// The preview asks the page's window to take the shape of a phone or tablet,
// draws that picture at its own aspect ratio and scales it into the stage. The
// pure projection below is what the controls and the stream share, so it is
// checked here: presets, rotation, custom sizes, fit zoom, and the persisted
// state; the panel markup is checked at the end for the frame box it draws
// around the picture.

import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import {
  WEBUI_BROWSER_DEVICE_PRESETS,
  WEBUI_BROWSER_DEVICE_PREVIEW_STORAGE_KEY,
  WEBUI_BROWSER_PREVIEW_CUSTOM_ID,
  WEBUI_BROWSER_PREVIEW_INVALID_SIZE,
  DEFAULT_WEBUI_BROWSER_DEVICE_PREVIEW,
  isValidWebuiBrowserPreviewSize,
  nextWebuiBrowserPreviewZoom,
  parseWebuiBrowserDevicePreview,
  readWebuiBrowserDevicePreview,
  webuiBrowserDeviceViewport,
  webuiBrowserPreviewLogicalSize,
  webuiBrowserPreviewScale,
  writeWebuiBrowserDevicePreview,
  type WebuiBrowserDevicePreviewState,
} from "../../src/client/features/browser/projection/device-preview.js";
import type { BrowserPort } from "../../src/client/features/browser/contracts/browser-port.js";
import { initialWebuiBrowserPanelState, reduceWebuiBrowserPanelState } from "../../src/client/features/browser/projection/browser-state.js";
import { BrowserPanel } from "../../src/client/features/browser/ui/BrowserPanel.public.js";
import {
  WEBUI_BROWSER_AUTHORIZATION_DEFAULT,
  type WebuiBrowserTargetState,
} from "../../src/shared/contracts/browser.js";

function preview(overrides: Partial<WebuiBrowserDevicePreviewState> = {}): WebuiBrowserDevicePreviewState {
  return { ...DEFAULT_WEBUI_BROWSER_DEVICE_PREVIEW, ...overrides };
}

describe("a device preview's viewport", () => {
  it("offers the responsive preset without a size and every device with one", () => {
    expect(WEBUI_BROWSER_DEVICE_PRESETS.map((preset) => preset.id)).toEqual([
      "responsive",
      "desktop",
      "iphone-xr",
      "mobile",
      "tablet",
    ]);
    expect(WEBUI_BROWSER_DEVICE_PRESETS[0]?.width).toBeUndefined();
    expect(webuiBrowserDeviceViewport(preview())).toBeUndefined();
  });

  it("asks the page for the preset's own size", () => {
    expect(webuiBrowserDeviceViewport(preview({ preset: "iphone-xr" }))).toEqual({ width: 414, height: 896 });
    expect(webuiBrowserDeviceViewport(preview({ preset: "mobile" }))).toEqual({ width: 375, height: 812 });
    expect(webuiBrowserDeviceViewport(preview({ preset: "tablet" }))).toEqual({ width: 768, height: 1024 });
  });

  it("swaps width and height when the device is rotated", () => {
    expect(webuiBrowserDeviceViewport(preview({ preset: "iphone-xr", rotated: true }))).toEqual({
      width: 896,
      height: 414,
    });
    // The controls still show the logical, unrotated size.
    expect(webuiBrowserPreviewLogicalSize(preview({ preset: "iphone-xr", rotated: true }))).toEqual({
      width: 414,
      height: 896,
    });
  });

  it("accepts a custom size only when it is an integer inside the bounds", () => {
    expect(isValidWebuiBrowserPreviewSize(390, 844)).toBe(true);
    expect(isValidWebuiBrowserPreviewSize(240, 160)).toBe(true);
    expect(isValidWebuiBrowserPreviewSize(4096, 4096)).toBe(true);
    expect(isValidWebuiBrowserPreviewSize(239, 844)).toBe(false);
    expect(isValidWebuiBrowserPreviewSize(390, 159)).toBe(false);
    expect(isValidWebuiBrowserPreviewSize(390.5, 844)).toBe(false);
    expect(isValidWebuiBrowserPreviewSize(390, 4097)).toBe(false);
    expect(WEBUI_BROWSER_PREVIEW_INVALID_SIZE).toBe("宽度需为 240–4096，高度需为 160–4096 的整数");
    expect(
      webuiBrowserDeviceViewport(preview({ preset: WEBUI_BROWSER_PREVIEW_CUSTOM_ID, width: 390, height: 844 })),
    ).toEqual({ width: 390, height: 844 });
    expect(
      webuiBrowserDeviceViewport(preview({ preset: WEBUI_BROWSER_PREVIEW_CUSTOM_ID, width: 100, height: 900 })),
    ).toBeUndefined();
  });
});

describe("a device preview's zoom", () => {
  it("fits the picture into the stage without enlarging it past its own size", () => {
    // A phone in a large stage stays at 100%; a wide desktop is scaled down.
    expect(webuiBrowserPreviewScale({ width: 414, height: 896 }, { width: 900, height: 900 }, "fit")).toBe(1);
    expect(webuiBrowserPreviewScale({ width: 1440, height: 900 }, { width: 720, height: 500 }, "fit")).toBe(0.5);
  });

  it("uses an explicit zoom when one was chosen", () => {
    expect(webuiBrowserPreviewScale({ width: 414, height: 896 }, { width: 900, height: 900 }, 0.8)).toBe(0.8);
    expect(webuiBrowserPreviewScale({ width: 414, height: 896 }, { width: 900, height: 900 }, 9)).toBe(4);
    expect(webuiBrowserPreviewScale({ width: 414, height: 896 }, { width: 900, height: 900 }, 0.01)).toBe(0.1);
  });

  it("steps zoom from the current scale and clamps what it returns", () => {
    expect(nextWebuiBrowserPreviewZoom("fit", 0.75, 1)).toBe(0.85);
    expect(nextWebuiBrowserPreviewZoom(0.75, 0.75, -1)).toBe(0.65);
    expect(nextWebuiBrowserPreviewZoom(3, 1, 1)).toBe(3);
    expect(nextWebuiBrowserPreviewZoom(0.25, 1, -1)).toBe(0.25);
  });
});

describe("a device preview's persisted state", () => {
  it("parses a saved state and falls back on anything malformed", () => {
    expect(parseWebuiBrowserDevicePreview(null)).toEqual(DEFAULT_WEBUI_BROWSER_DEVICE_PREVIEW);
    expect(parseWebuiBrowserDevicePreview("not json")).toEqual(DEFAULT_WEBUI_BROWSER_DEVICE_PREVIEW);
    expect(parseWebuiBrowserDevicePreview('{"preset":"iphone-xr","rotated":true,"zoom":1.25}')).toEqual({
      preset: "iphone-xr",
      width: 1440,
      height: 900,
      rotated: true,
      zoom: 1.25,
    });
    expect(parseWebuiBrowserDevicePreview('{"preset":"custom","width":390,"height":844}')).toEqual({
      preset: "custom",
      width: 390,
      height: 844,
      rotated: false,
      zoom: "fit",
    });
    // An unknown preset is not trusted; a broken zoom returns to fit.
    expect(parseWebuiBrowserDevicePreview('{"preset":"watch","zoom":-1}')).toEqual(DEFAULT_WEBUI_BROWSER_DEVICE_PREVIEW);
  });

  it("writes through the storage it was handed and reads it back", () => {
    const cells = new Map<string, string>();
    const storage = {
      getItem: (key: string) => cells.get(key) ?? null,
      setItem: (key: string, value: string) => {
        cells.set(key, value);
      },
    };
    const written = writeWebuiBrowserDevicePreview(storage, preview({ preset: "mobile", rotated: true, zoom: 0.9 }));
    expect(cells.get(WEBUI_BROWSER_DEVICE_PREVIEW_STORAGE_KEY)).toBe(JSON.stringify(written));
    expect(readWebuiBrowserDevicePreview(storage)).toEqual(written);
  });
});

const TARGET: WebuiBrowserTargetState = {
  id: { surface: "isolated-chromium", browserId: "chromium-1", targetId: "tab-1", generation: 4 },
  title: "Example Domain",
  url: "https://example.test/",
  status: "open",
  selected: true,
};

function loadedState() {
  const viewed = TARGET.id;
  const authorized = { ...WEBUI_BROWSER_AUTHORIZATION_DEFAULT, isolatedChromium: true };
  let state = reduceWebuiBrowserPanelState({ ...initialWebuiBrowserPanelState, authorization: authorized }, {
    type: "targets-loaded",
    list: { surface: "isolated-chromium", targets: [TARGET] },
    selected: viewed,
  });
  state = reduceWebuiBrowserPanelState(state, { type: "page-viewed", target: viewed });
  return reduceWebuiBrowserPanelState(state, {
    type: "frame",
    frame: { target: viewed, data: "QUJD", format: "png", sequence: 7 },
  });
}

const port: BrowserPort = {
  getBrowserAuthorization: () => Promise.resolve(WEBUI_BROWSER_AUTHORIZATION_DEFAULT),
  listBrowserTargets: () => Promise.resolve({ surface: "isolated-chromium", targets: [] }),
  sendBrowserInput: () => Promise.resolve({ accepted: true }),
  watchBrowserFrames: () => () => {},
};

describe("the Browser panel's device preview markup", () => {
  it("draws the picture inside a frame box sized at the device's aspect ratio", () => {
    const markup = renderToStaticMarkup(
      <BrowserPanel
        port={port}
        state={loadedState()}
        capabilities={{ browser: "supported" }}
        deviceViewport={{ width: 414, height: 896 }}
        previewZoom="fit"
      />,
    );
    expect(markup).toContain('data-device-preview="true"');
    expect(markup).toContain('data-testid="browser-device-frame-box"');
    expect(markup).toContain('data-testid="browser-panel-frame"');
    // The stage is measured at 0×0 in a static render, so the fit scale is 1.
    expect(markup).toMatch(/data-testid="browser-device-frame-box"[^>]*style="width:414px;height:896px"/);
  });

  it("leaves the responsive preset covering the stage as before", () => {
    const markup = renderToStaticMarkup(
      <BrowserPanel port={port} state={loadedState()} capabilities={{ browser: "supported" }} />,
    );
    expect(markup).not.toContain('data-device-preview="true"');
    expect(markup).not.toContain('data-testid="browser-device-frame-box"');
    expect(markup).toContain('data-testid="browser-panel-frame"');
  });
});
