import { WEBUI_COMMAND_DESCRIPTORS } from "./descriptors.js";
import type { WebuiHarnessPort } from "../port.js";
import type { WebuiModelEntry } from "../../shared/contracts/models.js";

// The request and result shapes are the wire contract, declared once in
// `shared/contracts/terminal.ts` and re-exported here so the runner's callers
// keep one import site.
export type {
  WebuiRunCommandRequest,
  WebuiRunCommandResult,
} from "../../shared/contracts/terminal.js";
import type {
  WebuiRunCommandRequest,
  WebuiRunCommandResult,
} from "../../shared/contracts/terminal.js";

export async function runWebuiCommand(
  port: Pick<
    WebuiHarnessPort,
    | "createSession"
    | "getSession"
    | "getAccountStatus"
    | "getSessionUsage"
    | "listModels"
    | "selectModel"
    | "requestCompaction"
    | "getPermissionMode"
    | "setPermissionMode"
  >,
  request: WebuiRunCommandRequest,
): Promise<WebuiRunCommandResult> {
  if (request.command === "help") {
    return {
      handled: true,
      data: Object.values(WEBUI_COMMAND_DESCRIPTORS),
      output: Object.values(WEBUI_COMMAND_DESCRIPTORS)
        .map(({ name, description }) => `/${name} — ${description}`)
        .join("\n"),
    };
  }
  if (request.command === "new") {
    if (!request.workspaceDir) throw new Error("workspaceDir is required for /new");
    const session = await port.createSession({
      name: request.agentName ?? "main",
      workspaceDir: request.workspaceDir,
    });
    return { handled: true, data: session, output: "New session created." };
  }
  if (request.command === "permission") {
    return runPermissionCommand(port, request.input);
  }
  if (!request.sessionId) throw new Error(`sessionId is required for /${request.command}`);
  if (request.command === "btw" || request.command === "side") {
    const question = request.input?.trim();
    if (!question) {
      return { handled: true, output: `用法：/${request.command} <问题>` };
    }
    // The side session is a hidden Runtime branch (the same `peek_btw_session`
    // purpose the TUI's /btw uses): it never appears in the session list and its
    // turns stay out of the parent conversation context.
    const parent = await port.getSession({ id: request.sessionId });
    const parentSession = (parent?.session ?? {}) as Record<string, unknown>;
    const workspaceDir = typeof parentSession.workspaceDir === "string" ? parentSession.workspaceDir : undefined;
    const created = await port.createSession({
      name: request.agentName ?? "main",
      ...(workspaceDir ? { workspaceDir } : {}),
      parentSessionId: request.sessionId,
      purpose: "peek_btw_session",
      visibility: "hidden",
      title: "BTW",
    });
    const createdRecord = (created ?? {}) as Record<string, unknown>;
    const createdSession = (createdRecord.session ?? {}) as Record<string, unknown>;
    const sessionId =
      typeof createdRecord.sessionId === "string"
        ? createdRecord.sessionId
        : typeof createdSession.sessionId === "string"
          ? createdSession.sessionId
          : undefined;
    if (!sessionId) throw new Error("Runtime did not return a side session id.");
    return {
      handled: true,
      data: { ...createdRecord, sessionId, question },
      output: `Side session created.`,
    };
  }
  if (request.command === "compact") {
    const result = await port.requestCompaction({
      name: request.agentName ?? "main",
      id: request.sessionId,
      reason: "ui_request",
      ...(request.input?.trim() ? { customInstructions: request.input.trim() } : {}),
    });
    if (result.success) return { handled: true, data: result, output: formatCompaction(result) };
    if (result.code === "NOTHING_TO_COMPACT" || result.code === "unchanged") {
      return { handled: true, output: "No compaction is needed for this conversation yet." };
    }
    throw runtimeRejected(result.code, result.error);
  }
  if (request.command === "status") {
    const [account, session] = await Promise.all([
      port.getAccountStatus({ sessionId: request.sessionId }),
      port.getSession({ id: request.sessionId }),
    ]);
    return {
      handled: true,
      data: { account, session },
      output: formatStatus(account, session.session ?? {}),
    };
  }
  if (request.command === "usage") {
    const usage = await port.getSessionUsage({ id: request.sessionId });
    return { handled: true, data: usage, output: formatUsage(usage) };
  }
  const models = await port.listModels({ sessionId: request.sessionId });
  if (!request.input?.trim()) {
    return { handled: true, data: models, output: formatModels(models) };
  }
  const selection = resolveModelSelection(models, request.input);
  const selected = await port.selectModel({ ...selection, sessionId: request.sessionId });
  if (!selected.success) throw new Error(`Runtime rejected model selection ${request.input}.`);
  return { handled: true, data: selected, output: `Model selected: ${formatModel(selection)}` };
}

