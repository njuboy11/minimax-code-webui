import { useEffect, useMemo, useState, type DragEvent as ReactDragEvent, type MouseEvent, type ReactElement } from "react";

import {
  WebuiIconContextArchive,
  WebuiIconContextPin,
  WebuiIconContextRename,
  WebuiIconContextTrash,
  WebuiIconFolder,
  WebuiIconMore,
  WebuiIconProjectAdd,
  WebuiIconSession,
  WebuiIconSessionDisclosure,
} from "../../../shell/icons.js";
import type {
  WebuiClientSession,
  WebuiClientSessionPage,
} from "../contracts/session-view.js";
import { sessionHash } from "../../../projection/common/router.js";
import type { WebuiSessionActivityMap } from "../projection/session-activity.js";
import {
  PROJECT_SESSION_BATCH_SIZE,
  matchesWebuiSessionQuery,
  type WebuiProjectGroup,
  filterWebuiProjectsByQuery,
  sortWebuiProjectSessionIds,
  sessionLabel,
} from "../projection/rail-groups.js";
import { ProjectExpansion } from "./project-expansion.js";
import { SessionActivityMeta } from "./session-activity-meta.js";
import { FeedbackAnnouncement } from "../../../ui/feedback.js";
import { WebuiButton, WebuiIconButton } from "../../../ui/button.js";
import { WebuiDialog, WebuiDialogActions } from "../../../ui/dialog.js";
import { WebuiField, WebuiTextInput } from "../../../ui/field.js";
import { WebuiStack } from "../../../ui/layout-primitives.js";
import { useWebuiToastError } from "../../../ui/toast.js";
import { useWebuiBrowserCapabilities } from "../../../bindings/browser-capabilities.js";
import {
  WebuiDisclosure,
  WebuiMotion,
  WebuiMotionSlot,
  WebuiSkeleton,
} from "../../../ui/page.js";
import type { WebuiRailSection } from "../../../platform/sidebar-preferences.js";
import {
  readWebuiRailDragItem,
  writeWebuiRailDragItem,
  type WebuiRailDragItem,
} from "../projection/rail-drag.js";

import { FeedbackEmpty } from "../../../ui/feedback.js";

type RailSectionDialogState =
  | { readonly mode: "create" }
  | { readonly mode: "rename"; readonly section: WebuiRailSection };

