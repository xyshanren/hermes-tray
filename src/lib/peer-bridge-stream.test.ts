// v0.5.3 — tests for sendPeerMessageStreaming 的 resolve/onDone 契约。
//
// 12-31 真机 bug: Rust `hermes_proxy_peer_stream` 在流末 emit `hermes-peer-done`
// 后返回 Ok; Tauri 事件与 invoke 结果在 JS 侧到达顺序不定 → invoke 先 resolve
// 时 peer-dm-store 看到 "未 settled", 误报「对端流式响应异常结束」并 abort
// 流式 bubble (服务端实际 200 + artifactUpdate + `: done` 全部正常)。
// 修正: sendPeerMessageStreaming 只在 handlers.onDone 触发后才 resolve。
//
// 全部 mock Tauri IPC (core.invoke + event.listen), 用 captured listener 手工
// 回放 12-31 实测的帧序列 (task → working → artifactUpdate → completed → `: done`)。

import { describe, it, expect, beforeEach, vi } from "vitest";

const invoke = vi.fn();
const listen = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invoke(...args),
}));
vi.mock("@tauri-apps/api/event", () => ({
  listen: (...args: unknown[]) => listen(...args),
}));

import {
  sendPeerMessageStreaming,
  __setTransportForTests,
  type PeerTransport,
} from "./peer-bridge";

type Handler = (event: { payload: unknown }) => void;
const listeners = new Map<string, Handler>();

/** card 双 404 → rpc url 落 base (跟 sendPeerMessage 测试同款) */
function noCardTransport(): PeerTransport {
  return {
    get: async () => ({ ok: false, status: 404, body: "" }),
    post: async () => {
      throw new Error("unexpected POST");
    },
  };
}

function frame(result: unknown): string {
  return `data: ${JSON.stringify({ jsonrpc: "2.0", id: "task-x", result })}\n\n`;
}

const TASK_SUBMITTED = frame({
  task: { id: "task-remote", contextId: "ctx-remote", status: { state: "TASK_STATE_SUBMITTED" } },
});
const WORKING = frame({
  statusUpdate: { taskId: "task-remote", contextId: "ctx-remote", status: { state: "TASK_STATE_WORKING" } },
});
const ARTIFACT = frame({
  artifactUpdate: {
    taskId: "task-remote",
    contextId: "ctx-remote",
    artifact: { parts: [{ text: "回复正文", mediaType: "text/plain" }] },
  },
});
const COMPLETED = frame({
  statusUpdate: { taskId: "task-remote", contextId: "ctx-remote", status: { state: "TASK_STATE_COMPLETED" } },
});
const DONE = ": done\n\n";

beforeEach(() => {
  invoke.mockReset();
  listen.mockReset();
  listeners.clear();
  listen.mockImplementation(async (name: string, cb: Handler) => {
    listeners.set(name, cb);
    return () => {};
  });
  __setTransportForTests(noCardTransport());
});

describe("sendPeerMessageStreaming resolve/onDone 契约 (v0.5.3)", () => {
  it("invoke 先 resolve 时不会提前 resolve — onDone 在 hermes-peer-done 之后触发 (race 回归)", async () => {
    invoke.mockResolvedValue(undefined);
    const onDone = vi.fn();
    const onTask = vi.fn();
    const onStatus = vi.fn();

    let resolved = false;
    const p = sendPeerMessageStreaming(
      { url: "http://10.0.0.2:9999" },
      "你好",
      undefined,
      { onTask, onStatus, onDone },
    ).then(() => {
      resolved = true;
    });

    // 两个 listen (async mock) + invoke 都是微任务级; 2ms 足够注册完毕,
    // 且远小于 50ms 兜底 (vi.waitFor 轮询 50ms 会撞上兜底, 不能用)。
    await new Promise((r) => setTimeout(r, 2));
    expect(invoke).toHaveBeenCalledTimes(1);
    // invoke 已 resolve, 但 done 事件未到: Promise 必须仍挂起 (< 50ms 兜底)
    await new Promise((r) => setTimeout(r, 5));
    expect(resolved).toBe(false);
    expect(onDone).not.toHaveBeenCalled();

    const chunk = listeners.get("hermes-peer-chunk")!;
    chunk({ payload: TASK_SUBMITTED + WORKING });
    chunk({ payload: ARTIFACT + COMPLETED + DONE });
    listeners.get("hermes-peer-done")!({ payload: null });

    await p;
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone.mock.calls[0][0]).toMatchObject({
      state: "completed",
      text: "回复正文",
      contextId: "ctx-remote",
      taskId: "task-remote",
    });
    expect(onTask).toHaveBeenCalledWith("task-remote", "ctx-remote");
    // task 帧 (submitted) → working → completed 三次状态回调
    expect(onStatus).toHaveBeenNthCalledWith(1, "submitted");
    expect(onStatus).toHaveBeenNthCalledWith(2, "working");
    expect(onStatus).toHaveBeenNthCalledWith(3, "completed");
  });

  it("invoke reject → onDone(failed, 错误文案) 且 Promise resolve (0 悬挂)", async () => {
    invoke.mockRejectedValueOnce(new Error("HTTP 500"));
    const onDone = vi.fn();
    await expect(
      sendPeerMessageStreaming({ url: "http://10.0.0.2:9999" }, "hi", undefined, { onDone }),
    ).resolves.toBeUndefined();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone.mock.calls[0][0]).toMatchObject({ state: "failed", text: "HTTP 500" });
  });

  it("done 事件丢失 → 50ms 兜底按已解析状态收尾 (不悬挂)", async () => {
    invoke.mockResolvedValue(undefined);
    const onDone = vi.fn();
    const p = sendPeerMessageStreaming({ url: "http://10.0.0.2:9999" }, "hi", undefined, { onDone });
    await new Promise((r) => setTimeout(r, 2));
    listeners.get("hermes-peer-chunk")!({ payload: TASK_SUBMITTED + WORKING + ARTIFACT + COMPLETED });
    await p; // 50ms 兜底
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone.mock.calls[0][0]).toMatchObject({ state: "completed", text: "回复正文" });
  });

  it("流被截断 (无 terminal 帧) → onDone(incomplete)", async () => {
    invoke.mockResolvedValue(undefined);
    const onDone = vi.fn();
    const p = sendPeerMessageStreaming({ url: "http://10.0.0.2:9999" }, "hi", undefined, { onDone });
    await new Promise((r) => setTimeout(r, 2));
    listeners.get("hermes-peer-chunk")!({ payload: TASK_SUBMITTED + WORKING });
    listeners.get("hermes-peer-done")!({ payload: null });
    await p;
    expect(onDone.mock.calls[0][0]).toMatchObject({ state: "incomplete" });
  });
});
