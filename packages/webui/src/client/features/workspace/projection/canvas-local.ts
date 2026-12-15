// Client-local canvas layers: text nodes and connections (文本节点、连线).
//
// The pinned runtime canvas wire (0.8.5) only knows file nodes, their layouts
// and image annotations. Text nodes and edges are therefore kept in this
// browser's `localStorage` per session — the canvas document stays the
// runtime's, and these layers ride beside it without being mistaken for saved
// canvas state. Annotations, by contrast, go through the runtime's own
// `add_annotation` mutation (see `canvas-projection.ts`).
//
// Every state change is a pure function on the local document so the shape can
// be unit-tested without a browser; only the two read/write helpers touch
// storage, and both swallow storage failures.

import type { CanvasNodeLayout } from "../../../../shared/contracts/canvas.js";
import { randomId } from "../../../../shared/random-id.js";
import { normalizeCanvasLayout } from "./canvas-projection.js";

/** The minimal storage shape the local layers need; injected, never ambient. */
export interface CanvasLocalStorageReader {
  getItem(key: string): string | null;
}

export interface CanvasLocalStorageWriter {
  setItem(key: string, value: string): void;
}

export interface CanvasTextNode {
  readonly id: string;
  readonly text: string;
  readonly layout: CanvasNodeLayout;
}

export interface CanvasEdge {
  readonly id: string;
  readonly from: string;
  readonly to: string;
}

export interface CanvasLocalState {
  readonly textNodes: readonly CanvasTextNode[];
  readonly edges: readonly CanvasEdge[];
}

export const EMPTY_WEBUI_CANVAS_LOCAL_STATE: CanvasLocalState = {
  textNodes: [],
  edges: [],
};

const STORAGE_PREFIX = "webui-canvas-local:v1:";

export const WEBUI_CANVAS_TEXT_DEFAULT = "文字";

export function webuiCanvasLocalStorageKey(sessionId: string): string {
  return `${STORAGE_PREFIX}${encodeURIComponent(sessionId)}`;
}

function randomCanvasLocalId(prefix: string): string {
  return `${prefix}_${randomId()}`;
}

export function createWebuiCanvasTextNodeId(): string {
  return randomCanvasLocalId("canvas-text");
}

export function createWebuiCanvasEdgeId(): string {
  return randomCanvasLocalId("canvas-edge");
}

function readRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function readLayout(value: unknown): CanvasNodeLayout | undefined {
  const record = readRecord(value);
  if (!record) return undefined;
  const { x, y, width, height, zIndex } = record;
  if (
    typeof x !== "number" || !Number.isFinite(x) ||
    typeof y !== "number" || !Number.isFinite(y) ||
    typeof width !== "number" || !Number.isFinite(width) ||
    typeof height !== "number" || !Number.isFinite(height)
  ) return undefined;
  return normalizeCanvasLayout({
    x,
    y,
    width,
    height,
    zIndex: typeof zIndex === "number" ? zIndex : 0,
  });
}

export function parseWebuiCanvasLocalState(raw: string | null | undefined): CanvasLocalState {
  if (!raw) return EMPTY_WEBUI_CANVAS_LOCAL_STATE;
  try {
    const value: unknown = JSON.parse(raw);
    const record = readRecord(value);
    if (!record) return EMPTY_WEBUI_CANVAS_LOCAL_STATE;
    const textNodes: CanvasTextNode[] = [];
    if (Array.isArray(record.textNodes)) {
      for (const item of record.textNodes) {
        const entry = readRecord(item);
        const id = typeof entry?.id === "string" ? entry.id : "";
        const text = typeof entry?.text === "string" ? entry.text : "";
        const layout = readLayout(entry?.layout);
        if (!id || !layout) continue;
        textNodes.push({ id, text, layout });
      }
    }
    const edges: CanvasEdge[] = [];
    if (Array.isArray(record.edges)) {
      for (const item of record.edges) {
        const entry = readRecord(item);
        const id = typeof entry?.id === "string" ? entry.id : "";
        const from = typeof entry?.from === "string" ? entry.from : "";
        const to = typeof entry?.to === "string" ? entry.to : "";
        if (!id || !from || !to || from === to) continue;
        edges.push({ id, from, to });
      }
    }
    return { textNodes, edges };
  } catch {
    return EMPTY_WEBUI_CANVAS_LOCAL_STATE;
  }
}

