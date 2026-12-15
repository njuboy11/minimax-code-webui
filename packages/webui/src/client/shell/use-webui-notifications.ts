// Browser notifications for session activity.
//
// The official desktop client posts system notifications for finished tasks,
// errors, permission requests and background-progress reports. The WebUI's
// channel for those is the browser Notification API; the event source is the
// application's one session store, which already holds every session's live
// state whether or not a view is mounted for it.
//
// What this hook watches:
//
//   * a session that was `sending` and is no longer: the turn settled — the
//     notification says whether it ended cleanly or with an error;
//   * a pending permission list that grew: a tool needs approval;
//   * a questionnaire that appeared: the agent is waiting for an answer;
//   * a sub-agent that finished while the turn is still running, when
//     「子 Agent 和后台任务进度通知」 is on.
//
// Everything is gated by the stored preferences; the platform helper reads the
// switches again when it dispatches, so changing a switch in Settings takes
// effect on the very next event with no reload.

import { useEffect, useRef } from "react";

import type { WebuiApplicationState } from "../application/state.js";
import type { WebuiClientSession } from "../features/sessions/contracts/session-view.js";
import type { WebuiWorkspaceSubagentStatus } from "../features/turn/contracts/stream-state.js";
import { sessionHash } from "../projection/common/router.js";
import {
  readWebuiNotificationPreferences,
  showWebuiBrowserNotification,
} from "../platform/notification-preferences.js";
import type { WebuiBrowserStorage } from "../platform/storage.js";

export interface WebuiNotificationSessionStore {
  readonly getSnapshot: () => WebuiApplicationState;
  readonly subscribe: (listener: () => void) => () => void;
}

export interface UseWebuiNotificationsOptions {
  readonly store: WebuiNotificationSessionStore;
  readonly storage: WebuiBrowserStorage;
  /** The selected session, so a notification click can avoid a redundant hash write. */
  readonly selectedSessionId: string | undefined;
}

interface TrackedSession {
  readonly sending: boolean;
  readonly phase: string;
  readonly status?: string;
  readonly refusal?: string;
  readonly permissionIds: readonly string[];
  readonly questionnaireId?: string;
  readonly subagents: Readonly<Record<string, WebuiWorkspaceSubagentStatus>>;
}

function track(state: WebuiApplicationState): Map<string, TrackedSession> {
  const next = new Map<string, TrackedSession>();
  for (const [sessionId, record] of state.sessions) {
    const subagents: Record<string, WebuiWorkspaceSubagentStatus> = {};
    for (const subagent of record.stream.workspaceProgress.subagents) {
      subagents[subagent.sessionId] = subagent.status;
    }
    next.set(sessionId, {
      sending: record.sending,
      phase: record.stream.phase,
      ...(record.stream.status ? { status: record.stream.status } : {}),
      ...(record.stream.refusal ? { refusal: record.stream.refusal } : {}),
      permissionIds: record.permissions.map((permission) => permission.requestId),
      ...(record.questionnaire ? { questionnaireId: record.questionnaire.id } : {}),
      subagents,
    });
  }
  return next;
}

function sessionTitle(state: WebuiApplicationState, sessionId: string): string | undefined {
  const entity: WebuiClientSession | undefined = state.catalog.entities.get(sessionId);
  const title = entity?.title?.trim();
  return title || undefined;
}

export function useWebuiNotifications(options: UseWebuiNotificationsOptions): void {
  const previous = useRef<Map<string, TrackedSession> | undefined>(undefined);
  const knownPermissionIds = useRef<Map<string, Set<string>>>(new Map());
  const knownQuestionnaireIds = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    const navigate = (sessionId: string): void => {
      try {
        if (typeof window !== "undefined" && options.selectedSessionId !== sessionId) {
          window.location.hash = sessionHash(sessionId);
        }
        window.focus?.();
      } catch {
        // Navigation is best-effort; the notification itself already served its purpose.
      }
    };
    const emit = (
      sessionId: string,
      title: string,
      body: string,
      tag: string,
    ): void => {
      showWebuiBrowserNotification(
        { title, body, tag, onClick: () => navigate(sessionId) },
        { storage: options.storage },
      );
    };

    const dispose = options.store.subscribe(() => {
      const state = options.store.getSnapshot();
      const current = track(state);
      const before = previous.current;
      previous.current = current;
      const preferences = readWebuiNotificationPreferences(options.storage);
      if (!preferences.desktop || !preferences.browser) return;

      if (before) {
        for (const [sessionId, now] of current) {
          // The home slot (`__webui-home__`) is not a session row.
          if (sessionId.startsWith("__")) continue;
          const prev = before.get(sessionId);
          if (!prev) continue;
          const name = sessionTitle(state, sessionId);

          // Background progress: a sub-agent finished while the main turn runs.
          if (preferences.backgroundProgress) {
            for (const [subagentId, status] of Object.entries(now.subagents)) {
              const previousStatus = prev.subagents[subagentId];
              if (previousStatus !== "running" || status === "running") continue;
              emit(
                sessionId,
                status === "error" ? "子 Agent 出错" : "子 Agent 已完成",
                name ? `${name}：任务有新进展，点击查看` : "任务有新进展，点击查看",
                `webui-subagent-${sessionId}-${subagentId}`,
              );
            }
          }

          // Pending permissions that are new to this session.
          const seenPermissions = knownPermissionIds.current.get(sessionId) ?? new Set<string>();
          const newPermissions = now.permissionIds.filter((id) => !seenPermissions.has(id));
          for (const id of now.permissionIds) seenPermissions.add(id);
          knownPermissionIds.current.set(sessionId, seenPermissions);
          if (newPermissions.length > 0) {
            emit(
              sessionId,
              "需要权限审批",
              name ? `${name}：需要审批工具权限` : "需要审批工具权限",
              `webui-permission-${sessionId}`,
            );
          }

          // A questionnaire that just appeared.
          if (
            now.questionnaireId &&
            now.questionnaireId !== knownQuestionnaireIds.current.get(sessionId)
          ) {
            knownQuestionnaireIds.current.set(sessionId, now.questionnaireId);
            emit(
              sessionId,
              "等待你的确认",
              name ? `${name}：任务有新进展，点击查看` : "任务有新进展，点击查看",
              `webui-questionnaire-${sessionId}`,
            );
          }

          // A turn that settled.
          const settled = prev.sending && !now.sending;
          if (!settled) continue;
          if (now.status === "aborted" || prev.status === "aborted") continue;
          const failed =
            now.phase === "error" || now.phase === "refused" || Boolean(now.refusal);
          if (failed) {
            emit(
              sessionId,
              "会话出错",
              `会话遇到错误：${now.refusal ?? name ?? "任务执行失败"}`,
              `webui-error-${sessionId}`,
            );
          } else {
            emit(
              sessionId,
              "任务已完成",
              name ? `${name}：任务有新进展，点击查看` : "任务有新进展，点击查看",
              `webui-done-${sessionId}`,
            );
          }
        }
      }

      // Prune per-session bookkeeping for sessions the store no longer holds.
      for (const sessionId of knownPermissionIds.current.keys()) {
        if (!current.has(sessionId)) knownPermissionIds.current.delete(sessionId);
      }
      for (const sessionId of knownQuestionnaireIds.current.keys()) {
        if (!current.has(sessionId)) knownQuestionnaireIds.current.delete(sessionId);
      }
    });
    return dispose;
  }, [options.selectedSessionId, options.storage, options.store]);
}
