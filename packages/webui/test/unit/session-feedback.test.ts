import { describe, expect, it } from "vitest";

import { buildWebuiFeedbackText } from "../../src/client/features/sessions/projection/session-feedback.js";
import { WEBUI_RAIL_MENU } from "../../src/client/features/sessions/projection/rail-menu.js";

describe("session feedback report", () => {
  it("formats the description, contact and task diagnostics", () => {
    const text = buildWebuiFeedbackText({
      description: "  工具调用卡住了  ",
      contact: "user@example.com",
      session: {
        sessionId: "session-1",
        title: "修复构建",
        workspaceDir: "/workspace/project",
      },
      version: "0.8.5",
      environment: {
        userAgent: "TestBrowser/1.0",
        platform: "Linux x86_64",
        language: "zh-CN",
        timeZone: "Asia/Shanghai",
      },
      createdAt: Date.UTC(2026, 11, 15, 12, 0, 0),
    });
    expect(text).toContain("问题反馈");
    expect(text).toContain("工具调用卡住了");
    expect(text).toContain("user@example.com");
    expect(text).toContain("任务 ID：session-1");
    expect(text).toContain("任务标题：修复构建");
    expect(text).toContain("工作区：/workspace/project");
    expect(text).toContain("客户端版本：0.8.5");
    expect(text).toContain("系统平台：Linux x86_64");
    expect(text).toContain("反馈时间：2026-12-15T12:00:00.000Z");
  });

  it("omits empty optional fields", () => {
    const text = buildWebuiFeedbackText({ description: "界面错位" });
    expect(text).not.toContain("联系方式");
    expect(text).not.toContain("任务 ID");
    expect(text).not.toContain("客户端版本");
    expect(text).not.toContain("附带的诊断信息");
  });
});

describe("rail feedback menu entry", () => {
  it("is declared as wired rather than unwired", () => {
    const entry = WEBUI_RAIL_MENU.session.find((item) => item.key === "feedback");
    expect(entry?.kind).toBe("item");
    expect(entry?.unwired).toBeUndefined();
    expect(typeof entry?.label === "function" ? entry.label({ pinned: false, archived: false }) : entry?.label).toBe("问题反馈");
  });
});
