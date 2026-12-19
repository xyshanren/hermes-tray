// v0.4.0 — BotChatView Preact component (跟 chat-view.tsx 1:1 配对 渲染 pattern,
// 跟 mavis MEMORY 30-34 行 "三件套" 1:1 配对).
//
// 轻量多 bot 群聊 UI (单聊 + 群组简版, 跟 plan §1.1 1:1 配对):
//   - 6 bot 同室 (跟 plan §1.1 1:1 配对)
//   - @ mention 路由: @researcher / @coder / @tester
//   - 0 头像/0 Discord 风格 (跟 mavis 9-03 12:40 拍 "轻量" 1:1 配对)
//   - Mock reply 0.5s 模拟 (跟 plan §1.1 0 实际 Tauri invoke 1:1 配对,
//     留 v0.4.1 接 Tauri IPC bridge)
//
// 跟现有 chat-view.tsx 1:1 配对:
//   - 0 改 chat-view.tsx (跟 mavis "UX 倒退审计" 1:1 配对 0 改 happy path)
//   - 复用 tailwind + shadcn/ui 组件 (Card / Button / Input / 等)
//   - 复用 markdown 解析 (跟 chat-view.tsx 1:1 配对, 留 v0.4.1)

import { useEffect, useState } from "preact/hooks";
import { realPeerBridge } from "../../lib/peer-bridge";
import { peerCatalog } from "../peers/peer-catalog";
import { botChatStore, type BotMessage, type BotPeer, type BotChatStoreState } from "./bot-chat-store";

const MOCK_REPLY_DELAY_MS = 500;

function parseMentions(text: string, peers: BotPeer[]): string[] {
  // 跟 plan §1.1 "@researcher / @coder / @tester" 1:1 配对
  const validMentions = new Set(peers.map((p) => p.mention));
  const matches: string[] = [];
  const regex = /@(\w+)/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    if (validMentions.has(m[1]) && !matches.includes(m[1])) {
      matches.push(m[1]);
    }
  }
  return matches;
}

function PeerBadge({ peer }: { peer: BotPeer }) {
  // 0 头像/0 Discord 风格 (跟 mavis 9-03 12:40 拍 1:1 配对): 走纯文字 badge
  return <span class="bot-peer-badge">@{peer.mention}</span>;
}

function MessageBubble({ msg, peers }: { msg: BotMessage; peers: BotPeer[] }) {
  const isUser = msg.from === "user";
  const peer = peers.find((p) => p.id === msg.from);
  if (isUser) {
    return (
      <div class="message user">
        <div class="message-content">
          <div class="bot-msg-text">{msg.content}</div>
          {msg.mentions && msg.mentions.length > 0 && (
            <div class="bot-mention-row">
              {msg.mentions.map((m) => (
                <span key={m} class="bot-mention-chip">
                  routed→@{m}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }
  return (
    <div class="message assistant">
      <div class="message-avatar">🤖</div>
      <div class="message-content">
        <div class="bot-msg-meta">
          {peer ? <PeerBadge peer={peer} /> : <span>You</span>}
          <span>{msg.timestamp.toLocaleTimeString()}</span>
        </div>
        <div class="bot-msg-text">{msg.content}</div>
      </div>
    </div>
  );
}

function StreamingBubbleView({ content, peers }: { content: string; peers: BotPeer[] }) {
  return (
    <div class="message assistant is-streaming">
      <div class="message-avatar">🤖</div>
      <div class="message-content">
        <div class="bot-msg-meta">
          <span>{peers[0]?.mention ?? "..."}</span>
        </div>
        <div class="bot-msg-text">{content || "..."}</div>
      </div>
    </div>
  );
}

export function BotChatView() {
  const [s, setS] = useState<BotChatStoreState>(botChatStore.get());
  const [draft, setDraft] = useState("");

  useEffect(() => {
    return botChatStore.subscribe(setS);
  }, []);

  // v0.4.1: catalog 有记录时保持房间同步 (编辑 peer 后不用重进视图);
  // catalog 空 → 保留默认 3 mock bot (跟 v0.4.0 行为 1:1 配对)
  useEffect(() => {
    return peerCatalog.subscribe((catalog) => {
      if (catalog.records.length > 0) {
        botChatStore.setPeers(peerCatalog.toBotPeers());
      }
    });
  }, []);

  function handleSend() {
    const content = draft.trim();
    if (!content || s.isLoading) return;
    setDraft("");

    // v0.4.1: 路由目标 bot 配了 url → 实际 A2A bridge (跟 peer_call 线上
    // 协议 1:1 配对); 返回 false (无 url / 空内容) → 原 mock fallback
    void botChatStore.trySendViaBridge(content, realPeerBridge).then((handled) => {
      if (handled) return;

      const mentions = parseMentions(content, s.peers);
      botChatStore.addUserMessage(content, mentions);
      // Mock reply: route to peer via mentions, then stream 0.5s
      const peerId = botChatStore.routeMockReply(mentions);
      botChatStore.startBotStream(peerId);
      let accumulated = "";
      const replyText = `[${peerId}] echo: ${content}`;
      let i = 0;
      const interval = setInterval(() => {
        if (i >= replyText.length) {
          clearInterval(interval);
          botChatStore.finishBotStream();
          return;
        }
        accumulated += replyText[i];
        i += 1;
        botChatStore.appendBotChunk(replyText[i - 1] ?? "");
      }, MOCK_REPLY_DELAY_MS / Math.max(replyText.length, 1));
    });
  }

  function handleKey(e: KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  return (
    <div class="peer-dm-view">
      <div class="peer-dm-header">
        <div class="peer-dm-header-info">
          <h2 class="peer-dm-title">Bot Chat</h2>
        </div>
        <div class="peer-dm-header-actions">
          {s.peers.map((p) => (
            <PeerBadge key={p.id} peer={p} />
          ))}
        </div>
      </div>

      <div class="peer-dm-messages" data-testid="bot-chat-messages">
        {s.messages.length === 0 && !s.streaming && (
          <div class="peer-dm-hint">
            Start a conversation. Use @researcher / @coder / @tester to route to a
            specific bot. 0 mention routes to the first peer.
          </div>
        )}
        {s.messages.map((m) => (
          <MessageBubble key={m.id ?? `${m.timestamp.getTime()}-${m.from}`} msg={m} peers={s.peers} />
        ))}
        {s.streaming && (
          <StreamingBubbleView content={s.streaming.content} peers={s.peers} />
        )}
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
              placeholder="Message (use @researcher / @coder / @tester to route)"
              rows={1}
              disabled={s.isLoading}
              data-testid="bot-chat-input"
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
