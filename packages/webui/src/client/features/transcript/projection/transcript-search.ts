// In-conversation search: find a query across the messages the transcript
// shows, and say where each match is.
//
// The search runs over the projected groups rather than the DOM: the transcript
// renders markdown through React and a highlight that wrapped text nodes would
// fight the renderer. Each match carries the group (message) it belongs to, so
// the view can scroll that message into sight and mark the whole message.

import type { WebuiTranscriptGroup } from "./transcript-projection.js";
import type { WebuiTranscriptItem } from "../contracts/transcript-view.js";

export interface WebuiTranscriptSearchMatch {
  /** Stable identity for the active-match highlight. */
  readonly key: string;
  readonly groupId: string;
  readonly role: "user" | "assistant" | "other";
  readonly start: number;
  readonly end: number;
  readonly snippet: string;
}

const SNIPPET_BEFORE = 16;
const SNIPPET_AFTER = 28;

function itemText(item: WebuiTranscriptItem): string {
  if ("text" in item && typeof item.text === "string") return item.text;
  if (item.kind === "questionnaire_response") {
    return item.summary.answers
      .map((answer) => `${answer.question}\n${answer.labels.join(" ")}`)
      .join("\n");
  }
  return "";
}

function groupText(group: WebuiTranscriptGroup): { readonly text: string; readonly role: WebuiTranscriptSearchMatch["role"] } {
  const parts: string[] = [];
  for (const item of group.items) {
    const text = itemText(item);
    if (text) parts.push(text);
  }
  const role: WebuiTranscriptSearchMatch["role"] = group.items.some((item) => item.kind === "user")
    ? "user"
    : group.items.some((item) => item.kind === "assistant")
      ? "assistant"
      : "other";
  return { text: parts.join("\n"), role };
}

function snippetAround(text: string, start: number, end: number): string {
  const from = Math.max(0, start - SNIPPET_BEFORE);
  const to = Math.min(text.length, end + SNIPPET_AFTER);
  const body = text.slice(from, to).replace(/\s+/gu, " ").trim();
  return `${from > 0 ? "…" : ""}${body}${to < text.length ? "…" : ""}`;
}

export function searchWebuiTranscriptGroups(
  groups: readonly WebuiTranscriptGroup[],
  rawQuery: string,
): readonly WebuiTranscriptSearchMatch[] {
  const query = rawQuery.trim();
  if (!query) return [];
  const needle = query.toLocaleLowerCase();
  const matches: WebuiTranscriptSearchMatch[] = [];
  groups.forEach((group, groupIndex) => {
    const { text, role } = groupText(group);
    if (!text) return;
    const haystack = text.toLocaleLowerCase();
    let from = 0;
    while (from <= haystack.length - needle.length) {
      const index = haystack.indexOf(needle, from);
      if (index < 0) break;
      const end = index + needle.length;
      matches.push({
        key: `${groupIndex}:${group.messageId}:${index}`,
        groupId: group.messageId,
        role,
        start: index,
        end,
        snippet: snippetAround(text, index, end),
      });
      from = end;
    }
  });
  return matches;
}
