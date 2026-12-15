// Owns the workspace canvas feature: the canvas document state, the zoom and
// pan state, and the whole `webui-canvas-content` render. A different implementer
// works in this file; the container in `WorkspacePanels.tsx` only mounts it.
//
// The canvas is a real surface, not a readout: nodes are absolutely positioned
// on a pannable stage, and every document mutation (move, resize, add, remove,
// image annotation) is sent through `applyCanvas` and then adopted from the
// returned document. The server document is the only truth — local state is
// never treated as saved.
//
// Text nodes and connections (文本节点、连线) ride beside the document: the
// pinned runtime wire (0.8.5) has no mutation for either, so they are kept in
// browser-local storage per session (`canvas-local.ts`). Annotations go through
// the runtime's own annotation mutations.
//
// Port contract, determined from the runtime rather than guessed:
//   `packages/local-runtime-v2/src/service/canvas/contracts.ts` declares
//   `CanvasOperationV1 { schemaVersion: 1, operationId, mutations }` and
//   `CanvasMutationV1` = add_file | update_layout | remove_node | the three
//   annotation mutations. The webui boundary keeps `operation` as an opaque
//   `Record<string, unknown>` (`src/server/operation/workspace.ts` only checks
//   that it is a non-null, non-array object) and forwards it verbatim to that
//   service, so the payload below is the shape the runtime actually validates.
//   Its rules this file honours: `operationId` must be non-blank and unique per
//   session (a reused id is rejected as OPERATION_ID_REUSED), `mutations` must
//   be non-empty, `add_file` must carry exactly one of `relativePath` /
//   `assetId`, a layout must be finite with positive width/height and a
//   safe-integer zIndex, and an annotation only lands on a JPEG/PNG node with a
//   unique id/number, a non-empty comment and a 0..1 rect.

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { WebuiButton } from "../../../ui/button.js";
import { WebuiField, WebuiTextInput, useWebuiFormValidation } from "../../../ui/field.js";
import type { CanvasImageAnnotation, WebuiCanvasDocument } from "../../../../shared/contracts/canvas.js";

/** Backing box for the stage; nodes are placed inside it in canvas units. */
const CANVAS_WORLD_SIZE = 4000;
const CANVAS_PAN_KEY_SCALE = 4;

// Re-exported so the canvas keeps a single import site for everything a
// caller or a test needs, while the definitions themselves live in
// `shared/contracts/canvas.ts` — the wire contract they mirror.
export type { CanvasImageAnnotation, CanvasMutation, CanvasNodeLayout, CanvasNormalizedRect, CanvasOperation } from "../../../../shared/contracts/canvas.js";
import type { CanvasMutation, CanvasNodeLayout, CanvasNormalizedRect, CanvasOperation } from "../../../../shared/contracts/canvas.js";
import {
  useWebuiWorkspaceCanvas,
  useWebuiWorkspaceQueriesState,
} from "../../../bindings/use-query-state.js";
import {
  WEBUI_CANVAS_COPY,
  buildCanvasAddAnnotationMutation,
  buildCanvasAddFileMutation,
  buildCanvasOperation,
  buildCanvasRemoveAnnotationMutation,
  buildCanvasRemoveNodeMutation,
  buildCanvasUpdateLayoutMutation,
  canvasArrowDirection,
  canvasKeyStep,
  canvasLayoutsEqual,
  canvasNormalizedRectFromPoints,
  canvasPointerMoveLayout,
  canvasPointerResizeLayout,
  createCanvasAnnotationId,
  createCanvasNodeId,
  createCanvasOperationId,
  describeCanvasError,
  nextCanvasAnnotationNumber,
  nextCanvasNodeLayout,
  nudgeCanvasLayout,
  parseCanvasAnnotations,
  parseCanvasFileMeta,
  parseCanvasNodes,
  resizeCanvasLayoutBy,
  resolveCanvasPointerGesture,
  stepCanvasZoom,
  applyCanvasLayoutPreview,
  type CanvasAnnotationView,
  type CanvasFileMeta,
  type CanvasNodeView,
  type CanvasPointerGesture,
  type CanvasLayoutPreview,
} from "../projection/canvas-projection.js";
import {
  EMPTY_WEBUI_CANVAS_LOCAL_STATE,
  WEBUI_CANVAS_TEXT_DEFAULT,
  addWebuiCanvasEdge,
  addWebuiCanvasTextNode,
  patchWebuiCanvasTextNode,
  readWebuiCanvasLocalState,
  removeWebuiCanvasEdge,
  removeWebuiCanvasTextNode,
  webuiCanvasEdgeEndpoints,
  writeWebuiCanvasLocalState,
  type CanvasLocalState,
  type CanvasTextNode,
} from "../projection/canvas-local.js";
import { FeedbackLiveRegion } from "../../../ui/feedback.js";
import { useWebuiToastError } from "../../../ui/toast.js";
import { useWebuiBrowserCapabilities } from "../../../bindings/browser-capabilities.js";

export interface CanvasPan {
  readonly x: number;
  readonly y: number;
}

