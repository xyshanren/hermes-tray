// v0.5.1 — tests for approval modal (store / view / mount handler).
//
// 跟 confirm-modal.test.tsx pattern 1:1 配对: store 状态机 + Preact 渲染 +
// handleApprovalResolve 的 ok/gone/rejected 三分支 (教训 ② 不 fold)。

import { describe, it, expect, beforeEach, vi } from "vitest";
import { render } from "preact";

const respondApproval = vi.fn();
vi.mock("../lib/approvals", async () => {
  const actual = await vi.importActual<typeof import("../lib/approvals")>("../lib/approvals");
  return { ...actual, respondApproval: (...args: unknown[]) => respondApproval(...args) };
});

const showToast = vi.fn();
vi.mock("../lib/toast", () => ({ showToast: (...args: unknown[]) => showToast(...args) }));

import { approvalModalStore } from "./approval-modal-store";
import { ApprovalModal } from "./approval-modal-view";
import { handleApprovalResolve, mountApprovalModal } from "./approval-modal-mount";
import type { ApprovalRequest } from "../lib/approvals";

function request(overrides: Partial<ApprovalRequest> = {}): ApprovalRequest {
  return {
    runId: "chatcmpl-1",
    requestId: "prompt-1",
    executionGeneration: 2,
    command: "rm -rf ./build",
    description: "Delete build directory",
    choices: ["once", "session", "always", "deny"],
    ...overrides,
  };
}

beforeEach(() => {
  approvalModalStore.__resetForTests();
  respondApproval.mockReset();
  showToast.mockReset();
  document.body.innerHTML = "";
});

describe("approvalModalStore", () => {
  it("show → pending; clear → null; 同 requestId 重复帧 no-op", () => {
    const seen: Array<ApprovalRequest | null> = [];
    approvalModalStore.subscribe((s) => seen.push(s.pending));
    approvalModalStore.show(request());
    expect(approvalModalStore.get().pending?.requestId).toBe("prompt-1");
    approvalModalStore.show(request());
    expect(seen).toHaveLength(2); // 初始 + 第一次 show; 重复帧不 notify
    approvalModalStore.clear();
    expect(approvalModalStore.get().pending).toBeNull();
  });
});

