// v0.5.1 — D: Mount the ApprovalModal into the <div id="approval-modal">
// overlay root defined in index.html.
//
// 教训 ④ (modal hidden sync): index.html root 带 `.hidden`, 必须由 store
// subscription 同步 `root.classList.toggle("hidden", !pending)`。
//
// 回执逻辑: handleApprovalResolve → respondApproval (lib/approvals.ts) →
//   - ok          : clear()
//   - gone (409/404): clear() + error toast (审批已失效)
//   - rejected/transport: setError (弹窗保留, 可重试/拒绝)

import { render } from "preact";
import { ApprovalModal } from "./approval-modal-view";
import { approvalModalStore } from "./approval-modal-store";
import { respondApproval, type ApprovalChoice, type ApprovalRequest } from "../lib/approvals";
import { showToast } from "../lib/toast";

export async function handleApprovalResolve(
  request: ApprovalRequest,
  choice: ApprovalChoice,
): Promise<void> {
  approvalModalStore.setSubmitting(true);
  approvalModalStore.setError(null);
  const result = await respondApproval(request, choice);
  if (result.ok) {
    approvalModalStore.clear();
    return;
  }
  if (result.gone) {
    approvalModalStore.clear();
    showToast("审批已失效", result.message, "error");
    return;
  }
  approvalModalStore.setSubmitting(false);
  approvalModalStore.setError(result.message);
}

export function mountApprovalModal(targetId = "approval-modal"): HTMLElement {
  const root = document.getElementById(targetId);
  if (!root) {
    console.warn(`[Hermes] #${targetId} mount point missing`);
    throw new Error(`mount point #${targetId} not found`);
  }
  const syncHidden = (s: { pending: unknown }) => {
    root.classList.toggle("hidden", !s.pending);
  };
  syncHidden(approvalModalStore.get());
  approvalModalStore.subscribe(syncHidden);
  render(<ApprovalModal onResolve={handleApprovalResolve} />, root);
  return root;
}