export const CANVAS_GESTURE_ATTRIBUTE = "data-canvas-gesture";
export const CANVAS_NODE_ID_ATTRIBUTE = "data-canvas-node-id";

type CanvasTool = "select" | "connect" | "annotate";

/** Reads the gesture marker an element (or an ancestor) carries. */
function readCanvasGestureContext(target: EventTarget | null): {
  readonly kind: CanvasPointerGesture;
  readonly nodeId?: string;
} {
  const element = target instanceof Element ? target : null;
  // The nearest marked element decides: a control inside a node is its own
  // gesture ("none"), not the node's move.
  const marker = element?.closest(`[${CANVAS_GESTURE_ATTRIBUTE}]`) ?? null;
  const kind = resolveCanvasPointerGesture(marker?.getAttribute(CANVAS_GESTURE_ATTRIBUTE) ?? null);
  const nodeId = marker?.getAttribute(CANVAS_NODE_ID_ATTRIBUTE)
    ?? marker?.closest(`[${CANVAS_NODE_ID_ATTRIBUTE}]`)?.getAttribute(CANVAS_NODE_ID_ATTRIBUTE)
    ?? undefined;
  // A move/resize marker without a node identity is a wiring bug, not a pan.
  if ((kind === "move" || kind === "resize") && !nodeId) return { kind: "none" };
  return kind === "move" || kind === "resize"
    ? { kind, ...(nodeId ? { nodeId } : {}) }
    : { kind };
}

function readCanvasNodeIdFromTarget(target: EventTarget | null): string | undefined {
  const element = target instanceof Element ? target : null;
  const marker = element?.closest(`[${CANVAS_NODE_ID_ATTRIBUTE}]`) ?? null;
  return marker?.getAttribute(CANVAS_NODE_ID_ATTRIBUTE) ?? undefined;
}

interface CanvasGestureState {
  readonly kind: CanvasPointerGesture;
  readonly pointerId: number;
  readonly startClientX: number;
  readonly startClientY: number;
  readonly startZoom: number;
  readonly startPan: CanvasPan;
  readonly startLayout?: CanvasNodeLayout;
  readonly nodeId?: string;
}

interface CanvasAnnotationGesture {
  readonly pointerId: number;
  readonly nodeId: string;
  readonly start: { readonly x: number; readonly y: number };
}

interface CanvasAnnotationDraft {
  readonly nodeId: string;
  readonly start: { readonly x: number; readonly y: number };
  readonly current: { readonly x: number; readonly y: number };
}

interface CanvasAnnotationPrompt {
  readonly nodeId: string;
  readonly rect: CanvasNormalizedRect;
  readonly comment: string;
}

