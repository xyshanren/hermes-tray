// v0.4.0 / v0.5.1 — Protected files helper tests.
//
// v0.5.1 (D): 旧 <ProtectedFilesApproval filePath> 预埋组件由真实审批弹窗
// (views/ApprovalModal, SSE approval.request 驱动) 取代; 本文件只保留
// helper 契约 (isProtectedPath / findProtectedPath / 显示名), 弹窗测试在
// src/views/approval-modal.test.tsx。

import { describe, it, expect, beforeEach } from "vitest";
import {
  findProtectedPath,
  isProtectedPath,
  PROTECTED_CATEGORY_DISPLAY,
  PROTECTED_APPROVAL_MESSAGE,
} from "../lib/protectedFiles";

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("protectedFiles (helper)", () => {
  it("AGENTS.md 任何位置 → agents category (跟 v0.21 protocol 1:1)", () => {
    const m = isProtectedPath("/home/user/project/AGENTS.md");
    expect(m).not.toBeNull();
    expect(m!.category).toBe("agents");
    expect(m!.path).toBe("/home/user/project/AGENTS.md");
  });

  it("~/.hermes/skills/ 任何文件 → skills category (跟 v0.21 1:1)", () => {
    const m = isProtectedPath("/home/user/.hermes/skills/foo/SKILL.md");
    expect(m).not.toBeNull();
    expect(m!.category).toBe("skills");
  });

  it("~/.hermes/memories/ 任何文件 → memories category (跟 v0.21 1:1)", () => {
    const m = isProtectedPath("/home/user/.hermes/memories/x/y.md");
    expect(m).not.toBeNull();
    expect(m!.category).toBe("memories");
  });

  it("非受保护文件 → null (跟 mavis UX 倒退审计 1:1 配对 0 改 happy path)", () => {
    expect(isProtectedPath("/home/user/main.py")).toBeNull();
    expect(isProtectedPath("/repo/README.md")).toBeNull();
    expect(isProtectedPath("/tmp/foo.txt")).toBeNull();
    expect(isProtectedPath("")).toBeNull();
  });

  it("PROTECTED_CATEGORY_DISPLAY 3 类都有 label (跟 plan §1.4 1:1 配对)", () => {
    expect(PROTECTED_CATEGORY_DISPLAY.agents).toContain("AGENTS.md");
    expect(PROTECTED_CATEGORY_DISPLAY.skills).toContain("skills");
    expect(PROTECTED_CATEGORY_DISPLAY.memories).toContain("memories");
  });

  it("PROTECTED_APPROVAL_MESSAGE 包含关键警告 (跟 upstream 1:1 配对结构)", () => {
    expect(PROTECTED_APPROVAL_MESSAGE).toContain("protected");
    expect(PROTECTED_APPROVAL_MESSAGE).toContain("agent");
  });
});

describe("findProtectedPath (v0.5.1 — 从审批 command/description 识别受保护文件)", () => {
  it("agent-cn protected-write 审批形状: command=<write to …> + description", () => {
    const text =
      "<write to /home/user/project/AGENTS.md> Write to AGENTS.md (project instructions): /home/user/project/AGENTS.md. Protected, so writes require your approval.";
    const m = findProtectedPath(text);
    expect(m).not.toBeNull();
    expect(m!.category).toBe("agents");
    expect(m!.path).toBe("/home/user/project/AGENTS.md");
  });

  it("skills / memories 路径命中所属类别", () => {
    expect(findProtectedPath("write /root/.hermes/skills/foo/SKILL.md.")!.category).toBe("skills");
    expect(findProtectedPath("write /root/.hermes/memories/x.md")!.category).toBe("memories");
  });

  it("普通命令 → null", () => {
    expect(findProtectedPath("rm -rf ./build")).toBeNull();
    expect(findProtectedPath("")).toBeNull();
  });
});
