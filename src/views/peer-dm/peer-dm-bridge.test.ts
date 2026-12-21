// v0.4.1 — store × bridge 集成 tests (跟 lib/peer-bridge.test.ts 协议测试
// 分层 1:1 配对): fake bridge 注入 (dependency injection, 跟 api.test.ts
// vi.mock 隔离 pattern 1:1 配对), 断言 store 状态机 — user 消息落位 /
// streaming 起止 / contextId 续聊 / 错误 abort (fail-fast 0 静默) / 无 URL
// fallback 0 状态突变。

import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

import { peerDMStore } from "./peer-dm-store";
import type {
  PeerBridgeLike,
  PeerEndpoint,
  PeerSendResult,
  PeerStreamHandlers,
} from "../../lib/peer-bridge";

function fakeBridge(
  impl: (url: string, token: string | undefined, text: string, ctx?: string) => Promise<PeerSendResult>,
): PeerBridgeLike & { calls: Array<{ url: string; token: string | undefined; text: string; ctx?: string }> } {
  const calls: Array<{ url: string; token: string | undefined; text: string; ctx?: string }> = [];
  return {
    calls,
    send: vi.fn(async (url, token, text, ctx) => {
      calls.push({ url, token, text, ctx });
      return await impl(url, token, text, ctx);
    }),
  };
}

beforeEach(() => {
  peerDMStore.__resetForTests();
});

describe("peerDMStore.sendViaBridge", () => {
  it("sends via bridge, records reply + contextId for multi-turn", async () => {
    peerDMStore.setPeer({ id: "p1", name: "Coder", gateway: "http://10.0.0.2:9999" });
    const bridge = fakeBridge(async (_url, _token, text) => ({
      reply: `echo: ${text}`,
      contextId: "ctx-remote-1",
      state: "completed",
    }));

    const handled = await peerDMStore.sendViaBridge("帮我跑测试", bridge);
    expect(handled).toBe(true);
    expect(bridge.calls).toHaveLength(1);
    expect(bridge.calls[0]).toMatchObject({
      url: "http://10.0.0.2:9999",
      text: "帮我跑测试",
    });

    const s = peerDMStore.get();
    expect(s.messages.map((m) => [m.from, m.content])).toEqual([
      ["user", "帮我跑测试"],
      ["peer", "echo: 帮我跑测试"],
    ]);
    expect(s.streaming).toBeNull();
    expect(s.isLoading).toBe(false);
    expect(s.error).toBeNull();
    expect(s.contextId).toBe("ctx-remote-1");

    // 第二轮: contextId 回传 (跟 a2a_call context_id 续聊 1:1)
    await peerDMStore.sendViaBridge("第二轮", bridge);
    expect(bridge.calls[1].ctx).toBe("ctx-remote-1");
  });

  it("passes peer token to bridge", async () => {
    peerDMStore.setPeer({
      id: "p1",
      name: "Coder",
      gateway: "http://p",
      token: "sk-peer",
    });
    const bridge = fakeBridge(async () => ({ reply: "ok", contextId: "ctx-1", state: "" }));
    await peerDMStore.sendViaBridge("hi", bridge);
    expect(bridge.calls[0].token).toBe("sk-peer");
  });

  it("on bridge failure: aborts stream, sets error, keeps user msg retryable", async () => {
    peerDMStore.setPeer({ id: "p1", name: "Coder", gateway: "http://p" });
    const bridge = fakeBridge(async () => {
      throw new Error("Peer 'http://p' 拒绝了鉴权 (HTTP 403)。");
    });

    const handled = await peerDMStore.sendViaBridge("hi", bridge);
    expect(handled).toBe(true);
    const s = peerDMStore.get();
    expect(s.messages).toHaveLength(1); // user msg 保留可重试
    expect(s.messages[0].from).toBe("user");
    expect(s.streaming).toBeNull();
    expect(s.isLoading).toBe(false);
    expect(s.error).toContain("403");
    expect(s.contextId).toBeNull();
  });

  it("returns false without peer (caller fallback, 0 状态突变)", async () => {
    const bridge = fakeBridge(async () => ({ reply: "x", contextId: "", state: "" }));
    expect(await peerDMStore.sendViaBridge("hi", bridge)).toBe(false);
    expect(peerDMStore.get().messages).toEqual([]);
    expect(bridge.calls).toHaveLength(0);
  });

  it("setPeer resets contextId (切 peer 0 串味, 跟 mavis 重置 lesson 1:1)", async () => {
    peerDMStore.setPeer({ id: "p1", name: "A", gateway: "http://a" });
    const bridge = fakeBridge(async () => ({ reply: "r", contextId: "ctx-a", state: "" }));
    await peerDMStore.sendViaBridge("hi", bridge);
    expect(peerDMStore.get().contextId).toBe("ctx-a");

    peerDMStore.setPeer({ id: "p2", name: "B", gateway: "http://b" });
    expect(peerDMStore.get().contextId).toBeNull();
  });
});

