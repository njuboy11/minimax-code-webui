// pair-lab: the native Design capability port the WebUI host expects.
//
// Restored as a declaration only. This kernel generation runs canvas through
// the Desktop host's HTTP routes and no longer composes an in-process Design
// executor, so nothing in this package implements these interfaces and
// `RuntimeServices` exposes no `designExecution`. The WebUI's Design service
// already fails closed with "This host does not expose native Design
// execution" when the port is absent, which is what a host composed here will
// see. The types are declared so that contract keeps compiling and so an
// upgrade that reintroduces the executor has a shape to fill.
//
// The Agent Turn types below are declared locally for the same reason: this
// generation replaced `service/agent-turn/contracts.ts` and exports no
// equivalent, and the WebUI reads only the members named here.

import type {
  AskQuestionnaireMode,
  AskQuestionnaireReplyAnswer,
  AskQuestionnaireRequest,
} from "@mavis/shared/questionnaire";

export type AgentTurnModelSelection = {
  readonly providerId: string;
  readonly modelId: string;
  readonly variant?: string;
  readonly thinking?: { readonly effort: string };
};

export type AgentTurnRunStatus = "finished" | "error" | "aborted";

/** A narrowing tool selection, applied on the server to the Turn's own profile. */
export interface AgentTurnCapabilitySelection {
  readonly tools?: readonly string[];
  readonly disallowedTools?: readonly string[];
  readonly mcpServers?: readonly string[];
  readonly skills?: readonly string[];
  readonly extensionSkills?: readonly string[];
}

export type AgentTurnPermissionDecision = "allowOnce" | "deny";

export type AgentTurnRunEvent =
  | { readonly type: "run.queued"; readonly sessionId?: string; readonly position: number }
  | {
      readonly type: "turn.started";
      readonly sessionId: string;
      readonly turnId: string;
      readonly model: AgentTurnModelSelection;
    }
  | {
      readonly type: "text.delta";
      readonly sessionId: string;
      readonly turnId: string;
      readonly text: string;
    }
  | {
      readonly type: "message.committed";
      readonly sessionId: string;
      readonly turnId: string;
      readonly text: string;
    }
  | {
      readonly type: "tool.started";
      readonly sessionId: string;
      readonly turnId: string;
      readonly name: string;
    }
  | {
      readonly type: "tool.finished";
      readonly sessionId: string;
      readonly turnId: string;
      readonly name: string;
      readonly ok: boolean;
    }
  | {
      readonly type: "permission.requested";
      readonly sessionId: string;
      readonly turnId?: string;
      readonly requestId: string;
      readonly toolName: string;
      readonly toolInput?: string;
      readonly reason: string;
    }
  | {
      readonly type: "question.requested";
      readonly sessionId: string;
      readonly turnId?: string;
      readonly requestId: string;
      readonly mode: AskQuestionnaireMode;
      readonly request: AskQuestionnaireRequest;
    }
  | {
      readonly type: "turn.finished";
      readonly sessionId: string;
      readonly turnId: string;
      readonly status: AgentTurnRunStatus;
      readonly text?: string;
      readonly error?: { readonly code: string; readonly message: string };
    };

export interface AgentTurnResult {
  /** Set by the consumer that owns the session; the neutral follower does not invent it. */
  readonly sessionId?: string;
  readonly turnId?: string;
  readonly model?: AgentTurnModelSelection;
  readonly status: AgentTurnRunStatus;
  readonly text?: string;
  readonly error?: { readonly code: string; readonly message: string };
  readonly pendingQuestion?: {
    readonly requestId: string;
    readonly mode: AskQuestionnaireMode;
    readonly request: AskQuestionnaireRequest;
  };
}

/** Consumer-owned native Design capability; no Plugin or Mini App identity. */
export interface NativeDesignToolAdapter {
  readonly clientId?: string;
  readonly executionWorkspaceDir: string;
  execute(
    context: {
      readonly sessionId: string;
      readonly turnId: string;
      readonly signal?: AbortSignal;
    },
    input: Readonly<Record<string, unknown>>,
  ): Promise<unknown>;
}

export interface NativeDesignAgentInput {
  readonly text: string;
  readonly sessionId?: string;
  readonly model?: AgentTurnModelSelection;
  /** Server-enforced narrowing for this node execution; never widens the session profile. */
  readonly capabilitySelection?: AgentTurnCapabilitySelection;
}

export interface NativeDesignAgentOptions {
  readonly signal?: AbortSignal;
  readonly onEvent?: (event: AgentTurnRunEvent) => void;
}

export interface NativeDesignExecution {
  readonly agent: {
    models(): Promise<{
      readonly models: readonly {
        readonly providerId: string;
        readonly modelId: string;
        readonly displayName: string;
      }[];
      readonly default: AgentTurnModelSelection;
    }>;
    run(
      input: NativeDesignAgentInput,
      options?: NativeDesignAgentOptions,
    ): Promise<AgentTurnResult>;
    reply(input: {
      readonly sessionId: string;
      readonly requestId: string;
      readonly decision: AgentTurnPermissionDecision;
    }): Promise<unknown>;
    answer(
      input: {
        readonly sessionId: string;
        readonly requestId: string;
        readonly answers: readonly AskQuestionnaireReplyAnswer[];
      },
      options?: NativeDesignAgentOptions,
    ): Promise<AgentTurnResult>;
  };
  readonly hostConnector: {
    list(input?: { readonly signal?: AbortSignal }): Promise<{
      readonly tools: readonly {
        readonly toolRef: string;
        readonly name: string;
        readonly description?: string;
        readonly inputSchema: unknown;
      }[];
      readonly providerFailures: readonly {
        readonly provider: string;
        readonly code: string;
        readonly retryable?: boolean;
      }[];
      readonly partial: boolean;
    }>;
    call(
      toolRef: string,
      input: Readonly<Record<string, unknown>>,
      options?: { readonly signal?: AbortSignal },
    ): Promise<unknown>;
  };
  close(): Promise<void>;
}
