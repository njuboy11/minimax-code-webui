// pair-lab: the Mini App page-tool and Mini App Agent contracts the WebUI host
// forwards to.
//
// Restored as declarations only. This kernel generation keeps Mini App runtime
// supervision (`application.miniApps`: list / open / stop) and dropped the page
// tool host, the device-permission store and the Mini App Agent application.
// Every member typed here refuses with one sentence at runtime, so a surface
// can show why a control did nothing; the types exist so the pairing host's
// own conversions keep compiling and so an upgrade that reintroduces a
// capability has a shape to fill.
//
// Copied from the kernel generation the WebUI was written against
// (`service/miniapp/tool-*.ts`, `service/miniapp/agent/contracts.ts` and the
// `miniApps` / `miniAppAgent` members of the process-local application
// contract). Nothing else in this package reads this file; delete it together
// with the pairing patch.

import type {
  MiniAppAgentAgents,
  MiniAppAgentModelSelection,
  MiniAppAgentModels,
  MiniAppAgentPermissionDecision,
  MiniAppAgentRunEvent,
  MiniAppAgentRunResult,
  MiniAppAgentSessionContext,
  MiniAppAgentSessions,
} from "@mavis/shared/miniapp-surface";
import type { AskQuestionnaireReplyAnswer } from "@mavis/shared/questionnaire";

/** The package and generation a page's request belongs to. */
export interface PairMiniAppAgentCaller {
  readonly pluginId: string;
  readonly runId: string;
  readonly hostSessionId?: string;
}

/** A watch event: one turn of a Mini App Agent conversation settled. */
export interface PairMiniAppAgentObserveEvent {
  readonly type: "turn.finished";
  readonly sessionId: string;
  readonly turnId: string;
  readonly title: string;
  readonly outcome: string;
}

/** The Mini App Agent application, as the page bridge's host half reaches it. */
export interface PairMiniAppAgentCapability {
  run(input: {
    readonly caller: PairMiniAppAgentCaller;
    readonly text: string;
    readonly sessionId?: string;
    /** Only with a new session: the agent it is created for. */
    readonly agent?: string;
    /** Switches the session to this model before the turn. */
    readonly model?: MiniAppAgentModelSelection;
    readonly signal?: AbortSignal;
    readonly onEvent?: (event: MiniAppAgentRunEvent) => void;
  }): Promise<MiniAppAgentRunResult>;
  models(input: {
    readonly caller: PairMiniAppAgentCaller;
  }): Promise<MiniAppAgentModels>;
  agents(input: {
    readonly caller: PairMiniAppAgentCaller;
  }): Promise<MiniAppAgentAgents>;
  sessions(input: {
    readonly caller: PairMiniAppAgentCaller;
  }): Promise<MiniAppAgentSessions>;
  session(input: {
    readonly caller: PairMiniAppAgentCaller;
    readonly sessionId?: string;
  }): Promise<MiniAppAgentSessionContext | undefined>;
  /** Creates a session bound like a first `run` would, without running a turn. */
  create(input: {
    readonly caller: PairMiniAppAgentCaller;
    readonly agent?: string;
  }): Promise<{ readonly sessionId: string }>;
  /**
   * Watch turns as they settle, for every conversation or one.
   *
   * Long-lived: the promise has no result, it settles when the watch ends.
   * `requestId` is the handle the page cancels with, so it must be unique
   * across watches.
   */
  observe(input: {
    readonly caller: PairMiniAppAgentCaller;
    readonly requestId: string;
    readonly all?: boolean;
    readonly sessionId?: string;
    readonly signal?: AbortSignal;
    readonly onEvent: (event: PairMiniAppAgentObserveEvent) => void;
  }): Promise<void>;
  /** Ends the watch this plugin opened under this id. */
  cancelObserve(input: {
    readonly caller: PairMiniAppAgentCaller;
    readonly requestId: string;
  }): boolean;
  reply(input: {
    readonly caller: PairMiniAppAgentCaller;
    readonly sessionId: string;
    readonly requestId: string;
    readonly decision: MiniAppAgentPermissionDecision;
  }): Promise<void>;
  answer(input: {
    readonly caller: PairMiniAppAgentCaller;
    readonly sessionId: string;
    readonly requestId: string;
    readonly answers: readonly AskQuestionnaireReplyAnswer[];
    /** Switches the session to this model before the continuation turn. */
    readonly model?: MiniAppAgentModelSelection;
    readonly signal?: AbortSignal;
    readonly onEvent?: (event: MiniAppAgentRunEvent) => void;
  }): Promise<MiniAppAgentRunResult>;
  /** Ownership + host check for showing a Mini App session in the host chat's side panel. */
  open(input: {
    readonly caller: PairMiniAppAgentCaller;
    readonly sessionId: string;
  }): Promise<{ readonly sessionId: string; readonly hostSessionId: string }>;
  /** Host reports the side panel now shows / no longer shows a Mini App session. */
  panelOpened(input: {
    readonly sessionId: string;
    readonly hostSessionId: string;
  }): Promise<void>;
  panelClosed(input: {
    readonly sessionId: string;
    readonly hostSessionId: string;
  }): Promise<void>;
}

// --- page tool channel -------------------------------------------------------

/** The three things a page can ask for. */
export type PairMiniAppToolRequestMethod = "list" | "request" | "call";

export interface PairMiniAppToolRunInput {
  readonly pluginId: string;
  /**
   * The running generation the call belongs to. A tool port is bound to one
   * process generation, so a session belongs to a generation, not to a plugin.
   */
  readonly processGeneration?: string;
  readonly method: PairMiniAppToolRequestMethod;
  readonly name?: string;
  readonly names?: readonly string[];
  readonly arguments?: unknown;
  readonly signal?: AbortSignal;
}

export type PairMiniAppToolRuleVerdict = "allow" | "ask" | "deny";

/** A listing as the page receives it. */
export interface PairMiniAppToolListingAnswer {
  readonly tools: readonly {
    readonly name: string;
    readonly description?: string;
    readonly decision: PairMiniAppToolRuleVerdict;
  }[];
}

export interface PairMiniAppToolPermissionOutcome {
  readonly permissions: Readonly<Record<string, PairMiniAppToolRuleVerdict>>;
  /** True when the person could not be asked: the page has to try again later. */
  readonly approvalRequired: boolean;
}

/** A call's answer: the tool's own result, relayed rather than interpreted. */
export interface PairMiniAppToolCallAnswer {
  readonly value: unknown;
}

/** One answer a page's tool channel can give. */
export type PairMiniAppToolAnswer =
  | PairMiniAppToolListingAnswer
  | PairMiniAppToolPermissionOutcome
  | PairMiniAppToolCallAnswer;

export interface PairMiniAppToolApprovalItem {
  readonly name: string;
  readonly kind?: string;
  readonly owner?: string;
  readonly tool?: string;
  readonly argumentsPreview?: string;
}

export type PairMiniAppToolApprovalDecision = "allow" | "deny" | "allowAlways";

/** One prompt a person has not answered yet. */
export interface PairMiniAppToolApprovalPending {
  readonly requestId: string;
  readonly mode: "call" | "request";
  readonly pluginId: string;
  readonly tools: readonly PairMiniAppToolApprovalItem[];
}

/** Declared Mini App permissions of one package with their stored switches. */
export interface PairMiniAppPermissionList {
  readonly pluginId: string;
  readonly source: "local" | "official";
  readonly items: readonly { readonly id: string; readonly enabled: boolean }[];
}
