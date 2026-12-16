// SessionRail — the rail listing projects + recent sessions.
//
// The grouping/labelling/search rules live in
// `features/sessions/projection/rail-groups.ts`; a project's expansion and
// the row context menu (`rail-context-menu.tsx`) and the activity meta line
// (`session-activity-meta.tsx`). What stays here is the two list surfaces and
// the state they own.

import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactElement,
} from "react";
import {
  WebuiIconContextArchive,
  WebuiIconContextCopy,
  WebuiIconContextExport,
  WebuiIconContextFeedback,
  WebuiIconContextFork,
  WebuiIconContextPin,
  WebuiIconContextRename,
  WebuiIconContextTrash,
  WebuiIconFolder,
} from "../../../shell/icons.js";
import { type WebuiContextMenuItem } from "../../../ui/ContextMenu.js";
import { WebuiButton } from "../../../ui/button.js";
import { WebuiDialog, WebuiDialogActions } from "../../../ui/dialog.js";
import { useWebuiBrowserCapabilities } from "../../../bindings/browser-capabilities.js";
import type {
  WebuiClientSession,
  WebuiClientSessionPage,
  WebuiClientSessionTreePage,
  WebuiClientProject,
} from "../contracts/session-view.js";
import { workspaceProjectName } from "../../workspace/projection/workspace-name.public.js";
import { ProjectList } from "./ProjectList.js";
import { RailContextMenu } from "./rail-context-menu.js";
import { RailRow } from "./RailRow.js";
import {
  PROJECT_SESSION_BATCH_SIZE,
  PROJECT_GROUP_BATCH_SIZE,
  WEBUI_UNASSIGNED_PROJECT_KEY,
  filterWebuiSessionsByQuery,
  filterWebuiProjectsByQuery,
  groupWebuiSessionsByWorkspace,
  moveWebuiProjectKey,
  resolveDefaultExpandedProjectKey,
  sortWebuiProjects,
  type WebuiProjectDropPosition,
  type WebuiProjectGroup,
} from "../projection/rail-groups.js";
import {
  webuiRailMenuFor,
  type WebuiRailMenuEntry,
  type WebuiRailMenuSubject,
} from "../projection/rail-menu.js";
import { type WebuiSessionActivityMap } from "../projection/session-activity.js";
import { useRailContextMenu } from "../bindings/use-rail-context-menu.js";
import { SessionFeedbackDialog } from "./SessionFeedbackDialog.js";
import type { WebuiRailSection } from "../../../platform/sidebar-preferences.js";
import type { WebuiRailDragItem } from "../projection/rail-drag.js";

/**
 * What the rail-menu wiring needs, gathered from the component's props and the
 * subject being opened for. `session` and `project` are optional because the two
 * menus use disjoint halves of it; each wiring entry reads the one its subject
 * supplies.
 */
interface RailMenuHandlers {
  readonly session?: WebuiClientSession;
  readonly project?: WebuiProjectGroup;
  readonly pinned: boolean;
  readonly archived: boolean;
  readonly hasWorkspaceDir: boolean;
  readonly onToggleSessionPin?: (session: WebuiClientSession) => void;
  readonly onRenameSession?: (session: WebuiClientSession) => void;
  readonly onArchiveSession?: (session: WebuiClientSession) => void;
  readonly onClearSession?: (session: WebuiClientSession) => void;
  readonly onForkSession?: (
    session: WebuiClientSession,
    worktree: boolean,
  ) => void;
  readonly onCopySession?: (
    session: WebuiClientSession,
    kind: "sessionId" | "workspaceDir",
  ) => void;
  readonly onExportSession?: (session: WebuiClientSession) => void;
  readonly onFeedbackSession?: (session: WebuiClientSession) => void;
  readonly onDeleteSession?: (session: WebuiClientSession) => void;
  readonly onRenameProject?: (project: WebuiProjectGroup) => void;
  readonly onToggleProjectPin?: (project: WebuiProjectGroup) => void;
  readonly onArchiveProject?: (project: WebuiProjectGroup) => void;
  readonly onRemoveProject?: (project: WebuiProjectGroup) => void;
}

