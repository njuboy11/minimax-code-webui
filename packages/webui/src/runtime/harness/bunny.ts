// Bunny (AI Chief): its root, Spaces, tasks, workbench state and model plans.
//
// Every method is a thin passthrough to the kernel's CliService — the runtime
// owns the semantics, this file only narrows what the browser sees. A kernel
// without Bunny has no such member, and that is said once, in the user's words:
// the client treats the refusal as "this host has no Bunny" and hides the whole
// surface instead of drawing controls that could only fail.
import type { WebuiHarnessPort } from "../port.js";
import type { WebuiRuntimeHostHandle } from "./host-contract.js";
import { requireCliService } from "./requirements.js";
import { WEBUI_BUNNY_AGENT_NAME } from "../../shared/contracts/bunny.js";

const UNSUPPORTED = "当前运行时不支持 Bunny。";

export function createBunnyAdapter(
  host: WebuiRuntimeHostHandle,
): Pick<
  WebuiHarnessPort,
  | "getBunnyRoot"
  | "listBunnySpaces"
  | "getBunnySpace"
  | "listBunnyAssignments"
  | "getBunnyViewState"
  | "reportBunnyViewState"
  | "getBunnyPinnedSpaces"
  | "setBunnyPinnedSpaces"
  | "getBunnyModelPlans"
  | "applyBunnyModelPreset"
  | "changeBunnyTaskModel"
  | "createBunnySpace"
  | "updateBunnySpace"
> {
  // Resolved per call, like the other adapters: a host assembled without a CLI
  // service must fail when Bunny is used, not while the adapter is being built.
  const cliService = () => requireCliService(host);
  return {
    async getBunnyRoot() {
      const member = cliService().getBunnyRoot;
      if (!member) throw new Error(UNSUPPORTED);
      return member.call(cliService());
    },

    async listBunnySpaces() {
      const member = cliService().listBunnySpaceRecords;
      if (!member) throw new Error(UNSUPPORTED);
      return member.call(cliService());
    },

    async getBunnySpace(request) {
      const member = cliService().getBunnySpace;
      if (!member) throw new Error(UNSUPPORTED);
      return member.call(cliService(), request.spaceId);
    },

    async listBunnyAssignments(request) {
      const member = cliService().listBunnyTasks;
      if (!member) throw new Error(UNSUPPORTED);
      // The workbench lists Bunny's own tasks; another agent's are reachable
      // by naming it, which is the runtime's parameter rather than a second
      // operation here.
      return member.call(
        cliService(),
        request?.agentName ?? WEBUI_BUNNY_AGENT_NAME,
        request?.limit,
      );
    },

    async getBunnyViewState() {
      const member = cliService().getBunnyViewState;
      if (!member) throw new Error(UNSUPPORTED);
      return member.call(cliService());
    },

    async reportBunnyViewState(request) {
      const member = cliService().reportBunnyViewState;
      if (!member) throw new Error(UNSUPPORTED);
      member.call(cliService(), request);
      return { success: true as const };
    },

    async getBunnyPinnedSpaces() {
      const member = cliService().getBunnyPinnedSpaces;
      if (!member) return [];
      return member.call(cliService());
    },

    async setBunnyPinnedSpaces(request) {
      const member = cliService().setBunnyPinnedSpaces;
      if (!member) throw new Error(UNSUPPORTED);
      return member.call(cliService(), request.spaceIds);
    },

    async getBunnyModelPlans(request) {
      const member = cliService().getBunnyModelPlans;
      if (!member) throw new Error(UNSUPPORTED);
      const plans = await member.call(cliService(), request.sessionId);
      // The runtime's own state may carry no preset list at all; the browser
      // reads a list, so the absence is narrowed here rather than there.
      return { ...plans, modelPresets: plans.modelPresets ?? [] };
    },

    async applyBunnyModelPreset(request) {
      const member = cliService().applyBunnyModelPreset;
      if (!member) throw new Error(UNSUPPORTED);
      await member.call(cliService(), request.sessionId, request.presetId);
      return { success: true as const };
    },

    async changeBunnyTaskModel(request) {
      const member = cliService().changeBunnyTaskModel;
      if (!member) throw new Error(UNSUPPORTED);
      // The runtime validates the model itself and refuses one it cannot
      // resolve, so the write either lands or throws — there is no second
      // answer to narrow here.
      await member.call(cliService(), request.model ?? undefined);
      return { success: true as const };
    },

    async createBunnySpace(request) {
      const member = cliService().createBunnySpace;
      if (!member) throw new Error(UNSUPPORTED);
      return member.call(cliService(), {
        name: request.name,
        ...(request.goal !== undefined ? { goal: request.goal } : {}),
      });
    },

    async updateBunnySpace(request) {
      const member = cliService().updateBunnySpace;
      if (!member) throw new Error(UNSUPPORTED);
      return member.call(cliService(), request.spaceId, {
        ...(request.name !== undefined ? { name: request.name } : {}),
        ...(request.goal !== undefined ? { goal: request.goal } : {}),
      });
    },
  };
}
