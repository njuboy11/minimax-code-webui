// Admission policy for the WebUI service: which host, URL host, origin and
// credential the HTTP and WebSocket surfaces accept.
//
// The service may bind beyond loopback (ADR 0031), so admission no longer
// answers "is this address local?". It answers three narrower questions:
//
//   * Is this `Host` header an address the service could have been reached
//     at? The rule is a DNS-rebinding guard, so it runs before the credential
//     and before any byte is served.
//   * Is this `Origin` the same origin as the request? A page on another
//     site must not be able to drive the session.
//   * Does this request carry the per-start credential? Development mode
//     drops that requirement for the loopback interface only: exposing the
//     port must not silently publish the terminal and the file tools. Only the
//     explicit full-access startup option drops tokens on all interfaces.

import type { IncomingMessage, ServerResponse } from "node:http";
import type { Duplex } from "node:stream";

import {
  credentialPresented,
  type WebuiCredential,
} from "./credentials.js";
import { rejectHttp } from "./http/responses.js";

export interface WebuiAdmissionContext {
  readonly host: string;
  /** The TCP port the service bound, once `start()` has resolved. */
  readonly tcpPort: () => number | undefined;
  readonly credential: WebuiCredential;
  readonly dev: boolean;
  readonly fullAccess?: boolean;
  /**
   * The origins a reverse proxy in front of the service publishes it under.
   *
   * Absent or empty when the service is reached on the address it bound: the
   * `Host` header, the origin and the bound port are then the whole truth.
   */
  readonly publicOrigins?: readonly WebuiPublicOrigin[];
}

/**
 * One origin the service is published under by a proxy that terminates TLS in
 * front of it (Tailscale Serve, nginx, Caddy).
 *
 * The proxy keeps the `Host` header the browser sent and speaks plain HTTP to
 * the service, so the scheme and the port the page uses are not the ones the
 * service can see: a page on `https://host.example` asks for a websocket the
 * service would otherwise describe as `ws://host.example:2233`, and its
 * `Origin` names a port the service never bound. Both have to answer for the
 * published origin instead.
 *
 * The published origins are **configured**, not read from `X-Forwarded-*`: the
 * service binds beyond loopback, so anyone who can reach the port could claim
 * to be any origin by sending the header themselves.
 */
export interface WebuiPublicOrigin {
  /** The origin as configured, normalised to `scheme://host[:port]`. */
  readonly origin: string;
  readonly protocol: "http" | "https";
  readonly hostname: string;
  /** Absent when the origin names the protocol's default port. */
  readonly port: number | undefined;
}

/**
 * Parse the published origins from their configuration form.
 *
 * A comma-separated string or a list; each entry has to be an absolute
 * `http(s)` origin with no path, query, fragment or credentials. An entry that
 * is not is a mistake in the configuration rather than something to ignore:
 * silently dropping it would publish the service with the wrong websocket
 * address, which is harder to diagnose than a refusal to start.
 */
export function parsePublicOrigins(
  raw: string | readonly string[] | undefined,
): readonly WebuiPublicOrigin[] {
  const entries = typeof raw === "string" ? raw.split(",") : (raw ?? []);
  const origins: WebuiPublicOrigin[] = [];
  for (const entry of entries) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    let url: URL;
    try {
      url = new URL(trimmed);
    } catch {
      throw new Error(`WEBUI_PUBLIC_ORIGIN: "${trimmed}" is not an absolute http(s) origin`);
    }
    const scheme = url.protocol.toLowerCase();
    if (scheme !== "http:" && scheme !== "https:") {
      throw new Error(`WEBUI_PUBLIC_ORIGIN: "${trimmed}" is not an http(s) origin`);
    }
    if (url.username || url.password || url.search || url.hash || (url.pathname && url.pathname !== "/")) {
      throw new Error(
        `WEBUI_PUBLIC_ORIGIN: "${trimmed}" must be an origin with no path, query or credentials`,
      );
    }
    const hostname = normalizeHostname(url.hostname);
    if (!hostname) throw new Error(`WEBUI_PUBLIC_ORIGIN: "${trimmed}" names no host`);
    const port = url.port ? Number(url.port) : undefined;
    const literal = hostname.includes(":") ? `[${hostname}]` : hostname;
    origins.push({
      origin: `${scheme}//${literal}${port === undefined ? "" : `:${port}`}`,
      protocol: scheme === "https:" ? "https" : "http",
      hostname,
      port,
    });
  }
  return origins;
}

/** The published origin that names this host, when one does. */
export function publishedOriginFor(
  hostname: string,
  publicOrigins: readonly WebuiPublicOrigin[] | undefined,
): WebuiPublicOrigin | undefined {
  if (!publicOrigins?.length) return undefined;
  const normalized = normalizeHostname(hostname);
  if (!normalized) return undefined;
  return publicOrigins.find((published) => published.hostname === normalized);
}

