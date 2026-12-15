// Selected-message quoting for the transcript.
//
// The toolbar's buttons and the block it inserts are pure decisions: what text
// counts as a quote, how a selected excerpt is wrapped in the context envelope
// the runtime's prompt projection already understands
// (`<user-provided-context>` / `Quoted excerpt:` / `User comment (requested
// change):`, see `packages/harness/.../recent-context.ts`), and how a quote
// lands in a draft that may already hold something. Keeping them here lets the
// transcript component be the DOM half only.

const QUOTE_EXCERPT_MAX_CHARS = 2000;

/** Collapses a DOM selection into one quotable excerpt, or undefined when it
 *  holds no visible text. Whitespace is collapsed so a selection dragged over
 *  rendered markdown does not carry its layout newlines into the prompt. */
export function normalizeWebuiSelectionText(raw: string): string | undefined {
  const compact = raw.replace(/\u00a0/gu, " ").replace(/\s+/gu, " ").trim();
  if (!compact) return undefined;
  return compact.length > QUOTE_EXCERPT_MAX_CHARS
    ? `${compact.slice(0, QUOTE_EXCERPT_MAX_CHARS - 1)}…`
    : compact;
}

/** One quoted excerpt in the runtime's user-provided-context envelope.
 *
 * A comment is the official "User comment (requested change):" form; without
 * one the block carries only the quoted excerpt. The transcript projector strips
 * the wrapper tags when the sent message is rendered back, so the user sees
 * the quoted text rather than raw XML. */
export function buildWebuiQuoteContext(input: {
  readonly text: string;
  readonly comment?: string;
}): string | undefined {
  const excerpt = normalizeWebuiSelectionText(input.text);
  if (!excerpt) return undefined;
  const comment = input.comment?.replace(/\r\n?/gu, "\n").trim();
  const escaped = excerpt.replace(/"/gu, "'");
  const lines = ["<user-provided-context>", "# Added chat context"];
  if (comment) lines.push("User comment (requested change):", comment, "");
  lines.push(`Quoted excerpt: "${escaped}"`, "</user-provided-context>");
  return lines.join("\n");
}

/** Put a quote block ahead of whatever the draft already holds. */
export function composeWebuiQuoteDraft(draft: string, quote: string): string {
  const existing = draft.trim();
  return existing ? `${quote}\n\n${draft}` : `${quote}\n\n`;
}