export function readWebuiCanvasLocalState(
  sessionId: string | undefined,
  storage: CanvasLocalStorageReader | undefined,
): CanvasLocalState {
  if (!sessionId) return EMPTY_WEBUI_CANVAS_LOCAL_STATE;
  try {
    return parseWebuiCanvasLocalState(storage?.getItem(webuiCanvasLocalStorageKey(sessionId)));
  } catch {
    return EMPTY_WEBUI_CANVAS_LOCAL_STATE;
  }
}

export function writeWebuiCanvasLocalState(
  sessionId: string | undefined,
  state: CanvasLocalState,
  storage: CanvasLocalStorageWriter | undefined,
): CanvasLocalState {
  if (!sessionId) return state;
  try {
    storage?.setItem(webuiCanvasLocalStorageKey(sessionId), JSON.stringify(state));
  } catch {
    // The layers still work for this page load; only the memory is lost.
  }
  return state;
}

export function addWebuiCanvasTextNode(
  state: CanvasLocalState,
  input: { readonly text: string; readonly layout: CanvasNodeLayout; readonly id?: string },
): { readonly state: CanvasLocalState; readonly node: CanvasTextNode } {
  const node: CanvasTextNode = {
    id: input.id ?? createWebuiCanvasTextNodeId(),
    text: input.text.trim() ? input.text : WEBUI_CANVAS_TEXT_DEFAULT,
    layout: normalizeCanvasLayout(input.layout),
  };
  return { state: { ...state, textNodes: [...state.textNodes, node] }, node };
}

export function patchWebuiCanvasTextNode(
  state: CanvasLocalState,
  id: string,
  patch: { readonly text?: string; readonly layout?: CanvasNodeLayout },
): CanvasLocalState {
  return {
    ...state,
    textNodes: state.textNodes.map((node) =>
      node.id === id
        ? {
            ...node,
            ...(patch.text !== undefined ? { text: patch.text } : {}),
            ...(patch.layout ? { layout: normalizeCanvasLayout(patch.layout) } : {}),
          }
        : node,
    ),
  };
}

export function removeWebuiCanvasTextNode(state: CanvasLocalState, id: string): CanvasLocalState {
  return {
    textNodes: state.textNodes.filter((node) => node.id !== id),
    edges: state.edges.filter((edge) => edge.from !== id && edge.to !== id),
  };
}

export function addWebuiCanvasEdge(
  state: CanvasLocalState,
  from: string,
  to: string,
  id?: string,
): CanvasLocalState {
  if (!from || !to || from === to) return state;
  const duplicate = state.edges.some(
    (edge) =>
      (edge.from === from && edge.to === to) ||
      (edge.from === to && edge.to === from),
  );
  if (duplicate) return state;
  return {
    ...state,
    edges: [...state.edges, { id: id ?? createWebuiCanvasEdgeId(), from, to }],
  };
}

export function removeWebuiCanvasEdge(state: CanvasLocalState, id: string): CanvasLocalState {
  return { ...state, edges: state.edges.filter((edge) => edge.id !== id) };
}

/** The center-to-center line between two node layouts. */
export function webuiCanvasEdgeEndpoints(
  from: CanvasNodeLayout,
  to: CanvasNodeLayout,
): { readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number } {
  return {
    x1: from.x + from.width / 2,
    y1: from.y + from.height / 2,
    x2: to.x + to.width / 2,
    y2: to.y + to.height / 2,
  };
}
