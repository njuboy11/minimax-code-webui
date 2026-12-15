// Unit tests for the canvas's browser-local layers (text nodes, connections)
// and the annotation payload builders. The helpers are pure; storage is
// injected so nothing here needs a DOM.

import { describe, expect, it } from "vitest";

import {
  EMPTY_WEBUI_CANVAS_LOCAL_STATE,
  addWebuiCanvasEdge,
  addWebuiCanvasTextNode,
  parseWebuiCanvasLocalState,
  patchWebuiCanvasTextNode,
  readWebuiCanvasLocalState,
  removeWebuiCanvasEdge,
  removeWebuiCanvasTextNode,
  webuiCanvasEdgeEndpoints,
  webuiCanvasLocalStorageKey,
  writeWebuiCanvasLocalState,
  type CanvasLocalState,
} from "../../src/client/features/workspace/projection/canvas-local.js";
import {
  buildCanvasAddAnnotationMutation,
  buildCanvasRemoveAnnotationMutation,
  canvasNormalizedRectFromPoints,
  createCanvasAnnotationId,
  nextCanvasAnnotationNumber,
  parseCanvasAnnotations,
  parseCanvasFileMeta,
  webuiCanvasFileSupportsAnnotation,
  type CanvasAnnotationView,
} from "../../src/client/features/workspace/projection/canvas-projection.js";
import type { WebuiCanvasDocument } from "../../src/shared/contracts/canvas.js";

const LAYOUT = { x: 100, y: 200, width: 240, height: 180, zIndex: 3 };

function document(nodes: readonly unknown[]): WebuiCanvasDocument {
  return {
    schemaVersion: 1,
    canvasId: "canvas_1",
    sessionId: "session-1",
    changeSeq: 1,
    nodes: nodes as readonly Record<string, unknown>[],
    updatedAtMs: 0,
  };
}

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
  };
}

describe("browser-local canvas layers", () => {
  it("adds a text node with a default body and normalised layout", () => {
    const first = addWebuiCanvasTextNode(EMPTY_WEBUI_CANVAS_LOCAL_STATE, { text: "  ", layout: LAYOUT, id: "text-1" });
    expect(first.node).toEqual({ id: "text-1", text: "文字", layout: LAYOUT });
    const second = addWebuiCanvasTextNode(first.state, { text: "hello", layout: { ...LAYOUT, x: 10.6, width: 0 }, id: "text-2" });
    expect(second.node.text).toBe("hello");
    expect(second.node.layout.x).toBe(11);
    expect(second.node.layout.width).toBe(24);
    expect(second.state.textNodes).toHaveLength(2);
  });

  it("patches text and layout without touching other nodes", () => {
    const state = addWebuiCanvasTextNode(EMPTY_WEBUI_CANVAS_LOCAL_STATE, { text: "a", layout: LAYOUT, id: "t1" }).state;
    const withOther = addWebuiCanvasTextNode(state, { text: "b", layout: LAYOUT, id: "t2" }).state;
    const patched = patchWebuiCanvasTextNode(withOther, "t1", { text: "changed", layout: { ...LAYOUT, x: 50 } });
    expect(patched.textNodes[0]).toMatchObject({ id: "t1", text: "changed", layout: { x: 50 } });
    expect(patched.textNodes[1]).toEqual(withOther.textNodes[1]);
  });

  it("removes a text node and every edge touching it", () => {
    const base = addWebuiCanvasTextNode(EMPTY_WEBUI_CANVAS_LOCAL_STATE, { text: "a", layout: LAYOUT, id: "t1" }).state;
    const withFileEdge = addWebuiCanvasEdge(addWebuiCanvasEdge(base, "t1", "file-1"), "t1", "t2");
    const removed = removeWebuiCanvasTextNode(withFileEdge, "t1");
    expect(removed.textNodes).toEqual([]);
    expect(removed.edges).toEqual([]);
  });

  it("connects two nodes once and never to themselves", () => {
    const base: CanvasLocalState = EMPTY_WEBUI_CANVAS_LOCAL_STATE;
    expect(addWebuiCanvasEdge(base, "a", "a")).toBe(base);
    const once = addWebuiCanvasEdge(base, "a", "b", "edge-1");
    expect(once.edges).toEqual([{ id: "edge-1", from: "a", to: "b" }]);
    // The reverse direction is the same connection.
    expect(addWebuiCanvasEdge(once, "b", "a")).toBe(once);
    expect(removeWebuiCanvasEdge(once, "edge-1").edges).toEqual([]);
  });

  it("draws an edge between node centres", () => {
    expect(webuiCanvasEdgeEndpoints(LAYOUT, { ...LAYOUT, x: 400, y: 300 })).toEqual({
      x1: 220,
      y1: 290,
      x2: 520,
      y2: 390,
    });
  });

  it("round-trips through storage and survives malformed data", () => {
    const storage = memoryStorage();
    const state = addWebuiCanvasTextNode(EMPTY_WEBUI_CANVAS_LOCAL_STATE, { text: "note", layout: LAYOUT, id: "t1" }).state;
    const withEdge = addWebuiCanvasEdge(state, "t1", "file-1", "e1");
    writeWebuiCanvasLocalState("session-1", withEdge, storage);
    expect(readWebuiCanvasLocalState("session-1", storage)).toEqual(withEdge);
    expect(readWebuiCanvasLocalState("session-2", storage)).toEqual(EMPTY_WEBUI_CANVAS_LOCAL_STATE);
    expect(readWebuiCanvasLocalState(undefined, storage)).toEqual(EMPTY_WEBUI_CANVAS_LOCAL_STATE);
    expect(webuiCanvasLocalStorageKey("session-1")).toContain("session-1");
    expect(parseWebuiCanvasLocalState("not json")).toEqual(EMPTY_WEBUI_CANVAS_LOCAL_STATE);
    expect(parseWebuiCanvasLocalState(JSON.stringify({
      textNodes: [{ id: "ok", text: "x", layout: LAYOUT }, { id: "bad", layout: { x: "0" } }, { text: "no id", layout: LAYOUT }],
      edges: [{ id: "e1", from: "ok", to: "f" }, { id: "e2", from: "x", to: "x" }, { id: "", from: "a", to: "b" }],
    }))).toEqual({
      textNodes: [{ id: "ok", text: "x", layout: LAYOUT }],
      edges: [{ id: "e1", from: "ok", to: "f" }],
    });
  });
});

