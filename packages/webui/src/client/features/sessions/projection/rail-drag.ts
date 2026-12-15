// The drag payload shared by the rail's rows and its drop targets.
//
// A session or a project dragged across the rail carries one JSON payload under
// a private MIME type, with a `text/plain` fallback for environments that only
// keep that. The pure read/write helpers keep both ends of the transfer
// agreeing on the shape.

export type WebuiRailDragItem =
  | { readonly kind: "session"; readonly id: string }
  | { readonly kind: "project"; readonly id: string };

export const WEBUI_RAIL_DRAG_MIME = "application/x-webui-rail-item";

export function writeWebuiRailDragItem(
  dataTransfer: Pick<DataTransfer, "setData"> | null | undefined,
  item: WebuiRailDragItem,
): void {
  if (!dataTransfer) return;
  const encoded = JSON.stringify(item);
  try {
    dataTransfer.setData(WEBUI_RAIL_DRAG_MIME, encoded);
    dataTransfer.setData("text/plain", encoded);
  } catch {
    // Some browsers restrict the MIME list; text/plain above is the fallback.
  }
}

export function readWebuiRailDragItem(
  dataTransfer: Pick<DataTransfer, "getData"> | null | undefined,
): WebuiRailDragItem | undefined {
  if (!dataTransfer) return undefined;
  let raw = "";
  try {
    raw = dataTransfer.getData(WEBUI_RAIL_DRAG_MIME) || dataTransfer.getData("text/plain");
  } catch {
    return undefined;
  }
  if (!raw) return undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return undefined;
    const record = parsed as Record<string, unknown>;
    if (record.kind !== "session" && record.kind !== "project") return undefined;
    if (typeof record.id !== "string" || !record.id) return undefined;
    return { kind: record.kind, id: record.id };
  } catch {
    return undefined;
  }
}