// v0.5 — botChatStore.trySendViaBridge describe 随 Bot Chat surface 退休移除。

describe("peerDMStore 流式任务化 (v0.5 SendStreamingMessage)", () => {
  function streamBridge(kind: "ok" | "fail"): PeerBridgeLike {
    return {
      send: vi.fn(async () => ({ reply: "", contextId: "", state: "" })),
      sendStream: vi.fn(
        async (
          _peer: PeerEndpoint,
          _text: string,
          _ctx: string | undefined,
          handlers: PeerStreamHandlers,
        ) => {
          handlers.onTask?.("task-9", "ctx-9");
          handlers.onStatus?.("working");
        if (kind === "ok") {
          handlers.onDone({ state: "completed", text: "stream reply", contextId: "ctx-9", taskId: "task-9" });
        } else {
          handlers.onDone({ state: "failed", text: "boom", contextId: "ctx-9", taskId: "task-9" });
        }
      }),
      cancel: vi.fn(async () => true),
    };
  }

  it("completed: 追加回复 + contextId/taskState 落定", async () => {
    peerDMStore.setPeer({ id: "p", name: "P", gateway: "http://p" });
    const bridge = streamBridge("ok");
    await peerDMStore.sendViaBridge("hi", bridge);
    const s = peerDMStore.get();
    expect(s.messages.map((m) => [m.from, m.content])).toEqual([
      ["user", "hi"],
      ["peer", "stream reply"],
    ]);
    expect(s.contextId).toBe("ctx-9");
    expect(s.taskState).toBe("completed");
    expect(s.taskId).toBeNull();
    expect(s.streaming).toBeNull();
    expect(s.isLoading).toBe(false);
  });

  it("failed: user 消息保留 + error 文案 + streaming 结束", async () => {
    peerDMStore.setPeer({ id: "p", name: "P", gateway: "http://p" });
    const bridge = streamBridge("fail");
    await peerDMStore.sendViaBridge("hi", bridge);
    const s = peerDMStore.get();
    expect(s.messages).toHaveLength(1);
    expect(s.messages[0].from).toBe("user");
    expect(s.error).toContain("boom");
    expect(s.streaming).toBeNull();
    expect(s.taskState).toBe("failed");
  });

  it("cancelActiveTask → bridge.cancel(taskId) + taskState canceled", async () => {
    peerDMStore.setPeer({ id: "p", name: "P", gateway: "http://p" });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let signalTask!: (id: string) => void;
    const taskSeen = new Promise<string>((resolve) => {
      signalTask = resolve;
    });
    const cancel = vi.fn(async () => true);
    const bridge: PeerBridgeLike = {
      send: vi.fn(async () => ({ reply: "", contextId: "", state: "" })),
      sendStream: vi.fn(
        async (
          _peer: PeerEndpoint,
          _text: string,
          _ctx: string | undefined,
          handlers: PeerStreamHandlers,
        ) => {
          handlers.onTask?.("task-1", "ctx-1");
          signalTask("task-1");
          await gate;
          handlers.onDone({ state: "failed", text: "canceled", contextId: "ctx-1", taskId: "task-1" });
        },
      ),
      cancel,
    };
    const sending = peerDMStore.sendViaBridge("hi", bridge);
    expect(await taskSeen).toBe("task-1");
    await peerDMStore.cancelActiveTask(bridge);
    expect(cancel).toHaveBeenCalledWith({ url: "http://p", token: undefined }, "task-1");
    expect(peerDMStore.get().taskState).toBe("canceled");
    release();
    await sending;
  });
});
