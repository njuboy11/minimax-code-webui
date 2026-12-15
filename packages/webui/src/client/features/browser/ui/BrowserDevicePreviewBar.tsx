// The device preview bar (设备预览).
//
// A compact, in-flow control strip under the browser toolbar. It is not a
// floating layer: every control is a button or a field, and the bar takes its
// own row above the stage so the stage measurement that feeds the browser
// viewport is not disturbed by controls drawn over it.

import { useEffect, useState, type ReactElement } from "react";

import { WebuiButton, WebuiIconButton } from "../../../ui/button.js";
import { WebuiTextInput } from "../../../ui/field.js";
import { IconDeviceMobile, IconRotateClockwise, IconZoomIn, IconZoomOut, IconX } from "@tabler/icons-react";
import {
  WEBUI_BROWSER_DEVICE_PRESETS,
  WEBUI_BROWSER_PREVIEW_CUSTOM_ID,
  WEBUI_BROWSER_PREVIEW_INVALID_SIZE,
  nextWebuiBrowserPreviewZoom,
  webuiBrowserPreviewLogicalSize,
  webuiBrowserPreviewScale,
  isValidWebuiBrowserPreviewSize,
  type WebuiBrowserDevicePreviewState,
  type WebuiBrowserDeviceViewport,
} from "../projection/device-preview.js";

export interface WebuiBrowserDevicePreviewBarProps {
  readonly state: WebuiBrowserDevicePreviewState;
  /** The stage the preview is drawn in, for the fit scale label and zoom. */
  readonly stage: WebuiBrowserDeviceViewport;
  readonly onChange: (state: WebuiBrowserDevicePreviewState) => void;
  readonly onClose: () => void;
}

