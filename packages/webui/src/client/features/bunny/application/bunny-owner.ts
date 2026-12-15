// The Bunny (AI Chief) owner.
//
// Framework-free — no React, no DOM — so the transitions are testable against a
// scripted port (`packages/webui/AGENTS.md`: no jsdom in this package).
//
// Four facts it has to get right:
//
//   * **A host without Bunny is not an empty workbench.** "This kernel cannot
//     answer" and "Bunny has no Spaces yet" are different answers, and only the
//     second one belongs in the empty state. The first one hides the whole
//     surface: the rail entry, the composer action and the panel itself.
//   * **A refresh keeps the rows on screen.** A read in flight shows the previous
//     list with its own status, because a panel that blanks out every time it
//     re-reads is worse than one that is a little stale.
//   * **The panel's own state has one owner.** Which Space is selected and
//     whether the panel is open are held here and reported to the host from
//     here, so a reopened surface lands where it was and the view only renders.
//   * **An open panel names a Space.** The kernel records an open panel only
//     when the report carries a `spaceId`; without one it stores "closed". So an
//     open panel with nothing selected adopts the first Space it has, and a host
//     with no Spaces at all simply cannot be remembered as open.
import type {
  WebuiBunnyAssignment,
  WebuiBunnyModelPlans,
  WebuiBunnyModelPreset,
  WebuiBunnyModelRef,
  WebuiBunnyRoot,
  WebuiBunnySpace,
  WebuiBunnySpaceDetail,
  WebuiBunnySpaceInput,
} from "../../../../shared/contracts/bunny.js";
import type { BunnyPort } from "../contracts/bunny-port.js";

export type WebuiBunnyAvailability = "probing" | "available" | "unavailable";
export type WebuiBunnyLoadStatus = "idle" | "loading" | "ready" | "error";

export interface WebuiBunnySnapshot {
  /** Whether this host has Bunny at all. Nothing is drawn until it says `available`. */
  readonly availability: WebuiBunnyAvailability;
  readonly root?: WebuiBunnyRoot;
  readonly spaces: readonly WebuiBunnySpace[];
  readonly assignments: readonly WebuiBunnyAssignment[];
  /** The workbench lists' own status; the rows stay the last good ones on a failure. */
  readonly status: WebuiBunnyLoadStatus;
  /** Present when the last read failed. */
  readonly error?: string;
  /** Present when the last mutation failed. */
  readonly actionError?: string;
  /** Whether the workbench body is expanded. */
  readonly panelOpen: boolean;
  /** The Space the panel shows. */
  readonly spaceId?: string;
  /** Whether the host's own view state has been read for this mount. */
  readonly viewStateRestored: boolean;
  /** The Spaces the user pinned; stored on the host, so it follows the reader across devices. */
  readonly pinnedSpaceIds: readonly string[];
  readonly plans?: WebuiBunnyModelPlans;
  readonly plansStatus: WebuiBunnyLoadStatus;
  /** The Space a detail read answered for, and its brief (goal + summary). */
  readonly spaceDetail?: {
    readonly spaceId: string;
    readonly detail: WebuiBunnySpaceDetail;
  };
  readonly detailStatus: WebuiBunnyLoadStatus;
  readonly loadedAtMs?: number;
}

/**
 * What a mutation answered.
 *
 * A failure is a value, so the surface can say why. `kind` separates the two
 * refusals a reader must not confuse: `unavailable` is "the host cannot do this
 * yet" — no preset was ever offered, or the root has no plan to change — and it
 * is said quietly; `failed` is an operation that did not land.
 */
export type WebuiBunnyMutation =
  | { readonly ok: true; readonly space?: WebuiBunnySpace }
  | { readonly ok: false; readonly message: string; readonly kind: "unavailable" | "failed" };

/** What an attempt to reach Bunny's root conversation answered. */
export type WebuiBunnyRootOutcome =
  | { readonly ok: true; readonly root: WebuiBunnyRoot }
  | { readonly ok: false; readonly message: string };

