// v0.2-alpha-3 — Frontend runtime state (formerly module-level let bindings in main.ts).
//
// Holds the two pieces of mutable state that hermesGet / hermesPostStream /
// audio transcribe need at call time:
//   - gatewayUrl: resolved at boot via hermes_resolve_gateway_ip, replaced again
//     when the user changes distro/port in the settings modal.
//   - apiKey: loaded from config at boot, replaced again when the user edits it
//     in settings.
//
// Read via getters; write via setters. Keeps callers from mutating module
// internals directly, and makes it trivial to mock in tests (vi.spyOn / module
// reset between tests).

import { invoke } from "@tauri-apps/api/core";
import type { GatewayInfo } from "../types";

// v0.5.2 — 移除硬编码 dev 默认 key（Mimosa high「硬编码凭据」）。
// 默认空串：boot.ts 会从 hermes_get_config（config.json 的 api_key）加载真实
// key；未配置时 authHeaders() 不发 Authorization 头（网关 401 会提示用户去
// 设置 → Gateway 连接填写）。开发期需要默认值时用环境变量/本地配置，不写进源码。
const DEFAULT_API_KEY = "";
// v0.4.2 — fallback 从硬编码 WSL NAT IP (172.31.98.230, 单机一次性的地址,
// 重启即失效且别的机器上无意义) 改为 localhost 默认端口。
const FALLBACK_GATEWAY_URL = "http://127.0.0.1:8642";

let gatewayUrl = "";
let apiKey = DEFAULT_API_KEY;

export function getGatewayUrl(): string {
  return gatewayUrl;
}

export function setGatewayUrl(url: string): void {
  gatewayUrl = url;
}

export function getApiKey(): string {
  return apiKey;
}

export function setApiKey(key: string): void {
  apiKey = key;
}

/**
 * Resolve the gateway URL via the Rust-side `hermes_resolve_gateway_ip` command.
 * On failure (no WSL, IPC down), fall back to a dev default so the rest of the
 * app can still try to connect.
 *
 * @returns the resolved (or fallback) gateway URL.
 */
export async function resolveGatewayUrl(): Promise<string> {
  try {
    const info = await invoke<GatewayInfo>("hermes_resolve_gateway_ip");
    setGatewayUrl(info.url);
  } catch {
    setGatewayUrl(FALLBACK_GATEWAY_URL);
  }
  return getGatewayUrl();
}

/**
 * Apply a port override to the currently-resolved gateway URL (no-op if URL is
 * empty or already uses that port). Centralized here so settings save + boot
 * stay in sync.
 */
export function applyPortOverride(port: number | string | null | undefined): void {
  const current = getGatewayUrl();
  if (!current || !port) return;
  setGatewayUrl(current.replace(/:\d+$/, `:${port}`));
}

/** Test-only: reset to module defaults. Not exported via index. */
export function __resetForTests(): void {
  gatewayUrl = "";
  apiKey = DEFAULT_API_KEY;
}