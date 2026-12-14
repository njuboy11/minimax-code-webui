/** The Session facts a dispatched-task read carries, structurally typed. */
interface CliDispatchedTaskSessionRecord {
  readonly sessionId: string;
  readonly agentName: string;
  readonly title?: string | null;
  readonly sessionType: 'root' | 'branch';
  readonly sessionKind?: string;
  readonly purpose?: string;
  readonly archived?: boolean;
  readonly workspaceDir?: string;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
  readonly status: string;
  readonly errorMessage?: string;
}

/**
 * The delivered-file catalog, narrowed to what a terminal surface lists.
 *
 * `spaceId` lists one space's library; `sessionId` lists what a single Session
 * delivered, which is how a dispatched task's output is read back.
 */
export interface CliArtifactQuery {
  readonly limit?: number;
  readonly cursor?: string;
  readonly spaceId?: string;
  readonly sessionId?: string;
}

interface CliArtifact {
  readonly id: string;
  readonly name: string;
  readonly path: string;
  readonly extension: string;
  readonly category: string;
  readonly sessionId: string;
  readonly sessionTitle: string;
  readonly workspaceDir: string;
  readonly deliveredAtMs: number;
  readonly spaceId?: string;
}

export interface CliArtifactPage {
  readonly artifacts: readonly CliArtifact[];
  readonly hasMore: boolean;
  readonly nextCursor?: string;
  /** True while older messages are still being indexed; the page is then partial. */
  readonly indexing: boolean;
  readonly indexErrorCount: number;
  readonly spaces: readonly {
    readonly id: string;
    readonly name: string;
    readonly count: number;
  }[];
}

type CliBunnyAssignmentState =
  | 'queued'
  | 'running'
  | 'completed'
  | 'failed'
  | 'stopped'
  | 'waiting_approval'
  | 'waiting_answer'
  | 'review_failed';

export interface CliBunnyAssignmentPort {
  /**
   * Every task this agent dispatched that is not archived, open and closed alike, newest first.
   * The shape is the runtime's own status; what an external host reads of it is narrowed here.
   */
  list(
    agentName: string,
    limit?: number,
  ): Promise<
    readonly {
      session: {
        sessionId: string;
        title?: string | null;
        createdAtMs: number;
        updatedAtMs: number;
      };
      assignment?: {
        goal?: string;
        doneWhen?: readonly string[];
        userWords?: string;
        completion?: {
          state: string;
          by: string;
          at: number;
          reason?: string;
          summary?: string;
          artifacts?: readonly string[];
        };
      };
      state: CliBunnyAssignmentState;
      worklineId?: string;
      projectName?: string;
      pendingPermissionCount?: number;
      pendingQuestionCount?: number;
      waitingDetail?: string;
      turnStartedAt?: number;
      turnEndedAt?: number;
      errorMessage?: string;
      artifactCount?: number;
      reportPending?: boolean;
      reviewing?: boolean;
      verdictReviewing?: boolean;
      awaitingConclusion?: boolean;
      stalled?: boolean;
      stallReason?: string;
      activity?: { kind: string; target?: string; at: number };
    }[]
  >;
  /** The coordinator Session that dispatched this one, or undefined when it runs no task. */
  assignerSessionOf(sessionId: string): Promise<string | undefined>;
  /** Tasks these assigner Sessions dispatched, open first, newest assigned first. */
  listDispatched(
    assignerSessionIds: readonly string[],
    limit?: number,
  ): Promise<
    readonly {
      sessionId: string;
      assignerSessionId: string;
      session: CliDispatchedTaskSessionRecord;
      completionState?: 'completed' | 'failed' | 'stopped';
    }[]
  >;
}

interface CliArtifactCatalogPort {
  list(query: CliArtifactQuery): Promise<CliArtifactPage>;
}

export interface CliSessionSystemPort {
  readonly artifactCatalog?: CliArtifactCatalogPort;
}

export interface CliBunnySpace {
  readonly id: string;
  readonly name: string;
}

export interface CliBunnyAssignment {
  readonly sessionId: string;
  readonly title: string;
  readonly state: CliBunnyAssignmentState;
  readonly spaceId?: string;
}

// === pair-lab: the wider records an external host's workbench reads. ===

/** One Space as a list row shows it: the record's own goal, projects and timestamps. */
export interface CliBunnySpaceRecord {
  readonly id: string;
  readonly name: string;
  readonly goal?: string;
  readonly projects?: readonly string[];
  readonly createdAt: number;
  readonly updatedAt: number;
}

/** One task Bunny dispatched, as the runtime reports it: what it is, how it is doing, how it closed. */
export interface CliBunnyTask {
  readonly sessionId: string;
  readonly title: string;
  readonly state: CliBunnyAssignmentState;
  readonly spaceId?: string;
  readonly projectName?: string;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
  readonly turnStartedAt?: number;
  readonly turnEndedAt?: number;
  readonly errorMessage?: string;
  readonly waitingDetail?: string;
  readonly pendingPermissionCount?: number;
  readonly pendingQuestionCount?: number;
  readonly artifactCount?: number;
  readonly reportPending?: boolean;
  readonly reviewing?: boolean;
  readonly verdictReviewing?: boolean;
  readonly awaitingConclusion?: boolean;
  readonly stalled?: boolean;
  readonly stallReason?: string;
  readonly activity?: { readonly kind: string; readonly target?: string; readonly at: number };
  /** What Bunny asked the task to do. */
  readonly goal?: string;
  readonly doneWhen?: readonly string[];
  /** The user's own words that led to the task, as Bunny quoted them. */
  readonly userWords?: string;
  readonly completion?: {
    readonly state: string;
    readonly by: string;
    readonly at: number;
    readonly reason?: string;
    readonly summary?: string;
    /** The files the task delivered, each path once. */
    readonly artifacts?: readonly string[];
  };
}

/** Tasks linked by the authoritative assignment graph, including parentless Sessions. */
export interface CliDispatchedTaskSession {
  readonly assignmentCompletionState?: 'completed' | 'failed' | 'stopped';
  readonly sessionId: string;
  /** The coordinator Session that dispatched this round. */
  readonly assignerSessionId: string;
  readonly agentName: string;
  readonly title?: string;
  readonly sessionType: 'root' | 'branch';
  readonly sessionKind?: string;
  readonly purpose?: string;
  readonly archived?: boolean;
  readonly workspaceDir?: string;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
  readonly status: string;
  readonly errorMessage?: string;
}
