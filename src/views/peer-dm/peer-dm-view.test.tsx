// v0.4.4 — PeerDMView render tests (切换 peer / 删除自愈 / 空态引导)。
// 覆盖 v0.4.3 修掉的 bug: 删除 peer 后 DM 仍挂在已删快照上继续用旧 token 发送。

import { describe, it, expect, beforeEach, vi } from "vitest";
import { render } from "preact";
import { act } from "preact/test-utils";

vi.mock("@tauri-apps/plugin-shell", () => ({ open: vi.fn() }));

import { PeerDMView } from "./PeerDMView";
import { peerDMStore } from "./peer-dm-store";
import { peerCatalog } from "../peers/peer-catalog";

function findButton(host: HTMLElement, text: string): HTMLButtonElement | null {
  const found = Array.from(host.querySelectorAll("button")).find((b) =>
    b.textContent?.includes(text),
  );
  return (found as HTMLButtonElement) ?? null;
}

describe("<PeerDMView /> (v0.4.4)", () => {
  beforeEach(() => {
    peerCatalog.__resetForTests();
    peerDMStore.__resetForTests();
    document.body.innerHTML = "";
  });

  function mount() {
    const host = document.createElement("div");
    document.body.appendChild(host);
    return host;
  }

  it("空 catalog → 空态引导", async () => {
    const host = mount();
    await act(async () => {
      render(<PeerDMView />, host);
    });
    expect(host.querySelector('[data-testid="peer-dm-empty"]')).not.toBeNull();
    expect(host.textContent).toContain("还没有 peer");
  });

  it("选 peer 后显示会话; 「切换 peer」回空态选择器", async () => {
    peerCatalog.add("t2", "http://172.28.67.57:9900", "tok");
    const host = mount();
    await act(async () => {
      render(<PeerDMView />, host);
    });
    // 空态选择器 → 点 t2
    const t2 = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("t2"),
    ) as HTMLButtonElement;
    await act(async () => {
      t2.click();
    });
    expect(host.querySelector('[data-testid="peer-dm-root"]')).not.toBeNull();
    expect(host.textContent).toContain("t2");
    expect(host.querySelector('[data-testid="peer-dm-input"]')).not.toBeNull();
    // 切换 peer → 回空态
    const switchBtn = findButton(host, "切换 peer");
    await act(async () => {
      switchBtn!.click();
    });
    expect(host.querySelector('[data-testid="peer-dm-picker"]')).not.toBeNull();
  });

  it("选中 peer 被删除(catalog.remove) → 自愈回空态, 不残留旧快照", async () => {
    peerCatalog.add("t2", "http://172.28.67.57:9900", "tok");
    const host = mount();
    await act(async () => {
      render(<PeerDMView />, host);
    });
    const t2 = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("t2"),
    ) as HTMLButtonElement;
    await act(async () => {
      t2.click();
    });
    expect(host.querySelector('[data-testid="peer-dm-root"]')).not.toBeNull();
    // 模拟 Peer 管理删除
    const id = peerCatalog.get().records[0].id;
    await act(async () => {
      peerCatalog.remove(id);
    });
    // 自愈 → 空态 (peer 不再残留已删快照; 记录已空则显示"还没有 peer"引导)
    expect(peerDMStore.get().peer).toBeNull();
    expect(host.querySelector('[data-testid="peer-dm-empty"]')).not.toBeNull();
  });
});