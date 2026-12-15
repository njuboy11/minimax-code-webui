// Where a link opens: the built-in browser or the system default browser.
//
// The official desktop client has two separate choices — public web links and
// local development pages (`http://localhost:…`) — and this client keeps the
// same two switches as browser-local preferences. They are display
// preferences, not session facts, so they live in `localStorage` beside the
// other remembered choices and never reach the host.
//
// The embedded path is a capability the shell installs: opening a browser tab
// needs the workspace panel, which a feature view may not reach. The shell
// registers its opener here, and a link in the transcript asks this module to
// carry the click out — the opening never happens inside a view.

import { getWebuiBrowserStorage, type WebuiBrowserStorage } from "./storage.js";

export type WebuiLinkOpenDestination = "embedded" | "system";

export type WebuiLinkOpenKind = "web" | "local";

export interface WebuiLinkOpenPreferences {
  readonly web: WebuiLinkOpenDestination;
  readonly local: WebuiLinkOpenDestination;
}

export const WEBUI_LINK_OPEN_WEB_STORAGE_KEY = "webui-link-open-web:v1";
export const WEBUI_LINK_OPEN_LOCAL_STORAGE_KEY = "webui-link-open-local:v1";

/** System browser unless the reader chose otherwise. */
const DEFAULT_DESTINATION: WebuiLinkOpenDestination = "system";

function isDestination(value: string | null | undefined): value is WebuiLinkOpenDestination {
  return value === "embedded" || value === "system";
}

function storageKey(kind: WebuiLinkOpenKind): string {
  return kind === "local" ? WEBUI_LINK_OPEN_LOCAL_STORAGE_KEY : WEBUI_LINK_OPEN_WEB_STORAGE_KEY;
}

export function readWebuiLinkOpenPreference(
  kind: WebuiLinkOpenKind,
  storage: Pick<WebuiBrowserStorage, "getItem"> | undefined = getWebuiBrowserStorage(),
): WebuiLinkOpenDestination {
  try {
    const stored = storage?.getItem(storageKey(kind));
    return isDestination(stored) ? stored : DEFAULT_DESTINATION;
  } catch {
    return DEFAULT_DESTINATION;
  }
}

export function readWebuiLinkOpenPreferences(
  storage: Pick<WebuiBrowserStorage, "getItem"> | undefined = getWebuiBrowserStorage(),
): WebuiLinkOpenPreferences {
  return {
    web: readWebuiLinkOpenPreference("web", storage),
    local: readWebuiLinkOpenPreference("local", storage),
  };
}

export function writeWebuiLinkOpenPreference(
  kind: WebuiLinkOpenKind,
  destination: WebuiLinkOpenDestination,
  storage: Pick<WebuiBrowserStorage, "setItem"> | undefined = getWebuiBrowserStorage(),
): WebuiLinkOpenDestination {
  try {
    storage?.setItem(storageKey(kind), destination);
  } catch {
    // Preferences are best-effort: the next read falls back to the default.
  }
  return destination;
}

/**
 * Whether a URL points at a local development page.
 *
 * Loopback, wildcard bind addresses, mDNS names and the common container host
 * aliases are the addresses a dev server answers on. Everything else is an
 * ordinary web link.
 */
export function isWebuiLocalDevelopmentUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/gu, "");
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "host.docker.internal"
  ) {
    return true;
  }
  if (host.endsWith(".localhost") || host.endsWith(".local")) return true;
  if (/^127\.\d+\.\d+\.\d+$/u.test(host)) return true;
  return false;
}

export function readWebuiLinkOpenDestination(
  url: string,
  storage: Pick<WebuiBrowserStorage, "getItem"> | undefined = getWebuiBrowserStorage(),
): WebuiLinkOpenDestination {
  return readWebuiLinkOpenPreference(
    isWebuiLocalDevelopmentUrl(url) ? "local" : "web",
    storage,
  );
}

export type WebuiEmbeddedLinkOpener = (url: string) => Promise<void>;

let embeddedLinkOpener: WebuiEmbeddedLinkOpener | undefined;

/**
 * Installs the shell's embedded-browser opener. The returned disposer removes
 * it only when it is still the installed one, so a fast remount cannot clear
 * the newer owner's registration.
 */
export function registerWebuiEmbeddedLinkOpener(
  opener: WebuiEmbeddedLinkOpener | undefined,
): () => void {
  embeddedLinkOpener = opener;
  return () => {
    if (embeddedLinkOpener === opener) embeddedLinkOpener = undefined;
  };
}

function openInSystemBrowser(url: string): boolean {
  try {
    const opened = typeof window !== "undefined"
      ? window.open(url, "_blank", "noopener,noreferrer")
      : null;
    if (!opened) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Opens an http(s) link according to the stored preference.
 *
 * Returns the destination that was actually used, or `"ignored"` when the URL
 * is not an http(s) link (anchors and mail links keep their native behaviour).
 * When the embedded browser cannot open the page — no browser capability, a
 * refused surface, or a host without a browser — the link falls back to a new
 * system browser tab rather than doing nothing.
 */
export async function openWebuiHttpLink(
  href: string,
  options: {
    readonly storage?: Pick<WebuiBrowserStorage, "getItem">;
    readonly openSystem?: (url: string) => boolean;
    readonly openEmbedded?: WebuiEmbeddedLinkOpener;
  } = {},
): Promise<"embedded" | "system" | "ignored"> {
  const url = href.trim();
  if (!/^https?:\/\//iu.test(url)) return "ignored";
  const openSystem = options.openSystem ?? openInSystemBrowser;
  const destination = readWebuiLinkOpenDestination(url, options.storage);
  if (destination === "system") {
    openSystem(url);
    return "system";
  }
  const opener = options.openEmbedded ?? embeddedLinkOpener;
  if (opener) {
    try {
      await opener(url);
      return "embedded";
    } catch {
      // The embedded browser could not take the page; a link that silently
      // does nothing is worse than one that opens in the browser outside.
    }
  }
  openSystem(url);
  return "system";
}
