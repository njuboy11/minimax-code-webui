// The owner's snapshot, subscribed.
//
// A surface that shows Bunny's state reads it through here rather than holding
// a copy: the owner publishes a new object only when something changed, so the
// subscription costs a render only then. Without an owner — SSR, a unit test,
// a host that never wired one — the read answers "unavailable", which is the
// state every surface already hides itself in.
import { useSyncExternalStore } from "react";

import type { WebuiBunnyOwner, WebuiBunnySnapshot } from "../application/bunny-owner.js";

const ABSENT: WebuiBunnySnapshot = {
  availability: "unavailable",
  spaces: [],
  assignments: [],
  status: "idle",
  panelOpen: false,
  viewStateRestored: false,
  pinnedSpaceIds: [],
  plansStatus: "idle",
  detailStatus: "idle",
};

const noopSubscribe = (): (() => void) => () => undefined;
const readAbsent = (): WebuiBunnySnapshot => ABSENT;

export function useWebuiBunnySnapshot(
  owner: WebuiBunnyOwner | undefined,
): WebuiBunnySnapshot {
  return useSyncExternalStore(
    owner ? owner.subscribe : noopSubscribe,
    owner ? owner.getSnapshot : readAbsent,
    owner ? owner.getSnapshot : readAbsent,
  );
}
