// MessageAttachments — the attachments rendered under a message: image tiles
// plus a file-card row, which uses the inline
// `rounded-xl border-[0.5px] bg-bg_default_secondary p-2 w-60` block.
//
// Sizing follows one rule, so an image reads as a thumbnail of something
// larger rather than as a full-size picture dropped into the column:
//
// - A lone image keeps its own shape. Its long edge is 240px and it is never
//   scaled past its natural size, so a small screenshot stays small and a
//   photo shrinks to fit. Only a ratio too extreme to show whole (below 1:4 or
//   above 4:1) is clamped and cropped, anchored where the content usually
//   starts — the top of a very tall image, the left of a very wide one.
// - Several images are 64px square tiles, cropped to fill.
//
// Either way a click opens the full image in the viewer; `onPreview` fires for
// a caller that wants to observe the same click, and the file-card preview
// click is wired too.
//
// Image bytes arrive as `src`: the component passes the URL through, leaving
// the integrator responsible for hydrating `preview_url` on the message before
// it reaches the component. `preview_url ?? file_path` is what resolves to a
// renderer URL. When `src` is missing the component falls back to the
// "broken-image placeholder" so callers never see a half-rendered tile.

import { useEffect, useRef, useState, type MouseEvent, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import { IconEye, IconFileText, IconPhoto, IconX } from "@tabler/icons-react";
import { WebuiButton, WebuiIconButton } from "../../../ui/button.js";
import { WebuiInline, WebuiStack } from "../../../ui/layout-primitives.js";
import { WebuiMotionSlot } from "../../../ui/page.js";
import { useWebuiBrowserCapabilities } from "../../../bindings/browser-capabilities.js";

// The attachment shape lives in contracts.ts (so projection/message-projection.ts
// can return it without importing the React component). Re-export it under the
// historical name so every existing importer keeps its path unchanged.
import type { WebuiMessageAttachment as MessageAttachment, WebuiMessageAttachmentType as MessageAttachmentType } from "../contracts/message-view.js";
export type { MessageAttachment, MessageAttachmentType };

export interface MessageAttachmentsProps {
  attachments: readonly MessageAttachment[];
  onPreview?: (attachment: MessageAttachment) => void;
  workspaceDir?: string | null;
}

/** Long edge of a lone image, in CSS pixels. */
const SINGLE_LONG_EDGE = 240;
/** The shape a lone image is allowed to keep; outside it the overflow is cropped. */
const RATIO_MIN = 0.25;
const RATIO_MAX = 4;

/**
 * Display box for a lone image whose ratio is too extreme to show whole: the
 * long edge is `SINGLE_LONG_EDGE` with the ratio clamped to
 * `[RATIO_MIN, RATIO_MAX]`, the overflow is cropped by `object-fit: cover`,
 * and the box is never larger than the image itself.
 */
function singleFit(
  width: number,
  height: number,
): { width: number; height: number; objectPosition: string } {
  const natural = width / height;
  const ratio = Math.min(RATIO_MAX, Math.max(RATIO_MIN, natural));
  const box =
    ratio >= 1
      ? { width: SINGLE_LONG_EDGE, height: SINGLE_LONG_EDGE / ratio }
      : { width: SINGLE_LONG_EDGE * ratio, height: SINGLE_LONG_EDGE };
  const scale = Math.min(1, width / box.width, height / box.height);
  return {
    width: Math.max(1, Math.round(box.width * scale)),
    height: Math.max(1, Math.round(box.height * scale)),
    objectPosition:
      natural < RATIO_MIN ? "center top" : natural > RATIO_MAX ? "left center" : "center",
  };
}

function activate(
  attachment: MessageAttachment,
  onPreview?: (attachment: MessageAttachment) => void,
) {
  onPreview?.(attachment);
}

function AttachmentImage(props: {
  attachment: MessageAttachment;
  variant: "single" | "tile";
  onPreview?: (attachment: MessageAttachment) => void;
}): React.JSX.Element {
  const { attachment, variant, onPreview } = props;
  const [errored, setErrored] = useState(false);
  const [fit, setFit] = useState<ReturnType<typeof singleFit> | null>(null);
  const src = attachment.src ?? attachment.preview_url ?? attachment.file_path;
  const single = variant === "single";

  useEffect(() => {
    setErrored(false);
    setFit(null);
  }, [src]);

  // A lone image needs no measurement for the common case: capping both edges
  // already keeps its shape and never upscales it. The measured box is for the
  // extreme ratio, where the frame has to crop instead of letterbox.
  const measure = (event: SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth: width, naturalHeight: height } = event.currentTarget;
    if (!width || !height) return;
    const natural = width / height;
    setFit(
      natural < RATIO_MIN || natural > RATIO_MAX ? singleFit(width, height) : null,
    );
  };

  if (errored || !src) {
    return (
      <WebuiInline
        align="center"
        justify="center"
        className={`rounded-xl bg-bg_default_tertiary border-[0.5px] border-border_default ${
          single ? "w-[120px] h-[80px]" : "w-16 h-16"
        }`}
        data-testid="message-attachment-image-placeholder"
      >
        <WebuiStack gap="tight" align="center">
          <IconPhoto className="text-text_default_quaternary" width={20} height={20} aria-hidden="true" focusable="false" stroke={1.6} />
          <span
            className="max-w-[100px] truncate text-[10px] text-text_default_quaternary"
            title={attachment.file_name}
          >
            {attachment.file_name}
          </span>
        </WebuiStack>
      </WebuiInline>
    );
  }

  return (
    <WebuiButton
      variant="selectable-row"
      size="inline"
      className={`cursor-zoom-in overflow-hidden rounded-xl border-[0.5px] border-border_default bg-bg_default_tertiary p-0 ${
        single ? "" : "h-16 w-16"
      }`}
      style={fit ? { width: fit.width, height: fit.height } : undefined}
      onClick={() => activate(attachment, onPreview)}
      data-testid="message-attachment-image"
    >
      <img
        src={src}
        alt={attachment.file_name}
        onLoad={single ? measure : undefined}
        onError={() => setErrored(true)}
        className={
          single
            ? fit
              ? "block h-full w-full object-cover"
              : "block h-auto max-h-[240px] w-auto max-w-[240px]"
            : "block h-full w-full object-cover"
        }
        style={fit ? { objectPosition: fit.objectPosition } : undefined}
        data-testid="message-attachment-image-img"
      />
    </WebuiButton>
  );
}

