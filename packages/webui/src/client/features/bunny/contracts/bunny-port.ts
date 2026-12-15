// The Bunny (AI Chief) business's transport seam.
//
// Ten members, and every one of them is optional **as a group**: a kernel
// without Bunny has none of them, and a host whose adapter refuses them answers
// with an error rather than with a value. The owner turns both into one stated
// fact — "this host has no Bunny" — and the client then hides the whole surface
// instead of drawing controls that could only fail.
//
// The request and response types are the shared wire DTOs
// (`shared/contracts/bunny.ts`). This file may not name the runtime's own
// shapes: the adapter behind the harness is where the narrowing happens.
import type {
  WebuiBunnyAssignment,
  WebuiBunnyModelPlans,
  WebuiBunnyModelRef,
  WebuiBunnyRoot,
  WebuiBunnySpace,
  WebuiBunnySpaceDetail,
  WebuiBunnySpaceInput,
  WebuiBunnyViewState,
} from "../../../../shared/contracts/bunny.js";

export interface BunnyPort {
  /** Bunny's root conversation; the runtime ensures it exists. */
  readonly getBunnyRoot?: () => Promise<WebuiBunnyRoot>;
  /** The Spaces (事项) Bunny keeps. */
  readonly listBunnySpaces?: () => Promise<readonly WebuiBunnySpace[]>;
  /** One Space with its brief (goal + summary), what a detail page opens on. */
  readonly getBunnySpace?: (request: {
    readonly spaceId: string;
  }) => Promise<WebuiBunnySpaceDetail>;
  /** Every task Bunny dispatched that is not archived — open and closed alike, newest first. */
  readonly listBunnyAssignments?: (request?: {
    readonly agentName?: string;
    readonly limit?: number;
  }) => Promise<readonly WebuiBunnyAssignment[]>;
  /** Whether the workbench panel is open, and which Space it shows. */
  readonly getBunnyViewState?: () => Promise<WebuiBunnyViewState | undefined>;
  /** Records the panel's own state, so a reopened surface lands where it was. */
  readonly reportBunnyViewState?: (request: {
    readonly panelOpen: boolean;
    readonly spaceId?: string;
  }) => Promise<{ readonly success: true }>;
  /** The Spaces the user pinned in the workbench (a server-side user preference). */
  readonly getBunnyPinnedSpaces?: () => Promise<readonly string[]>;
  /** Replaces the pinned Spaces; answers with the stored, deduplicated list. */
  readonly setBunnyPinnedSpaces?: (request: {
    readonly spaceIds: readonly string[];
  }) => Promise<readonly string[]>;
  /** The presets a root may take, the one it matches, and its task-model override. */
  readonly getBunnyModelPlans?: (request: {
    readonly sessionId: string;
  }) => Promise<WebuiBunnyModelPlans>;
  /** Applies a preset; an empty id clears it and keeps the task model. */
  readonly applyBunnyModelPreset?: (request: {
    readonly sessionId: string;
    readonly presetId: string;
  }) => Promise<{ readonly success: true }>;
  /** The task model the next dispatched task takes; `null` clears the override. */
  readonly changeBunnyTaskModel?: (request: {
    readonly model?: WebuiBunnyModelRef | null;
  }) => Promise<{ readonly success: boolean }>;
  readonly createBunnySpace?: (request: {
    readonly name: string;
    readonly goal?: string;
  }) => Promise<WebuiBunnySpace>;
  readonly updateBunnySpace?: (
    request: WebuiBunnySpaceInput & { readonly spaceId: string },
  ) => Promise<WebuiBunnySpace>;
}
