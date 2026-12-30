// v0.2-alpha-3 — Hermes Gateway HTTP helpers (formerly inline in main.ts).
//
// Two RPC-style entry points + one header helper:
//   - hermesGet(path):          GET through Rust proxy, returns HermesResponse.
//   - hermesPostStream(path, body): POST through Rust streaming proxy.
//   - authHeaders():            for inline invoke calls that need the same
//                               Authorization header (e.g. audio transcribe).
//
// Why these go through a Rust proxy command instead of fetch() directly:
//   - CORS: WebView can't bypass gateway CORS in dev.
//   - Streaming: hermes_proxy_post_stream handles SSE chunk piping + event
//     emission, which raw fetch + ReadableStream can't match for our event
//     protocol.
//
// All three functions read gatewayUrl + apiKey via `./state` so callers don't
// need to thread the values around.

import { invoke } from "@tauri-apps/api/core";
import { getGatewayUrl, getApiKey } from "./state";
import type { HermesResponse } from "../types";

/** Build Authorization headers for inline invoke() calls.
 *  v0.5.2 — key 未配置（空串）时不发 Authorization 头（默认 key 字面量已移除，
 *  boot 从 config.json 加载；未配置时由网关 401 触发用户去设置页填写）。 */
export function authHeaders(): Record<string, string> {
  const key = getApiKey();
  return key ? { Authorization: `Bearer ${key}` } : {};
}

/** GET `${gatewayUrl}${path}` via the Rust proxy. */
export async function hermesGet(path: string): Promise<HermesResponse> {
  return await invoke<HermesResponse>("hermes_proxy_get", {
    url: `${getGatewayUrl()}${path}`,
    headers: authHeaders(),
  });
}

/** POST `${gatewayUrl}${path}` via the Rust streaming proxy (SSE events emitted separately). */
export async function hermesPostStream(path: string, body: object): Promise<void> {
  return await invoke<void>("hermes_proxy_post_stream", {
    url: `${getGatewayUrl()}${path}`,
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
}

/** POST `${gatewayUrl}${path}` via the Rust non-streaming proxy (`hermes_proxy_post`).
 *  v0.5.1 — D 审批回执 (`POST /v1/runs/{completion_id}/approval`) 用: 返回
 *  `{ok, status, body}` 让调用方按 status/code 分类 (409 失效 vs 400 参数错)。 */
export async function hermesPost(path: string, body: object): Promise<HermesResponse> {
  return await invoke<HermesResponse>("hermes_proxy_post", {
    url: `${getGatewayUrl()}${path}`,
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(body),
  });
}