export function WebuiBrowserDevicePreviewBar({
  state,
  stage,
  onChange,
  onClose,
}: WebuiBrowserDevicePreviewBarProps): ReactElement {
  const logical = webuiBrowserPreviewLogicalSize(state);
  const [widthDraft, setWidthDraft] = useState(String(logical.width));
  const [heightDraft, setHeightDraft] = useState(String(logical.height));
  const [error, setError] = useState("");

  useEffect(() => {
    setWidthDraft(String(logical.width));
    setHeightDraft(String(logical.height));
    setError("");
  }, [logical.width, logical.height]);

  const choosePreset = (id: string): void => {
    if (id === WEBUI_BROWSER_PREVIEW_CUSTOM_ID) {
      onChange({ ...state, preset: id });
      return;
    }
    onChange({ ...state, preset: id, rotated: id === "responsive" ? false : state.rotated });
  };

  const applyCustomSize = (): void => {
    const width = Number(widthDraft.trim());
    const height = Number(heightDraft.trim());
    if (!isValidWebuiBrowserPreviewSize(width, height)) {
      setError(WEBUI_BROWSER_PREVIEW_INVALID_SIZE);
      return;
    }
    setError("");
    onChange({ ...state, preset: WEBUI_BROWSER_PREVIEW_CUSTOM_ID, width, height });
  };

  const viewport = webuiBrowserPreviewLogicalSize(state);
  const rotated = state.rotated
    ? { width: viewport.height, height: viewport.width }
    : viewport;
  const effectiveScale = webuiBrowserPreviewScale(rotated, stage, state.zoom);
  const zoomLabel = state.zoom === "fit"
    ? "适应窗口"
    : `${Math.round(effectiveScale * 100)}%`;

  return (
    <div
      className="webui-browser-device-bar"
      data-testid="browser-device-preview-bar"
      role="group"
      aria-label="设备预览"
    >
      <div className="webui-browser-device-row">
        <span className="webui-browser-device-label">
          <IconDeviceMobile size={14} aria-hidden="true" />
          <span>设备预览</span>
        </span>
        <div className="webui-browser-device-presets" role="group" aria-label="设备尺寸">
          {WEBUI_BROWSER_DEVICE_PRESETS.map((preset) => (
            <WebuiButton
              key={preset.id}
              variant="quiet-secondary"
              size="inline-dense"
              className="webui-browser-device-preset"
              aria-pressed={state.preset === preset.id}
              data-testid={`browser-device-preset-${preset.id}`}
              title={`${preset.label} · ${preset.description}`}
              onClick={() => choosePreset(preset.id)}
            >
              {preset.label}
            </WebuiButton>
          ))}
          <WebuiButton
            variant="quiet-secondary"
            size="inline-dense"
            className="webui-browser-device-preset"
            aria-pressed={state.preset === WEBUI_BROWSER_PREVIEW_CUSTOM_ID}
            data-testid={`browser-device-preset-${WEBUI_BROWSER_PREVIEW_CUSTOM_ID}`}
            title="自定义"
            onClick={() => choosePreset(WEBUI_BROWSER_PREVIEW_CUSTOM_ID)}
          >
            自定义
          </WebuiButton>
        </div>
        <WebuiIconButton
          tone="bare"
          size="micro"
          label="关闭设备预览"
          title="关闭设备预览"
          data-testid="browser-preview-close"
          onClick={onClose}
        >
          <IconX size={14} aria-hidden="true" />
        </WebuiIconButton>
      </div>
      {state.preset === WEBUI_BROWSER_PREVIEW_CUSTOM_ID ? (
        <div className="webui-browser-device-row webui-browser-device-size-row">
          <label className="webui-browser-device-size-field">
            <span>宽度</span>
            <WebuiTextInput
              controlSize="dense"
              textSize="small"
              type="number"
              inputMode="numeric"
              min={240}
              max={4096}
              step={1}
              aria-label="宽度"
              data-testid="browser-device-width"
              value={widthDraft}
              onChange={(event) => setWidthDraft(event.currentTarget.value)}
              onBlur={applyCustomSize}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  applyCustomSize();
                }
              }}
            />
          </label>
          <label className="webui-browser-device-size-field">
            <span>高度</span>
            <WebuiTextInput
              controlSize="dense"
              textSize="small"
              type="number"
              inputMode="numeric"
              min={160}
              max={4096}
              step={1}
              aria-label="高度"
              data-testid="browser-device-height"
              value={heightDraft}
              onChange={(event) => setHeightDraft(event.currentTarget.value)}
              onBlur={applyCustomSize}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  applyCustomSize();
                }
              }}
            />
          </label>
          <WebuiButton
            variant="quiet-action"
            size="inline-dense"
            data-testid="browser-preview-apply-size"
            onClick={applyCustomSize}
          >
            应用
          </WebuiButton>
          {error ? (
            <span className="webui-browser-device-error" data-testid="browser-preview-size-error" role="alert">
              {error}
            </span>
          ) : null}
        </div>
      ) : null}
      <div className="webui-browser-device-row webui-browser-device-tools">
        <span className="webui-browser-device-dimensions" data-testid="browser-preview-dimensions">
          {state.preset === "responsive"
            ? "自适应尺寸"
            : `${rotated.width} × ${rotated.height}`}
        </span>
        {state.preset !== "responsive" ? (
          <>
            <WebuiButton
              variant="quiet-action"
              size="inline-dense"
              data-testid="browser-preview-rotate"
              title="旋转"
              onClick={() => onChange({ ...state, rotated: !state.rotated })}
            >
              <IconRotateClockwise size={13} aria-hidden="true" />
              <span>旋转</span>
            </WebuiButton>
            <span className="webui-browser-device-zoom">
              <span>显示比例</span>
              <WebuiIconButton
                tone="bare"
                size="micro"
                label="缩小"
                title="缩小"
                data-testid="browser-preview-zoom-out"
                onClick={() =>
                  onChange({
                    ...state,
                    zoom: nextWebuiBrowserPreviewZoom(state.zoom, effectiveScale, -1),
                  })
                }
              >
                <IconZoomOut size={14} aria-hidden="true" />
              </WebuiIconButton>
              <span className="webui-browser-device-zoom-value" data-testid="browser-preview-zoom-label">
                {zoomLabel}
              </span>
              <WebuiIconButton
                tone="bare"
                size="micro"
                label="放大"
                title="放大"
                data-testid="browser-preview-zoom-in"
                onClick={() =>
                  onChange({
                    ...state,
                    zoom: nextWebuiBrowserPreviewZoom(state.zoom, effectiveScale, 1),
                  })
                }
              >
                <IconZoomIn size={14} aria-hidden="true" />
              </WebuiIconButton>
            </span>
            <WebuiButton
              variant="quiet-action"
              size="inline-dense"
              data-testid="browser-preview-fit"
              aria-pressed={state.zoom === "fit"}
              onClick={() => onChange({ ...state, zoom: "fit" })}
            >
              适应窗口
            </WebuiButton>
          </>
        ) : null}
      </div>
    </div>
  );
}