/** Whether this `Origin` header is one of the published origins, exactly. */
export function isPublishedOrigin(
  origin: string,
  publicOrigins: readonly WebuiPublicOrigin[] | undefined,
): boolean {
  if (!publicOrigins?.length) return false;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  const scheme = parsed.protocol.toLowerCase();
  if (scheme !== "http:" && scheme !== "https:") return false;
  const hostname = normalizeHostname(parsed.hostname);
  const port = parsed.port ? Number(parsed.port) : defaultPortForProtocol(scheme);
  return publicOrigins.some(
    (published) =>
      published.protocol === (scheme === "https:" ? "https" : "http") &&
      published.hostname === hostname &&
      (published.port ?? defaultPortForProtocol(scheme)) === port,
  );
}

/**
 * Host and origin admission for one HTTP request. Rejects in place
 * and returns `false` when the request is refused; returns `true` when the
 * caller may route it. The credential check stays with the router because it
 * needs the parsed request URL.
 */
export function admitHttpRequest(
  request: IncomingMessage,
  response: ServerResponse,
  context: WebuiAdmissionContext,
): boolean {
  const requestHost = (request.headers.host ?? "").toLowerCase();
  const requestHostname = hostnameFromHostHeader(requestHost);
  if (!requestHostname || !isAdmittedHost(requestHostname, context.host, context.publicOrigins)) {
    rejectHttp(response, 403, "Forbidden Host");
    return false;
  }
  const requestOrigin = (request.headers.origin ?? "").toLowerCase();
  if (
    requestOrigin &&
    !isAllowedOrigin(requestOrigin, requestHostname, context.tcpPort(), context.publicOrigins)
  ) {
    rejectHttp(response, 403, "Forbidden Origin");
    return false;
  }
  return true;
}

/**
 * Host, URL host, origin and credential admission for one WebSocket
 * upgrade. Rejects on the socket and returns `false` when refused.
 */
export function admitWebSocketUpgrade(
  request: IncomingMessage,
  url: URL,
  socket: Duplex,
  context: WebuiAdmissionContext,
): WebuiAdmissionOutcome {
  const urlHost = normalizeHostname(url.hostname);
  const requestHost = (request.headers.host ?? "").toLowerCase();
  const requestHostname = hostnameFromHostHeader(requestHost);
  const requestOrigin = (request.headers.origin ?? "").toLowerCase();
  if (!requestHostname || !isAdmittedHost(requestHostname, context.host, context.publicOrigins)) {
    rejectUpgrade(socket, 403, "Forbidden Host");
    return { admitted: false, status: 403, reason: "Forbidden Host" };
  }
  if (!isAdmittedUrlHost(urlHost, requestHostname, context.publicOrigins)) {
    rejectUpgrade(socket, 403, "Forbidden Host");
    return { admitted: false, status: 403, reason: "Forbidden Host" };
  }
  if (
    requestOrigin &&
    !isAllowedOrigin(requestOrigin, requestHostname, context.tcpPort(), context.publicOrigins)
  ) {
    rejectUpgrade(socket, 403, "Forbidden Origin");
    return { admitted: false, status: 403, reason: "Forbidden Origin" };
  }
  const presented = url.searchParams.get("token");
  if (
    credentialRequired(requestHostname, context.dev, context.fullAccess) &&
    !credentialPresented(context.credential, presented, request.headers.cookie)
  ) {
    // The credential is per start, so a refused credential usually means the
    // page still carries the token of an earlier run: the address has to be
    // opened again from the one the service printed at startup.
    rejectUpgrade(socket, 401, "Unauthorized");
    return { admitted: false, status: 401, reason: "Unauthorized" };
  }
  return { admitted: true };
}

/**
 * The outcome of an admission decision.
 *
 * The status and the reason travel with it so the caller can log *why* a
 * connection was refused. A refusal that leaves no trace on the server and
 * only says "closed before the connection is established" in the browser is
 * indistinguishable from a network problem.
 */
export interface WebuiAdmissionOutcome {
  readonly admitted: boolean;
  readonly status?: number;
  readonly reason?: string;
}

/**
 * Refuse a WebSocket upgrade.
 *
 * The response is written and the socket is *ended*, not destroyed: a
 * destroyed socket can drop the response before it reaches the browser, and
 * the browser then reports the refusal as "WebSocket is closed before the
 * connection is established" instead of the status that explains it.
 */
export function rejectUpgrade(socket: Duplex, status: number, reason: string): void {
  const reasonLine = reason.replace(/[\r\n]/gu, " ");
  socket.end(`HTTP/1.1 ${status} ${reasonLine}\r\nConnection: close\r\n\r\n`);
}

export function parseWebSocketUrl(rawUrl: string | undefined): URL | undefined {
  if (!rawUrl) return undefined;
  try {
    const base = "ws://127.0.0.1";
    return new URL(rawUrl, base);
  } catch {
    return undefined;
  }
}

export function isLoopbackHost(host: string): boolean {
  const normalized = normalizeHostname(host);
  return (
    normalized === "127.0.0.1" ||
    normalized === "localhost" ||
    normalized === "::1"
  );
}