describe("<ApprovalModal />", () => {
  // Preact useEffect 在 rAF 后 flush (happy-dom rAF ≈16ms); 10ms 偶发不够,
  // 50ms 稳定覆盖 render → subscribe → setState → effect 两次 flush。
  const tick = () => new Promise((r) => setTimeout(r, 50));

  function mount(onResolve = vi.fn()): HTMLElement {
    const host = document.createElement("div");
    document.body.appendChild(host);
    render(<ApprovalModal onResolve={onResolve} />, host);
    return host;
  }

  it("pending → 渲染 command/description/choices; 点击选择回调对应 choice", async () => {
    const onResolve = vi.fn();
    const host = mount(onResolve);
    expect(host.querySelector('[data-testid="approval-modal"]')).toBeNull();
    approvalModalStore.show(request());
    await tick();
    expect(host.querySelector('[data-testid="approval-command"]')!.textContent).toContain(
      "rm -rf ./build",
    );
    expect(host.querySelector('[data-testid="approval-description"]')!.textContent).toContain(
      "Delete build directory",
    );
    // choices: once/session/always/deny 全显示
    expect(host.querySelector('[data-testid="approval-approve-once"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="approval-approve-session"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="approval-approve-always"]')).not.toBeNull();
    (host.querySelector('[data-testid="approval-approve-once"]') as HTMLButtonElement).click();
    expect(onResolve).toHaveBeenCalledWith(
      expect.objectContaining({ requestId: "prompt-1" }),
      "once",
    );
    (host.querySelector('[data-testid="approval-deny"]') as HTMLButtonElement).click();
    expect(onResolve).toHaveBeenLastCalledWith(
      expect.objectContaining({ requestId: "prompt-1" }),
      "deny",
    );
  });

  it("choices 只有 once/deny → 不渲染 session/always 按钮", async () => {
    const host = mount();
    approvalModalStore.show(request({ choices: ["once", "deny"] }));
    await tick();
    expect(host.querySelector('[data-testid="approval-approve-session"]')).toBeNull();
    expect(host.querySelector('[data-testid="approval-approve-always"]')).toBeNull();
    expect(host.querySelector('[data-testid="approval-approve-once"]')).not.toBeNull();
  });

  it("受保护文件写入 → 显示受保护类别 + 路径", async () => {
    const host = mount();
    approvalModalStore.show(
      request({
        command: "<write to /repo/AGENTS.md>",
        description: "Write to AGENTS.md (project instructions): /repo/AGENTS.md.",
      }),
    );
    await tick();
    const box = host.querySelector('[data-testid="approval-protected"]');
    expect(box).not.toBeNull();
    expect(box!.textContent).toContain("AGENTS.md");
    expect(box!.textContent).toContain("/repo/AGENTS.md");
  });

  it("error / submitting 状态渲染 (按钮禁用)", async () => {
    const host = mount();
    approvalModalStore.show(request());
    await tick();
    approvalModalStore.setError("网关拒绝了回执 (HTTP 400)");
    approvalModalStore.setSubmitting(true);
    await tick();
    expect(host.querySelector('[data-testid="approval-error"]')!.textContent).toContain("HTTP 400");
    expect(host.querySelector('[data-testid="approval-submitting"]')).not.toBeNull();
    expect(
      (host.querySelector('[data-testid="approval-approve-once"]') as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("Escape → 拒绝 (fail-closed); submitting 中忽略", async () => {
    const onResolve = vi.fn();
    mount(onResolve);
    approvalModalStore.show(request());
    await tick();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onResolve).toHaveBeenCalledWith(expect.objectContaining({ runId: "chatcmpl-1" }), "deny");
    onResolve.mockReset();
    approvalModalStore.setSubmitting(true);
    await tick();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onResolve).not.toHaveBeenCalled();
  });
});

describe("handleApprovalResolve (回执三分支)", () => {
  it("ok → clear 弹窗", async () => {
    approvalModalStore.show(request());
    respondApproval.mockResolvedValueOnce({ ok: true, status: 200, message: "", gone: false });
    await handleApprovalResolve(request(), "once");
    expect(respondApproval).toHaveBeenCalledWith(expect.objectContaining({ runId: "chatcmpl-1" }), "once");
    expect(approvalModalStore.get().pending).toBeNull();
  });

  it("gone (409) → clear + 错误 toast", async () => {
    approvalModalStore.show(request());
    respondApproval.mockResolvedValueOnce({
      ok: false,
      status: 409,
      message: "审批已失效（可能已超时或本轮已结束）。",
      gone: true,
    });
    await handleApprovalResolve(request(), "once");
    expect(approvalModalStore.get().pending).toBeNull();
    expect(showToast).toHaveBeenCalledWith("审批已失效", expect.stringContaining("审批已失效"), "error");
  });

  it("rejected/transport → 保留弹窗 + error 文案 + 解除 submitting", async () => {
    approvalModalStore.show(request());
    respondApproval.mockResolvedValueOnce({
      ok: false,
      status: 400,
      message: "网关拒绝了回执 (HTTP 400): invalid",
      gone: false,
    });
    await handleApprovalResolve(request(), "once");
    expect(approvalModalStore.get().pending).not.toBeNull();
    expect(approvalModalStore.get().error).toContain("HTTP 400");
    expect(approvalModalStore.get().submitting).toBe(false);
    expect(showToast).not.toHaveBeenCalled();
  });
});

describe("mountApprovalModal (教训 ④ hidden sync)", () => {
  it("toggles parent .hidden with pending state", () => {
    const root = document.createElement("div");
    root.id = "approval-modal";
    root.className = "modal-overlay hidden";
    document.body.appendChild(root);
    mountApprovalModal();
    expect(root.classList.contains("hidden")).toBe(true);
    approvalModalStore.show(request());
    expect(root.classList.contains("hidden")).toBe(false);
    approvalModalStore.clear();
    expect(root.classList.contains("hidden")).toBe(true);
  });
});
