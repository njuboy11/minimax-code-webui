// The deliverables (交付物) the runtime's artifact catalog lists.
//
// Mirrors the runtime's `CliArtifact` / `CliArtifactPage`
// (`local-runtime-v2/src/local/cli-contract.ts`), which `listArtifacts`
// answers with. The runtime's shape is the source of truth; this is the wire's
// closed statement of it, so a misspelling here fails the typecheck instead of
// rendering a row that opens nothing.
//
// `spaces` is left out on purpose: the panel groups by the delivering Session
// (a space is a Bunny concept this surface does not draw), and a wire field no
// client reads is a field that can drift from the runtime unnoticed.

/** One delivered file or link. */
export interface WebuiArtifact {
  readonly id: string;
  /** What the delivery called it; the file's own basename when it said nothing. */
  readonly name: string;
  /** Absolute, already resolved against the workspace by the runtime. */
  readonly path: string;
  /** Lower-case, without the dot. Empty for a link. */
  readonly extension: string;
  /** The runtime's file-kind bucket (`document`, `image`, `link`, `other`, …). */
  readonly category: string;
  readonly sessionId: string;
  /** Empty when the delivering Session has no title. */
  readonly sessionTitle: string;
  readonly workspaceDir: string;
  readonly deliveredAtMs: number;
  readonly spaceId?: string;
}

/** One page of the catalog, newest delivery first. */
export interface WebuiArtifactPage {
  readonly artifacts: readonly WebuiArtifact[];
  readonly hasMore: boolean;
  readonly nextCursor?: string;
  /** True while older messages are still being indexed; the page is then partial. */
  readonly indexing: boolean;
  readonly indexErrorCount: number;
}
