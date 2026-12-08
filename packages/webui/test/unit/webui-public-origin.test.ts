// The published origins: a proxy that terminates TLS in front of the service.
//
// Tailscale Serve and friends keep the browser's `Host` and speak plain HTTP
// to the service, so neither the websocket address the page is given nor the
// origin an upgrade is admitted for can be derived from what the service
// bound. These tests pin the three things that follow from a published origin
// — the address, the origin rule and the host rule — and the one thing that
// does not: the credential stays required, because a published host is not
// loopback.

import { describe, expect, it } from "vitest";

import {
  admitHttpRequest,
  admitWebSocketUpgrade,
  isAdmittedHost,
  isAdmittedUrlHost,
  isAllowedOrigin,
  isPublishedOrigin,
  parsePublicOrigins,
  publishedOriginFor,
} from "../../src/server/access-policy.js";
import { websocketUrl } from "../../src/server/http/client-assets.js";

const PUBLISHED_HOST = "minimax-1.taila3f28f.ts.net";
const published = parsePublicOrigins(`https://${PUBLISHED_HOST}`);

interface RecordedSocket {
  readonly written: string;
  readonly ended: boolean;
  readonly destroyed: boolean;
}

function recordingSocket(): RecordedSocket & { readonly socket: unknown } {
  const record = { written: "", ended: false, destroyed: false, socket: undefined as unknown };
  record.socket = {
    write(chunk: string) {
      record.written += chunk;
      return true;
    },
    end(chunk?: string) {
      if (chunk !== undefined) record.written += chunk;
      record.ended = true;
      return record.socket;
    },
    destroy() {
      record.destroyed = true;
      return record.socket;
    },
  };
  return record;
}

function requestWith(headers: Record<string, string>): unknown {
  return { headers };
}

const context = {
  host: "0.0.0.0",
  tcpPort: () => 2233,
  credential: { token: "current-token" },
  dev: false,
  publicOrigins: published,
};

function assetContext(
  requestHost: string,
  publicOrigins: typeof published | undefined = published,
): Parameters<typeof websocketUrl>[0] {
  return {
    clientDir: undefined,
    host: "0.0.0.0",
    tcpPort: 2233,
    token: "current-token",
    dataDir: undefined,
    requestHost,
    ...(publicOrigins ? { publicOrigins } : {}),
  };
}

describe("parsePublicOrigins", () => {
  it("reads a comma-separated list and normalises it", () => {
    expect(parsePublicOrigins("https://A.example, http://b.example:8080 ,")).toEqual([
      { origin: "https://a.example", protocol: "https", hostname: "a.example", port: undefined },
      { origin: "http://b.example:8080", protocol: "http", hostname: "b.example", port: 8080 },
    ]);
  });

  it("treats the protocol's default port as no port at all", () => {
    expect(parsePublicOrigins("https://a.example:443")[0]).toMatchObject({
      origin: "https://a.example",
      port: undefined,
    });
  });

  it("refuses anything that is not an origin", () => {
    for (const raw of [
      "host.example",
      "ftp://host.example",
      "https://host.example/path",
      "https://user:secret@host.example",
      "https://host.example?x=1",
    ]) {
      expect(() => parsePublicOrigins(raw)).toThrow(/WEBUI_PUBLIC_ORIGIN/u);
    }
  });

  it("has nothing to publish for an empty configuration", () => {
    expect(parsePublicOrigins(undefined)).toEqual([]);
    expect(parsePublicOrigins("")).toEqual([]);
    expect(parsePublicOrigins([])).toEqual([]);
  });
});

describe("the published origin rules", () => {
  it("finds the published origin that names a host", () => {
    expect(publishedOriginFor(PUBLISHED_HOST, published)?.origin).toBe(`https://${PUBLISHED_HOST}`);
    expect(publishedOriginFor(PUBLISHED_HOST.toUpperCase(), published)?.origin).toBe(`https://${PUBLISHED_HOST}`);
    expect(publishedOriginFor("other.example", published)).toBeUndefined();
    expect(publishedOriginFor(PUBLISHED_HOST, [])).toBeUndefined();
  });

  it("matches an origin exactly", () => {
    expect(isPublishedOrigin(`https://${PUBLISHED_HOST}`, published)).toBe(true);
    // 443 is what the browser sends for an https origin that names no port.
    expect(isPublishedOrigin(`https://${PUBLISHED_HOST}:443`, published)).toBe(true);
    expect(isPublishedOrigin(`http://${PUBLISHED_HOST}`, published)).toBe(false);
    expect(isPublishedOrigin(`https://${PUBLISHED_HOST}:8443`, published)).toBe(false);
    expect(isPublishedOrigin("https://other.example", published)).toBe(false);
    expect(isPublishedOrigin(`https://${PUBLISHED_HOST}`, [])).toBe(false);
  });

  it("admits the published host on a bind that never bound it", () => {
    expect(isAdmittedHost(PUBLISHED_HOST, "127.0.0.1", published)).toBe(true);
    expect(isAdmittedHost(PUBLISHED_HOST, "127.0.0.1")).toBe(false);
    expect(isAdmittedHost("other.example", "127.0.0.1", published)).toBe(false);
  });

  it("admits a websocket URL that names the published host", () => {
    expect(isAdmittedUrlHost(PUBLISHED_HOST, "127.0.0.1", published)).toBe(true);
    expect(isAdmittedUrlHost(PUBLISHED_HOST, "127.0.0.1")).toBe(false);
  });

  it("lets the published origin past the bound-port rule", () => {
    expect(isAllowedOrigin(`https://${PUBLISHED_HOST}`, PUBLISHED_HOST, 2233, published)).toBe(true);
    // The rule the published origin exists to answer: the page is on 443 and
    // the service bound 2233.
    expect(isAllowedOrigin(`https://${PUBLISHED_HOST}`, PUBLISHED_HOST, 2233)).toBe(false);
  });
});

