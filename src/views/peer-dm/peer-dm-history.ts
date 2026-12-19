// v0.4.5 — Peer DM 历史持久化 (localStorage, 按 peer gateway URL 分桶).
//
// 解决 v0.4.4 反馈: 切换 peer / 重进同一 peer 时聊天记录消失、报错不保留。
// 存 messages + A2A contextId (续聊) + last error (报错保留); 纯前端, 0 改 Rust。
// 失败静默 (localStorage 不可用 / 配额满 → 不阻断对话)。

export interface PersistedPeerDmMessage {
  id?: string;
  from: "user" | "peer";
  content: string;
  timestamp: string;
}

export interface PersistedPeerDmHistory {
  messages: PersistedPeerDmMessage[];
  contextId: string | null;
  error: string | null;
}

const PREFIX = "hermes.peerDmHistory.v1:";

function storageKey(gateway: string): string {
  return PREFIX + gateway;
}

function storage(): Storage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadPeerHistory(gateway: string): PersistedPeerDmHistory | null {
  const s = storage();
  if (!s) return null;
  try {
    const raw = s.getItem(storageKey(gateway));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const obj = parsed as Record<string, unknown>;
    const messages = Array.isArray(obj.messages)
      ? (obj.messages as unknown[]).filter(
          (m): m is PersistedPeerDmMessage =>
            typeof m === "object" &&
            m !== null &&
            ((m as PersistedPeerDmMessage).from === "user" ||
              (m as PersistedPeerDmMessage).from === "peer") &&
            typeof (m as PersistedPeerDmMessage).content === "string" &&
            typeof (m as PersistedPeerDmMessage).timestamp === "string",
        )
      : [];
    return {
      messages,
      contextId: typeof obj.contextId === "string" ? obj.contextId : null,
      error: typeof obj.error === "string" ? obj.error : null,
    };
  } catch {
    return null;
  }
}

export function savePeerHistory(gateway: string, data: PersistedPeerDmHistory): void {
  const s = storage();
  if (!s) return;
  try {
    s.setItem(storageKey(gateway), JSON.stringify(data));
  } catch {
    // 配额满 / 隐私模式 → 静默, 不阻断对话
  }
}

/** Test-only: 清掉所有 peer DM 历史桶。 */
export function clearAllPeerHistoryForTests(): void {
  const s = storage();
  if (!s) return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < s.length; i += 1) {
      const k = s.key(i);
      if (k && k.startsWith(PREFIX)) keys.push(k);
    }
    for (const k of keys) s.removeItem(k);
  } catch {
    // ignore
  }
}