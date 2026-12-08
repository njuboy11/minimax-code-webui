// Message attachment route for the loopback service: serve one attachment the
// kernel stored for a message, as a byte-range-capable HTTP resource.
//
// The transcript renders an attachment as an `<img>`, so it needs a URL. The
// runtime's message view carries the stored asset's path (`local.filePath`) and
// nothing the browser can load: an inline `dataUrl` is stripped from the view
// and `previewUrl` is only passed through when the stored record already had
// one. This route is that URL.
//
// Dispatch happens after the loopback, origin and credential checks, so it
// inherits them. What it adds is containment: only files under the data
// directory's own asset roots are served, so a path in the query cannot reach
// the rest of the host's filesystem.

import { createReadStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";

import { rejectHttp } from "./responses.js";
import { parseByteRange, workspaceContentType } from "./workspace-file.js";

/**
 * Where the kernel keeps attachments, relative to the data directory: the
 * session asset store, and the remote-control bridge's own attachment cache
 * (what a phone upload lands in before the runtime copies it).
 */
const ATTACHMENT_ROOTS = ["v2/assets", "remote-control/attachments"] as const;

async function resolveRoot(
  dataDir: string,
  relative: string,
): Promise<string | undefined> {
  try {
    return await realpath(path.join(dataDir, relative));
  } catch {
    // A host that never wrote an asset of this kind simply has no such root.
    return undefined;
  }
}

/**
 * Serve one stored attachment.
 *
 * `path` is the absolute path the runtime reported for the attachment. It is
 * resolved through symlinks before the containment check, so a link placed
 * inside an asset root cannot reach outside it.
 */
export async function serveMessageAttachment(
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
  dataDir: string,
): Promise<void> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    rejectHttp(response, 405, "Method Not Allowed");
    return;
  }
  const requested = url.searchParams.get("path");
  if (!requested || !path.isAbsolute(requested)) {
    rejectHttp(response, 400, "Missing path");
    return;
  }
  let target: string;
  try {
    target = await realpath(requested);
  } catch {
    rejectHttp(response, 404, "Not Found");
    return;
  }
  let allowed = false;
  for (const relative of ATTACHMENT_ROOTS) {
    const root = await resolveRoot(dataDir, relative);
    if (root && (target === root || target.startsWith(root + path.sep))) {
      allowed = true;
      break;
    }
  }
  if (!allowed) {
    rejectHttp(response, 403, "Forbidden Path");
    return;
  }
  let stats;
  try {
    stats = await stat(target);
  } catch {
    rejectHttp(response, 404, "Not Found");
    return;
  }
  if (!stats.isFile()) {
    rejectHttp(response, 404, "Not Found");
    return;
  }
  const total = stats.size;
  const range = parseByteRange(request.headers.range, total);
  if (range === "invalid") {
    response.writeHead(416, { "Content-Range": `bytes */${total}` });
    response.end();
    return;
  }
  const start = range ? range.start : 0;
  const end = range ? range.end : total - 1;
  const headers: Record<string, string> = {
    "Content-Type": workspaceContentType(target),
    "Content-Length": String(end - start + 1),
    // An asset is written once under a name that carries its id, so a cached
    // copy cannot go stale; `private` keeps it out of shared caches.
    "Cache-Control": "private, max-age=3600",
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
    // An attachment is data the page displays, never a document it runs.
    "Content-Security-Policy": "sandbox",
  };
  if (range) headers["Content-Range"] = `bytes ${start}-${end}/${total}`;
  response.writeHead(range ? 206 : 200, headers);
  if (request.method === "HEAD") {
    response.end();
    return;
  }
  // A zero-byte file has no last byte, so `end` above is -1 and there is no
  // legal `end` to hand a read stream (see `serveWorkspaceFile`).
  if (total === 0) {
    response.end();
    return;
  }
  await new Promise<void>((resolve) => {
    const stream = createReadStream(target, { start, end });
    stream.on("error", () => {
      response.destroy();
      resolve();
    });
    stream.on("close", resolve);
    stream.pipe(response);
  });
}
