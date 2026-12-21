// v0.4.0 — PeerDMView Preact component (跟 BotChatView 60% 复用, 跟 plan
// §1.2 1:1 配对).
//
// 0 改 BotChatView (跟 mavis "UX 倒退审计" 1:1 配对 0 改 happy path), 走独立
// 3 件套 (跟 mavis MEMORY 30-34 行 "三件套" 1:1 配对).
//
// 跟 BotChat 差异 (跟 plan §1.2 1:1 配对):
//   - 1 peer only (单聊, 0 群组 0 mention 路由)
//   - 0 头像/0 Discord 风格 (跟 mavis 9-03 12:40 拍 "轻量" 1:1 配对)
//   - 显示 gateway URL (跨 Gateway Tailscale / VPN 私网内 标识)
//   - Mock reply 0.5s 模拟 (跟 D.1 BotChat 1:1 配对, 留 v0.4.1 接 IPC bridge)

import { useEffect, useState } from "preact/hooks";
import { realPeerBridge } from "../../lib/peer-bridge";
import { peerCatalog } from "../peers/peer-catalog";
import { peersModalStore } from "../peers/peers-modal-store";
import {
  peerDMStore,
  type PeerDMState,
  type PeerDMMessage,
} from "./peer-dm-store";
import { formatMessage } from "../chat-view-store";

const MOCK_REPLY_DELAY_MS = 500;

// v0.4.4 — 气泡复用主聊天设计 (.message user/assistant), 跟 chat-view 1:1。
// user 右对齐、assistant 左带 🤖 avatar + markdown 渲染 (formatMessage 走
// chat-view-store 活链路, 教训⑤)。
function MessageBubble({ msg }: { msg: PeerDMMessage }) {
  const isUser = msg.from === "user";
  if (isUser) {
    return (
      <div class="message user">
        <div class="message-content">{msg.content}</div>
      </div>
    );
  }
  return (
    <div class="message assistant">
      <div class="message-avatar">🤖</div>
      <div
        class="message-content"
        dangerouslySetInnerHTML={{ __html: formatMessage(msg.content) }}
      />
    </div>
  );
}

function StreamingBubbleView({ content }: { content: string }) {
  return (
    <div class="message assistant is-streaming">
      <div class="message-avatar">🤖</div>
      <div
        class="message-content"
        dangerouslySetInnerHTML={{ __html: formatMessage(content || "⏳ 对方处理中…") }}
      />
    </div>
  );
}

/** v0.5 — A2A 任务状态 → 中文标签（header chip 用） */
function taskStateLabel(state: string): string {
  switch (state) {
    case "submitted":
      return "已提交";
    case "working":
      return "对方处理中…";
    case "completed":
      return "已完成";
    case "failed":
      return "失败";
    case "canceled":
      return "已取消";
    default:
      return state;
  }
}

