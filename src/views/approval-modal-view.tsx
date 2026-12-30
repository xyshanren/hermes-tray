// v0.5.1 — D: 服务端审批弹窗 (SSE `event: approval.request` → 用户裁决 →
// `POST /v1/runs/{completion_id}/approval`)。
//
// 取代 v0.4.0 预埋的 <ProtectedFilesApproval filePath> (从未挂载, 且真实
// 协议 payload 是 command/description/choices 而非文件路径)。受保护文件
// 写入仍会在弹窗里显示类别 (findProtectedPath 从 command/description 识别)。
//
// 布局跟 confirm-modal-view 1:1 配对 (modal-header / modal-body /
// modal-footer), 手写 styles.css 类 (未接 @tailwind, 教训 v0.4.6)。
// 拒绝按钮走红色描边 (AGENTS.md §4: 危险操作红描边, 不实心红)。
// Escape = 拒绝 (fail-closed, 不放过待批操作); overlay 点击不关闭。

import { useEffect, useRef, useState } from "preact/hooks";
import { useFocusTrap } from "../lib/focus-trap";
import { approvalModalStore } from "./approval-modal-store";
import type { ApprovalModalState } from "./approval-modal-store";
import type { ApprovalChoice, ApprovalRequest } from "../lib/approvals";
import { findProtectedPath, PROTECTED_CATEGORY_DISPLAY } from "../lib/protectedFiles";

export interface ApprovalModalProps {
  onResolve: (request: ApprovalRequest, choice: ApprovalChoice) => void | Promise<void>;
}

const CHOICE_LABELS: Record<ApprovalChoice, string> = {
  once: "批准一次",
  session: "本会话允许",
  always: "始终允许",
  deny: "拒绝",
};

export function ApprovalModal({ onResolve }: ApprovalModalProps) {
  const [state, setState] = useState<ApprovalModalState>(approvalModalStore.get());
  const approveRef = useRef<HTMLButtonElement | null>(null);
  const trapRef = useFocusTrap(!!state.pending, approveRef);

  useEffect(() => approvalModalStore.subscribe(setState), []);

  // Escape = 拒绝 (fail-closed)。发送中忽略。
  useEffect(() => {
    if (!state.pending) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (!state.submitting) void onResolve(state.pending!, "deny");
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [state.pending, state.submitting, onResolve]);

  const req = state.pending;
  if (!req) return null;

  const protectedMatch = findProtectedPath(`${req.description} ${req.command}`);
  const canApprove = req.choices.includes("once");
  const disabled = state.submitting;

  const choose = (choice: ApprovalChoice) => {
    if (disabled) return;
    void onResolve(req, choice);
  };

  return (
    <div
      ref={trapRef}
      class="modal approval-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="approval-modal-title"
      data-testid="approval-modal"
    >
      <div class="modal-header">
        <h2 id="approval-modal-title">需要审批</h2>
      </div>
      <div class="modal-body approval-body">
        {protectedMatch ? (
          <div class="approval-protected" data-testid="approval-protected">
            <span class="approval-protected-label">受保护文件</span>
            <span class="approval-protected-category">
              {PROTECTED_CATEGORY_DISPLAY[protectedMatch.category]}
            </span>
            <code class="approval-protected-path">{protectedMatch.path}</code>
          </div>
        ) : null}
        {req.description ? (
          <p class="approval-description" data-testid="approval-description">
            {req.description}
          </p>
        ) : null}
        {req.command ? (
          <pre class="approval-command" data-testid="approval-command">
            {req.command}
          </pre>
        ) : null}
        {state.submitting ? (
          <p class="approval-submitting" data-testid="approval-submitting">
            正在发送回执…
          </p>
        ) : null}
        {state.error ? (
          <p class="approval-error" role="alert" data-testid="approval-error">
            {state.error}
          </p>
        ) : null}
      </div>
      <div class="modal-footer approval-actions">
        <button
          type="button"
          class="btn approval-deny-btn"
          data-testid="approval-deny"
          disabled={disabled}
          onClick={() => choose("deny")}
        >
          {CHOICE_LABELS.deny}
        </button>
        {req.choices.includes("session") ? (
          <button
            type="button"
            class="btn btn-secondary"
            data-testid="approval-approve-session"
            disabled={disabled}
            onClick={() => choose("session")}
          >
            {CHOICE_LABELS.session}
          </button>
        ) : null}
        {req.choices.includes("always") ? (
          <button
            type="button"
            class="btn btn-secondary"
            data-testid="approval-approve-always"
            disabled={disabled}
            onClick={() => choose("always")}
          >
            {CHOICE_LABELS.always}
          </button>
        ) : null}
        {canApprove ? (
          <button
            ref={approveRef}
            type="button"
            class="btn btn-primary"
            data-testid="approval-approve-once"
            disabled={disabled}
            onClick={() => choose("once")}
          >
            {CHOICE_LABELS.once}
          </button>
        ) : null}
      </div>
    </div>
  );
}