function WebuiProjectListView({
  page,
  treePage,
  projectRecords,
  query,
  loading,
  onLoadMore,
  selectedSessionId,
  onProjectSelect,
  onCreateTaskInProject,
  error,
  projectLoadError,
  pinnedSessions,
  pinnedProjects,
  projectNames,
  teamModeLabel,
  onRenameProject,
  onToggleProjectPin,
  onArchiveProject,
  onRemoveProjects,
  railSections = [],
  pinnedOrder = [],
  hiddenProjects,
  projectOrder = [],
  onSaveProjectOrder,
  onRenameRailSection,
  onDeleteRailSection,
  onRemoveSessionFromSection,
  onDropRailItem,
  onPinSessionToPinnedSection,
  onRenameSession,
  onToggleSessionPin,
  onArchiveSession,
  onClearSession,
  onForkSession,
  onCopySession,
  onExportSession,
  onDeleteSession,
  activity,
  now,
}: {
  readonly page: WebuiClientSessionPage;
  readonly treePage?: WebuiClientSessionTreePage;
  readonly projectRecords?: readonly WebuiClientProject[];
  readonly query?: string;
  readonly loading: boolean;
  readonly onLoadMore?: () => void;
  readonly selectedSessionId?: string;
  readonly onProjectSelect?: (workspaceDir?: string) => void;
  readonly onCreateTaskInProject?: (project: WebuiProjectGroup) => void;
  readonly error?: string;
  readonly projectLoadError?: string;
  readonly pinnedSessions?: Readonly<Record<string, boolean>>;
  readonly pinnedProjects?: Readonly<Record<string, boolean>>;
  readonly projectNames?: Readonly<Record<string, string>>;
  readonly onRenameProject?: (project: WebuiProjectGroup) => void;
  readonly onToggleProjectPin?: (project: WebuiProjectGroup) => void;
  readonly onArchiveProject?: (project: WebuiProjectGroup) => void;
  readonly onRemoveProjects?: (projects: readonly WebuiProjectGroup[]) => void;
  /** Self-made rail sections, pinned order and hidden projects (browser-local). */
  readonly railSections?: readonly WebuiRailSection[];
  readonly pinnedOrder?: readonly string[];
  readonly hiddenProjects?: Readonly<Record<string, boolean>>;
  /** The person's dragged project order, saved browser-locally. */
  readonly projectOrder?: readonly string[];
  readonly onSaveProjectOrder?: (order: readonly string[]) => void;
  readonly onRenameRailSection?: (
    section: WebuiRailSection,
    name: string,
  ) => "renamed" | "duplicate" | "empty";
  readonly onDeleteRailSection?: (section: WebuiRailSection) => void;
  readonly onRemoveSessionFromSection?: (sectionId: string, sessionId: string) => void;
  readonly onDropRailItem?: (
    sectionId: string,
    item: WebuiRailDragItem,
    beforeId?: string,
  ) => void;
  readonly onPinSessionToPinnedSection?: (sessionId: string, beforeId?: string) => void;
  readonly onRenameSession?: (session: WebuiClientSession) => void;
  readonly onToggleSessionPin?: (session: WebuiClientSession) => void;
  readonly onArchiveSession?: (session: WebuiClientSession) => void;
  readonly onClearSession?: (session: WebuiClientSession) => void;
  readonly onForkSession?: (
    session: WebuiClientSession,
    createIsolatedWorktree: boolean,
  ) => void;
  readonly onCopySession?: (
    session: WebuiClientSession,
    value: "workspaceDir" | "sessionId",
  ) => void;
  readonly onExportSession?: (session: WebuiClientSession) => void;
  readonly onDeleteSession?: (session: WebuiClientSession) => void;
  /** Per-session running state and last-activity, for the row's right-hand end. */
  readonly activity?: WebuiSessionActivityMap;
  readonly now?: number;
  /**
   * The Agent Team badge's tooltip, injected by the composition root. A view may
   * not read the platform adapter that holds the team-mode choice, so whoever
   * renders the rail passes the label in.
   */
  readonly teamModeLabel?: string;
}): ReactElement {
  // Build a lookup from parent session id to its child sessions. When
  // `treePage` is provided, this lets the rail render child sessions under
  // each root.
  const childrenByParentId = useMemo(() => {
    const map = new Map<string, readonly WebuiClientSession[]>();
    if (!treePage) return map;
    for (const node of treePage.sessions) {
      if (node.childSessions.length > 0) {
        map.set(node.session.sessionId, node.childSessions);
      }
    }
    return map;
  }, [treePage]);
  const projects = useMemo(() => {
    const hidden = hiddenProjects ?? {};
    const grouped = projectRecords
      ? (() => {
          const sessionsByWorkspace = new Map<string, WebuiClientSession[]>();
          for (const session of page.sessions) {
            const key = session.isDefaultWorkspace
              ? WEBUI_UNASSIGNED_PROJECT_KEY
              : session.workspaceDir?.trim() || WEBUI_UNASSIGNED_PROJECT_KEY;
            const values = sessionsByWorkspace.get(key) ?? [];
            values.push(session);
            sessionsByWorkspace.set(key, values);
          }
          return projectRecords
            .filter(
              (project) =>
                !project.hidden &&
                !hidden[project.workspaceDir ?? WEBUI_UNASSIGNED_PROJECT_KEY],
            )
            .map((project) => {
              const key =
                project.workspaceDir ?? WEBUI_UNASSIGNED_PROJECT_KEY;
              const sessions = sessionsByWorkspace.get(key) ?? [];
              return {
                key,
                name: workspaceProjectName(project.workspaceDir ?? undefined),
                ...(project.workspaceDir
                  ? { workspaceDir: project.workspaceDir }
                  : {}),
                latestSessionId: sessions[0]?.sessionId ?? "",
                sessionIds: sessions.map(({ sessionId }) => sessionId),
                updatedAt: project.recentAtMs ?? project.latestActivityAtMs,
                pinned: project.pinned,
                projectId: project.projectId,
              };
            });
        })()
      : groupWebuiSessionsByWorkspace(page.sessions).filter(
          (project) => !hidden[project.key],
        );
    return sortWebuiProjects(filterWebuiProjectsByQuery(grouped, query ?? ""), projectOrder);
  }, [page.sessions, projectRecords, query, hiddenProjects, projectOrder]);
  const pinnedProjectGroups = useMemo(
    () => projects.filter((project) => Boolean(pinnedProjects?.[project.key] ?? project.pinned)),
    [projects, pinnedProjects],
  );
  const regularProjectGroups = useMemo(
    () => projects.filter((project) => !Boolean(pinnedProjects?.[project.key] ?? project.pinned)),
    [projects, pinnedProjects],
  );
  const onMoveProject = useCallback(
    (draggedKey: string, targetKey: string, position: WebuiProjectDropPosition) => {
      if (!onSaveProjectOrder) return;
      const namedRegularKeys = regularProjectGroups
        .map((project) => project.key)
        .filter((key) => key !== WEBUI_UNASSIGNED_PROJECT_KEY);
      if (!namedRegularKeys.includes(draggedKey)) return;
      const nextRegular = moveWebuiProjectKey(namedRegularKeys, draggedKey, targetKey, position);
      if (nextRegular.every((key, index) => key === namedRegularKeys[index])) return;
      const trailingNamedKeys = projects
        .map((project) => project.key)
        .filter((key) => key !== WEBUI_UNASSIGNED_PROJECT_KEY && !nextRegular.includes(key));
      onSaveProjectOrder([...nextRegular, ...trailingNamedKeys]);
    },
    [onSaveProjectOrder, projects, regularProjectGroups],
  );
  const pinnedSessionRows = useMemo(() => {
    const order = new Map(pinnedOrder.map((sessionId, index) => [sessionId, index]));
    return [...filterWebuiSessionsByQuery(
      page.sessions.filter((session) => Boolean(pinnedSessions?.[session.sessionId])),
      query ?? "",
    )].sort((left, right) => {
      const leftOrder = order.get(left.sessionId);
      const rightOrder = order.get(right.sessionId);
      if (leftOrder !== undefined && rightOrder !== undefined) {
        return leftOrder - rightOrder;
      }
      if (leftOrder !== undefined) return -1;
      if (rightOrder !== undefined) return 1;
      return right.updatedAt - left.updatedAt;
    });
  }, [page.sessions, pinnedSessions, pinnedOrder, query]);
  const [pinnedSectionExpanded, setPinnedSectionExpanded] = useState(true);
  const [projectSectionExpanded, setProjectSectionExpanded] = useState(true);
  const [expandedProjects, setExpandedProjects] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  // 用户手动折叠过项目后，不再自动展开首个项目。
  const projectExpansionTouched = useRef(false);
  const [expandedSessions, setExpandedSessions] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const sessionExpansionTouched = useRef(false);
  const [visibleProjectSessionCounts, setVisibleProjectSessionCounts] =
    useState<Readonly<Record<string, number>>>({});
  const [visibleProjectCount, setVisibleProjectCount] = useState(PROJECT_GROUP_BATCH_SIZE);
  const [requestedProjects, setRequestedProjects] = useState<ReadonlySet<string>>(() => new Set());
  const requestedCursor = useRef<string | undefined>(undefined);
  const retriedCursor = useRef<string | undefined>(undefined);
  const toggleProjectExpansion = useCallback((projectKey: string) => {
    projectExpansionTouched.current = true;
    requestedCursor.current = undefined;
    setRequestedProjects((current) => new Set(current).add(projectKey));
    setExpandedProjects((current) => {
      const next = new Set(current);
      if (next.has(projectKey)) next.delete(projectKey);
      else next.add(projectKey);
      return next;
    });
  }, []);
  const toggleSessionExpansion = useCallback((sessionId: string) => {
    sessionExpansionTouched.current = true;
    setExpandedSessions((current) => {
      const next = new Set(current);
      if (next.has(sessionId)) next.delete(sessionId);
      else next.add(sessionId);
      return next;
    });
  }, []);
  const showMoreProjectSessions = useCallback((projectKey: string) => {
    setVisibleProjectSessionCounts((current) => ({
      ...current,
      [projectKey]: (current[projectKey] ?? PROJECT_SESSION_BATCH_SIZE) + PROJECT_SESSION_BATCH_SIZE,
    }));
  }, []);
  const menuAttachment = useRailContextMenu();
  const [feedbackSession, setFeedbackSession] = useState<WebuiClientSession | null>(null);
  const [clearSession, setClearSession] = useState<WebuiClientSession | null>(null);
  const [projectsToRemove, setProjectsToRemove] = useState<
    readonly WebuiProjectGroup[] | null
  >(null);
  const requestRemoveProjects = useCallback(
    (targets: readonly WebuiProjectGroup[]) => {
      if (targets.length > 0) setProjectsToRemove(targets);
    },
    [],
  );
  const closeRemoveProjects = useCallback(() => setProjectsToRemove(null), []);
  const openFeedbackSession = useCallback(
    (session: WebuiClientSession) => setFeedbackSession(session),
    [],
  );
  const closeFeedbackSession = useCallback(() => setFeedbackSession(null), []);
  const openClearSession = useCallback(
    (session: WebuiClientSession) => setClearSession(session),
    [],
  );
  const closeClearSession = useCallback(() => setClearSession(null), []);
  const sessionsById = useMemo(
    () => new Map(page.sessions.map((session) => [session.sessionId, session])),
    [page.sessions],
  );

  const contextMenu = menuAttachment.menu;

  /**
   * The host render branch for the rail's context menu. What the menu *is* lives
   * in `projection/rail-menu.ts`; what each declared key *does* — its icon,
   * whether it is enabled, and what it calls — is this one table. A second place
   * that enumerates the items is forbidden, so the two builders below read the
   * registry and nothing here lists a label.
   */
  const railMenuWiring: Readonly<
    Record<
      string,
      {
        readonly icon: (handlers: RailMenuHandlers) => ReactElement;
        readonly enabled: (handlers: RailMenuHandlers) => boolean;
        readonly select?: (handlers: RailMenuHandlers) => () => void;
      }
    >
  > = {
    rename: {
      icon: () => <WebuiIconContextRename />,
      enabled: (h) => Boolean(h.onRenameSession),
      select: (h) => () => h.onRenameSession?.(h.session as WebuiClientSession),
    },
    archive: {
      icon: () => <WebuiIconContextArchive />,
      enabled: (h) => Boolean(h.onArchiveSession),
      select: (h) => () =>
        h.onArchiveSession?.(h.session as WebuiClientSession),
    },
    "clear-conversation": {
      icon: () => <WebuiIconContextTrash />,
      enabled: (h) => Boolean(h.onClearSession),
      select: (h) => () =>
        h.onClearSession?.(h.session as WebuiClientSession),
    },
    "fork-current": {
      icon: () => <WebuiIconContextFork />,
      enabled: (h) => Boolean(h.onForkSession),
      select: (h) => () =>
        h.onForkSession?.(h.session as WebuiClientSession, false),
    },
    "fork-worktree": {
      icon: () => <WebuiIconContextFork />,
      enabled: (h) => Boolean(h.onForkSession),
      select: (h) => () =>
        h.onForkSession?.(h.session as WebuiClientSession, true),
    },
    "show-folder": { icon: () => <WebuiIconFolder />, enabled: () => false },
    copy: { icon: () => <WebuiIconContextCopy />, enabled: () => true },
    "copy-workspace-dir": {
      icon: () => <WebuiIconContextCopy />,
      enabled: (h) => h.hasWorkspaceDir && Boolean(h.onCopySession),
      select: (h) => () =>
        h.onCopySession?.(h.session as WebuiClientSession, "workspaceDir"),
    },
    "copy-session-id": {
      icon: () => <WebuiIconContextCopy />,
      enabled: (h) => Boolean(h.onCopySession),
      select: (h) => () =>
        h.onCopySession?.(h.session as WebuiClientSession, "sessionId"),
    },
    export: {
      icon: () => <WebuiIconContextExport />,
      enabled: (h) => Boolean(h.onExportSession),
      select: (h) => () => h.onExportSession?.(h.session as WebuiClientSession),
    },
    feedback: {
      icon: () => <WebuiIconContextFeedback />,
      enabled: (h) => Boolean(h.onFeedbackSession),
      select: (h) => () => h.onFeedbackSession?.(h.session as WebuiClientSession),
    },
    delete: {
      icon: () => <WebuiIconContextTrash />,
      enabled: (h) => Boolean(h.onDeleteSession),
      select: (h) => () => h.onDeleteSession?.(h.session as WebuiClientSession),
    },
    "rename-project": {
      icon: () => <WebuiIconContextRename />,
      enabled: (h) => Boolean(h.onRenameProject),
      select: (h) => () => h.onRenameProject?.(h.project as WebuiProjectGroup),
    },
    "toggle-pin-project": {
      icon: (h) => <WebuiIconContextPin pinned={h.pinned} />,
      enabled: (h) => Boolean(h.onToggleProjectPin),
      select: (h) => () =>
        h.onToggleProjectPin?.(h.project as WebuiProjectGroup),
    },
    "show-project-in-folder": {
      icon: () => <WebuiIconFolder />,
      enabled: () => false,
    },
    "archive-project-sessions": {
      icon: () => <WebuiIconContextArchive />,
      enabled: (h) => Boolean(h.onArchiveProject),
      select: (h) => () => h.onArchiveProject?.(h.project as WebuiProjectGroup),
    },
    "remove-project": {
      icon: () => <WebuiIconContextTrash />,
      enabled: (h) => Boolean(h.onRemoveProject),
      select: (h) => () => h.onRemoveProject?.(h.project as WebuiProjectGroup),
    },
  };

  const buildRailMenu = (
    subject: WebuiRailMenuSubject,
    handlers: RailMenuHandlers,
  ): readonly WebuiContextMenuItem[] => {
    const render = (entry: WebuiRailMenuEntry): WebuiContextMenuItem => {
      if (entry.kind === "divider") return { kind: "divider", key: entry.key };
      const wiring = railMenuWiring[entry.key];
      const enabled =
        entry.unwired !== true &&
        wiring !== undefined &&
        wiring.enabled(handlers);
      return {
        kind: "item",
        key: entry.key,
        label:
          typeof entry.label === "string"
            ? entry.label
            : (entry.label?.({
                pinned: handlers.pinned,
                archived: handlers.archived,
              }) ?? entry.key),
        ...(wiring ? { icon: wiring.icon(handlers) } : {}),
        ...(entry.danger ? { danger: true } : {}),
        ...(enabled ? {} : { disabled: true }),
        ...(enabled && wiring?.select
          ? { onSelect: wiring.select(handlers) }
          : {}),
        ...(entry.submenu ? { submenu: entry.submenu.map(render) } : {}),
      };
    };
    return webuiRailMenuFor(subject, {
      pinned: handlers.pinned,
      archived: handlers.archived,
    }).map(render);
  };

  const railMenuContext = useRef({
    menuAttachment, buildRailMenu, pinnedSessions, pinnedProjects,
    onToggleSessionPin, onRenameSession, onArchiveSession, onForkSession,
    onCopySession, onExportSession, onFeedbackSession: openFeedbackSession,
    onClearSession: openClearSession,
    onDeleteSession, onRenameProject, onToggleProjectPin, onArchiveProject,
    onRemoveProject: requestRemoveProjects,
  });
  railMenuContext.current = {
    menuAttachment, buildRailMenu, pinnedSessions, pinnedProjects,
    onToggleSessionPin, onRenameSession, onArchiveSession, onForkSession,
    onCopySession, onExportSession, onFeedbackSession: openFeedbackSession,
    onClearSession: openClearSession,
    onDeleteSession, onRenameProject, onToggleProjectPin, onArchiveProject,
    onRemoveProject: requestRemoveProjects,
  };
  const openSessionMenu = useCallback((
    event: MouseEvent<HTMLElement>,
    session: WebuiClientSession,
    isChild = false,
  ) => {
    const context = railMenuContext.current;
    context.menuAttachment.open(
      event,
      context.buildRailMenu(isChild ? "child-session" : "session", {
        session,
        pinned: Boolean(context.pinnedSessions?.[session.sessionId]),
        archived: Boolean(session.archived),
        hasWorkspaceDir: Boolean(session.workspaceDir),
        onToggleSessionPin: context.onToggleSessionPin,
        onRenameSession: context.onRenameSession,
        onArchiveSession: context.onArchiveSession,
        onClearSession: context.onClearSession,
        onForkSession: context.onForkSession,
        onCopySession: context.onCopySession,
        onExportSession: context.onExportSession,
        onFeedbackSession: context.onFeedbackSession,
        onDeleteSession: context.onDeleteSession,
      }),
    );
  }, []);
  const openProjectMenu = useCallback((
    event: MouseEvent<HTMLElement>,
    project: WebuiProjectGroup,
  ) => {
    const context = railMenuContext.current;
    if (!project.workspaceDir) return;
    context.menuAttachment.open(
      event,
      context.buildRailMenu("project", {
        project,
        pinned: Boolean(context.pinnedProjects?.[project.key]),
        archived: false,
        hasWorkspaceDir: true,
        onRenameProject: context.onRenameProject,
        onToggleProjectPin: context.onToggleProjectPin,
        onArchiveProject: context.onArchiveProject,
        onRemoveProject: (project) => context.onRemoveProject?.([project]),
      }),
    );
  }, []);

  useEffect(() => {
    const key = resolveDefaultExpandedProjectKey(
      projects,
      selectedSessionId,
      projectExpansionTouched.current,
    );
    if (!key) return;
    setExpandedProjects((current) => {
      if (current.has(key)) return current;
      return new Set(current).add(key);
    });
  }, [projects, selectedSessionId]);

  useEffect(() => {
    if (!selectedSessionId) return;
    const activeProject = projects.find((project) =>
      project.sessionIds.includes(selectedSessionId),
    );
    if (!activeProject) return;
    setExpandedProjects((current) => {
      if (current.has(activeProject.key)) return current;
      return new Set(current).add(activeProject.key);
    });
  }, [projects, selectedSessionId]);

  useEffect(() => {
    if (!selectedSessionId || !treePage) return;
    const parent = treePage.sessions.find((node) =>
      node.childSessions.some((child) => child.sessionId === selectedSessionId),
    );
    if (!parent) return;
    setExpandedSessions((current) =>
      current.has(parent.session.sessionId)
        ? current
        : new Set(current).add(parent.session.sessionId),
    );
  }, [selectedSessionId, treePage]);

  // Render the automatic initial expansion in the same pass as the project
  // rows. Waiting for the effects below paints the project closed first, then
  // opens it on the next frame, which looks like a flash during rail startup.
  const autoExpandedProjectKey = selectedSessionId
    ? projects.find((project) => project.sessionIds.includes(selectedSessionId))?.key
    : resolveDefaultExpandedProjectKey(projects, undefined, projectExpansionTouched.current);
  const expandedProjectsForRender =
    !projectExpansionTouched.current &&
    autoExpandedProjectKey &&
    !expandedProjects.has(autoExpandedProjectKey)
      ? new Set(expandedProjects).add(autoExpandedProjectKey)
      : expandedProjects;
  // Project records cover the whole catalog, while page.sessions is paginated
  // globally. An explicitly opened project can therefore be empty until later
  // pages arrive. Continue only until it has its first visible batch; remember
  // the cursor so a failed request does not cause an automatic retry loop.
  useEffect(() => {
    if (loading || !page.hasMore || !page.nextCursor || !onLoadMore || query?.trim()) return;
    const needsPage = projects.some((project) =>
      requestedProjects.has(project.key) && expandedProjects.has(project.key) &&
      project.sessionIds.filter((id) => !pinnedSessions?.[id]).length < PROJECT_SESSION_BATCH_SIZE,
    );
    if (!needsPage) return;
    const cursor = page.nextCursor;
    if (requestedCursor.current === cursor) {
      // This cursor was already asked for and the request failed. The failure
      // is on screen now, so one retry is allowed: a user who opened a
      // project must not be left with a silently half-loaded list. A second
      // failure waits for the next expand.
      if (error === undefined || retriedCursor.current === cursor) return;
      retriedCursor.current = cursor;
    } else {
      retriedCursor.current = undefined;
    }
    requestedCursor.current = cursor;
    onLoadMore();
  }, [error, expandedProjects, loading, onLoadMore, page.hasMore, page.nextCursor, pinnedSessions, projects, query, requestedProjects]);
  const selectedChildParentId = selectedSessionId && treePage
    ? treePage.sessions.find((node) =>
        node.childSessions.some((child) => child.sessionId === selectedSessionId),
      )?.session.sessionId
    : undefined;
  const expandedSessionsForRender =
    !sessionExpansionTouched.current &&
    selectedChildParentId &&
    !expandedSessions.has(selectedChildParentId)
      ? new Set(expandedSessions).add(selectedChildParentId)
      : expandedSessions;

  return (
    <section data-webui-project-list="true" aria-busy={loading || undefined}>
      <ProjectList
        projects={regularProjectGroups}
        pinnedProjectGroups={pinnedProjectGroups}
        pinnedSessions={pinnedSessionRows}
        pinnedSectionExpanded={pinnedSectionExpanded}
        projectSectionExpanded={projectSectionExpanded}
        projectLoading={loading}
        hasMoreProjects={
          regularProjectGroups.length > visibleProjectCount ||
          (page.hasMore && Boolean(onLoadMore))
        }
        visibleProjectCount={visibleProjectCount}
        onTogglePinnedSection={() => setPinnedSectionExpanded((expanded) => !expanded)}
        onToggleProjectSection={() => setProjectSectionExpanded((expanded) => !expanded)}
        onShowMoreProjects={() => {
          setVisibleProjectCount((current) => current + PROJECT_GROUP_BATCH_SIZE);
          if (page.hasMore) onLoadMore?.();
        }}
        page={page}
        sessionsById={sessionsById}
        childrenByParentId={childrenByParentId}
        selectedSessionId={selectedSessionId}
        projectNames={projectNames}
        pinnedSessionState={pinnedSessions}
        pinnedProjects={pinnedProjects}
        catalogLoading={loading}
        activity={activity}
        now={now}
        expandedProjects={expandedProjectsForRender}
        expandedSessions={expandedSessionsForRender}
        visibleProjectSessionCounts={visibleProjectSessionCounts}
        onProjectSelect={onProjectSelect}
        onToggleProject={toggleProjectExpansion}
        onOpenProjectMenu={openProjectMenu}
        onCreateTaskInProject={onCreateTaskInProject}
        onToggleChildren={toggleSessionExpansion}
        onShowMore={showMoreProjectSessions}
        onToggleSessionPin={onToggleSessionPin}
        onArchiveSession={onArchiveSession}
        onSessionContextMenu={openSessionMenu}
        onRenameProject={onRenameProject}
        onToggleProjectPin={onToggleProjectPin}
        onArchiveProject={onArchiveProject}
        railSections={railSections}
        onMoveProject={onMoveProject}
        onRenameRailSection={onRenameRailSection}
        onDeleteRailSection={onDeleteRailSection}
        onRemoveSessionFromSection={onRemoveSessionFromSection}
        onDropRailItem={onDropRailItem}
        onPinSessionToPinnedSection={onPinSessionToPinnedSection}
        error={error}
        projectLoadError={projectLoadError}
      />
      {contextMenu ? (
        <RailContextMenu menu={contextMenu} onClose={menuAttachment.close} />
      ) : null}
      <SessionFeedbackDialog session={feedbackSession} onClose={closeFeedbackSession} />
      <SessionClearDialog
        session={clearSession}
        onClose={closeClearSession}
        onConfirm={() => {
          const target = clearSession;
          closeClearSession();
          if (target) onClearSession?.(target);
        }}
      />
      <SessionRemoveProjectsDialog
        projects={projectsToRemove}
        onClose={closeRemoveProjects}
        onConfirm={(targets) => {
          closeRemoveProjects();
          onRemoveProjects?.(targets);
        }}
      />
    </section>
  );
}