describe("the websocket address the page is given", () => {
  it("is the published origin's, in wss and on the proxy's port", () => {
    expect(websocketUrl(assetContext(PUBLISHED_HOST))).toBe(`wss://${PUBLISHED_HOST}`);
    expect(websocketUrl(assetContext(`${PUBLISHED_HOST}:2233`))).toBe(`wss://${PUBLISHED_HOST}`);
    const onPort = parsePublicOrigins(`https://${PUBLISHED_HOST}:8443`);
    expect(websocketUrl(assetContext(`${PUBLISHED_HOST}:8443`, onPort))).toBe(`wss://${PUBLISHED_HOST}:8443`);
    const plain = parsePublicOrigins("http://host.example:8080");
    expect(websocketUrl(assetContext("host.example:8080", plain))).toBe("ws://host.example:8080");
  });

  it("stays what it was for a host that is not published", () => {
    expect(websocketUrl(assetContext("192.168.31.19:2233", []))).toBe("ws://192.168.31.19:2233");
    expect(websocketUrl(assetContext("192.168.31.19", undefined))).toBe("ws://192.168.31.19:2233");
  });
});

describe("the admission with a published origin", () => {
  it("admits an upgrade from the published origin and still wants the credential", () => {
    expect(admitWebSocketUpgrade(
      requestWith({ host: PUBLISHED_HOST, origin: `https://${PUBLISHED_HOST}` }) as never,
      new URL(`wss://${PUBLISHED_HOST}/?token=current-token`),
      recordingSocket().socket as never,
      context,
    )).toEqual({ admitted: true });

    // The published host is not loopback, so development mode does not drop
    // the credential for it.
    expect(admitWebSocketUpgrade(
      requestWith({ host: PUBLISHED_HOST, origin: `https://${PUBLISHED_HOST}` }) as never,
      new URL(`wss://${PUBLISHED_HOST}/`),
      recordingSocket().socket as never,
      context,
    )).toMatchObject({ admitted: false, status: 401, reason: "Unauthorized" });
  });

  it("refuses another origin even when the host is the published one", () => {
    expect(admitWebSocketUpgrade(
      requestWith({ host: PUBLISHED_HOST, origin: "https://other.example" }) as never,
      new URL(`wss://${PUBLISHED_HOST}/?token=current-token`),
      recordingSocket().socket as never,
      context,
    )).toMatchObject({ admitted: false, status: 403, reason: "Forbidden Origin" });
  });

  it("admits the published host on a loopback bind, which it would otherwise refuse", () => {
    const loopback = { ...context, host: "127.0.0.1" };
    expect(admitWebSocketUpgrade(
      requestWith({ host: PUBLISHED_HOST, origin: `https://${PUBLISHED_HOST}` }) as never,
      new URL(`wss://${PUBLISHED_HOST}/?token=current-token`),
      recordingSocket().socket as never,
      loopback,
    )).toEqual({ admitted: true });
    expect(admitWebSocketUpgrade(
      requestWith({ host: PUBLISHED_HOST, origin: `https://${PUBLISHED_HOST}` }) as never,
      new URL(`wss://${PUBLISHED_HOST}/?token=current-token`),
      recordingSocket().socket as never,
      { ...loopback, publicOrigins: [] },
    )).toMatchObject({ admitted: false, status: 403, reason: "Forbidden Host" });
  });

  it("leaves an unpaginated origin on the bound port as it was", () => {
    expect(admitWebSocketUpgrade(
      requestWith({ host: "192.168.31.19:2233", origin: "http://192.168.31.19:2233" }) as never,
      new URL("ws://192.168.31.19:2233/?token=current-token"),
      recordingSocket().socket as never,
      context,
    )).toEqual({ admitted: true });
  });

  it("admits an HTTP request that carries the published origin", () => {
    const response = { writeHead: () => {}, end: () => {} } as never;
    expect(admitHttpRequest(
      requestWith({ host: PUBLISHED_HOST, origin: `https://${PUBLISHED_HOST}` }) as never,
      response,
      context,
    )).toBe(true);
    expect(admitHttpRequest(
      requestWith({ host: PUBLISHED_HOST, origin: "https://other.example" }) as never,
      response,
      context,
    )).toBe(false);
  });
});