describe("canvas image annotations", () => {
  it("accepts annotations only on JPEG/PNG nodes, as the runtime does", () => {
    expect(webuiCanvasFileSupportsAnnotation("a.png", undefined, undefined)).toBe(true);
    expect(webuiCanvasFileSupportsAnnotation("a.jpg", undefined, undefined)).toBe(true);
    expect(webuiCanvasFileSupportsAnnotation(undefined, "docs/a.jpeg", undefined)).toBe(true);
    expect(webuiCanvasFileSupportsAnnotation("a.webp", undefined, undefined)).toBe(false);
    expect(webuiCanvasFileSupportsAnnotation("a.gif", undefined, undefined)).toBe(false);
    expect(webuiCanvasFileSupportsAnnotation("notes.txt", undefined, undefined)).toBe(false);
    expect(webuiCanvasFileSupportsAnnotation(undefined, undefined, "image/png")).toBe(true);
    expect(webuiCanvasFileSupportsAnnotation("a.webp", undefined, "image/webp")).toBe(false);
  });

  it("reads file metadata and annotations from the document", () => {
    const doc = document([
      {
        id: "n1",
        file: { relativePath: "docs/a.png", fileName: "a.png", mimeType: "image/png" },
        layout: LAYOUT,
        annotations: [
          { id: "a1", number: 2, normalizedRect: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 }, comment: "改这里", action: "comment", createdAtMs: 5 },
          { id: "", number: 1, normalizedRect: { x: 0, y: 0, width: 1, height: 1 }, comment: "bad" },
        ],
      },
      { id: "n2", file: { relativePath: "docs/img.webp" }, layout: LAYOUT, annotations: [] },
    ]);

    expect(parseCanvasFileMeta(doc)).toEqual({
      n1: { relativePath: "docs/a.png", fileName: "a.png", mimeType: "image/png", annotatable: true },
      n2: { relativePath: "docs/img.webp", annotatable: false },
    });
    expect(parseCanvasAnnotations(doc)).toEqual({
      n1: [{
        id: "a1",
        number: 2,
        comment: "改这里",
        action: "comment",
        normalizedRect: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 },
        createdAtMs: 5,
      }],
    });
    expect(parseCanvasAnnotations(undefined)).toEqual({});
  });

  it("numbers annotations after the highest existing one", () => {
    const existing: readonly CanvasAnnotationView[] = [
      { id: "a", number: 2, comment: "x", action: "comment", normalizedRect: { x: 0, y: 0, width: 1, height: 1 }, createdAtMs: 0 },
      { id: "b", number: 5, comment: "y", action: "comment", normalizedRect: { x: 0, y: 0, width: 1, height: 1 }, createdAtMs: 0 },
    ];
    expect(nextCanvasAnnotationNumber([])).toBe(1);
    expect(nextCanvasAnnotationNumber(existing)).toBe(6);
  });

  it("builds the runtime's annotation and removal mutations", () => {
    const mutation = buildCanvasAddAnnotationMutation("n1", {
      id: "a1",
      number: 1,
      normalizedRect: { x: 0, y: 0, width: 0.5, height: 0.5 },
      comment: "  保留评论  ",
      action: "comment",
      createdAtMs: 12.9,
    });
    expect(mutation).toEqual({
      kind: "add_annotation",
      nodeId: "n1",
      annotation: {
        id: "a1",
        number: 1,
        normalizedRect: { x: 0, y: 0, width: 0.5, height: 0.5 },
        comment: "保留评论",
        action: "comment",
        createdAtMs: 12,
      },
    });
    expect(buildCanvasRemoveAnnotationMutation("n1", "a1")).toEqual({
      kind: "remove_annotation",
      nodeId: "n1",
      annotationId: "a1",
    });
    expect(createCanvasAnnotationId()).not.toBe(createCanvasAnnotationId());
  });

  it("turns a drag over a node into a clamped 0..1 rectangle, or nothing if too small", () => {
    expect(canvasNormalizedRectFromPoints(LAYOUT, { x: 100, y: 200 }, { x: 220, y: 290 })).toEqual({
      x: 0,
      y: 0,
      width: 0.5,
      height: 0.5,
    });
    // A drag that leaves the node is clamped to its box.
    expect(canvasNormalizedRectFromPoints(LAYOUT, { x: 220, y: 290 }, { x: 9999, y: 9999 })).toEqual({
      x: 0.5,
      y: 0.5,
      width: 0.5,
      height: 0.5,
    });
    expect(canvasNormalizedRectFromPoints(LAYOUT, { x: 100, y: 200 }, { x: 100.5, y: 200.5 })).toBeUndefined();
    expect(canvasNormalizedRectFromPoints({ ...LAYOUT, width: 0 }, { x: 0, y: 0 }, { x: 100, y: 100 })).toBeUndefined();
  });
});
