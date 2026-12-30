// v0.5.1 — D: /v1 流式审批协议 helper (对齐记录 2026-12-30)。
//
// agent-cn v1.1.0 `/v1/chat/completions` SSE 在 agent 需要审批时发
// `event: approval.request` 帧:
//   { event: "approval.request", run_id: "chatcmpl-…", timestamp, session_id,
//     command, description, request_id, execution_generation?, allow_session,
//     allow_permanent, choices: ["once","session","always","deny"], … }
// 回执 = `POST /v1/runs/{run_id}/approval`:
//   - authority 网关 (WSL 现行形态, session_authority): body 必须**恰好**
//     `{ request_id, execution_generation, choice }` (严格集合相等);
//   - 非 authority: `{ choice, request_id? }`, 别名归一化;
//   - 409 = 无活动审批 (本轮已结束/已超时), 404 = run 不存在。
//
// 本模块纯协议层 (parse / build body / POST + 错误分类), UI 状态在
// views/approval-modal-store.ts。错误分类按 AGENTS.md 教训 ② (不 fold
// failure case): ok / gone (409/404, 应关弹窗) / rejected (400 等, 可重试) /
// transport (发送失败, 可重试)。

import { hermesPost } from "./api";
import type { HermesResponse } from "../types";

export type ApprovalChoice = "once" | "session" | "always" | "deny";

const APPROVAL_CHOICES: readonly ApprovalChoice[] = ["once", "session", "always", "deny"];

export interface ApprovalRequest {
  /** `chatcmpl-…` — 在本轮流式里双作 run_id (POST 回执路径用) */
  runId: string;
  /** 审批请求 id (authority 路径 = prompt_id, 非 authority = gateway wait uuid) */
  requestId: string;
  /** authority 网关才带 (回执严格 body 必填); 非 authority 事件无此字段 */
  executionGeneration?: number;
  command: string;
  description: string;
  choices: ApprovalChoice[];
}

function isDict(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * 解析 `event: approval.request` 的 data payload → ApprovalRequest。
 * 缺 run_id / request_id → null (畸形帧忽略, 0 抛错)。
 */
export function parseApprovalRequest(json: unknown): ApprovalRequest | null {
  if (!isDict(json)) return null;
  const runId = typeof json.run_id === "string" ? json.run_id.trim() : "";
  const requestId = typeof json.request_id === "string" ? json.request_id.trim() : "";
  if (!runId || !requestId) return null;

  const rawChoices = Array.isArray(json.choices) ? json.choices : [];
  const choices = APPROVAL_CHOICES.filter((c) => rawChoices.includes(c));
  const generation = json.execution_generation;

  return {
    runId,
    requestId,
    ...(typeof generation === "number" && Number.isInteger(generation)
      ? { executionGeneration: generation }
      : {}),
    command: typeof json.command === "string" ? json.command : "",
    description: typeof json.description === "string" ? json.description : "",
    choices: choices.length > 0 ? choices : ["once", "deny"],
  };
}

/**
 * 构造回执 body。带 execution_generation (authority 网关事件) →
 * 严格三键 `{request_id, execution_generation, choice}`; 否则
 * `{request_id, choice}` (非 authority 路径读 choice / request_id)。
 */
export function buildApprovalBody(
  request: ApprovalRequest,
  choice: ApprovalChoice,
): Record<string, unknown> {
  if (request.executionGeneration !== undefined) {
    return {
      request_id: request.requestId,
      execution_generation: request.executionGeneration,
      choice,
    };
  }
  return { request_id: request.requestId, choice };
}

export interface ApprovalResult {
  ok: boolean;
  status: number;
  /** 面向用户的中文提示 (ok=false 时非空) */
  message: string;
  /** true = 审批已不在待处理 (409/404) → 弹窗应关闭; false = 可重试 */
  gone: boolean;
}

function parseJsonObject(body: string | undefined): Record<string, unknown> | null {
  if (!body) return null;
  try {
    const parsed: unknown = JSON.parse(body);
    return isDict(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** 从 OpenAI 风格错误信封 `{error:{message, code}}` 取 message/code */
function errorDetail(body: string | undefined): string {
  const obj = parseJsonObject(body);
  if (!obj) return "";
  const err = isDict(obj.error) ? obj.error : obj;
  const message = typeof err.message === "string" ? err.message : "";
  const code = typeof err.code === "string" ? err.code : "";
  return message || code;
}

/** POST 回执到 `POST /v1/runs/{runId}/approval` 并按状态分类。0 抛错。 */
export async function respondApproval(
  request: ApprovalRequest,
  choice: ApprovalChoice,
): Promise<ApprovalResult> {
  let res: HermesResponse;
  try {
    res = await hermesPost(
      `/v1/runs/${encodeURIComponent(request.runId)}/approval`,
      buildApprovalBody(request, choice),
    );
  } catch (e) {
    return {
      ok: false,
      status: 0,
      message: `回执发送失败: ${e instanceof Error ? e.message : String(e)}`,
      gone: false,
    };
  }

  if (res.ok) {
    return { ok: true, status: res.status, message: "", gone: false };
  }
  if (res.status === 409) {
    return {
      ok: false,
      status: 409,
      message: "审批已失效（可能已超时或本轮已结束）。",
      gone: true,
    };
  }
  if (res.status === 404) {
    return {
      ok: false,
      status: 404,
      message: "审批对应的运行已不存在。",
      gone: true,
    };
  }
  const detail = errorDetail(res.body);
  return {
    ok: false,
    status: res.status,
    message: detail
      ? `网关拒绝了回执 (HTTP ${res.status}): ${detail}`
      : `网关拒绝了回执 (HTTP ${res.status})。`,
    gone: false,
  };
}
