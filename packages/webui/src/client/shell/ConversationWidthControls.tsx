import {
  useCallback,
  useLayoutEffect,
  useRef,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type WheelEvent as ReactWheelEvent,
} from "react";

/*
 * The reading column's width axis.
 *
 * `styles/layout.css` declares the column as 65% of the conversation column,
 * floored at 736px. Two of the numbers that declaration reads are not the
 * stylesheet's to know, and this component supplies them: the conversation
 * column's own width in px — a percentage written in CSS would resolve against
 * a different box for the column than for the handles beside it — and the
 * width the reader dragged the column to, remembered in localStorage.
 *
 * The drag is symmetric because the column is centred: pulling one handle
 * outward by N widens the column by 2N, and the opposite handle follows.
 * A double-click on either handle forgets the dragged width, so the column
 * returns to the adaptive default.
 */

/** localStorage key for the dragged reading-column width (px). */
const WIDTH_PREF_KEY = "webui.conversation.contentWidth";
/** Floor for a dragged width; below the 736px default, so a drag can narrow it. */
const CONTENT_MIN = 640;
/** Horizontal room reserved for both handles and their safe edge zones. */
const CONTENT_EDGE_BUDGET = 176;
/** The undragged column: this share of the conversation column (DSH defaults to 64%). */
const CONTENT_DEFAULT_RATIO = 0.65;
/** The undragged column never goes below the width this surface used to hard-code. */
const CONTENT_DEFAULT_MIN = 736;
const WHEEL_DELTA_LINE = 1;
const WHEEL_DELTA_PAGE = 2;
const FALLBACK_WHEEL_LINE_PX = 16;

/** Read a valid persisted width preference, or null when absent or corrupt. */
function readWidthPreference(): number | null {
  try {
    const raw = window.localStorage.getItem(WIDTH_PREF_KEY);
    if (raw === null) return null;
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    // Storage can be unavailable (a locked-down webview, a full quota); the
    // column then simply stays at its adaptive default.
    return null;
  }
}

/** Resolve the width displayed for one measured conversation column. */
function resolveContentWidth(columnWidth: number, preference: number | null): number {
  const max = Math.max(CONTENT_MIN, columnWidth - CONTENT_EDGE_BUDGET);
  if (preference !== null) return Math.min(Math.max(preference, CONTENT_MIN), max);
  // The undragged column: 65% of the conversation column, never below the
  // width this surface used to hard-code.
  return Math.max(CONTENT_DEFAULT_MIN, columnWidth * CONTENT_DEFAULT_RATIO);
}

/** Convert a wheel event's vertical delta to scrollport pixels. */
function wheelDeltaY(event: ReactWheelEvent<HTMLDivElement>, scrollport: HTMLElement): number {
  if (event.deltaMode === WHEEL_DELTA_LINE) {
    const lineHeight = Number.parseFloat(window.getComputedStyle(scrollport).lineHeight);
    return event.deltaY * (Number.isFinite(lineHeight) ? lineHeight : FALLBACK_WHEEL_LINE_PX);
  }
  if (event.deltaMode === WHEEL_DELTA_PAGE) return event.deltaY * scrollport.clientHeight;
  return event.deltaY;
}

