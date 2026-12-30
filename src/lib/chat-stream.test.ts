import { beforeEach, describe, expect, it, vi } from "vitest";

const postStream = vi.fn();

vi.mock("./api", () => ({
  hermesPostStream: (...args: unknown[]) => postStream(...args),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async () => vi.fn()),
}));

import {
  __resetForTests,
  finishStream,
  handleStreamChunk,
  initChatStream,
  sendChatMessage,
  type ChatStreamDeps,
} from "./chat-stream";
import { chatStore } from "../views/chat-view-store";
import { approvalModalStore } from "../views/approval-modal-store";

function makeDeps(overrides: Partial<ChatStreamDeps> = {}): ChatStreamDeps {
  return {
    getCurrentSessionId: () => "session-1",
    getCurrentSession: () => null,
    getRecentMessages: () => [
      { role: "user", content: "hello", timestamp: new Date(1) },
    ],
    getPersonasCache: () => [],
    getCurrentModel: () => "hermes-agent",
    getDefaultModel: () => null,
    getDefaultPersonaId: () => null,
    setIsLoading: vi.fn(),
    setIsStreaming: vi.fn(),
    setConnectionStatus: vi.fn(),
    setMessages: vi.fn(),
    onAfterReply: vi.fn(),
    buildSystemPrompt: async () => null,
    ...overrides,
  };
}

describe("chat-stream P1-7 error classification", () => {
  beforeEach(() => {
    postStream.mockReset();
    chatStore.__resetForTests();
    approvalModalStore.__resetForTests();
    __resetForTests();
  });

  it("marks the gateway disconnected when the SSE handshake emits no payload", async () => {
    const deps = makeDeps();
    postStream.mockRejectedValueOnce(new Error("connection refused"));
    await initChatStream(deps);

    await sendChatMessage();

    expect(deps.setConnectionStatus).toHaveBeenCalledWith("disconnected");
    expect(chatStore.get().error).toContain("无法连接 Hermes Gateway");
    expect(chatStore.get().streaming).toBeNull();
  });

  it("keeps connection status unchanged when a stream fails after a payload", async () => {
    const deps = makeDeps();
    postStream.mockImplementationOnce(async () => {
      handleStreamChunk('data: {"choices":[{"delta":{"content":"partial"}}]}');
      throw new Error("error decoding response body");
    });
    await initChatStream(deps);

    await sendChatMessage();

    expect(deps.setConnectionStatus).not.toHaveBeenCalled();
    expect(chatStore.get().error).toContain("回复中断");
    expect(chatStore.get().error).not.toContain("Gateway");
    expect(chatStore.get().streaming).toBeNull();
  });

  it("does not mark the gateway offline for local preparation failures", async () => {
    const deps = makeDeps({
      buildSystemPrompt: async () => {
        throw new Error("persona compose failed");
      },
    });
    await initChatStream(deps);

    await sendChatMessage();

    expect(postStream).not.toHaveBeenCalled();
    expect(deps.setConnectionStatus).not.toHaveBeenCalled();
    expect(chatStore.get().error).toBe("发送失败: persona compose failed");
  });

  it("parses hermes.tool.progress frames into the tool progress chip (v0.4.3 C)", () => {
    chatStore.openStream();
    handleStreamChunk(
      'event: hermes.tool.progress\ndata: {"tool":"terminal","toolCallId":"t1","status":"running"}',
    );
    expect(chatStore.get().toolProgress).toMatchObject({
      tool: "terminal",
      status: "running",
      toolCallId: "t1",
    });
    // 无 event 行的普通 text delta 仍走原路径 (回归护栏)
    handleStreamChunk('data: {"choices":[{"delta":{"content":"ok"}}]}');
    expect(chatStore.get().streaming?.content).toBe("ok");
    // completed → 清 chip
    handleStreamChunk(
      'event: hermes.tool.progress\ndata: {"tool":"terminal","toolCallId":"t1","status":"completed"}',
    );
    expect(chatStore.get().toolProgress).toBeNull();
    // 缺字段的畸形帧 → 忽略 (0 抛错)
    handleStreamChunk('event: hermes.tool.progress\ndata: {"status":"running"}');
    expect(chatStore.get().toolProgress).toBeNull();
  });

  it("parses approval.request frames into approvalModalStore (v0.5.1 D)", () => {
    chatStore.openStream();
    // 普通 delta 仍照常累积, 不被 approval 帧干扰
    handleStreamChunk(
      'event: approval.request\ndata: {"event":"approval.request","run_id":"chatcmpl-1","request_id":"prompt-1","execution_generation":2,"command":"rm -rf build","description":"Delete build","choices":["once","session","always","deny"],"session_id":"s1"}',
    );
    expect(approvalModalStore.get().pending).toMatchObject({
      runId: "chatcmpl-1",
      requestId: "prompt-1",
      executionGeneration: 2,
      command: "rm -rf build",
      description: "Delete build",
      choices: ["once", "session", "always", "deny"],
    });
    // 畸形 approval 帧 (缺 request_id) → 忽略, 不覆盖已有 pending
    handleStreamChunk(
      'event: approval.request\ndata: {"event":"approval.request","run_id":"chatcmpl-2"}',
    );
    expect(approvalModalStore.get().pending?.requestId).toBe("prompt-1");

    // 本轮结束 (stream done) → 弹窗清除
    handleStreamChunk('data: {"choices":[{"delta":{"content":"ok"}}]}');
    return finishStream().then(() => {
      expect(approvalModalStore.get().pending).toBeNull();
    });
  });
});
