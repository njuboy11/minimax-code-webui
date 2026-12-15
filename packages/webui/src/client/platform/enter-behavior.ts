// What Enter does in the composer: send the message (the default) or break the
// line. `send` keeps the pre-existing behaviour; `newline` swaps the plain
// Enter and Ctrl/Cmd+Enter roles so multi-line drafts do not send by accident.

export type WebuiEnterBehavior = "send" | "newline";

export const WEBUI_ENTER_BEHAVIOR_STORAGE_KEY = "webui-enter-behavior";

export const WEBUI_ENTER_BEHAVIOR_DEFAULT: WebuiEnterBehavior = "send";

export const WEBUI_ENTER_BEHAVIOR_OPTIONS = [
  { value: "send", label: "按 Enter 发送（Shift+Enter 换行）" },
  { value: "newline", label: "按 Enter 换行（Ctrl/Cmd+Enter 发送）" },
] as const satisfies readonly { readonly value: WebuiEnterBehavior; readonly label: string }[];

export function parseWebuiEnterBehavior(value: unknown): WebuiEnterBehavior {
  return value === "newline" || value === "send" ? value : WEBUI_ENTER_BEHAVIOR_DEFAULT;
}
