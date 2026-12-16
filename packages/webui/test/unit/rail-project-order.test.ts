// The 项目 section's default order and dragged order.
//
// The rail's project rows are stored browser-locally once the person drags
// them. These cases pin the two layers — the default (creation order, 未选项目
// last) and the saved dragged order that overrides it (any row, including
// 未选项目, can sit anywhere) — plus the drag move helper and the storage
// round-trip. The VM105 data is the load-bearing case: the records arrive as
// 未选项目, bunny, workspace, and with no saved order the rail must show
// workspace → bunny → 未选项目.

import { describe, expect, it } from "vitest";
import {
  WEBUI_UNASSIGNED_PROJECT_KEY,
  moveWebuiProjectKey,
  sortWebuiProjects,
  type WebuiProjectGroup,
} from "../../src/client/features/sessions/projection/rail-groups.js";
import {
  readWebuiProjectOrder,
  writeWebuiProjectOrder,
  type WebuiSidebarStorage,
} from "../../src/client/platform/sidebar-preferences.js";

const project = (over: Partial<WebuiProjectGroup> & { key: string }): WebuiProjectGroup => ({
  name: over.key,
  latestSessionId: "",
  sessionIds: [],
  updatedAt: 10,
  ...over,
});

const memoryStorage = (): WebuiSidebarStorage => {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
  };
};

// Shaped like VM105's records: unassigned has the newest activity, bunny is
// newer than workspace, and all of them have recent_at_ms = null. Creation
// order (projectId) is workspace 25 → bunny 33, with default 1 first.
const VM105_PROJECTS: readonly WebuiProjectGroup[] = [
  project({ key: WEBUI_UNASSIGNED_PROJECT_KEY, name: "未选项目", updatedAt: 300, projectId: 1 }),
  project({ key: "/root/mcode-lab-data/bunny", name: "bunny", updatedAt: 200, projectId: 33 }),
  project({
    key: "/root/mcode-lab-data/sessions/mvs_16ccf05932da49acb40a30596e0e27cb/workspace",
    name: "workspace",
    updatedAt: 100,
    projectId: 25,
  }),
];

const names = (projects: readonly WebuiProjectGroup[]): readonly string[] =>
  projects.map((entry) => entry.name);

describe("sortWebuiProjects", () => {
  it("sorts named projects by creation order and pins 未选项目 last on VM105", () => {
    expect(names(sortWebuiProjects(VM105_PROJECTS))).toEqual(["workspace", "bunny", "未选项目"]);
  });

  it("keeps 未选项目 last even when it has the newest activity", () => {
    const sorted = sortWebuiProjects([
      project({ key: WEBUI_UNASSIGNED_PROJECT_KEY, name: "未选项目", updatedAt: 999, projectId: 1 }),
      project({ key: "/work/alpha", name: "alpha", updatedAt: 1, projectId: 2 }),
    ]);
    expect(names(sorted)).toEqual(["alpha", "未选项目"]);
  });

  it("lets a saved dragged order win over the default order", () => {
    const bunny = VM105_PROJECTS[1]!;
    const workspace = VM105_PROJECTS[2]!;
    const sorted = sortWebuiProjects(VM105_PROJECTS, [bunny.key, workspace.key]);
    expect(names(sorted)).toEqual(["bunny", "workspace", "未选项目"]);
  });

  it("keeps unlisted projects after saved ones in default order", () => {
    const bunny = VM105_PROJECTS[1]!;
    const sorted = sortWebuiProjects(
      [
        ...VM105_PROJECTS,
        project({ key: "/work/late", name: "late", updatedAt: 1, projectId: 40 }),
      ],
      [bunny.key],
    );
    expect(names(sorted)).toEqual(["bunny", "workspace", "late", "未选项目"]);
  });

  it("lets a saved order place 未选项目 first or in the middle", () => {
    const unassigned = VM105_PROJECTS[0]!;
    const bunny = VM105_PROJECTS[1]!;
    const workspace = VM105_PROJECTS[2]!;
    expect(
      names(sortWebuiProjects(VM105_PROJECTS, [unassigned.key, workspace.key, bunny.key])),
    ).toEqual(["未选项目", "workspace", "bunny"]);
    expect(
      names(sortWebuiProjects(VM105_PROJECTS, [workspace.key, unassigned.key, bunny.key])),
    ).toEqual(["workspace", "未选项目", "bunny"]);
  });

  it("falls back to recent activity for groups built without project records", () => {
    const sorted = sortWebuiProjects([
      project({ key: "/work/old", name: "old", updatedAt: 10 }),
      project({ key: WEBUI_UNASSIGNED_PROJECT_KEY, name: "未选项目", updatedAt: 30 }),
      project({ key: "/work/new", name: "new", updatedAt: 20 }),
    ]);
    expect(names(sorted)).toEqual(["new", "old", "未选项目"]);
  });
});

describe("moveWebuiProjectKey", () => {
  const order = ["workspace", "bunny", WEBUI_UNASSIGNED_PROJECT_KEY];

  it("moves a project after another", () => {
    expect(moveWebuiProjectKey(order, "workspace", "bunny", "after")).toEqual([
      "bunny",
      "workspace",
      WEBUI_UNASSIGNED_PROJECT_KEY,
    ]);
  });

  it("moves a project before another", () => {
    expect(moveWebuiProjectKey(order, "workspace", "bunny", "before")).toEqual(order);
  });

  it("moves a named project after 未选项目", () => {
    expect(moveWebuiProjectKey(order, "workspace", WEBUI_UNASSIGNED_PROJECT_KEY, "after")).toEqual([
      "bunny",
      WEBUI_UNASSIGNED_PROJECT_KEY,
      "workspace",
    ]);
  });

  it("moves 未选项目 before a named project or between named projects", () => {
    expect(moveWebuiProjectKey(order, WEBUI_UNASSIGNED_PROJECT_KEY, "workspace", "before")).toEqual([
      WEBUI_UNASSIGNED_PROJECT_KEY,
      "workspace",
      "bunny",
    ]);
    expect(moveWebuiProjectKey(order, WEBUI_UNASSIGNED_PROJECT_KEY, "workspace", "after")).toEqual([
      "workspace",
      WEBUI_UNASSIGNED_PROJECT_KEY,
      "bunny",
    ]);
    expect(moveWebuiProjectKey(order, WEBUI_UNASSIGNED_PROJECT_KEY, "bunny", "after")).toEqual(order);
  });

  it("appends to the end when dropped on an unknown target", () => {
    expect(moveWebuiProjectKey(["workspace", "bunny"], "workspace", "missing", "after")).toEqual([
      "bunny",
      "workspace",
    ]);
  });

  it("leaves the order unchanged for a self drop or an unknown dragged key", () => {
    expect(moveWebuiProjectKey(order, "workspace", "workspace", "before")).toBe(order);
    expect(moveWebuiProjectKey(order, "missing", "bunny", "after")).toBe(order);
  });
});

describe("project order storage", () => {
  it("round-trips and de-duplicates the saved order", () => {
    const storage = memoryStorage();
    expect(readWebuiProjectOrder(storage)).toEqual([]);
    const written = writeWebuiProjectOrder(storage, ["bunny", "workspace", "bunny"]);
    expect(written).toEqual(["bunny", "workspace"]);
    expect(readWebuiProjectOrder(storage)).toEqual(["bunny", "workspace"]);
  });
});
