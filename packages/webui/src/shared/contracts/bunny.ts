/**
 * The Bunny surfaces the WebUI drives, as wire shapes.
 *
 * Bunny ("AI Chief") is a built-in agent: a conversation created with that
 * agent is its long-lived main conversation, and the work it dispatches hangs
 * off it as Spaces (事项) and Assignments (任务). These types are what the
 * browser sees; the runtime's own shapes are wider and are narrowed in
 * `runtime/harness/bunny.ts`.
 */

/** The agent name a Session is created with to become a Bunny conversation. */
export const WEBUI_BUNNY_AGENT_NAME = "bunny";

/** Bunny's root conversation: the agent name and the Session that is its root. */
export interface WebuiBunnyRoot {
  readonly agentName: string;
  readonly mainSessionId: string;
}

/**
 * One Space (事项). `listBunnySpaces` answers id + name only; a write answers
 * the saved record, so the goal and timestamps are optional here.
 */
export interface WebuiBunnySpace {
  readonly id: string;
  readonly name: string;
  readonly goal?: string;
  readonly createdAt?: number;
  readonly updatedAt?: number;
}

/** One task Bunny dispatched, as the runtime reports it. */
export interface WebuiBunnyAssignment {
  readonly sessionId: string;
  readonly title: string;
  /** The runtime's own assignment state; a closed set the runtime owns. */
  readonly state: string;
  readonly spaceId?: string;
}

/** The workbench panel's own state: open or closed, and which Space it shows. */
export interface WebuiBunnyViewState {
  readonly panelOpen: boolean;
  readonly spaceId?: string;
  readonly reportedAtMs: number;
}

/** A model Bunny runs with, as the presets and the task-model override name it. */
export interface WebuiBunnyModelRef {
  readonly providerId: string;
  readonly modelId: string;
  readonly variant?: string;
  readonly effort?: string;
  readonly contextLimit?: number;
}

/**
 * One preset: the coordinator model Bunny talks with and the task model it
 * dispatches with. `labels` is the runtime's own display text per locale.
 */
export interface WebuiBunnyModelPreset {
  readonly id: string;
  readonly labels: Readonly<Record<string, string>>;
  readonly coordinator: WebuiBunnyModelRef;
  readonly task: WebuiBunnyModelRef;
  /** False when a model the preset names is not in this runtime's catalogue. */
  readonly available: boolean;
}

/** What a root may choose, and what it currently matches. */
export interface WebuiBunnyModelPlans {
  readonly modelPresets: readonly WebuiBunnyModelPreset[];
  /** Absent when the root matches no preset (a custom selection, or none). */
  readonly modelPresetId?: string;
  /** The task model override; absent when the root dispatches with the preset's. */
  readonly taskModel?: WebuiBunnyModelRef | null;
}

/** What a Space write may change. A create needs the name; an update may omit both. */
export interface WebuiBunnySpaceInput {
  readonly name?: string;
  readonly goal?: string;
}