export function PeerDMView() {
  const [s, setS] = useState<PeerDMState>(peerDMStore.get());
  const [draft, setDraft] = useState("");

  useEffect(() => {
    // v0.4.4: 自愈 — 当前选中 peer 若在「Peer 管理」里被删除, 回空态选择器
    // (修复 v0.4.3: 删除 peer 后 DM 仍挂在已删快照上、继续用旧 token 发送)。
    // 只在 catalog 变化(删除/增删)时 reconcile — peer 选择本身总是来自
    // catalog 选择器, 故删除是唯一失效来源; store 订阅保持纯 setS。
    const valid = (p: NonNullable<PeerDMState["peer"]> | null): boolean =>
      !p ||
      peerCatalog
        .get()
        .records.some((r) => r.url === p.gateway && r.name === p.name);
    const unsubStore = peerDMStore.subscribe(setS);
    const unsubCatalog = peerCatalog.subscribe(() => {
      const cur = peerDMStore.get();
      if (!valid(cur.peer)) peerDMStore.clearPeer();
    });
    return () => {
      unsubStore();
      unsubCatalog();
    };
  }, []);

  function handleSend() {
    if (!s.peer) {
      peerDMStore.setError("No peer selected. Call setPeer() first.");
      return;
    }
    const content = draft.trim();
    if (!content || s.isLoading) return;
    setDraft("");

    // v0.4.1: gateway 是 http(s) URL → 走实际 A2A bridge (跟 agent/peer.py
    // peer_call 线上协议 1:1 配对); 其他 → 原 mock (0 改现有 happy path)
    if (/^https?:\/\//i.test(s.peer.gateway)) {
      void peerDMStore.sendViaBridge(content, realPeerBridge);
      return;
    }

    peerDMStore.addUserMessage(content);
    // Mock reply (跟 D.1 BotChat 1:1 配对 1:1 pattern)
    peerDMStore.startPeerStream();
    const replyText = `[${s.peer.name}] echo: ${content}`;
    let i = 0;
    const interval = setInterval(() => {
      if (i >= replyText.length) {
        clearInterval(interval);
        peerDMStore.finishPeerStream();
        return;
      }
      peerDMStore.appendPeerChunk(replyText[i] ?? "");
      i += 1;
    }, MOCK_REPLY_DELAY_MS / Math.max(replyText.length, 1));
  }

  function handleKey(e: KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  if (!s.peer) {
    // v0.4.1: 空态从 catalog 选 peer (0 条时引导去 Peer 管理 modal),
    // 不再要求测试代码外部 setPeer
    const records = peerCatalog.get().records;
    return (
      <div class="peer-dm-empty">
        <div class="peer-dm-empty-card" data-testid="peer-dm-empty">
          <p class="peer-dm-empty-title">
            选择一个 peer 开始单聊 (A2A v1.0 端点)。
          </p>
          {records.length === 0 ? (
            <p class="peer-dm-empty-hint">
              还没有 peer — 点侧栏 ⚙ 打开「Peer 管理」添加一个。
            </p>
          ) : (
            <div class="peer-dm-picker" data-testid="peer-dm-picker">
              {records.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  class="peer-dm-pick-btn"
                  onClick={() => {
                    const mapped = peerCatalog.toPeerDMPeer(r.id);
                    if (mapped) peerDMStore.setPeer(mapped);
                  }}
                >
                  <span class="peer-dm-pick-name">{r.name}</span>
                  <span class="peer-dm-pick-url">{r.url}</span>
                </button>
              ))}
            </div>
          )}
          <div class="peer-dm-empty-actions">
            <button
              type="button"
              class="btn btn-secondary"
              onClick={() => peersModalStore.open()}
            >
              打开 Peer 管理
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div class="peer-dm-view" data-testid="peer-dm-root">
      <div class="peer-dm-header">
        <div class="peer-dm-header-info">
          <h2 class="peer-dm-title">{s.peer.name}</h2>
          <div class="peer-dm-url" data-testid="peer-dm-gateway">
            {s.peer.gateway}
          </div>
        </div>
        <div class="peer-dm-header-actions">
          {s.streaming && s.taskState ? (
            <span class="peer-dm-history-badge" data-testid="peer-dm-task-state">
              {taskStateLabel(s.taskState)}
            </span>
          ) : null}
          {s.hasPersistedHistory && !s.streaming && (
            <span class="peer-dm-history-badge">history</span>
          )}
          {s.streaming && s.taskId ? (
            <button
              type="button"
              class="peer-dm-switch-btn"
              onClick={() => void peerDMStore.cancelActiveTask(realPeerBridge)}
            >
              取消
            </button>
          ) : null}
          <button
            type="button"
            class="peer-dm-switch-btn"
            onClick={() => peerDMStore.clearPeer()}
          >
            切换 peer
          </button>
        </div>
      </div>

      <div class="peer-dm-messages" data-testid="peer-dm-messages">
        {s.messages.length === 0 && !s.streaming && (
          <div class="peer-dm-hint">
            发送一条消息，与 peer 通过 A2A v1.0 单聊。
          </div>
        )}
        {s.messages.map((m) => (
          <MessageBubble
            key={m.id ?? `${m.timestamp.getTime()}-${m.from}`}
            msg={m}
          />
        ))}
        {s.streaming && <StreamingBubbleView content={s.streaming.content} />}
        {s.error && <div class="peer-dm-error">{s.error}</div>}
      </div>

      <div class="peer-dm-input-wrap">
        <form
          class="chat-form"
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
        >
          <div class="chat-input-row">
            <textarea
              class="peer-dm-textarea"
              value={draft}
              onInput={(e) => setDraft((e.currentTarget as HTMLTextAreaElement).value)}
              onKeyDown={handleKey}
              placeholder="发消息给 peer…"
              rows={1}
              data-testid="peer-dm-input"
            />
            <button
              type="submit"
              class="peer-dm-send-btn"
              disabled={s.isLoading || !draft.trim()}
            >
              {s.isLoading ? "…" : "发送"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
