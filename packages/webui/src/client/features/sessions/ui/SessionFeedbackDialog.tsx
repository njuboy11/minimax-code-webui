// The session rail's feedback dialog.
//
// The rail menu used to declare 「问题反馈」 as an unwired entry. This dialog is
// the wiring: the reader describes what went wrong, optionally leaves a contact
// and sees exactly which task/version/environment facts travel with the report.
//
// The WebUI has no server-side feedback endpoint, so the dialog does not fake
// a submission: it hands over the composed report through the clipboard and
// says plainly that screenshots and logs must be attached separately.

import { useEffect, useState, type ReactElement } from "react";
import type { WebuiClientSession } from "../contracts/session-view.js";
import { useWebuiBrowserCapabilities } from "../../../bindings/browser-capabilities.js";
import { useWebuiSettingsWorkflowsState } from "../../../bindings/use-query-state.js";
import { WebuiButton } from "../../../ui/button.js";
import { WebuiDialog, WebuiDialogActions } from "../../../ui/dialog.js";
import { WebuiField, WebuiTextInput, WebuiTextarea } from "../../../ui/field.js";
import { FeedbackLiveRegion } from "../../../ui/feedback.js";
import {
  buildWebuiFeedbackText,
  formatWebuiEnvironmentInfo,
  type WebuiEnvironmentInfo,
} from "../projection/session-feedback.js";

/** Read the browser facts attached to a report; missing globals fall back to 未知. */
function readEnvironmentInfo(): WebuiEnvironmentInfo {
  const nav = typeof navigator !== "undefined" ? navigator : undefined;
  let timeZone = "";
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
  } catch {
    timeZone = "";
  }
  return {
    userAgent: nav?.userAgent?.trim() || "未知",
    platform: nav?.platform?.trim() || "未知",
    language: nav?.language?.trim() || "未知",
    timeZone: timeZone || "未知",
  };
}

export interface SessionFeedbackDialogProps {
  /** The session the menu was opened on, or null when the dialog is closed. */
  readonly session: WebuiClientSession | null;
  readonly onClose: () => void;
}

export function SessionFeedbackDialog({ session, onClose }: SessionFeedbackDialogProps): ReactElement | null {
  const { dom } = useWebuiBrowserCapabilities();
  const settingsState = useWebuiSettingsWorkflowsState();
  const [description, setDescription] = useState("");
  const [contact, setContact] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const open = session !== null;
  const sessionId = session?.sessionId;

  useEffect(() => {
    if (!open) return;
    setDescription("");
    setContact("");
    setError("");
    setStatus("");
  }, [open, sessionId]);

  if (!session) return null;

  const version = settingsState.runtimeVersion.value?.version;
  const environment = readEnvironmentInfo();
  const report = (createdAt?: number): string =>
    buildWebuiFeedbackText({
      description,
      contact,
      session: {
        sessionId: session.sessionId,
        ...(session.title ? { title: session.title } : {}),
        ...(session.workspaceDir ? { workspaceDir: session.workspaceDir } : {}),
      },
      ...(version ? { version } : {}),
      environment,
      ...(createdAt !== undefined ? { createdAt } : {}),
    });

  const copyFeedback = async (): Promise<void> => {
    if (!description.trim()) {
      setError("请描述遇到的问题");
      setStatus("");
      return;
    }
    const text = report(Date.now());
    let copied = false;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      try {
        dom.copyTextFallback(text);
        copied = true;
      } catch {
        copied = false;
      }
    }
    setError("");
    setStatus(copied ? "反馈内容已复制到剪贴板，请粘贴到常用的反馈渠道发送给团队。" : "复制失败，请重试或手动记录反馈内容。");
  };

  return (
    <WebuiDialog
      id="session-feedback"
      open={open}
      title="问题反馈"
      description="遇到问题或有建议，告诉我们"
      portalTarget={dom.portalTarget()}
      onClose={onClose}
      dismissOnEscape
      width="standard"
      testId="session-feedback-dialog"
      footer={
        <WebuiDialogActions>
          <WebuiButton variant="secondary" type="button" onClick={onClose}>关闭</WebuiButton>
          <WebuiButton variant="primary" type="button" onClick={() => void copyFeedback()}>复制反馈内容</WebuiButton>
        </WebuiDialogActions>
      }
    >
      <div className="webui-session-feedback">
        <WebuiField
          label="哪里做得不够好？"
          required
          error={error || undefined}
          control={(props) => (
            <WebuiTextarea
              {...props}
              controlSize="compact"
              rows={4}
              value={description}
              placeholder="比如结果不准确、某一步报错、操作太繁琐，或者缺了你需要的功能。写清楚当时在做什么，我们能更快定位和改进。"
              onChange={(event) => {
                setDescription(event.target.value);
                if (error) setError("");
                if (status) setStatus("");
              }}
            />
          )}
        />
        <WebuiField
          label="联系方式（可选）"
          description="留一个我们联系你的方式，只用于这次反馈的回访。"
          control={(props) => (
            <WebuiTextInput
              {...props}
              value={contact}
              placeholder="邮箱 / 微信 / 手机号"
              onChange={(event) => setContact(event.target.value)}
            />
          )}
        />
        <div className="webui-session-feedback-diagnostics" data-testid="session-feedback-diagnostics">
          <p className="webui-session-feedback-diagnostics-title">将附带以下信息</p>
          <dl className="webui-session-feedback-facts">
            <div><dt>任务 ID</dt><dd>{session.sessionId}</dd></div>
            {session.title ? <div><dt>任务标题</dt><dd>{session.title}</dd></div> : null}
            {session.workspaceDir ? <div><dt>工作区</dt><dd>{session.workspaceDir}</dd></div> : null}
            <div><dt>客户端版本</dt><dd>{version || "未知"}</dd></div>
            <div><dt>系统环境</dt><dd className="webui-session-feedback-env">{formatWebuiEnvironmentInfo(environment)}</dd></div>
          </dl>
        </div>
        <p className="webui-session-feedback-note">
          当前 WebUI 还没有接入服务端反馈提交，不会自动上传截图或日志。复制后请粘贴到常用的反馈渠道（例如问题反馈群）发给团队。
        </p>
        {status ? <FeedbackLiveRegion className="webui-session-feedback-status">{status}</FeedbackLiveRegion> : null}
      </div>
    </WebuiDialog>
  );
}
