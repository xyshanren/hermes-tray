// v0.4.1 — view-switch tests (mock mount 模块, 隔离真实 view 渲染;
// 跟 peer-catalog.test.ts 的 vi.mock 隔离 pattern 1:1 配对)。
//
// v0.5 — Bot Chat surface 退休: 只保留 chat / peer-dm 两视图。
// 断言: mount 调用序列 / 同视图 no-op / render(null) unmount / 按钮激活态 /
// 非 chat 视图隐藏主聊天输入框。

import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("./chat-view-mount", () => ({
  mountChatView: vi.fn(),
}));
vi.mock("./peer-dm/mount", () => ({
  mountPeerDMView: vi.fn(),
  peerDMStore: {},
}));

import { mountChatView } from "./chat-view-mount";
import { mountPeerDMView } from "./peer-dm/mount";
import {
  registerChatActions,
  getCurrentView,
  switchView,
  initViewSwitcher,
  __resetForTests,
} from "./view-switch";

const mockMountChat = vi.mocked(mountChatView);
const mockMountDM = vi.mocked(mountPeerDMView);

function ensureButtons() {
  if (!document.getElementById("messages")) {
    const root = document.createElement("div");
    root.id = "messages";
    document.body.appendChild(root);
  }
  if (!document.getElementById("chat-form")) {
    const form = document.createElement("form");
    form.id = "chat-form";
    document.body.appendChild(form);
  }
  for (const id of ["view-chat-btn", "view-peerdm-btn"]) {
    if (!document.getElementById(id)) {
      const b = document.createElement("button");
      b.id = id;
      document.body.appendChild(b);
    }
  }
}

beforeEach(() => {
  mockMountChat.mockClear();
  mockMountDM.mockClear();
  document.body.innerHTML = "";
  ensureButtons();
  __resetForTests();
});

describe("view-switch", () => {
  it("初始 current = chat; initViewSwitcher 同步按钮激活态", () => {
    initViewSwitcher();
    expect(getCurrentView()).toBe("chat");
    expect(document.getElementById("view-chat-btn")?.classList.contains("view-switch-active")).toBe(
      true,
    );
    expect(
      document.getElementById("view-peerdm-btn")?.classList.contains("view-switch-active"),
    ).toBe(false);
  });

  it("switchView peer-dm → mountPeerDMView + 激活态迁移; 切回 chat 重挂 chatActions", () => {
    const actions = { onCreateSession: () => {} };
    registerChatActions(actions);
    initViewSwitcher();

    switchView("peer-dm");
    expect(mockMountDM).toHaveBeenCalledTimes(1);
    expect(getCurrentView()).toBe("peer-dm");
    expect(
      document.getElementById("view-peerdm-btn")?.classList.contains("view-switch-active"),
    ).toBe(true);

    switchView("chat");
    expect(mockMountChat).toHaveBeenCalledTimes(1);
    expect(mockMountChat).toHaveBeenCalledWith(actions);
    expect(getCurrentView()).toBe("chat");
  });

  it("非 chat 视图隐藏 #chat-form, 切回 chat 恢复 (v0.4.5)", () => {
    initViewSwitcher();
    const form = document.getElementById("chat-form") as HTMLElement;
    switchView("peer-dm");
    expect(form.style.display).toBe("none");
    switchView("chat");
    expect(form.style.display).toBe("");
  });

  it("同视图重复 switch = no-op (0 重挂 0 闪屏)", () => {
    initViewSwitcher();
    switchView("chat");
    switchView("chat");
    expect(mockMountChat).not.toHaveBeenCalled();
    switchView("peer-dm");
    switchView("peer-dm");
    expect(mockMountDM).toHaveBeenCalledTimes(1);
  });
});
