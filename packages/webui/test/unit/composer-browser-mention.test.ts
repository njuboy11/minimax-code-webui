// `@Chrome` is the composer's browser reference.
//
// The mention list builds from plugins, the browser, and local resources; this
// pins that the browser option is offered for an empty query and for `chr`,
// that choosing it inserts `@Chrome`, and that the editor knows how to draw
// the row's icon.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const read = (relative: string): string =>
  readFileSync(fileURLToPath(new URL(`../../src/client/${relative}`, import.meta.url)), "utf8");

describe("composer @Chrome mention", () => {
  const composer = read("features/composer/ui/WebuiComposer.tsx");
  const staging = read("features/composer/ui/ComposerEditorStaging.tsx");

  it("offers a browser choice filtered by its own name", () => {
    expect(composer).toContain("browserMentionMatches");
    expect(composer).toContain('name: "Chrome"');
    expect(composer).toContain('label: "@Chrome"');
    expect(composer).toContain('section: "浏览器"');
    expect(composer).toContain('"chrome".includes(mentionQuery)');
  });

  it("inserts @Chrome when the choice is chosen", () => {
    expect(composer).toContain('choice.kind === "plugin" || choice.kind === "browser"');
    expect(composer).toContain("replaceMention(`@${choice.name}`)");
  });

  it("carries the browser kind and its icon in the mention popup", () => {
    expect(staging).toContain('kind: "browser"');
    expect(staging).toContain("IconBrandChrome");
    expect(staging).toContain('choice.kind === "browser"');
  });
});
