// v0.4.3 — gateway-capabilities 启动探测测试 (E 项)。
//
// mock hermes_proxy_get 返回 /health + /v1/capabilities 两种 payload;
// 三个路径覆盖: 双探测成功 / capabilities 失败但 health 成功 / 双失败 → null。

import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

import { invoke } from "@tauri-apps/api/core";
import { probeGatewayCapabilities, getGatewayCapabilities, __resetForTests } from "./gateway-capabilities";
import { setGatewayUrl, setApiKey, __resetForTests as resetState } from "./state";

const mockInvoke = vi.mocked(invoke);

const HEALTH_OK = {
  ok: true,
  status: 200,
  body: JSON.stringify({ status: "ok", platform: "hermes-agent", version: "0.23.1" }),
};
const CAPS_OK = {
  ok: true,
  status: 200,
  body: JSON.stringify({
    object: "hermes.api_server.capabilities",
    auth: { type: "bearer", required: true },
    features: { chat_completions: true, chat_completions_streaming: true, run_submission: true },
  }),
};
const FAIL = { ok: false, status: 500, body: "" };

function routeGet(handlers: Record<string, unknown>) {
  mockInvoke.mockImplementation((cmd: string, args?: unknown) => {
    void cmd;
    const url = typeof (args as { url?: string })?.url === "string" ? (args as { url: string }).url : "";
    if (url.endsWith("/health")) return Promise.resolve(handlers.health);
    if (url.endsWith("/v1/capabilities")) return Promise.resolve(handlers.caps);
    return Promise.reject(new Error("unexpected path"));
  });
}

describe("gateway-capabilities", () => {
  beforeEach(() => {
    resetState();
    __resetForTests();
    setGatewayUrl("http://127.0.0.1:8642");
    setApiKey("test-key");
    mockInvoke.mockReset();
  });

  it("both probes OK → caches version + authRequired + features", async () => {
    routeGet({ health: HEALTH_OK, caps: CAPS_OK });
    const caps = await probeGatewayCapabilities();
    expect(caps).not.toBeNull();
    expect(caps?.version).toBe("0.23.1");
    expect(caps?.authRequired).toBe(true);
    expect(caps?.features.chat_completions_streaming).toBe(true);
    expect(Object.keys(caps?.features ?? {})).toHaveLength(3);
    expect(getGatewayCapabilities()).toEqual(caps);
  });

  it("capabilities fails but health OK → partial cache (version only)", async () => {
    routeGet({ health: HEALTH_OK, caps: FAIL });
    const caps = await probeGatewayCapabilities();
    expect(caps?.version).toBe("0.23.1");
    expect(caps?.authRequired).toBe(false);
    expect(caps?.features).toEqual({});
  });

  it("both probes fail → null and no cache written", async () => {
    routeGet({ health: FAIL, caps: FAIL });
    const caps = await probeGatewayCapabilities();
    expect(caps).toBeNull();
    expect(getGatewayCapabilities()).toBeNull();
  });

  it("invoke throws on both → null, never throws", async () => {
    mockInvoke.mockRejectedValue(new Error("IPC down"));
    const caps = await probeGatewayCapabilities();
    expect(caps).toBeNull();
  });
});