function AttachmentFile(props: {
  attachment: MessageAttachment;
  onPreview?: (attachment: MessageAttachment) => void;
}): React.JSX.Element {
  const { attachment, onPreview } = props;
  const href = attachment.preview_url || attachment.file_path;
  return (
    <WebuiMotionSlot kind="feedback">
    <div
      className="w-60 rounded-xl border-[0.5px] border-border_default bg-bg_default_secondary p-2 hover:bg-bg_interaction_tertiary_hover"
      data-testid="message-attachment-file"
    >
      <WebuiInline align="start" gap="small">
        <WebuiInline justify="center" className="size-9 shrink-0 rounded-md bg-bg_grouped_primary_elevated">
          <IconFileText width={18} height={18} aria-hidden="true" focusable="false" className="text-icon_default_secondary" stroke={1.6} />
        </WebuiInline>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium leading-5 text-text_default_primary">
            {attachment.file_name}
          </div>
          {attachment.file_size ? (
            <div className="text-xs leading-4 text-text_default_tertiary">
              {formatFileSize(attachment.file_size)}
            </div>
          ) : null}
        </div>
        {href ? (
          <WebuiIconButton
            tone="surface"
            size="compact"
            onClick={(event: MouseEvent<HTMLButtonElement>) => {
              event.stopPropagation();
              activate(attachment, onPreview);
            }}
            className="flex size-7 shrink-0 items-center justify-center rounded-md text-icon_default_secondary hover:bg-bg_interaction_tertiary_hover"
            data-testid="message-attachment-file-preview"
            label={`Preview ${attachment.file_name}`}
          >
            <IconEye width={14} height={14} aria-hidden="true" focusable="false" stroke={1.6} />
          </WebuiIconButton>
        ) : null}
      </WebuiInline>
    </div>
    </WebuiMotionSlot>
  );
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${Math.round(bytes / 1024 / 1024)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

/**
 * The full-size view of an image, following DSH's `ImageLightbox`: the picture
 * alone on a dimmed mask, with a close button in the corner. There is no title
 * bar and no file name — the name is only the image's `alt`.
 *
 * Pressing the mask dismisses it, Escape dismisses it from anywhere, and the
 * close button takes focus while it is open and gives focus back on close.
 */
function AttachmentLightbox(props: {
  src: string;
  alt: string;
  onClose: () => void;
  portalTarget: HTMLElement | null;
}): React.JSX.Element | null {
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const restoreRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(props.onClose);
  onCloseRef.current = props.onClose;

  useEffect(() => {
    restoreRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      // A menu that is already handling the key keeps it.
      if (event.defaultPrevented || document.activeElement?.closest('[role="menu"]')) return;
      if (event.key === "Escape") {
        event.stopPropagation();
        onCloseRef.current();
      }
      if (event.key === "Tab") {
        event.preventDefault();
        closeRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      restoreRef.current?.focus();
    };
  }, []);

  if (props.portalTarget === null) return null;
  return createPortal(
    <div
      className="webui-image-lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="图片预览"
      data-testid="message-attachment-viewer"
    >
      <div className="webui-image-lightbox-stage">
        <div
          className="webui-image-lightbox-mask"
          aria-hidden="true"
          onMouseDown={props.onClose}
        />
        <img
          className="webui-image-lightbox-image"
          src={props.src}
          alt={props.alt}
          data-testid="message-attachment-viewer-image"
        />
        <button
          ref={closeRef}
          type="button"
          className="webui-image-lightbox-close"
          aria-label="关闭"
          onClick={props.onClose}
          data-testid="message-attachment-viewer-close"
        >
          <IconX width={16} height={16} aria-hidden="true" focusable="false" stroke={1.6} />
        </button>
      </div>
    </div>,
    props.portalTarget,
  );
}

export function MessageAttachments(props: MessageAttachmentsProps): React.JSX.Element | null {
  const { attachments, onPreview, workspaceDir } = props;
  const [preview, setPreview] = useState<MessageAttachment | null>(null);
  const portalTarget = useWebuiBrowserCapabilities().dom.portalTarget();

  if (attachments.length === 0) return null;

  const images = attachments.filter((entry) => entry.type === "image");
  const files = attachments.filter((entry) => entry.type === "file");
  // A tile is a thumbnail of something larger, so the full image opens on
  // click. A file card has nothing to enlarge here; its own preview button
  // keeps whatever the caller wired.
  const openPreview = (attachment: MessageAttachment) => {
    onPreview?.(attachment);
    if (attachment.type === "image") setPreview(attachment);
  };
  const variant = images.length === 1 ? "single" : "tile";
  const previewSrc = preview
    ? preview.src ?? preview.preview_url ?? preview.file_path
    : undefined;

  return (
    <div
      className="mt-4"
      data-testid="message-attachments"
      data-workspace-dir={workspaceDir ?? undefined}
    >
      {images.length > 0 ? (
        <div className="mb-2">
          <div className="flex max-w-full flex-wrap gap-2.5">
            {images.map((image) => (
              <AttachmentImage
                key={image.id}
                attachment={image}
                variant={variant}
                onPreview={openPreview}
              />
            ))}
          </div>
        </div>
      ) : null}
      {files.length > 0 ? (
        <WebuiInline gap="small" wrap className="mb-2">
          {files.map((file) => (
            <AttachmentFile key={file.id} attachment={file} onPreview={onPreview} />
          ))}
        </WebuiInline>
      ) : null}
      {preview && previewSrc ? (
        <AttachmentLightbox
          src={previewSrc}
          alt={preview.file_name}
          onClose={() => setPreview(null)}
          portalTarget={portalTarget}
        />
      ) : null}
    </div>
  );
}