export function WorkspaceCanvas({ sessionId, workspaceDir, workspaceFileUrl }: {
  /** The session whose canvas document is shown; absent means no canvas. */
  readonly sessionId?: string;
  /** The workspace directory, so image file nodes can show their picture. */
  readonly workspaceDir?: string;
  /** Builds the authenticated URL that serves one workspace file. */
  readonly workspaceFileUrl?: (request: { readonly workspaceDir: string; readonly path: string }) => string;
}): ReactElement {
  // The document, its freshness and the operation outcomes belong to the canvas
  // owner; what stays here is geometry and gesture (pan, zoom, preview).
  const queries = useWebuiWorkspaceCanvas();
  const { storage: browserStorage } = useWebuiBrowserCapabilities();
  const canvasState = useWebuiWorkspaceQueriesState().canvas;
  const canvas = canvasState.document;
  const [localError, setLocalError] = useState<string>();
  const { errors: fieldErrors, validateRequired, clearFieldError } = useWebuiFormValidation();
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<CanvasPan>({ x: 0, y: 0 });
  const [preview, setPreview] = useState<CanvasLayoutPreview>();
  // The client-local layers (text nodes and connections) and the tools.
  const [localState, setLocalState] = useState<CanvasLocalState>(EMPTY_WEBUI_CANVAS_LOCAL_STATE);
  const [tool, setTool] = useState<CanvasTool>("select");
  const [connectFrom, setConnectFrom] = useState<string>();
  const [selectedTextId, setSelectedTextId] = useState<string>();
  const [draftText, setDraftText] = useState("");
  const [annotationDraft, setAnnotationDraft] = useState<CanvasAnnotationDraft>();
  const [annotationPrompt, setAnnotationPrompt] = useState<CanvasAnnotationPrompt>();
  // The operation's own outcome is the owner's; this is view-side validation.
  const error = localError ?? canvasState.error;
  const busy = canvasState.busy;
  // The canvas operation failed: the failure is said once, as a toast, and is
  // not drawn in the layout.
  useWebuiToastError(error);
  const [notice, setNotice] = useState<string>();
  const [draftPath, setDraftPath] = useState("");
  const gestureRef = useRef<CanvasGestureState>();
  const annotationGestureRef = useRef<CanvasAnnotationGesture>();
  const viewportRef = useRef<HTMLDivElement>(null);
  // View-side effects have a different lifetime from accepted host writes.
  // Navigation, unmount or a newer operation retires the old callback.
  const applySeqRef = useRef(0);

  useEffect(() => {
    if (sessionId) queries?.readCanvas(sessionId);
    return () => { applySeqRef.current += 1; };
  }, [queries, sessionId]);

  // A different session is a different world: start it at the origin and load
  // the browser-local text/edge layers kept for it.
  useEffect(() => {
    setPan({ x: 0, y: 0 });
    setZoom(1);
    setPreview(undefined);
    setLocalState(readWebuiCanvasLocalState(sessionId, browserStorage));
    setTool("select");
    setConnectFrom(undefined);
    setSelectedTextId(undefined);
    setDraftText("");
    setAnnotationDraft(undefined);
    setAnnotationPrompt(undefined);
  }, [browserStorage, sessionId]);

  const confirmedNodes = parseCanvasNodes(canvas);
  const fileMeta = parseCanvasFileMeta(canvas);
  const annotationsByNode = parseCanvasAnnotations(canvas);
  const nodes = applyCanvasLayoutPreview(confirmedNodes, preview);
  const textNodes = localState.textNodes.map((node) =>
    preview?.nodeId === node.id ? { ...node, layout: preview.layout } : node,
  );
  const allViews: readonly CanvasNodeView[] = [
    ...nodes,
    ...textNodes.map((node) => ({ id: node.id, label: node.text || WEBUI_CANVAS_COPY.canvasTextDefault, layout: node.layout })),
  ];
  const layoutsById = new Map<string, CanvasNodeLayout>(allViews.map((node) => [node.id, node.layout]));
  const hasNodes = nodes.length > 0 || textNodes.length > 0;
  const readOnly = !queries?.canApplyCanvas || !sessionId;
  const selectedTextNode = textNodes.find((node) => node.id === selectedTextId);

  const commitLocal = (next: CanvasLocalState): void => {
    writeWebuiCanvasLocalState(sessionId, next, browserStorage);
    setLocalState(next);
  };

  const applyMutations = (
    mutations: readonly CanvasMutation[],
    onSuccess?: () => void,
  ): void => {
    const targetSessionId = sessionId;
    if (!queries?.canApplyCanvas || !targetSessionId) {
      setLocalError(WEBUI_CANVAS_COPY.canvasReadOnly);
      return;
    }
    let operation: CanvasOperation;
    try {
      operation = buildCanvasOperation(createCanvasOperationId(), mutations);
    } catch (cause: unknown) {
      setLocalError(describeCanvasError(cause));
      return;
    }
    setLocalError(undefined);
    setNotice(undefined);
    const viewOperation = ++applySeqRef.current;
    void queries.applyCanvas(targetSessionId, operation).then((landed: boolean) => {
      // `landed` answers host settlement. It grants no right to edit another
      // session's draft or clear a newer operation's optimistic preview.
      if (viewOperation !== applySeqRef.current) return;
      if (!landed) { setPreview(undefined); return; }
      setPreview(undefined);
      onSuccess?.();
    });
  };

  const releaseCapture = (pointerId: number): void => {
    try { viewportRef.current?.releasePointerCapture(pointerId); } catch { /* already released */ }
  };

  /** A client point in canvas units (the stage's own coordinate space). */
  const canvasPointFromClient = (clientX: number, clientY: number): { readonly x: number; readonly y: number } => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - pan.x) / zoom,
      y: (clientY - rect.top - pan.y) / zoom,
    };
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLElement>): void => {
    // Annotation mode owns the pointer over an annotatable image node: the drag
    // draws the region instead of moving the node.
    if (tool === "annotate") {
      const nodeId = readCanvasNodeIdFromTarget(event.target);
      const layout = nodeId ? layoutsById.get(nodeId) : undefined;
      const meta = nodeId ? fileMeta[nodeId] : undefined;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (!nodeId || !layout || !meta?.annotatable) {
        setNotice(WEBUI_CANVAS_COPY.canvasAnnotateUnsupported);
        return;
      }
      if (readOnly) { setLocalError(WEBUI_CANVAS_COPY.canvasReadOnly); return; }
      if (busy) { setNotice(WEBUI_CANVAS_COPY.canvasBusy); return; }
      event.preventDefault();
      const start = canvasPointFromClient(event.clientX, event.clientY);
      annotationGestureRef.current = { pointerId: event.pointerId, nodeId, start };
      setAnnotationDraft({ nodeId, start, current: start });
      try { viewportRef.current?.setPointerCapture(event.pointerId); } catch { /* best effort */ }
      return;
    }

    // Connect mode: a click on a node picks the start or completes the edge.
    if (tool === "connect") {
      const nodeId = readCanvasNodeIdFromTarget(event.target);
      if (!nodeId) {
        setConnectFrom(undefined);
        setNotice(undefined);
        return;
      }
      event.preventDefault();
      if (!connectFrom) {
        setConnectFrom(nodeId);
        setNotice(WEBUI_CANVAS_COPY.canvasConnectFrom);
        return;
      }
      if (connectFrom === nodeId) {
        setConnectFrom(undefined);
        setNotice(undefined);
        return;
      }
      commitLocal(addWebuiCanvasEdge(localState, connectFrom, nodeId));
      setConnectFrom(undefined);
      setNotice(undefined);
      return;
    }

    const context = readCanvasGestureContext(event.target);
    if (context.kind === "none") return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const localText = context.nodeId
      ? localState.textNodes.some((node) => node.id === context.nodeId)
      : false;
    if (!localText && busy) { setNotice(WEBUI_CANVAS_COPY.canvasBusy); return; }
    if (context.kind === "pan") {
      setSelectedTextId(undefined);
    } else if (context.nodeId && localState.textNodes.some((node) => node.id === context.nodeId)) {
      setSelectedTextId(context.nodeId);
    }
    const startLayout = context.nodeId
      ? layoutsById.get(context.nodeId)
      : undefined;
    if ((context.kind === "move" || context.kind === "resize") && !startLayout) return;
    gestureRef.current = {
      kind: context.kind,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startZoom: zoom,
      startPan: pan,
      ...(startLayout ? { startLayout } : {}),
      ...(context.nodeId ? { nodeId: context.nodeId } : {}),
    };
    // Capture on the viewport for every gesture: the decision is already in the
    // ref, so a pointer that leaves the surface still reports its moves.
    try { viewportRef.current?.setPointerCapture(event.pointerId); } catch { /* best effort */ }
    event.preventDefault();
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLElement>): void => {
    const annotationGesture = annotationGestureRef.current;
    if (annotationGesture && annotationGesture.pointerId === event.pointerId) {
      const current = canvasPointFromClient(event.clientX, event.clientY);
      setAnnotationDraft({ nodeId: annotationGesture.nodeId, start: annotationGesture.start, current });
      return;
    }
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const deltaClientX = event.clientX - gesture.startClientX;
    const deltaClientY = event.clientY - gesture.startClientY;
    if (gesture.kind === "pan") {
      setPan({ x: gesture.startPan.x + deltaClientX, y: gesture.startPan.y + deltaClientY });
      return;
    }
    if (!gesture.startLayout || !gesture.nodeId) return;
    setPreview({
      nodeId: gesture.nodeId,
      layout: gesture.kind === "resize"
        ? canvasPointerResizeLayout(gesture.startLayout, deltaClientX, deltaClientY, gesture.startZoom)
        : canvasPointerMoveLayout(gesture.startLayout, deltaClientX, deltaClientY, gesture.startZoom),
    });
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLElement>): void => {
    const annotationGesture = annotationGestureRef.current;
    if (annotationGesture && annotationGesture.pointerId === event.pointerId) {
      annotationGestureRef.current = undefined;
      releaseCapture(event.pointerId);
      setAnnotationDraft(undefined);
      const layout = layoutsById.get(annotationGesture.nodeId);
      if (!layout) return;
      const end = canvasPointFromClient(event.clientX, event.clientY);
      const rect = canvasNormalizedRectFromPoints(layout, annotationGesture.start, end);
      if (!rect) return;
      setAnnotationPrompt({ nodeId: annotationGesture.nodeId, rect, comment: "" });
      setNotice(undefined);
      return;
    }

    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    // Clear before releasing, so the implicit lostpointercapture is a no-op.
    gestureRef.current = undefined;
    releaseCapture(event.pointerId);
    if (!gesture.startLayout || !gesture.nodeId) return;
    const deltaClientX = event.clientX - gesture.startClientX;
    const deltaClientY = event.clientY - gesture.startClientY;
    const layout = gesture.kind === "resize"
      ? canvasPointerResizeLayout(gesture.startLayout, deltaClientX, deltaClientY, gesture.startZoom)
      : canvasPointerMoveLayout(gesture.startLayout, deltaClientX, deltaClientY, gesture.startZoom);
    if (canvasLayoutsEqual(layout, gesture.startLayout)) { setPreview(undefined); return; }
    // Text nodes are browser-local: their layout is saved beside the document,
    // never sent to the runtime's canvas authority.
    if (localState.textNodes.some((node) => node.id === gesture.nodeId)) {
      commitLocal(patchWebuiCanvasTextNode(localState, gesture.nodeId, { layout }));
      setPreview(undefined);
      return;
    }
    applyMutations([buildCanvasUpdateLayoutMutation(gesture.nodeId, layout)]);
  };

  const handlePointerCancel = (): void => {
    if (annotationGestureRef.current) {
      annotationGestureRef.current = undefined;
      setAnnotationDraft(undefined);
    }
    if (!gestureRef.current) return;
    gestureRef.current = undefined;
    setPreview(undefined);
  };

  const handlePanKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const direction = canvasArrowDirection(event.key);
    if (!direction) return;
    event.preventDefault();
    const step = canvasKeyStep(event.shiftKey) * CANVAS_PAN_KEY_SCALE;
    setPan((current) => ({
      x: current.x + direction.dx * step,
      y: current.y + direction.dy * step,
    }));
  };

  const handleNodeKeyDown = (
    event: ReactKeyboardEvent<HTMLDivElement>,
    node: CanvasNodeView,
  ): void => {
    const direction = canvasArrowDirection(event.key);
    if (!direction) return;
    if (readOnly) { setLocalError(WEBUI_CANVAS_COPY.canvasReadOnly); return; }
    event.preventDefault();
    event.stopPropagation();
    const step = canvasKeyStep(event.shiftKey);
    // Drag and resize both have a real keyboard equivalent, so the pointer
    // interaction is never the only way to reach a layout.
    const layout = event.altKey
      ? resizeCanvasLayoutBy(node.layout, direction, step)
      : nudgeCanvasLayout(node.layout, direction, step);
    applyMutations([buildCanvasUpdateLayoutMutation(node.id, layout)]);
  };

  const handleTextNodeKeyDown = (
    event: ReactKeyboardEvent<HTMLDivElement>,
    node: CanvasTextNode,
  ): void => {
    const direction = canvasArrowDirection(event.key);
    if (!direction) return;
    event.preventDefault();
    event.stopPropagation();
    const step = canvasKeyStep(event.shiftKey);
    const layout = event.altKey
      ? resizeCanvasLayoutBy(node.layout, direction, step)
      : nudgeCanvasLayout(node.layout, direction, step);
    commitLocal(patchWebuiCanvasTextNode(localState, node.id, { layout }));
  };

  const handleAddSubmit = (event: FormEvent): void => {
    event.preventDefault();
    const relativePath = draftPath.trim();
    if (!validateRequired([{ name: "path", label: "文件路径", value: relativePath }])) return;
    if (readOnly) { setLocalError(WEBUI_CANVAS_COPY.canvasReadOnly); return; }
    applyMutations(
      [buildCanvasAddFileMutation(createCanvasNodeId(), nextCanvasNodeLayout(allViews), { relativePath })],
      () => setDraftPath((current) => current === draftPath ? "" : current),
    );
  };

  const handleAddTextSubmit = (event: FormEvent): void => {
    event.preventDefault();
    if (!sessionId) return;
    const text = draftText.trim() || WEBUI_CANVAS_COPY.canvasTextDefault;
    const layout = nextCanvasNodeLayout(allViews);
    const { state: next } = addWebuiCanvasTextNode(localState, {
      id: createCanvasNodeId().replace(/^canvas-node_/u, "canvas-text_"),
      text,
      layout,
    });
    commitLocal(next);
    setDraftText("");
    setTool("select");
  };

  const handleAnnotationSave = (event: FormEvent): void => {
    event.preventDefault();
    const prompt = annotationPrompt;
    if (!prompt || !sessionId) return;
    const comment = prompt.comment.trim();
    if (!comment) return;
    const existing = annotationsByNode[prompt.nodeId] ?? [];
    const annotation: CanvasImageAnnotation = {
      id: createCanvasAnnotationId(),
      number: nextCanvasAnnotationNumber(existing),
      normalizedRect: prompt.rect,
      comment,
      action: "comment",
      createdAtMs: Date.now(),
    };
    applyMutations([buildCanvasAddAnnotationMutation(prompt.nodeId, annotation)], () => {
      setAnnotationPrompt((current) => current === prompt ? undefined : current);
    });
  };

  const handleWheel = (event: ReactWheelEvent<HTMLDivElement>): void => {
    event.preventDefault();
    setZoom((value) => stepCanvasZoom(value, event.deltaY));
  };

  const nodeImageUrl = (nodeId: string): string | undefined => {
    const meta: CanvasFileMeta | undefined = fileMeta[nodeId];
    if (!meta?.relativePath || !workspaceDir || !workspaceFileUrl) return undefined;
    const name = meta.fileName ?? meta.relativePath;
    if (!/\.(png|jpe?g|gif|webp|bmp|svg)$/iu.test(name)) return undefined;
    try {
      return workspaceFileUrl({ workspaceDir, path: meta.relativePath });
    } catch {
      return undefined;
    }
  };

  const resolvedEdges = localState.edges.flatMap((edge) => {
    const fromLayout = layoutsById.get(edge.from);
    const toLayout = layoutsById.get(edge.to);
    if (!fromLayout || !toLayout) return [];
    return [{ edge, ...webuiCanvasEdgeEndpoints(fromLayout, toLayout) }];
  });

  const annotationEntries = Object.entries(annotationsByNode).flatMap(([nodeId, annotations]) =>
    annotations.map((annotation: CanvasAnnotationView) => ({
      nodeId,
      annotation,
      label: allViews.find((node) => node.id === nodeId)?.label ?? nodeId,
    })),
  );

  const draftRect = annotationDraft
    ? (() => {
        const layout = layoutsById.get(annotationDraft.nodeId);
        if (!layout) return undefined;
        const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
        const x1 = clamp01((Math.min(annotationDraft.start.x, annotationDraft.current.x) - layout.x) / layout.width);
        const x2 = clamp01((Math.max(annotationDraft.start.x, annotationDraft.current.x) - layout.x) / layout.width);
        const y1 = clamp01((Math.min(annotationDraft.start.y, annotationDraft.current.y) - layout.y) / layout.height);
        const y2 = clamp01((Math.max(annotationDraft.start.y, annotationDraft.current.y) - layout.y) / layout.height);
        return {
          x: layout.x + x1 * layout.width,
          y: layout.y + y1 * layout.height,
          width: (x2 - x1) * layout.width,
          height: (y2 - y1) * layout.height,
        };
      })()
    : undefined;

  return <div className="webui-canvas-content" onWheel={handleWheel}>
    {!hasNodes ? <><strong>{WEBUI_CANVAS_COPY.canvasEmptyTitle}</strong><p>{WEBUI_CANVAS_COPY.canvasEmptyDescription}</p></> : <div
      ref={viewportRef}
      role="group"
      aria-label={WEBUI_CANVAS_COPY.canvasStageLabel}
      tabIndex={0}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onLostPointerCapture={handlePointerCancel}
      onKeyDown={handlePanKeyDown}
      style={{
        position: "absolute",
        inset: 0,
        overflow: "hidden",
        textAlign: "left",
        touchAction: "none",
        cursor: tool === "select" ? "grab" : "crosshair",
      }}
    >
      <div
        className="webui-canvas-stage"
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          display: "block",
          width: CANVAS_WORLD_SIZE,
          height: CANVAS_WORLD_SIZE,
          transformOrigin: "0 0",
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
        }}
      >
        <svg
          className="webui-canvas-edges"
          data-testid="canvas-edges"
          width={CANVAS_WORLD_SIZE}
          height={CANVAS_WORLD_SIZE}
          aria-hidden="true"
        >
          {resolvedEdges.map(({ edge, x1, y1, x2, y2 }) => <line
            key={edge.id}
            className={`webui-canvas-edge${tool === "connect" ? " is-removable" : ""}`}
            data-testid="canvas-edge"
            data-edge-id={edge.id}
            data-canvas-gesture="control"
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            onClick={(event) => {
              if (tool !== "connect") return;
              event.stopPropagation();
              commitLocal(removeWebuiCanvasEdge(localState, edge.id));
            }}
          />)}
        </svg>
        {nodes.map((node) => {
          const meta = fileMeta[node.id];
          const imageSrc = nodeImageUrl(node.id);
          const nodeAnnotations = annotationsByNode[node.id] ?? [];
          return <div
            key={node.id}
            className="webui-canvas-node"
            data-testid="canvas-file-node"
            role="group"
            tabIndex={0}
            aria-label={`${node.label}。${WEBUI_CANVAS_COPY.canvasNodeHint}`}
            aria-keyshortcuts="ArrowUp ArrowRight ArrowDown ArrowLeft"
            // Literal attributes, matching CANVAS_GESTURE_ATTRIBUTE /
            // CANVAS_NODE_ID_ATTRIBUTE, which readCanvasGestureContext queries.
            data-canvas-gesture="move"
            data-canvas-node-id={node.id}
            onKeyDown={(event) => handleNodeKeyDown(event, node)}
            style={{
              position: "absolute",
              left: node.layout.x,
              top: node.layout.y,
              width: node.layout.width,
              height: node.layout.height,
              zIndex: node.layout.zIndex,
              boxSizing: "border-box",
              overflow: "hidden",
              touchAction: "none",
              cursor: "grab",
              userSelect: "none",
            }}
          >
            {imageSrc ? <img className="webui-canvas-node-image" src={imageSrc} alt="" draggable={false} /> : null}
            <span
              className={`webui-canvas-node-label${imageSrc ? " is-overlay" : ""}`}
              style={imageSrc ? undefined : { display: "block", padding: "var(--spacing_8)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
            >{node.label}</span>
            <WebuiButton
              variant="outline-secondary"
              size="inline-tiny"
              data-canvas-gesture="control"
              disabled={readOnly || busy}
              onClick={() => applyMutations([buildCanvasRemoveNodeMutation(node.id)])}
              className="absolute right-2 top-2"
              style={{ position: "absolute", top: 4, right: 4 }}
            >{WEBUI_CANVAS_COPY.canvasNodeRemove}</WebuiButton>
            {nodeAnnotations.map((annotation) => <span
              key={annotation.id}
              className="webui-canvas-annotation-marker"
              data-testid={`canvas-annotation-${annotation.number}`}
              data-canvas-gesture="control"
              title={annotation.comment}
              style={{
                position: "absolute",
                left: `${annotation.normalizedRect.x * 100}%`,
                top: `${annotation.normalizedRect.y * 100}%`,
                width: `${annotation.normalizedRect.width * 100}%`,
                height: `${annotation.normalizedRect.height * 100}%`,
              }}
            >
              <span className="webui-canvas-annotation-number">{annotation.number}</span>
            </span>)}
            {meta?.annotatable ? <span className="webui-canvas-node-badge">{WEBUI_CANVAS_COPY.canvasAnnotateTool}</span> : null}
            <div
              aria-hidden="true"
              data-canvas-gesture="resize"
              style={{ position: "absolute", right: 0, bottom: 0, width: 16, height: 16, cursor: "nwse-resize", touchAction: "none", background: "var(--border_default)" }}
            />
          </div>;
        })}
        {textNodes.map((node) => <div
          key={node.id}
          className={`webui-canvas-node webui-canvas-text-node${node.id === selectedTextId ? " is-selected" : ""}`}
          data-testid="canvas-text-node"
          data-canvas-node-id={node.id}
          data-canvas-gesture="move"
          role="group"
          tabIndex={0}
          aria-label={`${node.text || WEBUI_CANVAS_COPY.canvasTextDefault}。${WEBUI_CANVAS_COPY.canvasNodeHint}`}
          onKeyDown={(event) => handleTextNodeKeyDown(event, node)}
          style={{
            position: "absolute",
            left: node.layout.x,
            top: node.layout.y,
            width: node.layout.width,
            height: node.layout.height,
            zIndex: node.layout.zIndex,
            boxSizing: "border-box",
            overflow: "hidden",
            touchAction: "none",
            cursor: "grab",
            userSelect: "none",
          }}
        >
          <span className="webui-canvas-text-node-content">{node.text}</span>
          <div
            aria-hidden="true"
            data-canvas-gesture="resize"
            style={{ position: "absolute", right: 0, bottom: 0, width: 16, height: 16, cursor: "nwse-resize", touchAction: "none", background: "var(--border_default)" }}
          />
        </div>)}
        {draftRect ? <div
          className="webui-canvas-annotation-draft"
          data-testid="canvas-annotation-draft"
          aria-hidden="true"
          style={{
            position: "absolute",
            left: draftRect.x,
            top: draftRect.y,
            width: draftRect.width,
            height: draftRect.height,
            pointerEvents: "none",
          }}
        /> : null}
      </div>
    </div>}
    <div className="webui-canvas-controls">
      <form className="webui-canvas-add-file" onSubmit={handleAddSubmit}>
        <WebuiField
          label={WEBUI_CANVAS_COPY.canvasAddLabel}
          required
          error={fieldErrors.path}
          className="w-[180px]"
          control={(fieldProps) => (
            <WebuiTextInput
              {...fieldProps}
              controlSize="dense"
              appearance="boxed"
              textSize="small"
              placeholder={WEBUI_CANVAS_COPY.canvasAddPlaceholder}
              value={draftPath}
              disabled={readOnly}
              onChange={(event) => { setDraftPath(event.target.value); clearFieldError("path"); }}
            />
          )}
        />
        <WebuiButton
          variant="outline"
          size="inline-dense"
          type="submit"
          disabled={readOnly || busy}
        >{WEBUI_CANVAS_COPY.canvasAddSubmit}</WebuiButton>
      </form>
      <div className="webui-canvas-toolbar" role="toolbar" aria-label="画布工具">
        <WebuiButton
          variant="quiet-secondary"
          size="inline-dense"
          className="webui-canvas-tool"
          aria-pressed={tool === "select"}
          data-testid="canvas-tool-select"
          onClick={() => { setTool("select"); setConnectFrom(undefined); setNotice(undefined); }}
        >{WEBUI_CANVAS_COPY.canvasSelectTool}</WebuiButton>
        <WebuiButton
          variant="quiet-secondary"
          size="inline-dense"
          className="webui-canvas-tool"
          aria-pressed={tool === "connect"}
          data-testid="canvas-tool-connect"
          onClick={() => { setTool("connect"); setConnectFrom(undefined); setNotice(undefined); }}
        >{WEBUI_CANVAS_COPY.canvasConnectTool}</WebuiButton>
        <WebuiButton
          variant="quiet-secondary"
          size="inline-dense"
          className="webui-canvas-tool"
          aria-pressed={tool === "annotate"}
          data-testid="canvas-tool-annotate"
          disabled={readOnly}
          title={readOnly ? WEBUI_CANVAS_COPY.canvasReadOnly : WEBUI_CANVAS_COPY.canvasAnnotationUnsupportedHint}
          onClick={() => { setTool("annotate"); setConnectFrom(undefined); setNotice(undefined); setAnnotationPrompt(undefined); }}
        >{WEBUI_CANVAS_COPY.canvasAnnotateTool}</WebuiButton>
      </div>
      <form className="webui-canvas-text-form" onSubmit={handleAddTextSubmit}>
        <WebuiTextInput
          controlSize="dense"
          appearance="boxed"
          textSize="small"
          aria-label={WEBUI_CANVAS_COPY.canvasTextAddLabel}
          placeholder={WEBUI_CANVAS_COPY.canvasTextAddPlaceholder}
          data-testid="canvas-text-input"
          value={draftText}
          disabled={!sessionId}
          onChange={(event) => setDraftText(event.target.value)}
        />
        <WebuiButton
          variant="outline"
          size="inline-dense"
          type="submit"
          data-testid="canvas-add-text"
          disabled={!sessionId}
        >{WEBUI_CANVAS_COPY.canvasTextAddSubmit}</WebuiButton>
      </form>
      {tool === "connect" ? <p className="webui-canvas-hint" data-testid="canvas-hint">
        {connectFrom ? WEBUI_CANVAS_COPY.canvasConnectFrom : WEBUI_CANVAS_COPY.canvasConnectHint}
      </p> : null}
      {tool === "annotate" ? <p className="webui-canvas-hint" data-testid="canvas-hint">
        {WEBUI_CANVAS_COPY.canvasAnnotateHint}
      </p> : null}
      {notice ? <FeedbackLiveRegion className="webui-canvas-hint" testId="canvas-notice">{notice}</FeedbackLiveRegion> : null}
    </div>
    <div className="webui-canvas-editor-stack">
      {selectedTextNode ? <div className="webui-canvas-panel" data-testid="canvas-text-editor">
        <strong className="webui-canvas-panel-title">{WEBUI_CANVAS_COPY.canvasTextEditLabel}</strong>
        <textarea
          className="webui-canvas-text-editor-input"
          aria-label={WEBUI_CANVAS_COPY.canvasTextEditLabel}
          data-testid="canvas-text-editor-input"
          rows={3}
          value={selectedTextNode.text}
          onChange={(event) => commitLocal(patchWebuiCanvasTextNode(localState, selectedTextNode.id, { text: event.target.value }))}
        />
        <div className="webui-canvas-panel-actions">
          <WebuiButton
            variant="outline-secondary"
            size="inline-dense"
            data-testid="canvas-text-remove"
            onClick={() => {
              commitLocal(removeWebuiCanvasTextNode(localState, selectedTextNode.id));
              setSelectedTextId(undefined);
            }}
          >{WEBUI_CANVAS_COPY.canvasTextRemove}</WebuiButton>
        </div>
      </div> : null}
      {annotationPrompt ? <form className="webui-canvas-panel" data-testid="canvas-annotation-form" onSubmit={handleAnnotationSave}>
        <strong className="webui-canvas-panel-title">{WEBUI_CANVAS_COPY.canvasAnnotationFormTitle}</strong>
        <WebuiTextInput
          controlSize="dense"
          appearance="boxed"
          textSize="small"
          aria-label={WEBUI_CANVAS_COPY.canvasAnnotationCommentPlaceholder}
          placeholder={WEBUI_CANVAS_COPY.canvasAnnotationCommentPlaceholder}
          data-testid="canvas-annotation-comment"
          value={annotationPrompt.comment}
          autoFocus
          onChange={(event) => {
            const comment = event.target.value;
            setAnnotationPrompt((current) => current ? { ...current, comment } : current);
          }}
        />
        <div className="webui-canvas-panel-actions">
          <WebuiButton
            variant="outline"
            size="inline-dense"
            type="submit"
            data-testid="canvas-annotation-save"
            disabled={!annotationPrompt.comment.trim() || readOnly || busy}
          >{WEBUI_CANVAS_COPY.canvasAnnotationSave}</WebuiButton>
          <WebuiButton
            variant="quiet-secondary"
            size="inline-dense"
            type="button"
            data-testid="canvas-annotation-cancel"
            onClick={() => setAnnotationPrompt(undefined)}
          >{WEBUI_CANVAS_COPY.canvasAnnotationCancel}</WebuiButton>
        </div>
      </form> : null}
      {annotationEntries.length > 0 ? <div className="webui-canvas-panel" data-testid="canvas-annotation-list">
        <strong className="webui-canvas-panel-title">{WEBUI_CANVAS_COPY.canvasAnnotationListTitle}</strong>
        <ul className="webui-canvas-annotation-list">
          {annotationEntries.map(({ nodeId, annotation, label }) => <li key={`${nodeId}:${annotation.id}`} className="webui-canvas-annotation-list-item">
            <span className="webui-canvas-annotation-list-text" title={`${label} · ${annotation.comment}`}>
              #{annotation.number} {annotation.comment}
            </span>
            <WebuiButton
              variant="quiet-secondary"
              size="inline-dense"
              data-testid={`canvas-annotation-remove-${annotation.number}`}
              disabled={readOnly || busy}
              onClick={() => applyMutations([buildCanvasRemoveAnnotationMutation(nodeId, annotation.id)])}
            >{WEBUI_CANVAS_COPY.canvasAnnotationRemove}</WebuiButton>
          </li>)}
        </ul>
      </div> : null}
      <p className="webui-canvas-local-note">{WEBUI_CANVAS_COPY.canvasAnnotationUnsupportedHint}</p>
    </div>
    <span className="webui-canvas-zoom">{Math.round(zoom * 100)}%</span>
    {/* Status text is stacked in one column so the read-only note, the
        in-flight state, a notice and a failure can never overlap. */}
    <div style={{ position: "absolute", left: "var(--spacing_16)", bottom: "var(--spacing_8)", display: "flex", flexDirection: "column", gap: "var(--spacing_4)", alignItems: "flex-start", textAlign: "left" }}>
      {readOnly ? <p style={{ margin: 0, color: "var(--text_default_tertiary)", fontSize: "var(--size_12)" }}>{WEBUI_CANVAS_COPY.canvasReadOnly}</p> : null}
      {/* 保存中的状态与结果都要被听到；播报交给共享契约，内联样式留在承载文字的元素上。 */}
      {busy ? <FeedbackLiveRegion><p style={{ margin: 0, color: "var(--text_default_tertiary)", fontSize: "var(--size_12)" }}>{WEBUI_CANVAS_COPY.canvasSaving}</p></FeedbackLiveRegion> : null}
    </div>
  </div>;
}