function SessionRemoveProjectsDialog({
  projects,
  onClose,
  onConfirm,
}: {
  readonly projects: readonly WebuiProjectGroup[] | null;
  readonly onClose: () => void;
  readonly onConfirm: (projects: readonly WebuiProjectGroup[]) => void;
}): ReactElement | null {
  const { dom } = useWebuiBrowserCapabilities();
  if (!projects || projects.length === 0) return null;
  const count = projects.length;
  const title =
    count === 1
      ? `移除项目「${projects[0]!.name}」？`
      : `移除 ${count} 个项目？`;
  const description =
    count === 1
      ? "此项目将从 MiniMax Code 中移除，文件和对话数据依然会保留在本地"
      : `以下 ${count} 个项目将从 MiniMax Code 中移除，文件和对话数据依然会保留在本地：${projects
          .map((project) => project.name)
          .join("、")}`;
  return (
    <WebuiDialog
      id="session-remove-projects"
      open
      title={title}
      description={description}
      portalTarget={dom.portalTarget()}
      onClose={onClose}
      dismissOnEscape
      width="compact"
      testId="rail-remove-projects-dialog"
      footer={
        <WebuiDialogActions>
          <WebuiButton variant="secondary" type="button" onClick={onClose}>取消</WebuiButton>
          <WebuiButton
            variant="danger"
            type="button"
            data-testid="rail-remove-projects-confirm"
            onClick={() => onConfirm(projects)}
          >
            移除项目
          </WebuiButton>
        </WebuiDialogActions>
      }
    />
  );
}

function SessionClearDialog({
  session,
  onClose,
  onConfirm,
}: {
  readonly session: WebuiClientSession | null;
  readonly onClose: () => void;
  readonly onConfirm: () => void;
}): ReactElement | null {
  const { dom } = useWebuiBrowserCapabilities();
  if (!session) return null;
  return (
    <WebuiDialog
      id="session-clear"
      open
      title="清空对话"
      description="确认清空当前对话？我们会自动归档现有对话历史并打开一个全新的对话，新对话不再包含此前的上下文。"
      portalTarget={dom.portalTarget()}
      onClose={onClose}
      dismissOnEscape
      width="compact"
      testId="session-clear-dialog"
      footer={
        <WebuiDialogActions>
          <WebuiButton variant="secondary" type="button" onClick={onClose}>取消</WebuiButton>
          <WebuiButton
            variant="primary"
            type="button"
            data-testid="session-clear-confirm"
            onClick={onConfirm}
          >
            清空对话
          </WebuiButton>
        </WebuiDialogActions>
      }
    />
  );
}

export const WebuiProjectList = memo(WebuiProjectListView);
