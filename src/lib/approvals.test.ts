// v0.5.1 — tests for src/lib/approvals.ts (D: /v1 流式审批协议层).
//
// 对齐记录 2026-12-30 (agent-cn v1.1.0):
//   - SSE approval.request payload → parseApprovalRequest
//   - authority 网关 body 严格 {request_id, execution_generation, choice};
//     非 authority {request_id, choice}
//   - 回执 POST /v1/runs/{run_id}/approval; 409/404 → gone, 400 → rejected, 抛错 → transport

import { describe, it, expect, beforeEach, vi } from "vitest";

const hermesPost = vi.fn();

vi.mock("./api", () => ({
  hermesPost: (...args: unknown[]) => hermesPost(...args),
}));

import {
  buildApprovalBody,
  parseApprovalRequest,
  respondApproval,
  type ApprovalRequest,
} from "./approvals";

const AUTHORITY_EVENT = {
  event: "approval.request",
  run_id: "chatcmpl-abc",
  timestamp: 1790000000.1,
  session_id: "sess-1",
  execution_generation: 3,
  command: "rm -rf ./build",
  description: "Delete build directory",
  request_id: "prompt-1",
  allow_session: true,
  allow_permanent: true,
  choices: ["once", "session", "always", "deny"],
};

const LEGACY_EVENT = {
  event: "approval.request",
  run_id: "chatcmpl-legacy",
  command: "echo hi",
  description: "Run echo",
  request_id: "req-9",
  choices: ["once", "deny"],
};

beforeEach(() => {
  hermesPost.mockReset();
});

describe("parseApprovalRequest", () => {
  it("parses authority payload (request_id + execution_generation + choices)", () => {
    const req = parseApprovalRequest(AUTHORITY_EVENT);
    expect(req).toEqual({
      runId: "chatcmpl-abc",
      requestId: "prompt-1",
      executionGeneration: 3,
      command: "rm -rf ./build",
      description: "Delete build directory",
      choices: ["once", "session", "always", "deny"],
    });
  });

  it("parses non-authority payload (no execution_generation)", () => {
    const req = parseApprovalRequest(LEGACY_EVENT);
    expect(req).not.toBeNull();
    expect(req!.executionGeneration).toBeUndefined();
    expect(req!.choices).toEqual(["once", "deny"]);
  });

  it("drops unknown choices and falls back to once/deny when choices missing", () => {
    const req = parseApprovalRequest({ ...LEGACY_EVENT, choices: ["once", "bogus"] });
    expect(req!.choices).toEqual(["once"]);
    const noChoices = parseApprovalRequest({ ...LEGACY_EVENT, choices: undefined });
    expect(noChoices!.choices).toEqual(["once", "deny"]);
  });

  it("returns null for malformed frames (缺 run_id / request_id / 非对象)", () => {
    expect(parseApprovalRequest(null)).toBeNull();
    expect(parseApprovalRequest("x")).toBeNull();
    expect(parseApprovalRequest({ ...AUTHORITY_EVENT, run_id: "" })).toBeNull();
    expect(parseApprovalRequest({ ...AUTHORITY_EVENT, request_id: 42 })).toBeNull();
  });
});

describe("buildApprovalBody", () => {
  it("authority: 严格三键 {request_id, execution_generation, choice}", () => {
    const req = parseApprovalRequest(AUTHORITY_EVENT)!;
    expect(buildApprovalBody(req, "once")).toEqual({
      request_id: "prompt-1",
      execution_generation: 3,
      choice: "once",
    });
    expect(Object.keys(buildApprovalBody(req, "deny")).sort()).toEqual([
      "choice",
      "execution_generation",
      "request_id",
    ]);
  });

  it("non-authority: {request_id, choice} (不带 execution_generation)", () => {
    const req = parseApprovalRequest(LEGACY_EVENT)!;
    expect(buildApprovalBody(req, "session")).toEqual({
      request_id: "req-9",
      choice: "session",
    });
  });
});

describe("respondApproval", () => {
  const authorityReq: ApprovalRequest = parseApprovalRequest(AUTHORITY_EVENT)!;

  it("POSTs to /v1/runs/{run_id}/approval with buildApprovalBody → ok", async () => {
    hermesPost.mockResolvedValueOnce({
      ok: true,
      status: 200,
      body: '{"object":"hermes.run.approval_response","resolved":1}',
    });
    const res = await respondApproval(authorityReq, "once");
    expect(res).toEqual({ ok: true, status: 200, message: "", gone: false });
    expect(hermesPost).toHaveBeenCalledWith("/v1/runs/chatcmpl-abc/approval", {
      request_id: "prompt-1",
      execution_generation: 3,
      choice: "once",
    });
  });

  it("409 → gone (审批已失效, 弹窗应关闭)", async () => {
    hermesPost.mockResolvedValueOnce({
      ok: false,
      status: 409,
      body: '{"error":{"message":"Run has no pending approval","code":"approval_not_pending"}}',
    });
    const res = await respondApproval(authorityReq, "deny");
    expect(res.ok).toBe(false);
    expect(res.gone).toBe(true);
    expect(res.status).toBe(409);
  });

  it("404 → gone (run 不存在)", async () => {
    hermesPost.mockResolvedValueOnce({ ok: false, status: 404, body: "" });
    const res = await respondApproval(authorityReq, "once");
    expect(res.gone).toBe(true);
  });

  it("400 → rejected 且带 server message/code (不 fold)", async () => {
    hermesPost.mockResolvedValueOnce({
      ok: false,
      status: 400,
      body: '{"error":{"message":"Invalid approval choice","code":"invalid_approval_choice"}}',
    });
    const res = await respondApproval(authorityReq, "once");
    expect(res.ok).toBe(false);
    expect(res.gone).toBe(false);
    expect(res.status).toBe(400);
    expect(res.message).toContain("Invalid approval choice");
  });

  it("transport throw → 可重试错误 (0 抛错)", async () => {
    hermesPost.mockRejectedValueOnce(new Error("连接失败: timeout"));
    const res = await respondApproval(authorityReq, "once");
    expect(res.ok).toBe(false);
    expect(res.gone).toBe(false);
    expect(res.status).toBe(0);
    expect(res.message).toContain("回执发送失败");
  });
});
