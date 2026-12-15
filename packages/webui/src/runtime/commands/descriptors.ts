import type { WebuiRunCommandName } from "../../shared/contracts/commands.js";

export interface WebuiCommandDescriptor {
  readonly name: string;
  readonly description: string;
}

export const WEBUI_COMMAND_DESCRIPTORS = {
  help: { name: "help", description: "Show available commands" },
  new: { name: "new", description: "Start a fresh session in the current workspace" },
  compact: { name: "compact", description: "Shorten the active conversation" },
  status: { name: "status", description: "Show account and model status" },
  usage: { name: "usage", description: "Show session usage" },
  model: { name: "model", description: "Choose a model" },
  permission: {
    name: "permission",
    description: "Inspect or switch the runtime permission mode: /permission [status|ask|auto|full]",
  },
  btw: {
    name: "btw",
    description: "Ask a quick side question in a temporary hidden session without interrupting this conversation",
  },
  side: {
    name: "side",
    description: "Alias of /btw: open a temporary side conversation",
  },
} as const satisfies Record<WebuiRunCommandName, WebuiCommandDescriptor>;

