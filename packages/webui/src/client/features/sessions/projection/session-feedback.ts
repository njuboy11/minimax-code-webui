// The text a session feedback report is made of.
//
// Pure formatting so the clipboard payload can be asserted without a DOM. The
// dialog owns the form state; this module only turns the form and the task
// context into the report the reader copies.

export interface WebuiEnvironmentInfo {
  readonly userAgent: string;
  readonly platform: string;
  readonly language: string;
  readonly timeZone: string;
}

const UNKNOWN_ENVIRONMENT_VALUE = "未知";

/** Render the environment summary as labelled lines. */
export function formatWebuiEnvironmentInfo(info: WebuiEnvironmentInfo): string {
  const lines = [
    `系统平台：${info.platform || UNKNOWN_ENVIRONMENT_VALUE}`,
    `界面语言：${info.language || UNKNOWN_ENVIRONMENT_VALUE}`,
  ];
  if (info.timeZone && info.timeZone !== UNKNOWN_ENVIRONMENT_VALUE) lines.push(`时区：${info.timeZone}`);
  lines.push(`浏览器标识：${info.userAgent || UNKNOWN_ENVIRONMENT_VALUE}`);
  return lines.join("\n");
}

export interface WebuiFeedbackSession {
  readonly sessionId: string;
  readonly title?: string;
  readonly workspaceDir?: string;
}

export interface WebuiFeedbackReportInput {
  readonly description: string;
  readonly contact?: string;
  readonly session?: WebuiFeedbackSession;
  readonly version?: string;
  readonly environment?: WebuiEnvironmentInfo;
  readonly createdAt?: number;
}

/**
 * Build the plain-text report. Empty optional fields are omitted rather than
 * emitted as blank labels, so the copied text stays readable.
 */
export function buildWebuiFeedbackText(input: WebuiFeedbackReportInput): string {
  const lines: string[] = ["问题反馈", "", "哪里做得不够好？", input.description.trim()];
  const contact = input.contact?.trim();
  if (contact) lines.push("", "联系方式", contact);

  const facts: string[] = [];
  const session = input.session;
  if (session) {
    facts.push(`任务 ID：${session.sessionId}`);
    const title = session.title?.trim();
    if (title) facts.push(`任务标题：${title}`);
    const workspaceDir = session.workspaceDir?.trim();
    if (workspaceDir) facts.push(`工作区：${workspaceDir}`);
  }
  const version = input.version?.trim();
  if (version) facts.push(`客户端版本：${version}`);
  if (input.environment) facts.push(formatWebuiEnvironmentInfo(input.environment));
  if (input.createdAt !== undefined && Number.isFinite(input.createdAt)) {
    const date = new Date(input.createdAt);
    if (!Number.isNaN(date.getTime())) facts.push(`反馈时间：${date.toISOString()}`);
  }

  if (facts.length > 0) lines.push("", "附带的诊断信息", ...facts);
  return lines.join("\n");
}
