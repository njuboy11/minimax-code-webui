// pair-lab: view projections the WebUI host needs and this kernel generation no
// longer declares.
//
// The Desktop's project views used to live in `view-contract.ts` / `wire.ts`.
// They were dropped here when the project reads moved behind the Desktop HTTP
// controllers, which this repository does not ship. The pairing host still has
// to answer them in process, so they are restored verbatim from the kernel
// generation the WebUI was written against. Nothing else in this package reads
// this file; delete it together with the pairing patch.

import {
  DEFAULT_PROJECT_KEY,
  type ProjectRecord,
  type SessionRecord,
} from "../../service/session-system/index.js";
import type {
  SessionInfoView,
  SessionTreeChildView,
} from "./view-contract.js";
import { toSessionInfoView, toSessionTreeChildView } from "./wire.js";

/** The per-user project state the Desktop keeps next to the project itself. */
export interface ProjectUserState {
  pinned?: boolean;
  hidden?: boolean;
  orderIndex?: number;
  recentAt?: number;
}

/**
 * The Desktop's project view for one project record.
 *
 * `key` is the project identity the phone addresses projects by, so it follows
 * the runtime's own canonical form (`workspace:<dir>`, or the default bucket
 * for a session without a workspace) rather than a second one.
 */
export interface ProjectDetail {
  key: string;
  projectId?: number;
  workspaceDir?: string;
  displayName?: string;
  archived?: boolean;
  latestActivityAt?: number;
  sessionCount?: number;
  state?: ProjectUserState;
  extraDataJson?: string;
  createdAt?: number;
  updatedAt?: number;
}

export function toProjectDetail(project: ProjectRecord): ProjectDetail {
  const workspaceDir = project.workspaceDir ?? undefined;
  return {
    key: workspaceDir ? `workspace:${workspaceDir}` : DEFAULT_PROJECT_KEY,
    projectId: project.projectId,
    ...(workspaceDir ? { workspaceDir } : {}),
    displayName: projectDisplayName(workspaceDir),
    archived: false,
    latestActivityAt: project.latestActivityAtMs,
    sessionCount: project.sessionCount,
    state: {
      pinned: project.pinned,
      hidden: project.hidden,
      orderIndex: project.orderIndex,
      ...(project.recentAtMs === null ? {} : { recentAt: project.recentAtMs }),
    },
    ...(project.extraDataJson ? { extraDataJson: project.extraDataJson } : {}),
    createdAt: project.createdAtMs,
    updatedAt: project.updatedAtMs,
  };
}

/**
 * The user-facing project name: the workspace directory's own name, the way
 * the Desktop names a project. A session without a workspace belongs to the
 * default bucket and has no directory to name.
 */
export function projectDisplayName(workspaceDir: string | undefined): string {
  if (!workspaceDir) return "No project selected";
  const segments = workspaceDir.split(/[\\/]+/).filter((segment) => segment.length > 0);
  return segments[segments.length - 1] ?? workspaceDir;
}

/** A tree node: the session plus the children that hang off it. */
export interface SessionTreeNodeView {
  session: SessionInfoView;
  childSessions: SessionTreeChildView[];
}

export function toSessionTreeNodeView(
  session: SessionRecord,
  childrenByParent: ReadonlyMap<string, readonly SessionRecord[]>,
): SessionTreeNodeView {
  return {
    session: toSessionInfoView(session),
    childSessions: (childrenByParent.get(session.sessionId) ?? []).map(
      toSessionTreeChildView,
    ),
  };
}

/** One project and the sessions that belong to it. */
export interface ProjectSessionGroup {
  project: ProjectDetail;
  sessions: SessionTreeNodeView[];
  hasMoreSessions: boolean;
  nextSessionCursor?: string;
}

/** The Desktop's `ListProjectsResp`: projects, each carrying its own sessions. */
export interface ListProjectsResp {
  projects: ProjectSessionGroup[];
  hasMore: boolean;
  nextCursor?: string;
}
