// The rail's 本地 / 云端 scope switch.
//
// The package has no DOM environment, so the markup is pinned through
// renderToStaticMarkup: the switch sits after the navigation rows and before
// the panels, local is the default selection, only the local pane is visible
// at first, and the cloud pane renders just its two empty groups and the
// kernel note. The scroll-position bookkeeping that keeps the local pane where
// the reader left it is covered as a pure projection.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";

import { shellElement } from "./support/shell-fixture.js";
import {
  WEBUI_RAIL_SCOPE_DEFAULT,
  createWebuiRailScopeScrollPositions,
  rememberWebuiRailScopeScroll,
  webuiRailScopeScrollTop,
} from "../../src/client/features/sessions/projection/rail-scope.js";

function renderRailShell(): string {
  return renderToStaticMarkup(shellElement({ label: "webui-foundation" }));
}

function tagAround(html: string, marker: string): string {
  const at = html.indexOf(marker);
  expect(at, `${marker} missing from the rail`).toBeGreaterThan(-1);
  return html.slice(html.lastIndexOf("<", at), html.indexOf(">", at) + 1);
}

describe("rail 本地 / 云端 scope", () => {
  it("defaults to 本地 and places the switch between navigation and the panels", () => {
    const html = renderRailShell();
    const navigation = html.indexOf('data-webui-nav-item="远程"');
    const scopeSwitch = html.indexOf('data-testid="rail-scope-switch"');
    const localPanel = html.indexOf('data-webui-rail-scope-panel="local"');
    const projectList = html.indexOf('data-webui-project-list="true"');

    expect(WEBUI_RAIL_SCOPE_DEFAULT).toBe("local");
    expect(navigation).toBeGreaterThan(-1);
    expect(scopeSwitch).toBeGreaterThan(navigation);
    expect(localPanel).toBeGreaterThan(scopeSwitch);
    expect(projectList).toBeGreaterThan(localPanel);

    expect(tagAround(html, 'data-testid="rail-scope-local"')).toMatch(/data-selected="true"/u);
    expect(tagAround(html, 'data-testid="rail-scope-cloud"')).toMatch(/data-selected="false"/u);
    // Both options pair a glyph with their label.
    expect(html).toMatch(/data-testid="rail-scope-local"[^>]*>[\s\S]*?<svg[\s\S]*?本地/u);
    expect(html).toMatch(/data-testid="rail-scope-cloud"[^>]*>[\s\S]*?<svg[\s\S]*?云端/u);

    expect(tagAround(html, 'data-webui-rail-scope-panel="local"')).not.toMatch(/\shidden/u);
    expect(tagAround(html, 'data-webui-rail-scope-panel="cloud"')).toMatch(/\shidden=""/u);
  });

  it("keeps the local pane's Agent Team and project list mounted", () => {
    const html = renderRailShell();
    const localPanel = html.indexOf('data-webui-rail-scope-panel="local"');
    const cloudPanel = html.indexOf('data-webui-rail-scope-panel="cloud"');
    const local = html.slice(localPanel, cloudPanel);

    expect(local).toContain('data-testid="rail-agent-team"');
    expect(local).toContain("Agent 团队");
    expect(local).toContain('data-webui-project-list="true"');
    expect(local).toContain('data-webui-rail-section-id="projects"');
  });

  it("renders only the cloud empty states and kernel note, with no data rows", () => {
    const html = renderRailShell();
    const cloudPanel = html.indexOf('data-webui-rail-scope-panel="cloud"');
    const cloud = html.slice(cloudPanel);

    expect(cloud).toContain("项目");
    expect(cloud).toContain("最近任务");
    expect(cloud).toContain("暂无云端项目");
    expect(cloud).toContain("暂无云端任务");
    expect(cloud).toContain("内核");
    expect(tagAround(html, 'data-testid="rail-cloud-projects"')).toMatch(/^<div\b/u);
    // The cloud pane carries no local session/project rows and no agent team.
    expect(cloud).not.toContain("data-webui-project-link");
    expect(cloud).not.toContain("data-webui-session-link");
    expect(cloud).not.toContain("data-webui-rail-task-row");
    expect(cloud).not.toContain('data-testid="rail-agent-team"');
  });

  it("keeps each scope's scroll position across the switch", () => {
    const positions = createWebuiRailScopeScrollPositions();
    expect(webuiRailScopeScrollTop(positions, "local")).toBe(0);
    expect(webuiRailScopeScrollTop(positions, "cloud")).toBe(0);

    rememberWebuiRailScopeScroll(positions, "local", 248);
    rememberWebuiRailScopeScroll(positions, "cloud", 12);
    expect(webuiRailScopeScrollTop(positions, "local")).toBe(248);
    expect(webuiRailScopeScrollTop(positions, "cloud")).toBe(12);

    // Returning to local restores the saved offset; cloud's own offset does not
    // overwrite it.
    rememberWebuiRailScopeScroll(positions, "cloud", 0);
    expect(webuiRailScopeScrollTop(positions, "local")).toBe(248);

    rememberWebuiRailScopeScroll(positions, "local", Number.NaN);
    expect(webuiRailScopeScrollTop(positions, "local")).toBe(0);
    rememberWebuiRailScopeScroll(positions, "local", -40);
    expect(webuiRailScopeScrollTop(positions, "local")).toBe(0);
  });

  it("wires no cloud operation into the rail", () => {
    const region = readFileSync(
      new URL("../../src/client/features/sessions/ui/SessionRailRegion.tsx", import.meta.url),
      "utf8",
    );
    // Both panes stay mounted and the switch only changes local state + scroll
    // restoration; no cloud workflow or request is touched.
    expect(region).toMatch(/hidden=\{railScope !== "local"\}/u);
    expect(region).toMatch(/hidden=\{railScope !== "cloud"\}/u);
    expect(region).toMatch(/rememberWebuiRailScopeScroll/u);
    expect(region).toMatch(/webuiRailScopeScrollTop/u);
    expect(region).not.toMatch(/fetch\(|cloudWorkflows|loadCloud|listCloud/u);
  });
});