export interface WebuiBunnyOwner {
  readonly subscribe: (listener: () => void) => () => void;
  readonly getSnapshot: () => WebuiBunnySnapshot;
  /** Asks the host for Bunny's root once. Concurrent calls share one request. */
  readonly probe: () => Promise<WebuiBunnyRoot | undefined>;
  /** The root conversation to enter, probed first when it is not known yet. */
  readonly openRoot: () => Promise<WebuiBunnyRootOutcome>;
  /** Reads the Spaces and the open tasks. Concurrent calls share one request. */
  readonly loadWorkbench: () => Promise<void>;
  /** Reads the panel's own state from the host and adopts it. */
  readonly restoreViewState: () => Promise<void>;
  /** Expands or collapses the panel, and records that. */
  readonly setPanelOpen: (open: boolean) => void;
  /** Selects a Space, and records that. */
  readonly selectSpace: (spaceId: string | undefined) => void;
  /** Reads the user's pinned Spaces from the host. */
  readonly loadPinnedSpaces: () => Promise<void>;
  /** Pins or unpins a Space on the host; rolls back the local state when the write fails. */
  readonly togglePinnedSpace: (spaceId: string) => Promise<WebuiBunnyMutation>;
  /** Reads what the root may choose and what it currently matches. */
  readonly loadModelPlans: () => Promise<void>;
  /** Reads one Space's brief (goal + summary). */
  readonly loadSpaceDetail: (spaceId: string) => Promise<void>;
  /** Applies a preset the runtime offered; an empty id clears it. */
  readonly applyPreset: (presetId: string) => Promise<WebuiBunnyMutation>;
  /** Sets the task-model override; `null` clears it. */
  readonly changeTaskModel: (model: WebuiBunnyModelRef | null) => Promise<WebuiBunnyMutation>;
  readonly createSpace: (name: string, goal?: string) => Promise<WebuiBunnyMutation>;
  readonly updateSpace: (
    spaceId: string,
    input: WebuiBunnySpaceInput,
  ) => Promise<WebuiBunnyMutation>;
  readonly dispose: () => void;
}

export const WEBUI_BUNNY_UNAVAILABLE = "当前运行时不支持 Bunny。";
export const WEBUI_BUNNY_READ_FAILED = "读取 Bunny 工作台失败。";
export const WEBUI_BUNNY_FAILED = "操作 Bunny 失败。";
export const WEBUI_BUNNY_NAME_REQUIRED = "事项名称不能为空。";
/** What a pin write says when the host has no place to keep it. */
export const WEBUI_BUNNY_PIN_UNAVAILABLE = "当前运行时不支持保存置顶。";
export const WEBUI_BUNNY_PIN_FAILED = "保存置顶失败。";
/** What the settings page says when the runtime offers nothing to choose from. */
export const WEBUI_BUNNY_NO_PRESETS = "暂时没有可选预设。";

/** The host's own refusal when a preset it never offered is applied. */
const PRESET_UNAVAILABLE_PATTERN = /model preset is unavailable/iu;

export interface CreateWebuiBunnyOwnerOptions {
  readonly port: BunnyPort;
  readonly nowMs?: () => number;
}

const INITIAL: WebuiBunnySnapshot = {
  availability: "probing",
  spaces: [],
  assignments: [],
  status: "idle",
  panelOpen: true,
  viewStateRestored: false,
  pinnedSpaceIds: [],
  plansStatus: "idle",
  detailStatus: "idle",
};

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * The presets a plan carries.
 *
 * The contract names them `modelPresets`, and the harness narrows an absent
 * list to `[]`. A runtime that answers with its own `presets` key instead is
 * read here too, so a plan the kernel did send is never shown as "no presets".
 */
export function readWebuiBunnyModelPresets(
  plans: WebuiBunnyModelPlans | undefined,
): readonly WebuiBunnyModelPreset[] {
  if (!plans) return [];
  const declared = plans.modelPresets;
  if (Array.isArray(declared)) return declared;
  const runtimeOwn = (plans as { readonly presets?: unknown }).presets;
  return Array.isArray(runtimeOwn) ? (runtimeOwn as readonly WebuiBunnyModelPreset[]) : [];
}

