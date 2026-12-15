// Notification preferences and the Browser Notification boundary.
//
// The desktop client talks to the operating system's notification centre; the
// WebUI's only equivalent is the browser's Notification API. The three choices
// the official settings page offers are kept here as client-local preferences
// (the runtime has no notion of them):
//
//   * `desktop` — task completion, errors, permission requests, agent reminders;
//   * `backgroundProgress` — sub-agent / background-task progress notifications;
//   * `browser` — the browser notification channel itself, which needs the
//     site-level Notification permission.
//
// Storage is browser-local: these are display preferences, not session facts.

import { getWebuiBrowserStorage } from "./storage.js";

export const WEBUI_NOTIFICATION_STORAGE_KEYS = {
  desktop: "webui-notification-desktop",
  backgroundProgress: "webui-notification-background-progress",
  browser: "webui-notification-browser",
} as const;

export interface WebuiNotificationPreferences {
  readonly desktop: boolean;
  readonly backgroundProgress: boolean;
  readonly browser: boolean;
}

export const WEBUI_NOTIFICATION_DEFAULTS: WebuiNotificationPreferences = Object.freeze({
  desktop: true,
  backgroundProgress: true,
  browser: true,
});

export type WebuiNotificationPreferenceKey = keyof WebuiNotificationPreferences;

export type WebuiBrowserNotificationPermission =
  | "granted"
  | "denied"
  | "default"
  | "unsupported";

export interface WebuiNotificationStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function readFlag(
  storage: WebuiNotificationStorage | undefined,
  key: string,
  fallback: boolean,
): boolean {
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(key);
    if (raw === null) return fallback;
    return raw !== "false";
  } catch {
    return fallback;
  }
}

export function readWebuiNotificationPreferences(
  storage: WebuiNotificationStorage | undefined = getWebuiBrowserStorage(),
): WebuiNotificationPreferences {
  return {
    desktop: readFlag(storage, WEBUI_NOTIFICATION_STORAGE_KEYS.desktop, WEBUI_NOTIFICATION_DEFAULTS.desktop),
    backgroundProgress: readFlag(
      storage,
      WEBUI_NOTIFICATION_STORAGE_KEYS.backgroundProgress,
      WEBUI_NOTIFICATION_DEFAULTS.backgroundProgress,
    ),
    browser: readFlag(storage, WEBUI_NOTIFICATION_STORAGE_KEYS.browser, WEBUI_NOTIFICATION_DEFAULTS.browser),
  };
}

export function writeWebuiNotificationPreference(
  key: WebuiNotificationPreferenceKey,
  value: boolean,
  storage: WebuiNotificationStorage | undefined = getWebuiBrowserStorage(),
): void {
  try {
    storage?.setItem(WEBUI_NOTIFICATION_STORAGE_KEYS[key], String(value));
  } catch {
    // The next read falls back to the default; nothing on screen depends on the write.
  }
}

/** The current Notification permission, or `unsupported` where the API is absent. */
export function webuiBrowserNotificationPermission(): WebuiBrowserNotificationPermission {
  if (typeof Notification === "undefined") return "unsupported";
  const permission = Notification.permission;
  if (permission === "granted" || permission === "denied" || permission === "default") {
    return permission;
  }
  return "default";
}

/** Ask the browser for permission. Never throws: an absent API is `unsupported`. */
export async function requestWebuiBrowserNotificationPermission(): Promise<WebuiBrowserNotificationPermission> {
  if (typeof Notification === "undefined") return "unsupported";
  try {
    return await Notification.requestPermission();
  } catch {
    return webuiBrowserNotificationPermission();
  }
}

export interface WebuiBrowserNotificationInput {
  readonly title: string;
  readonly body?: string;
  readonly tag?: string;
  /** Called when the notification itself is clicked. */
  readonly onClick?: () => void;
}

export interface WebuiBrowserNotificationOptions {
  /**
   * Skip the stored preferences. Only the settings page's test button uses
   * this: it already checked the switches it wants to test.
   */
  readonly ignorePreferences?: boolean;
  readonly storage?: WebuiNotificationStorage;
}

/**
 * Show one browser notification. Returns whether a notification was created:
 * `false` means the channel is off, unsupported, or the permission is not
 * granted — callers treat that as "nothing happened", not as an error.
 */
export function showWebuiBrowserNotification(
  input: WebuiBrowserNotificationInput,
  options: WebuiBrowserNotificationOptions = {},
): boolean {
  if (!options.ignorePreferences) {
    const preferences = readWebuiNotificationPreferences(options.storage);
    if (!preferences.desktop || !preferences.browser) return false;
  }
  if (typeof Notification === "undefined" || Notification.permission !== "granted") {
    return false;
  }
  try {
    const notification = new Notification(input.title, {
      ...(input.body ? { body: input.body } : {}),
      ...(input.tag ? { tag: input.tag } : {}),
    });
    if (input.onClick) {
      notification.onclick = () => {
        try {
          input.onClick?.();
        } finally {
          notification.close();
        }
      };
    }
    return true;
  } catch {
    return false;
  }
}