/** Project rows consume rail-owned display state and return named view actions. */
export function ProjectList({
  projects,
  pinnedProjectGroups,
  pinnedSessions,
  pinnedSessionState,
  pinnedProjects,
  catalogLoading,
  pinnedSectionExpanded,
  projectSectionExpanded,
  projectLoading,
  hasMoreProjects,
  visibleProjectCount,
  onTogglePinnedSection,
  onToggleProjectSection,
  onShowMoreProjects,
  page,
  sessionsById,
  childrenByParentId,
  selectedSessionId,
  projectNames,
  activity,
  now,
  expandedProjects,
  expandedSessions,
  visibleProjectSessionCounts,
  onProjectSelect,
  onToggleProject,
  onOpenProjectMenu,
  onCreateTaskInProject,
  onToggleChildren,
  onShowMore,
  onToggleSessionPin,
  onArchiveSession,
  onSessionContextMenu,
  onRenameProject,
  onToggleProjectPin,
  onArchiveProject,
  error,
  projectLoadError,
  railSections = [],
  recentTasks = [],
  onCreateRailSection,
  onRenameRailSection,
  onDeleteRailSection,
  onRemoveSessionFromSection,
  onDropRailItem,
  onPinSessionToPinnedSection,
  onRequestRemoveProjects,
}: {
  readonly projects: readonly WebuiProjectGroup[];
  readonly pinnedProjectGroups: readonly WebuiProjectGroup[];
  readonly pinnedSessions: readonly WebuiClientSession[];
  readonly pinnedSessionState?: Readonly<Record<string, boolean>>;
  readonly pinnedProjects?: Readonly<Record<string, boolean>>;
  readonly catalogLoading: boolean;
  readonly pinnedSectionExpanded: boolean;
  readonly projectSectionExpanded: boolean;
  readonly projectLoading: boolean;
  readonly hasMoreProjects: boolean;
  readonly visibleProjectCount: number;
  readonly onTogglePinnedSection: () => void;
  readonly onToggleProjectSection: () => void;
  readonly onShowMoreProjects: () => void;
  readonly page: WebuiClientSessionPage;
  readonly sessionsById: ReadonlyMap<string, WebuiClientSession>;
  readonly childrenByParentId: ReadonlyMap<
    string,
    readonly WebuiClientSession[]
  >;
  readonly selectedSessionId?: string;
  readonly projectNames?: Readonly<Record<string, string>>;
  readonly activity?: WebuiSessionActivityMap;
  readonly now?: number;
  readonly expandedProjects: ReadonlySet<string>;
  readonly expandedSessions: ReadonlySet<string>;
  readonly visibleProjectSessionCounts: Readonly<Record<string, number>>;
  readonly onProjectSelect?: (workspaceDir?: string) => void;
  readonly onToggleProject: (projectKey: string) => void;
  readonly onOpenProjectMenu: (
    event: MouseEvent<HTMLElement>,
    project: WebuiProjectGroup,
  ) => void;
  readonly onCreateTaskInProject?: (project: WebuiProjectGroup) => void;
  readonly onToggleChildren: (sessionId: string) => void;
  readonly onShowMore: (projectKey: string) => void;
  readonly onToggleSessionPin?: (session: WebuiClientSession) => void;
  readonly onArchiveSession?: (session: WebuiClientSession) => void;
  readonly onSessionContextMenu: (
    event: MouseEvent<HTMLElement>,
    session: WebuiClientSession,
    isChild?: boolean,
  ) => void;
  readonly onRenameProject?: (project: WebuiProjectGroup) => void;
  readonly onToggleProjectPin?: (project: WebuiProjectGroup) => void;
  readonly onArchiveProject?: (project: WebuiProjectGroup) => void;
  readonly error?: string;
  readonly projectLoadError?: string;
  /** Self-made sections (browser-local); each holds sessions and/or projects. */
  readonly railSections?: readonly WebuiRailSection[];
  /** Sessions not pinned, for the 任务 section. */
  readonly recentTasks?: readonly WebuiClientSession[];
  readonly onCreateRailSection?: (name: string) => "created" | "duplicate" | "empty";
  readonly onRenameRailSection?: (section: WebuiRailSection, name: string) => "renamed" | "duplicate" | "empty";
  readonly onDeleteRailSection?: (section: WebuiRailSection) => void;
  readonly onRemoveSessionFromSection?: (sectionId: string, sessionId: string) => void;
  readonly onDropRailItem?: (sectionId: string, item: WebuiRailDragItem, beforeId?: string) => void;
  readonly onPinSessionToPinnedSection?: (sessionId: string, beforeId?: string) => void;
  readonly onRequestRemoveProjects?: (projects: readonly WebuiProjectGroup[]) => void;
}): ReactElement {
  const { dom } = useWebuiBrowserCapabilities();
  const [managing, setManaging] = useState(false);
  const [selectedProjectKeys, setSelectedProjectKeys] = useState<ReadonlySet<string>>(() => new Set());
  const [collapsedSections, setCollapsedSections] = useState<ReadonlySet<string>>(() => new Set());
  const [visibleTaskCount, setVisibleTaskCount] = useState(PROJECT_SESSION_BATCH_SIZE);
  const [sectionDialog, setSectionDialog] = useState<RailSectionDialogState | null>(null);
  const [sectionName, setSectionName] = useState("");
  const [sectionError, setSectionError] = useState("");

  const allProjects = useMemo(
    () => [...pinnedProjectGroups, ...projects],
    [pinnedProjectGroups, projects],
  );
  const projectsByKey = useMemo(
    () => new Map(allProjects.map((project) => [project.key, project])),
    [allProjects],
  );
  const allSelected =
    allProjects.length > 0 && allProjects.every((project) => selectedProjectKeys.has(project.key));
  const toggleProjectSelection = (key: string): void => {
    setSelectedProjectKeys((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const toggleAllProjects = (): void => {
    if (allSelected) setSelectedProjectKeys(new Set());
    else setSelectedProjectKeys(new Set(allProjects.map((project) => project.key)));
  };
  useEffect(() => {
    if (!managing) return;
    setSelectedProjectKeys((current) => {
      const valid = new Set(allProjects.map((project) => project.key));
      const next = new Set([...current].filter((key) => valid.has(key)));
      return next.size === current.size ? current : next;
    });
  }, [allProjects, managing]);

  const openCreateSection = (): void => {
    setSectionName("");
    setSectionError("");
    setSectionDialog({ mode: "create" });
  };
  const openRenameSection = (section: WebuiRailSection): void => {
    setSectionName(section.name);
    setSectionError("");
    setSectionDialog({ mode: "rename", section });
  };
  const submitSectionDialog = (): void => {
    if (!sectionDialog) return;
    const result = sectionDialog.mode === "create"
      ? onCreateRailSection?.(sectionName)
      : onRenameRailSection?.(sectionDialog.section, sectionName);
    if (result === "duplicate") {
      setSectionError("已有同名分区，换一个名字试试");
      return;
    }
    if (result === "empty") {
      setSectionError("请输入分区名称");
      return;
    }
    setSectionDialog(null);
  };
  const dropOnSection = (sectionId: string, event: ReactDragEvent<HTMLElement>, beforeId?: string): void => {
    const item = readWebuiRailDragItem(event.dataTransfer);
    if (!item || !onDropRailItem) return;
    event.preventDefault();
    event.stopPropagation();
    onDropRailItem(sectionId, item, beforeId);
  };
  const dragSession = (event: ReactDragEvent<HTMLElement>, sessionId: string): void => {
    writeWebuiRailDragItem(event.dataTransfer, { kind: "session", id: sessionId });
    if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
  };
  const dragProject = (event: ReactDragEvent<HTMLElement>, projectKey: string): void => {
    writeWebuiRailDragItem(event.dataTransfer, { kind: "project", id: projectKey });
    if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
  };
  const dropOnPinned = (event: ReactDragEvent<HTMLElement>, beforeSessionId?: string): void => {
    const item = readWebuiRailDragItem(event.dataTransfer);
    if (!item) return;
    if (item.kind === "session" && onPinSessionToPinnedSection) {
      event.preventDefault();
      event.stopPropagation();
      onPinSessionToPinnedSection(item.id, beforeSessionId);
      return;
    }
    if (item.kind === "project" && onToggleProjectPin) {
      const project = projectsByKey.get(item.id);
      if (project && !pinnedProjects?.[project.key] && !project.pinned) {
        event.preventDefault();
        event.stopPropagation();
        onToggleProjectPin(project);
      }
    }
  };

  const visibleSessionsByProject = useMemo(() => {
    const result = new Map<string, { readonly sessionIds: readonly string[]; readonly hasMore: boolean }>();
    for (const project of [...pinnedProjectGroups, ...projects]) {
      const orderedSessionIds = sortWebuiProjectSessionIds(
        page.sessions,
        pinnedSessionState ?? {},
        project.sessionIds.filter((sessionId) => !pinnedSessionState?.[sessionId]),
      );
      const visibleSessionCount = visibleProjectSessionCounts[project.key] ?? PROJECT_SESSION_BATCH_SIZE;
      result.set(project.key, {
        sessionIds: orderedSessionIds.slice(0, visibleSessionCount),
        hasMore: orderedSessionIds.length > visibleSessionCount,
      });
    }
    return result;
  }, [page.sessions, pinnedProjectGroups, pinnedSessionState, projects, visibleProjectSessionCounts]);
  // The two load failures are said once each, and they leave the rail's
  // layout alone: the list below is either drawn or empty, and a notice
  // that takes room from it is a state pretending to be a message.
  useWebuiToastError(
    error === undefined ? undefined : `Unable to load projects: ${error}`,
  );
  useWebuiToastError(
    projectLoadError === undefined
      ? undefined
      : `Unable to load project list: ${projectLoadError}`,
  );

  if (catalogLoading) {
    return (
      <>
        <FeedbackAnnouncement message="正在加载项目和会话" />
        <div className="webui-project-list-skeleton" aria-hidden="true">
          {Array.from({ length: 11 }, (_, index) => (
            <WebuiSkeleton key={index} />
          ))}
        </div>
      </>
    );
  }

  const renderProjects = (items: readonly WebuiProjectGroup[]) => (
    <WebuiStack as="ul" gap="hairline" data-webui-project-list-items="true">
      {items.map((project) => {
        const expanded = expandedProjects.has(project.key);
        const projectName = projectNames?.[project.key] ?? project.name;
        const visibleSessions = visibleSessionsByProject.get(project.key) ?? { sessionIds: [], hasMore: false };
        const selected = selectedProjectKeys.has(project.key);
        return (
          <li key={project.key}>
            <div
              className="webui-project-row group/project"
              data-webui-project-managing={managing ? "true" : undefined}
            >
              {managing ? (
                <input
                  type="checkbox"
                  className="webui-rail-project-checkbox"
                  aria-label={`选择项目 ${projectName}`}
                  data-testid={`rail-manage-checkbox-${project.key}`}
                  checked={selected}
                  onChange={() => toggleProjectSelection(project.key)}
                  onClick={(event) => event.stopPropagation()}
                />
              ) : null}
              <WebuiButton
                variant="selectable-row"
                size="rail"
                aria-expanded={managing ? undefined : expanded}
                aria-pressed={managing ? selected : undefined}
                onClick={() => {
                  if (managing) {
                    toggleProjectSelection(project.key);
                    return;
                  }
                  onProjectSelect?.(project.workspaceDir);
                  onToggleProject(project.key);
                }}
                onContextMenu={(event) => {
                  if (!managing) onOpenProjectMenu(event, project);
                }}
                draggable={!managing}
                onDragStart={(event) => {
                  if (!managing) dragProject(event as unknown as ReactDragEvent<HTMLElement>, project.key);
                }}
                data-webui-project-link={project.key}
                title={project.workspaceDir}
                className="webui-project-card"
              >
                <WebuiIconFolder className="webui-project-folder-icon flex-shrink-0" />
                <span className="webui-project-row-labels">
                  <span className="webui-project-name">{projectName}</span>
                  {managing && project.workspaceDir ? (
                    <span
                      className="webui-project-row-path"
                      data-testid={`rail-manage-path-${project.key}`}
                      title={project.workspaceDir}
                    >
                      {project.workspaceDir}
                    </span>
                  ) : null}
                </span>
              </WebuiButton>
              {!managing ? (
                <WebuiMotionSlot kind="feedback-opacity">
                  <div className="webui-project-row-actions" aria-hidden="false">
                  {project.workspaceDir &&
                  (onRenameProject || onToggleProjectPin || onArchiveProject) ? (
                    <WebuiIconButton
                      tone="bare"
                      size="rail"
                      label={`${projectName} 项目操作`}
                      title="项目操作"
                      onClick={(event) => onOpenProjectMenu(event, project)}
                    >
                      <WebuiIconMore />
                    </WebuiIconButton>
                  ) : null}
                  {onCreateTaskInProject ? (
                    <WebuiIconButton
                      tone="bare"
                      size="rail"
                      label={`在 ${projectName} 中新建任务`}
                      title="新建任务"
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        onCreateTaskInProject(project);
                      }}
                    >
                      <WebuiIconProjectAdd />
                    </WebuiIconButton>
                  ) : null}
                  </div>
                </WebuiMotionSlot>
              ) : null}
            </div>
            {!managing ? (
              <ProjectExpansion
                projectKey={project.key}
                expanded={expanded}
                sessionsById={sessionsById}
                childrenByParentId={childrenByParentId}
                visibleSessionIds={visibleSessions.sessionIds}
                hasMore={visibleSessions.hasMore}
                expandedSessionIds={expandedSessions}
                selectedSessionId={selectedSessionId}
                activity={activity}
                now={now}
                pinnedSessions={pinnedSessionState}
                onToggleChildren={onToggleChildren}
                onShowMore={onShowMore}
                onToggleSessionPin={onToggleSessionPin}
                onArchiveSession={onArchiveSession}
                onSessionContextMenu={onSessionContextMenu}
                onSessionDragStart={dragSession}
              />
            ) : null}
          </li>
        );
      })}
    </WebuiStack>
  );

  const renderSessionRow = (
    session: WebuiClientSession,
    options: { readonly pinned: boolean; readonly sectionId?: string },
  ): ReactElement => {
    const displayName = sessionLabel(session);
    return (
      <li
        key={session.sessionId}
        data-webui-rail-task-row={session.sessionId}
        data-webui-custom-session={options.sectionId ? session.sessionId : undefined}
      >
        <WebuiMotionSlot kind="feedback">
          <div
            className="webui-pinned-session-row group/session"
            data-webui-session-active={selectedSessionId === session.sessionId ? "true" : "false"}
            draggable
            onDragStart={(event) => dragSession(event, session.sessionId)}
            onDragOver={(event) => {
              if (options.sectionId && onDropRailItem) event.preventDefault();
              else if (options.pinned && onPinSessionToPinnedSection) event.preventDefault();
            }}
            onDrop={(event) => {
              if (options.sectionId && onDropRailItem) {
                dropOnSection(options.sectionId, event, session.sessionId);
              } else if (options.pinned) {
                dropOnPinned(event, session.sessionId);
              }
            }}
          >
            <a
              href={sessionHash(session.sessionId)}
              data-webui-session-link={session.sessionId}
              data-webui-session-active={selectedSessionId === session.sessionId ? "true" : "false"}
              title={session.workspaceDir ?? undefined}
              onContextMenu={(event) => onSessionContextMenu(event, session)}
              className="webui-pinned-session-card text-text_default_primary"
            >
              <WebuiIconSession className="flex-shrink-0" />
              <WebuiMotionSlot kind="feedback-padding">
                <span className="min-w-0 flex-1 truncate">{displayName}</span>
              </WebuiMotionSlot>
              <SessionActivityMeta session={session} activity={activity} now={now} />
            </a>
            <WebuiMotionSlot kind="feedback-opacity">
              <div className="webui-session-row-actions">
                {options.pinned && onToggleSessionPin ? (
                  <WebuiIconButton
                    tone="bare"
                    size="rail"
                    label={`取消置顶：${displayName}`}
                    title="取消置顶"
                    data-webui-rail-action="pin"
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      onToggleSessionPin(session);
                    }}
                  >
                    <WebuiIconContextPin pinned />
                  </WebuiIconButton>
                ) : null}
                {options.sectionId && onRemoveSessionFromSection ? (
                  <WebuiIconButton
                    tone="bare"
                    size="rail"
                    label={`移出分区：${displayName}`}
                    title="移出此分区"
                    data-testid={`rail-section-remove-session-${session.sessionId}`}
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      onRemoveSessionFromSection(options.sectionId!, session.sessionId);
                    }}
                  >
                    <WebuiIconContextTrash />
                  </WebuiIconButton>
                ) : null}
                {!options.pinned && onArchiveSession ? (
                  <WebuiIconButton
                    tone="bare"
                    size="rail"
                    label={`归档：${displayName}`}
                    title="归档"
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      onArchiveSession(session);
                    }}
                  >
                    <WebuiIconContextArchive />
                  </WebuiIconButton>
                ) : null}
                <WebuiIconButton
                  tone="bare"
                  size="rail"
                  label={`${displayName} 更多操作`}
                  title="更多操作"
                  onClick={(event) => onSessionContextMenu(event, session)}
                >
                  <WebuiIconMore />
                </WebuiIconButton>
              </div>
            </WebuiMotionSlot>
          </div>
        </WebuiMotionSlot>
      </li>
    );
  };

  const visibleTasks = recentTasks.slice(0, visibleTaskCount);
  const hasMoreTasks = recentTasks.length > visibleTasks.length;

  return (
    <>
      {!managing ? (
        <div className="webui-rail-section-toolbar" data-testid="rail-section-toolbar">
          <WebuiButton
            variant="quiet-action"
            size="inline"
            className="webui-rail-toolbar-button"
            data-testid="rail-new-section"
            onClick={openCreateSection}
          >
            新建分区
          </WebuiButton>
          <WebuiButton
            variant="quiet-action"
            size="inline"
            className="webui-rail-toolbar-button"
            data-testid="rail-manage-projects"
            onClick={() => {
              setManaging(true);
              setSelectedProjectKeys(new Set());
            }}
          >
            批量操作
          </WebuiButton>
        </div>
      ) : (
        <div className="webui-rail-manage-bar" data-testid="rail-manage-bar">
          <span className="webui-rail-manage-count" data-testid="rail-manage-count">
            已选 {selectedProjectKeys.size} 个
          </span>
          <div className="webui-rail-manage-actions">
            <WebuiButton
              variant="quiet-action"
              size="inline"
              className="webui-rail-toolbar-button"
              data-testid="rail-manage-select-all"
              onClick={toggleAllProjects}
            >
              {allSelected ? "取消全选" : "全选"}
            </WebuiButton>
            <WebuiButton
              variant="danger-soft"
              size="inline"
              className="webui-rail-toolbar-button"
              data-testid="rail-manage-remove"
              disabled={selectedProjectKeys.size === 0}
              onClick={() => {
                const selectedProjects = allProjects.filter((project) => selectedProjectKeys.has(project.key));
                if (selectedProjects.length > 0) onRequestRemoveProjects?.(selectedProjects);
              }}
            >
              移除
            </WebuiButton>
            <WebuiButton
              variant="quiet-action"
              size="inline"
              className="webui-rail-toolbar-button"
              data-testid="rail-manage-done"
              onClick={() => {
                setManaging(false);
                setSelectedProjectKeys(new Set());
              }}
            >
              完成
            </WebuiButton>
          </div>
        </div>
      )}
      <div className="webui-project-sections">
        <RailSectionHeader
          label="置顶"
          expanded={pinnedSectionExpanded}
          onToggle={onTogglePinnedSection}
          testId="pinned"
        />
        <WebuiDisclosure
          as="div"
          open={pinnedSectionExpanded}
          className="webui-project-section-content"
          data-webui-section-expanded={pinnedSectionExpanded ? "true" : "false"}
        >
          <div
            className="webui-project-section-content-inner"
            data-webui-pinned-section="true"
            onDragOver={(event) => {
              if (onPinSessionToPinnedSection) event.preventDefault();
            }}
            onDrop={(event) => dropOnPinned(event)}
          >
            {pinnedSessions.length > 0 ? (
              <WebuiStack as="ul" gap="hairline" data-webui-pinned-sessions="true">
                {pinnedSessions.map((session) => renderSessionRow(session, { pinned: true }))}
              </WebuiStack>
            ) : null}
            {renderProjects(pinnedProjectGroups)}
            {pinnedSessions.length === 0 && pinnedProjectGroups.length === 0 ? (
              <p className="webui-rail-drop-hint" data-testid="pinned-drop-hint">拖到这里即可置顶</p>
            ) : null}
          </div>
        </WebuiDisclosure>

        {railSections.map((section) => {
          const collapsed = collapsedSections.has(section.id);
          const assignedSessions = section.sessionIds
            .map((id) => sessionsById.get(id))
            .filter((session): session is WebuiClientSession => session !== undefined);
          const assignedProjects = section.projectKeys
            .map((key) => projectsByKey.get(key))
            .filter((project): project is WebuiProjectGroup => project !== undefined);
          return (
            <div key={section.id} className="webui-rail-custom-section" data-webui-rail-custom-section-id={section.id}>
              <div className="webui-rail-custom-header">
                <WebuiButton
                  variant="quiet-subtle"
                  size="rail"
                  className="webui-project-section-toggle"
                  aria-expanded={!collapsed}
                  data-webui-rail-section-id={`custom-${section.id}`}
                  onClick={() =>
                    setCollapsedSections((current) => {
                      const next = new Set(current);
                      if (next.has(section.id)) next.delete(section.id);
                      else next.add(section.id);
                      return next;
                    })
                  }
                >
                  <span className="webui-rail-custom-section-name">{section.name}</span>
                  <WebuiMotionSlot kind="disclosure-transform" rotation={collapsed ? 0 : 90}>
                    <WebuiIconSessionDisclosure />
                  </WebuiMotionSlot>
                </WebuiButton>
                <div className="webui-rail-custom-section-actions">
                  <WebuiIconButton
                    tone="bare"
                    size="micro"
                    label={`重命名分区：${section.name}`}
                    title="重命名分区"
                    data-testid={`rail-section-rename-${section.id}`}
                    onClick={() => openRenameSection(section)}
                  >
                    <WebuiIconContextRename />
                  </WebuiIconButton>
                  <WebuiIconButton
                    tone="bare"
                    size="micro"
                    label={`移除分区：${section.name}`}
                    title="移除分区"
                    data-testid={`rail-section-delete-${section.id}`}
                    onClick={() => onDeleteRailSection?.(section)}
                  >
                    <WebuiIconContextTrash />
                  </WebuiIconButton>
                </div>
              </div>
              <WebuiDisclosure
                as="div"
                open={!collapsed}
                className="webui-project-section-content"
                data-webui-section-expanded={!collapsed ? "true" : "false"}
              >
                <div
                  className="webui-project-section-content-inner webui-rail-custom-section-body"
                  data-webui-rail-custom-section={section.id}
                  data-testid={`rail-section-body-${section.id}`}
                  onDragOver={(event) => {
                    if (onDropRailItem) event.preventDefault();
                  }}
                  onDrop={(event) => dropOnSection(section.id, event)}
                >
                  {assignedSessions.length > 0 ? (
                    <WebuiStack as="ul" gap="hairline">
                      {assignedSessions.map((session) =>
                        renderSessionRow(session, { pinned: false, sectionId: section.id }),
                      )}
                    </WebuiStack>
                  ) : null}
                  {assignedProjects.length > 0 ? renderProjects(assignedProjects) : null}
                  {assignedSessions.length === 0 && assignedProjects.length === 0 ? (
                    <p className="webui-rail-drop-hint" data-testid={`rail-section-empty-${section.id}`}>
                      把对话或项目拖放到这里
                    </p>
                  ) : null}
                </div>
              </WebuiDisclosure>
            </div>
          );
        })}

        <RailSectionHeader
          label="项目"
          expanded={projectSectionExpanded}
          onToggle={onToggleProjectSection}
          testId="projects"
        />
        <WebuiDisclosure
          as="div"
          open={projectSectionExpanded}
          className="webui-project-section-content"
          data-webui-section-expanded={
            projectSectionExpanded ? "true" : "false"
          }
        >
          <div
            className="webui-project-section-content-inner"
            data-webui-projects-section="true"
          >
            {!error && projects.length === 0 ? (
              <p className="webui-project-empty">
                <WebuiIconFolder aria-hidden="true" />
                <span>
                  {pinnedProjectGroups.length > 0
                    ? "项目已全部置顶"
                    : "暂无项目"}
                </span>
              </p>
            ) : (
              <>
                {renderProjects(projects.slice(0, visibleProjectCount))}
                {hasMoreProjects ? (
                  <div className="px-1 pt-px">
                    <WebuiButton
                      variant="selectable-row"
                      size="compact"
                      className="webui-project-session-more text-text_default_secondary"
                      onClick={onShowMoreProjects}
                      disabled={projectLoading}
                      aria-label="显示更多项目"
                    >
                      {projectLoading ? "加载中…" : "更多"}
                    </WebuiButton>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </WebuiDisclosure>

        <RailSectionHeader
          label="任务"
          expanded
          onToggle={() => undefined}
          testId="tasks"
        />
        <div className="webui-project-section-content" data-webui-section-expanded="true">
          <div className="webui-project-section-content-inner" data-webui-tasks-section="true">
            {visibleTasks.length > 0 ? (
              <WebuiStack as="ul" gap="hairline" data-webui-recent-tasks="true">
                {visibleTasks.map((session) => renderSessionRow(session, { pinned: false }))}
              </WebuiStack>
            ) : (
              <p className="webui-rail-drop-hint" data-testid="rail-tasks-empty">暂无任务记录</p>
            )}
            {hasMoreTasks ? (
              <div className="px-1 pt-px">
                <WebuiButton
                  variant="selectable-row"
                  size="compact"
                  className="webui-project-session-more text-text_default_secondary"
                  data-testid="rail-tasks-more"
                  onClick={() => setVisibleTaskCount((count) => count + PROJECT_SESSION_BATCH_SIZE)}
                  aria-label="显示更多任务"
                >
                  更多
                </WebuiButton>
              </div>
            ) : null}
          </div>
        </div>
      </div>
      {sectionDialog ? (
        <WebuiDialog
          id="rail-section-dialog"
          open
          title={sectionDialog.mode === "create" ? "新建分区" : "重命名分区"}
          description={sectionDialog.mode === "create" ? "随心整理聊天和项目" : undefined}
          portalTarget={dom.portalTarget()}
          onClose={() => setSectionDialog(null)}
          dismissOnEscape
          width="compact"
          testId="rail-section-dialog"
          footer={
            <WebuiDialogActions>
              <WebuiButton variant="secondary" type="button" onClick={() => setSectionDialog(null)}>取消</WebuiButton>
              <WebuiButton
                variant="primary"
                type="button"
                data-testid="rail-section-submit"
                onClick={submitSectionDialog}
              >
                {sectionDialog.mode === "create" ? "创建分区" : "保存"}
              </WebuiButton>
            </WebuiDialogActions>
          }
        >
          <WebuiField
            label="分区名称"
            required
            error={sectionError || undefined}
            control={(props) => (
              <WebuiTextInput
                {...props}
                data-testid="rail-section-name-input"
                value={sectionName}
                placeholder="分区名称，例如：学习"
                onChange={(event) => {
                  setSectionName(event.target.value);
                  if (sectionError) setSectionError("");
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    submitSectionDialog();
                  }
                }}
              />
            )}
          />
        </WebuiDialog>
      ) : null}
    </>
  );
}

function RailSectionHeader({
  label,
  expanded,
  onToggle,
  testId,
}: {
  readonly label: string;
  readonly expanded: boolean;
  readonly onToggle: () => void;
  readonly testId: string;
}): ReactElement {
  return (
    <WebuiButton
      variant="quiet-subtle"
      size="rail"
      className="webui-project-section-toggle"
      aria-expanded={expanded}
      data-webui-rail-section-header="true"
      data-webui-rail-section-id={testId}
      onClick={onToggle}
    >
      <span>{label}</span>
      <WebuiMotionSlot kind="disclosure-transform" rotation={expanded ? 90 : 0}>
        <WebuiIconSessionDisclosure />
      </WebuiMotionSlot>
    </WebuiButton>
  );
}
