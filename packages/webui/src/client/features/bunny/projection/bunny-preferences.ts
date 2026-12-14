// The two layout preferences the workbench's settings page carries.
//
// The kernel has no interface behind either of them, so they are this client's
// own: stored in the browser, read at mount, and never sent to the host. They
// are stated here — keys, defaults and the parsing — so the binding that reads
// them holds no storage detail of its own and a test can pin both modes.
export const WEBUI_BUNNY_PREFERENCE_KEYS = {
  collapseRailOnEnter: "webui.bunny.collapse-rail-on-enter:v1",
  showTasksInRail: "webui.bunny.rail-tasks:v1",
} as const;

export interface WebuiBunnyPreferences {
  /** 进入 Bunny 时收起左侧栏. */
  readonly collapseRailOnEnter: boolean;
  /** 在左侧栏显示 Bunny 任务. */
  readonly showTasksInRail: boolean;
}

export const WEBUI_BUNNY_DEFAULT_PREFERENCES: WebuiBunnyPreferences = {
  collapseRailOnEnter: false,
  showTasksInRail: false,
};

export type WebuiBunnyPreferenceKey = keyof WebuiBunnyPreferences;

/** What a preference reads as. Anything but the exact string `true` is off. */
export function parseWebuiBunnyPreference(raw: string | null | undefined): boolean {
  return raw === "true";
}

export function readWebuiBunnyPreferences(
  read: (key: string) => string | null,
): WebuiBunnyPreferences {
  return {
    collapseRailOnEnter: parseWebuiBunnyPreference(
      read(WEBUI_BUNNY_PREFERENCE_KEYS.collapseRailOnEnter),
    ),
    showTasksInRail: parseWebuiBunnyPreference(
      read(WEBUI_BUNNY_PREFERENCE_KEYS.showTasksInRail),
    ),
  };
}

export function writeWebuiBunnyPreference(
  write: (key: string, value: string) => void,
  key: WebuiBunnyPreferenceKey,
  value: boolean,
): void {
  write(WEBUI_BUNNY_PREFERENCE_KEYS[key], value ? "true" : "false");
}