export function createWebuiBunnyOwner(
  options: CreateWebuiBunnyOwnerOptions,
): WebuiBunnyOwner {
  const nowMs = options.nowMs ?? Date.now;
  const port = options.port;
  const listeners = new Set<() => void>();
  let snapshot: WebuiBunnySnapshot = INITIAL;
  let disposed = false;
  let probeInFlight: Promise<WebuiBunnyRoot | undefined> | undefined;
  let workbenchInFlight: Promise<void> | undefined;
  let plansInFlight: Promise<void> | undefined;
  let plansReadSeq = 0;

  const publish = (next: WebuiBunnySnapshot): void => {
    if (disposed) return;
    snapshot = next;
    for (const listener of listeners) listener();
  };

  const probe = (): Promise<WebuiBunnyRoot | undefined> => {
    if (snapshot.root) return Promise.resolve(snapshot.root);
    if (probeInFlight) return probeInFlight;
    const read = port.getBunnyRoot;
    if (!read) {
      publish({ ...snapshot, availability: "unavailable" });
      return Promise.resolve(undefined);
    }
    probeInFlight = (async () => {
      try {
        const root = await read();
        if (!root?.mainSessionId) {
          publish({ ...snapshot, availability: "unavailable" });
          return undefined;
        }
        publish({ ...snapshot, availability: "available", root });
        return root;
      } catch {
        // A kernel without Bunny refuses the read. That is the answer the whole
        // surface is hidden on, and it is not an error the reader has to see.
        publish({ ...snapshot, availability: "unavailable" });
        return undefined;
      } finally {
        probeInFlight = undefined;
      }
    })();
    return probeInFlight;
  };

  const ensureRoot = async (): Promise<WebuiBunnyRoot | undefined> => {
    const root = await probe();
    return root ?? (snapshot.availability === "available" ? snapshot.root : undefined);
  };

  /** Records the panel's state. A refusal is the host's business, not the reader's. */
  const report = (panelOpen: boolean, spaceId: string | undefined): void => {
    const write = port.reportBunnyViewState;
    if (!write) return;
    void write({ panelOpen, ...(spaceId === undefined ? {} : { spaceId }) }).catch(
      () => undefined,
    );
  };

  /**
   * An open panel names a Space.
   *
   * The kernel stores an open panel only when the report carries a `spaceId`, so
   * a panel that is open with nothing selected adopts the first Space it has and
   * records that. With no Spaces at all there is nothing to name, and the host
   * keeps its own answer ("closed").
   */
  const adoptSpaceForOpenPanel = (): void => {
    if (!snapshot.panelOpen || snapshot.spaceId !== undefined) return;
    const first = snapshot.spaces[0];
    if (!first) return;
    publish({ ...snapshot, spaceId: first.id });
    report(snapshot.panelOpen, first.id);
  };

  const loadWorkbench = (): Promise<void> => {
    if (workbenchInFlight) return workbenchInFlight;
    const readSpaces = port.listBunnySpaces;
    const readAssignments = port.listBunnyAssignments;
    if (!readSpaces && !readAssignments) {
      publish({ ...snapshot, status: "error", error: WEBUI_BUNNY_UNAVAILABLE });
      return Promise.resolve();
    }
    publish({ ...snapshot, status: "loading" });
    workbenchInFlight = (async () => {
      try {
        const [spaces, assignments] = await Promise.all([
          readSpaces ? readSpaces() : Promise.resolve(snapshot.spaces),
          readAssignments ? readAssignments() : Promise.resolve(snapshot.assignments),
        ]);
        const nextSpaces = spaces ?? [];
        // A Space the panel had selected and the runtime no longer keeps is not
        // a selection any more: keeping it would leave the list highlighting a
        // row that is not there.
        const selected = snapshot.spaceId;
        const stillThere = selected !== undefined && nextSpaces.some((space) => space.id === selected);
        publish({
          ...snapshot,
          status: "ready",
          spaces: nextSpaces,
          assignments: assignments ?? [],
          ...(selected !== undefined && !stillThere ? { spaceId: undefined } : {}),
          loadedAtMs: nowMs(),
        });
        adoptSpaceForOpenPanel();
      } catch (error) {
        publish({
          ...snapshot,
          status: "error",
          error: messageOf(error, WEBUI_BUNNY_READ_FAILED),
        });
      } finally {
        workbenchInFlight = undefined;
      }
    })();
    return workbenchInFlight;
  };

  const loadSpaceDetail = (spaceId: string): Promise<void> => {
    const read = port.getBunnySpace;
    if (!read) {
      publish({ ...snapshot, detailStatus: "error" });
      return Promise.resolve();
    }
    publish({ ...snapshot, detailStatus: "loading" });
    return (async () => {
      try {
        const detail = await read({ spaceId });
        publish({ ...snapshot, detailStatus: "ready", spaceDetail: { spaceId, detail } });
      } catch {
        // The list keeps whatever it has; the detail page says it could not read.
        publish({ ...snapshot, detailStatus: "error" });
      }
    })();
  };

  const loadPinnedSpaces = async (): Promise<void> => {
    const read = port.getBunnyPinnedSpaces;
    if (!read) return;
    try {
      const ids = await read();
      publish({
        ...snapshot,
        pinnedSpaceIds: Array.isArray(ids)
          ? [...new Set(ids.filter((id): id is string => typeof id === "string" && id.length > 0))]
          : [],
      });
    } catch {
      // A pin read that failed leaves the current pins on screen; toggling still
      // reports its own failure through the returned mutation.
    }
  };

  const restoreViewState = async (): Promise<void> => {
    const read = port.getBunnyViewState;
    if (!read) {
      publish({ ...snapshot, viewStateRestored: true });
      return;
    }
    try {
      const state = await read();
      publish({
        ...snapshot,
        viewStateRestored: true,
        // The host's answer is the whole answer: a state that names no Space
        // leaves none selected here either, rather than keeping a selection the
        // host never stored.
        ...(state ? { panelOpen: state.panelOpen, spaceId: state.spaceId } : {}),
      });
    } catch {
      publish({ ...snapshot, viewStateRestored: true });
    }
  };

  const loadModelPlans = (): Promise<void> => {
    if (plansInFlight) return plansInFlight;
    const read = port.getBunnyModelPlans;
    if (!read) {
      publish({ ...snapshot, plansStatus: "error" });
      return Promise.resolve();
    }
    const seq = ++plansReadSeq;
    const request = (async () => {
      const root = await ensureRoot();
      if (!root) {
        if (seq === plansReadSeq) publish({ ...snapshot, plansStatus: "error" });
        return;
      }
      if (seq === plansReadSeq) publish({ ...snapshot, plansStatus: "loading" });
      try {
        const plans = await read({ sessionId: root.mainSessionId });
        if (seq !== plansReadSeq) return;
        publish({
          ...snapshot,
          plansStatus: "ready",
          plans: {
            ...plans,
            modelPresets: readWebuiBunnyModelPresets(plans),
            taskModel: plans.taskModel ?? null,
          },
        });
      } catch {
        if (seq === plansReadSeq) publish({ ...snapshot, plansStatus: "error" });
      } finally {
        plansInFlight = undefined;
      }
    })();
    plansInFlight = request;
    return request;
  };

  /**
   * Read the plans again after a write.
   *
   * A read that was already in flight when the write landed can only carry the
   * pre-write plan. Let it settle first, then issue a fresh read, so the
   * settings page shows the saved task model instead of the stale join.
   */
  const reloadModelPlans = async (): Promise<void> => {
    if (plansInFlight) await plansInFlight;
    await loadModelPlans();
  };

  const unavailable = (): WebuiBunnyMutation => {
    publish({ ...snapshot, actionError: WEBUI_BUNNY_NO_PRESETS });
    return { ok: false, message: WEBUI_BUNNY_NO_PRESETS, kind: "unavailable" };
  };

  const failed = (message: string): WebuiBunnyMutation => {
    publish({ ...snapshot, actionError: message });
    return { ok: false, message, kind: "failed" };
  };

  const mutate = async (
    run: (() => Promise<WebuiBunnySpace | { readonly success?: boolean }>) | undefined,
    after: () => Promise<void>,
  ): Promise<WebuiBunnyMutation> => {
    if (!run) {
      const message = WEBUI_BUNNY_UNAVAILABLE;
      publish({ ...snapshot, actionError: message });
      return { ok: false, message, kind: "unavailable" };
    }
    try {
      const answer = await run();
      // A `success: false` is the kernel's own "there is no plan to change", not
      // a failed operation: the settings page says it quietly.
      if (
        answer &&
        typeof answer === "object" &&
        "success" in answer &&
        (answer as { readonly success?: boolean }).success === false
      ) {
        return unavailable();
      }
      await after();
      publish({ ...snapshot, actionError: undefined });
      const record = answer as Partial<WebuiBunnySpace>;
      return record && typeof record.id === "string"
        ? { ok: true, space: record as WebuiBunnySpace }
        : { ok: true };
    } catch (error) {
      const message = messageOf(error, WEBUI_BUNNY_FAILED);
      if (PRESET_UNAVAILABLE_PATTERN.test(message)) return unavailable();
      return failed(message);
    }
  };

  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => snapshot,
    probe,
    openRoot: async () => {
      const root = await ensureRoot();
      if (!root) return { ok: false, message: WEBUI_BUNNY_UNAVAILABLE };
      return { ok: true, root };
    },
    loadWorkbench,
    loadPinnedSpaces,
    restoreViewState,
    setPanelOpen: (open) => {
      if (open === snapshot.panelOpen) return;
      // Opening with nothing selected names the first Space the panel has, in
      // the same publish as the open itself, so exactly one report is recorded.
      const first = open && snapshot.spaceId === undefined ? snapshot.spaces[0] : undefined;
      publish({
        ...snapshot,
        panelOpen: open,
        ...(first === undefined ? {} : { spaceId: first.id }),
      });
      report(snapshot.panelOpen, snapshot.spaceId);
    },
    selectSpace: (spaceId) => {
      if (spaceId === snapshot.spaceId) return;
      publish({ ...snapshot, ...(spaceId === undefined ? {} : { spaceId }) });
      report(snapshot.panelOpen, spaceId);
    },
    loadModelPlans,
    loadSpaceDetail,
    applyPreset: async (presetId) => {
      const write = port.applyBunnyModelPreset;
      const root = await ensureRoot();
      if (!write || !root) return unavailable();
      // A preset the runtime never offered is not sent: the kernel refuses it
      // with "Model preset is unavailable", and the page has nothing to pick.
      const offered = readWebuiBunnyModelPresets(snapshot.plans).some(
        (preset) => preset.id === presetId,
      );
      if (!offered) return unavailable();
      return mutate(() => write({ sessionId: root.mainSessionId, presetId }), reloadModelPlans);
    },
    changeTaskModel: async (model) => {
      const write = port.changeBunnyTaskModel;
      if (!write) return unavailable();
      return mutate(() => write({ model }), reloadModelPlans);
    },
    togglePinnedSpace: async (spaceId) => {
      const write = port.setBunnyPinnedSpaces;
      if (!write) {
        const message = WEBUI_BUNNY_PIN_UNAVAILABLE;
        publish({ ...snapshot, actionError: message });
        return { ok: false, message, kind: "unavailable" };
      }
      const previous = snapshot.pinnedSpaceIds;
      const next = previous.includes(spaceId)
        ? previous.filter((id) => id !== spaceId)
        : [...previous, spaceId];
      publish({ ...snapshot, pinnedSpaceIds: next, actionError: undefined });
      try {
        const saved = await write({ spaceIds: next });
        publish({
          ...snapshot,
          pinnedSpaceIds: Array.isArray(saved) ? saved : next,
          actionError: undefined,
        });
        return { ok: true };
      } catch (error) {
        const message = messageOf(error, WEBUI_BUNNY_PIN_FAILED);
        publish({ ...snapshot, pinnedSpaceIds: previous, actionError: message });
        return { ok: false, message, kind: "failed" };
      }
    },
    createSpace: async (name, goal) => {
      const trimmed = name.trim();
      if (!trimmed) return failed(WEBUI_BUNNY_NAME_REQUIRED);
      const write = port.createBunnySpace;
      return mutate(
        write ? () => write({ name: trimmed, ...(goal === undefined ? {} : { goal }) }) : undefined,
        loadWorkbench,
      );
    },
    updateSpace: async (spaceId, input) => {
      const write = port.updateBunnySpace;
      const name = input.name === undefined ? undefined : input.name.trim();
      if (name !== undefined && !name) return failed(WEBUI_BUNNY_NAME_REQUIRED);
      return mutate(
        write
          ? () =>
              write({
                spaceId,
                ...(name === undefined ? {} : { name }),
                ...(input.goal === undefined ? {} : { goal: input.goal }),
              })
          : undefined,
        loadWorkbench,
      );
    },
    dispose: () => {
      disposed = true;
      listeners.clear();
    },
  };
}