function formatStatus(account: Record<string, unknown>, session: Record<string, unknown>): string {
  const model = session.model ?? account.model ?? "not selected";
  const workspace = session.workspaceDir ?? "unknown";
  return [`Model: ${String(model)}`, `Workspace: ${String(workspace)}`].join("\n");
}

function formatUsage(usage: Record<string, unknown>): string {
  return Object.entries(usage)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => `${key}: ${String(value)}`)
    .join("\n");
}

function formatModels(models: readonly WebuiModelEntry[]): string {
  return models
    .map((model) => `${formatModel(model)}${model.selected ? " (selected)" : ""}`)
    .join("\n");
}

function formatModel(model: { readonly providerId: string; readonly modelId: string; readonly variant?: string }): string {
  return `${model.providerId}/${model.modelId}${model.variant ? `#${model.variant}` : ""}`;
}

function resolveModelSelection(models: readonly WebuiModelEntry[], input: string): WebuiModelEntry {
  const normalized = input.trim().toLowerCase();
  const [rawProviderId, modelAndVariant] = normalized.split("/");
  const providerId = rawProviderId ?? normalized;
  const [modelId, variant] = (modelAndVariant ?? providerId).split("#");
  const selected = models.find(
    (model) =>
      (model.providerId.toLowerCase() === (modelAndVariant ? providerId : "") &&
        model.modelId.toLowerCase() === modelId &&
        (variant === undefined || model.variant?.toLowerCase() === variant)) ||
      model.modelId.toLowerCase() === normalized,
  );
  return selected ?? {
    providerId,
    modelId: modelId ?? normalized,
    ...(variant ? { variant } : {}),
  };
}

function formatCompaction(result: Record<string, unknown>): string {
  return [
    "Compaction completed.",
    ...(result.messagesBefore !== undefined && result.messagesAfter !== undefined
      ? [`Messages: ${String(result.messagesBefore)} → ${String(result.messagesAfter)}`]
      : []),
    ...(result.tokensBefore !== undefined && result.tokensAfter !== undefined
      ? [`Tokens: ${String(result.tokensBefore)} → ${String(result.tokensAfter)}`]
      : []),
  ].join("\n");
}

function runtimeRejected(code: unknown, error: unknown): Error {
  const rejected = new Error(String(error ?? "Runtime rejected the compaction request."));
  Object.assign(rejected, { code });
  return rejected;
}


type PermissionModeValue = "default" | "auto" | "bypassPermissions";

const PERMISSION_MODE_ARGUMENTS: Readonly<Record<string, PermissionModeValue | "status">> = {
  status: "status",
  ask: "default",
  default: "default",
  auto: "auto",
  full: "bypassPermissions",
  bypass: "bypassPermissions",
  bypasspermissions: "bypassPermissions",
};

const PERMISSION_MODE_LABELS: Readonly<Record<string, string>> = {
  default: "Ask",
  auto: "Auto",
  bypassPermissions: "Full access",
};

function readPermissionMode(value: unknown): string | undefined {
  if (typeof value === "string" && value) return value;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    for (const key of ["mode", "permissionMode", "value"]) {
      if (typeof record[key] === "string" && record[key]) return record[key] as string;
    }
  }
  return undefined;
}

async function runPermissionCommand(
  port: Pick<
    import("../port.js").WebuiHarnessPort,
    "getPermissionMode" | "setPermissionMode"
  >,
  rawInput: string | undefined,
): Promise<WebuiRunCommandResult> {
  const input = (rawInput ?? "").trim().toLowerCase();
  const command = input ? PERMISSION_MODE_ARGUMENTS[input] : "status";
  if (!command) {
    return {
      handled: true,
      output: "用法：/permission [status|ask|auto|full]",
    };
  }
  if (command === "status") {
    if (!port.getPermissionMode) {
      return {
        handled: true,
        data: { available: false },
        output: "Permission mode is not exposed by this runtime.",
      };
    }
    const result = await port.getPermissionMode();
    const mode = readPermissionMode(result) ?? "unknown";
    return {
      handled: true,
      data: { mode, available: true },
      output: `Permission mode: ${mode}${PERMISSION_MODE_LABELS[mode] ? ` (${PERMISSION_MODE_LABELS[mode]})` : ""}`,
    };
  }
  if (!port.setPermissionMode) {
    return {
      handled: true,
      data: { available: false },
      output: "Permission mode cannot be changed by this runtime.",
    };
  }
  const result = await port.setPermissionMode({ mode: command });
  const settled = readPermissionMode(result) ?? command;
  return {
    handled: true,
    data: { mode: settled, changed: settled === command },
    output: `Permission mode: ${settled}${PERMISSION_MODE_LABELS[settled] ? ` (${PERMISSION_MODE_LABELS[settled]})` : ""}`,
  };
}