/** One pointer-captured transcript width handle. */
function WidthHandle(props: {
  side: "left" | "right";
  handleRef?: MutableRefObject<HTMLDivElement | null>;
  onStart: () => number;
  onDrag: (width: number) => void;
  onCommit: (width: number) => void;
  onEnd: () => void;
  onReset: () => void;
}): ReactElement {
  const dragging = useRef(false);
  const base = useRef(0);
  const origin = useRef(0);
  const latest = useRef(0);
  const frame = useRef<number | null>(null);
  const callbacks = useRef(props);
  callbacks.current = props;

  const outwardWidth = () => {
    const dx = latest.current - origin.current;
    const outward = callbacks.current.side === "right" ? dx : -dx;
    return base.current + outward * 2;
  };
  const cancelFrame = () => {
    if (frame.current !== null) {
      cancelAnimationFrame(frame.current);
      frame.current = null;
    }
  };
  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    origin.current = event.clientX;
    latest.current = event.clientX;
    base.current = callbacks.current.onStart();
    dragging.current = true;
    event.currentTarget.toggleAttribute("data-dragging", true);
  }, []);
  const onPointerMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty(
      "--webui-width-handle-pointer-y",
      `${event.clientY - box.top}px`,
    );
    latest.current = event.clientX;
    frame.current ??= requestAnimationFrame(() => {
      frame.current = null;
      callbacks.current.onDrag(outwardWidth());
    });
  }, []);
  const onPointerUp = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    dragging.current = false;
    event.currentTarget.toggleAttribute("data-dragging", false);
    event.currentTarget.releasePointerCapture(event.pointerId);
    cancelFrame();
    latest.current = event.clientX;
    // A press-only gesture must not overwrite a wider preference with its
    // window-clamped display value.
    if (latest.current !== origin.current) callbacks.current.onCommit(outwardWidth());
    callbacks.current.onEnd();
  }, []);
  const onPointerCancel = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    dragging.current = false;
    event.currentTarget.toggleAttribute("data-dragging", false);
    // Cancellation abandons persistence and restores the saved width through onEnd.
    cancelFrame();
    callbacks.current.onEnd();
  }, []);
  // The strip sits over the transcript's margin, outside the scroller, so a
  // wheel over it would otherwise do nothing at all.
  const onWheel = useCallback((event: ReactWheelEvent<HTMLDivElement>) => {
    const layout = event.currentTarget.parentElement;
    if (layout === null) return;
    const scrollport = layout.querySelector<HTMLElement>("[data-webui-session-scroll]");
    if (scrollport === null) return;
    if (event.ctrlKey || event.deltaY === 0) return;
    scrollport.scrollBy({ top: wheelDeltaY(event, scrollport) });
  }, []);
  // A double-click is two press-only gestures, and a press that never moved
  // commits nothing — so the reset runs after the second pointerup, and wins
  // even when a slightly restless hand made that second press a real drag.
  const onDoubleClick = useCallback(() => {
    callbacks.current.onReset();
  }, []);

  return (
    <div
      ref={props.handleRef}
      className="webui-conversation-width-handle"
      data-side={props.side}
      data-width-handle={props.side}
      title="拖动调整宽度，双击恢复默认"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onLostPointerCapture={onPointerCancel}
      onDoubleClick={onDoubleClick}
      onWheel={onWheel}
    />
  );
}

/**
 * Publish the session layout's width axis and render its drag handles.
 *
 * The handles are children of `.webui-session-layout` — the element the axis
 * is declared on — which is found from the first handle's own parent, so the
 * component needs no ref plumbing from the surface that mounts it.
 */
export function WebuiConversationWidthControls(): ReactElement {
  const handleRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLElement | null>(null);

  const publishWidths = useCallback((layout: HTMLElement): void => {
    const column = layout.offsetWidth;
    layout.style.setProperty("--webui-conversation-column-width", `${column}px`);
    const preference = readWidthPreference();
    if (preference === null) layout.style.removeProperty("--webui-chat-user-width");
    else {
      layout.style.setProperty(
        "--webui-chat-user-width",
        `${resolveContentWidth(column, preference)}px`,
      );
    }
  }, []);

  useLayoutEffect(() => {
    const container = handleRef.current?.parentElement ?? null;
    containerRef.current = container;
    if (container === null) return;
    const observer = new ResizeObserver(() => {
      publishWidths(container);
    });
    observer.observe(container);
    publishWidths(container);
    return () => {
      observer.disconnect();
      containerRef.current = null;
      container.style.removeProperty("--webui-conversation-column-width");
      container.style.removeProperty("--webui-chat-user-width");
    };
  }, [publishWidths]);

  const onStart = useCallback((): number => {
    const container = containerRef.current;
    if (container === null) return CONTENT_DEFAULT_MIN;
    return resolveContentWidth(container.offsetWidth, readWidthPreference());
  }, []);

  const onDrag = useCallback((width: number): void => {
    const container = containerRef.current;
    if (container === null) return;
    container.style.setProperty(
      "--webui-chat-user-width",
      `${resolveContentWidth(container.offsetWidth, width)}px`,
    );
  }, []);

  const onCommit = useCallback((width: number): void => {
    const container = containerRef.current;
    if (container === null) return;
    try {
      window.localStorage.setItem(
        WIDTH_PREF_KEY,
        `${resolveContentWidth(container.offsetWidth, width)}`,
      );
    } catch {
      // Unwritable storage: the drag still holds for as long as this page lives.
    }
  }, []);

  const onEnd = useCallback((): void => {
    const container = containerRef.current;
    if (container !== null) publishWidths(container);
  }, [publishWidths]);

  /** Forget the dragged width: drop the stored preference and the inline width. */
  const onReset = useCallback((): void => {
    try {
      window.localStorage.removeItem(WIDTH_PREF_KEY);
    } catch {
      // Unwritable storage: the inline width is dropped below either way.
    }
    const container = containerRef.current;
    if (container !== null) publishWidths(container);
  }, [publishWidths]);

  return (
    <>
      <WidthHandle
        handleRef={handleRef}
        side="left"
        onStart={onStart}
        onDrag={onDrag}
        onCommit={onCommit}
        onEnd={onEnd}
        onReset={onReset}
      />
      <WidthHandle
        side="right"
        onStart={onStart}
        onDrag={onDrag}
        onCommit={onCommit}
        onEnd={onEnd}
        onReset={onReset}
      />
    </>
  );
}
