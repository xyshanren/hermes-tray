// v0.5.1 — D: 审批弹窗 store。
//
// chat-stream.ts 在解析到 SSE `event: approval.request` 帧后调用
// `show(request)`; 挂载的 <ApprovalModal /> 订阅本 store 渲染弹窗。
// 回执由 approval-modal-mount.tsx 的 handler 发送 (setSubmitting /
// setError / clear)。
//
// 跟 confirm-modal-store 1:1 配对 (subscribe 立即回调, __resetForTests)。

import type { ApprovalRequest } from "../lib/approvals";

export interface ApprovalModalState {
  pending: ApprovalRequest | null;
  /** 回执 POST 进行中 (禁用所有按钮, 防重复回执) */
  submitting: boolean;
  /** 回执失败文案 (modal 内展示, 可重试 / 可拒绝) */
  error: string | null;
}

type Listener = (state: ApprovalModalState) => void;

let state: ApprovalModalState = { pending: null, submitting: false, error: null };
const listeners = new Set<Listener>();

function notify(): void {
  for (const l of listeners) l(state);
}

export const approvalModalStore = {
  get(): ApprovalModalState {
    return state;
  },

  /** 新审批请求到达 (chat-stream 调用)。同 requestId 重复帧 → no-op。 */
  show(request: ApprovalRequest): void {
    if (
      state.pending &&
      state.pending.requestId === request.requestId &&
      state.pending.runId === request.runId &&
      !state.error &&
      !state.submitting
    ) {
      return;
    }
    state = { pending: request, submitting: false, error: null };
    notify();
  },

  setSubmitting(submitting: boolean): void {
    if (state.submitting === submitting) return;
    state = { ...state, submitting };
    notify();
  },

  setError(error: string | null): void {
    if (state.error === error) return;
    state = { ...state, error };
    notify();
  },

  /** 关弹窗 (回执成功 / 已失效 / 本轮结束)。无 pending 时 no-op。 */
  clear(): void {
    if (!state.pending && !state.error && !state.submitting) return;
    state = { pending: null, submitting: false, error: null };
    notify();
  },

  /** 订阅 (立即回调一次, 跟 confirm-modal-store 1:1 配对)。 */
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    listener(state);
    return () => {
      listeners.delete(listener);
    };
  },

  /** Test-only: reset module state + listeners. */
  __resetForTests(): void {
    state = { pending: null, submitting: false, error: null };
    listeners.clear();
  },
};