/**
 * A bind address that answers on every interface: `0.0.0.0`, `::`, or an
 * empty address. The service reads it as "this host is reachable from
 * anywhere the packet filter allows", which is what makes the credential
 * requirement for non-loopback requests load-bearing rather than optional.
 */
export function isWildcardBindAddress(host: string): boolean {
  const normalized = normalizeHostname(host);
  return normalized === "" || normalized === "0.0.0.0" || normalized === "::";
}

/**
 * Whether a request that arrived under this host name may be served.
 *
 * Loopback is always admitted. A service bound to one address admits that
 * address, so a `Host` header naming anything else is refused — that is the
 * DNS-rebinding guard. A wildcard bind has no address to compare against, so
 * it admits every host name and leans on the credential rule instead. A
 * published origin is admitted on any bind: a proxy that terminates TLS in
 * front of a loopback-bound service sends the browser's host name, which the
 * service never bound and would otherwise refuse outright.
 */
export function isAdmittedHost(
  hostname: string,
  boundHost: string,
  publicOrigins?: readonly WebuiPublicOrigin[],
): boolean {
  const normalized = normalizeHostname(hostname);
  if (isLoopbackHost(normalized)) return true;
  if (publishedOriginFor(normalized, publicOrigins)) return true;
  const bound = normalizeHostname(boundHost);
  if (isWildcardBindAddress(bound)) return true;
  return normalized === bound;
}

/**
 * The URL host of a WebSocket upgrade must be the address the page itself
 * was served from: loopback, or the host name the request carried — or a
 * published origin, which is the address a proxied page was served from.
 */
export function isAdmittedUrlHost(
  urlHost: string,
  requestHostname: string,
  publicOrigins?: readonly WebuiPublicOrigin[],
): boolean {
  const normalized = normalizeHostname(urlHost);
  if (isLoopbackHost(normalized)) return true;
  if (publishedOriginFor(normalized, publicOrigins)) return true;
  return normalized === normalizeHostname(requestHostname);
}

/**
 * Whether a request has to present the per-start credential.
 *
 * Development mode drops the credential for the loopback interface only, so
 * a developer opens the page without scraping a token out of the log. Every
 * other interface keeps the requirement unless full access was explicitly selected: the service reads
 * files and runs a terminal, and a wildcard bind publishes both.
 */
export function credentialRequired(hostname: string, dev: boolean, fullAccess = false): boolean {
  return !fullAccess && (!dev || !isLoopbackHost(hostname));
}

/**
 * Same-origin admission for the `Origin` header. The origin must name the
 * host the request was addressed to, and the port must be the one the
 * service bound.
 */
export function isAllowedOrigin(
  origin: string,
  requestHostname: string,
  port?: number,
  publicOrigins?: readonly WebuiPublicOrigin[],
): boolean {
  // A published origin is the page's own origin by configuration, whatever
  // port the service bound: the proxy is what the browser talks to.
  if (isPublishedOrigin(origin, publicOrigins)) return true;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== "http:" && protocol !== "https:") return false;
  const hostname = normalizeHostname(parsed.hostname);
  if (hostname !== normalizeHostname(requestHostname)) return false;
  if (port === undefined) return true;
  const portNumber = parsed.port
    ? Number(parsed.port)
    : defaultPortForProtocol(protocol);
  return portNumber === port;
}

/**
 * The host part of a `Host` header, without the port and without the
 * brackets an IPv6 literal carries. A header that names no host yields an
 * empty string, which every admission rule refuses.
 */
export function hostnameFromHostHeader(hostHeader: string): string {
  const trimmed = hostHeader.trim().toLowerCase();
  if (!trimmed) return "";
  if (trimmed.startsWith("[")) {
    const end = trimmed.indexOf("]");
    if (end < 0) return "";
    return trimmed.slice(1, end);
  }
  const colon = trimmed.indexOf(":");
  return colon < 0 ? trimmed : trimmed.slice(0, colon);
}

/**
 * The port part of a `Host` header, or `undefined` when it names none.
 */
export function portFromHostHeader(hostHeader: string): number | undefined {
  const trimmed = hostHeader.trim();
  if (!trimmed) return undefined;
  const tail = trimmed.startsWith("[")
    ? trimmed.slice(trimmed.indexOf("]") + 1)
    : trimmed.slice(trimmed.lastIndexOf(":") + 1);
  if (!tail.startsWith(":")) return undefined;
  const value = Number(tail.slice(1));
  return Number.isInteger(value) && value > 0 ? value : undefined;
}

/**
 * Lower-case a host name and drop the brackets an IPv6 literal carries, so
 * `[::1]` and `::1` are one host name everywhere in this module.
 */
export function normalizeHostname(hostname: string): string {
  const trimmed = hostname.trim().toLowerCase();
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function defaultPortForProtocol(protocol: string): number {
  return protocol === "https:" ? 443 : 80;
}
