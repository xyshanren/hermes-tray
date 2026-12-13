// v0.4.3 — Gateway capabilities 启动探测 (E 项, 对齐记录 11-29 建议)。
//
// `/v1/capabilities` 是 agent-cn 对齐记录推荐的机器可读面 (auth.required /
// features / endpoints); 版本不在 capabilities 里, 走 `/health` 的
// `version` 字段。两者都 best-effort: 网关不可达 / 版本旧 → 返回 null,
// 0 抛错 (跟 boot.ts "let the periodic health-check pick that up" 1:1 配对)。
//
// 缓存值供 settings 连接组展示 (启动探测一次, 打开 modal 时读)。

import { hermesGet } from "./api";

export interface GatewayCapabilities {
  /** `/health` 的 version 字段; null = 探测失败或旧网关无此字段 */
  version: string | null;
  /** `/v1/capabilities` 的 auth.required; 旧网关 / 探测失败 = false */
  authRequired: boolean;
  /** feature flag 表 (chat_completions_streaming 等); 旧网关 = 空表 */
  features: Record<string, boolean>;
  /** 探测完成时间 (毫秒) */
  probedAt: number;
}

let cached: GatewayCapabilities | null = null;

export function getGatewayCapabilities(): GatewayCapabilities | null {
  return cached;
}

function parseJson(body: string | undefined): Record<string, unknown> | null {
  if (!body) return null;
  try {
    const parsed: unknown = JSON.parse(body);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * 探测网关能力 + 版本。两次 GET 都失败时返回 null 且不写缓存
 * (下次 boot / 调用可重试); 部分成功也会缓存 (版本或 features 任一可读)。
 */
export async function probeGatewayCapabilities(): Promise<GatewayCapabilities | null> {
  let version: string | null = null;
  let authRequired = false;
  let features: Record<string, boolean> = {};
  let anySuccess = false;

  try {
    const health = await hermesGet("/health");
    if (health.ok) {
      const body = parseJson(health.body);
      if (body && typeof body.version === "string" && body.version) {
        version = body.version;
        anySuccess = true;
      }
    }
  } catch {
    // best-effort — 探测失败静默
  }

  try {
    const res = await hermesGet("/v1/capabilities");
    if (res.ok) {
      const body = parseJson(res.body);
      if (body) {
        anySuccess = true;
        const auth = body.auth;
        if (
          typeof auth === "object" &&
          auth !== null &&
          typeof (auth as Record<string, unknown>).required === "boolean"
        ) {
          authRequired = (auth as Record<string, unknown>).required as boolean;
        }
        const feat = body.features;
        if (typeof feat === "object" && feat !== null && !Array.isArray(feat)) {
          const out: Record<string, boolean> = {};
          for (const [k, v] of Object.entries(feat as Record<string, unknown>)) {
            if (typeof v === "boolean") out[k] = v;
          }
          features = out;
        }
      }
    }
  } catch {
    // best-effort — 探测失败静默
  }

  if (!anySuccess) return null;
  cached = { version, authRequired, features, probedAt: Date.now() };
  return cached;
}

/** Test-only: reset module-level cache. */
export function __resetForTests(): void {
  cached = null;
}
