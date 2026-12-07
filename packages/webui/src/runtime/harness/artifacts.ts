// The artifact catalog (交付物).
//
// One capability, one adapter: the runtime's `cliService.listArtifacts` reads
// the session system's catalog, which a host without `sessionSystem` does not
// have at all. The refusal is said here rather than left to a `TypeError`, for
// the same reason the advisor's is — the client reads "this build cannot do it"
// and hides the section instead of drawing an empty one.
import type { WebuiHarnessPort } from "../port.js";
import type { WebuiRuntimeHostHandle } from "./host-contract.js";
import { requireCliService } from "./requirements.js";

export function createArtifactsAdapter(
  host: WebuiRuntimeHostHandle,
): Pick<WebuiHarnessPort, "listArtifacts"> {
  return {
    async listArtifacts(request) {
      const cliService = requireCliService(host);
      if (!cliService.listArtifacts)
        throw new Error("当前运行时不支持交付物列表。");
      const page = await cliService.listArtifacts(request);
      // Projected rather than forwarded: the runtime's row carries the message
      // id, the delivery origin and the file's on-disk status, none of which
      // this surface draws. The wire states the closed set the panel reads.
      return {
        artifacts: page.artifacts.map((artifact) => ({
          id: artifact.id,
          name: artifact.name,
          path: artifact.path,
          extension: artifact.extension,
          category: artifact.category,
          sessionId: artifact.sessionId,
          sessionTitle: artifact.sessionTitle,
          workspaceDir: artifact.workspaceDir,
          deliveredAtMs: artifact.deliveredAtMs,
          ...(artifact.spaceId ? { spaceId: artifact.spaceId } : {}),
        })),
        hasMore: page.hasMore,
        ...(page.nextCursor ? { nextCursor: page.nextCursor } : {}),
        indexing: page.indexing,
        indexErrorCount: page.indexErrorCount,
      };
    },
  };
}
