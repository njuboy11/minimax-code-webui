// The two layout preferences, bound to the browser.
//
// The kernel has no interface behind either of them, so they live here: read
// once at mount and written back on every change. The parsing and the keys stay
// in the projection module; this binding only owns the React state.
import { useCallback, useState } from "react";

import {
  readWebuiBunnyPreferences,
  writeWebuiBunnyPreference,
  type WebuiBunnyPreferenceKey,
  type WebuiBunnyPreferences,
} from "../projection/bunny-preferences.js";

/** What this binding needs from browser storage. */
export interface WebuiBunnyPreferenceStorage {
  readonly getItem: (key: string) => string | null;
  readonly setItem: (key: string, value: string) => void;
}

export interface WebuiBunnyPreferencesBinding {
  readonly preferences: WebuiBunnyPreferences;
  readonly set: (key: WebuiBunnyPreferenceKey, value: boolean) => void;
}

export function useWebuiBunnyPreferences(
  storage: WebuiBunnyPreferenceStorage,
): WebuiBunnyPreferencesBinding {
  const [preferences, setPreferences] = useState<WebuiBunnyPreferences>(() =>
    readWebuiBunnyPreferences((key) => storage.getItem(key)),
  );
  const set = useCallback(
    (key: WebuiBunnyPreferenceKey, value: boolean) => {
      writeWebuiBunnyPreference((storageKey, stored) => storage.setItem(storageKey, stored), key, value);
      setPreferences((current) =>
        current[key] === value ? current : { ...current, [key]: value },
      );
    },
    [storage],
  );
  return { preferences, set };
}
