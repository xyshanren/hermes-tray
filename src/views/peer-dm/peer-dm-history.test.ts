// v0.4.5 — Peer DM 历史持久化测试 (反馈 #3 重进不丢 / #4 报错保留)。

import { describe, it, expect, beforeEach } from "vitest";
import { peerDMStore } from "./peer-dm-store";

const P1 = { id: "t1", name: "T1", gateway: "http://172.28.67.57:9900" };
const P2 = { id: "t2", name: "T2", gateway: "http://10.0.0.2:9900" };

describe("peer-dm history persistence (v0.4.5)", () => {
  beforeEach(() => {
    peerDMStore.__resetForTests();
  });

  it("messages 在 clearPeer → setPeer(同一 peer) 后保留 (重进不丢)", () => {
    peerDMStore.setPeer(P1);
    peerDMStore.addUserMessage("hi");
    peerDMStore.startPeerStream();
    peerDMStore.appendPeerChunk("hello");
    peerDMStore.finishPeerStream();
    peerDMStore.clearPeer();
    expect(peerDMStore.get().messages).toEqual([]);
    peerDMStore.setPeer(P1);
    const s = peerDMStore.get();
    expect(s.messages.map((m) => [m.from, m.content])).toEqual([
      ["user", "hi"],
      ["peer", "hello"],
    ]);
    expect(s.hasPersistedHistory).toBe(true);
    expect(s.messages[0].timestamp).toBeInstanceOf(Date);
  });

  it("error 在切换后保留 (反馈 #4 报错不丢)", () => {
    peerDMStore.setPeer(P1);
    peerDMStore.addUserMessage("hi");
    peerDMStore.setError("401 boom");
    peerDMStore.clearPeer();
    peerDMStore.setPeer(P1);
    expect(peerDMStore.get().error).toBe("401 boom");
  });

  it("不同 peer 历史分桶隔离", () => {
    peerDMStore.setPeer(P1);
    peerDMStore.addUserMessage("for t1");
    peerDMStore.setPeer(P2);
    expect(peerDMStore.get().messages).toEqual([]);
    peerDMStore.setPeer(P1);
    expect(peerDMStore.get().messages).toHaveLength(1);
  });
});