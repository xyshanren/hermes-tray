# Hermes Tray — CHANGELOG

> Tauri 2 桌面客户端 (Windows + WSL2 hermes-agent-cn). 全栈：[frontend (Svelte + Vite) + Tauri (Rust) + SQLite FTS5 + WebView2].
>
> 完整 release notes 落在 `docs/RELEASE_vX.Y.Z.md`。

---

## v0.5.3（2026-12-31 — Peer DM「对端流式响应异常结束」修复，tag `v0.5.3`）

- **症状**：v0.5.2 下 Peer DM 发送后报「对端流式响应异常结束。」，回复不显示。
- **取证（排除 hermes / LLM 侧）**：服务端 `a2a_audit.jsonl` 三轮 inbound/outbound
  均成功（10:49:03 / 10:49:34 / 10:52:12，回复 28/16/18 字符）；直连
  `SendStreamingMessage` 抓原始 SSE：`task(submitted)` → `statusUpdate(working)` →
  `artifactUpdate` → `statusUpdate(completed)` → `: done`，3.0s 内完整，A2A
  bearer 正常。→ **tray 侧问题**。
- **根因（v0.5.0 引入）**：`peer-bridge.ts:sendPeerMessageStreaming` 的
  `handle()` 解析到 `: done` 帧时把外层 `finished` 置 true；随后
  `hermes-peer-done` 事件触发的 `finish()` 以 `if (finished) return` 直接返回
  → `handlers.onDone` **永不触发** → `peer-dm-store` 在 `await` 返回时判定
  「未 settled」→ abort 流式 bubble + 报错，回复丢失。
- **修复**：
  - `handle()` 不再在 `: done` 帧置 `finished`；收尾只由 `hermes-peer-done`
    事件 / 50ms 兜底驱动，`finish()` 自身幂等。
  - **契约修正**：`sendPeerMessageStreaming` 只在 `onDone` 触发之后才 resolve
    （消除 `invoke` 先 resolve 的时序竞争）；`peer-dm-store` 防御分支置
    `settled`，避免迟到的 onDone 往已 abort 的 bubble 追加文本。
- **测试**：新增 `src/lib/peer-bridge-stream.test.ts`（mock Tauri IPC 回放实测
  帧序列）：race 回归 / invoke reject / done 丢失走 50ms 兜底 / 流截断 →
  `incomplete`；全套 **637 tests** 通过，`tsc` 干净。

## v0.5.2（2026-12-30 — 移除硬编码 dev API key（Mimosa high），tag `v0.5.2`）

- **`src/lib/state.ts`** — 删除 `DEFAULT_API_KEY = "hermes-local-dev-key"` 字面量
  （Mimosa high「硬编码凭据」；该值恰好是本机 WSL 网关的真实
  `API_SERVER_KEY`，等同仓库泄露凭据）。默认改为空串：`boot.ts` 照旧从
  `hermes_get_config`（`config.json` 的 `api_key`）加载真实 key。
- **`src/lib/api.ts:authHeaders()`** — key 为空时不发 `Authorization` 头
  （旧行为发 `Bearer `）；未配置时由网关 401 引导用户到「设置 → Gateway
  连接」填写。
- **测试/文档** — `state.test.ts` 断言空串；`api.test.ts` 新增空 key →
  `{}` 用例（633 tests）；`tests/integration/conftest.py`
  `DEFAULT_BEARER_TOKEN` 同步改空串（token 由 `GATEWAY_BEARER_TOKEN` 提供）
  + README 两处更新。
- **建议随发版执行**：轮换 WSL `~/.hermes/.env` 的 `API_SERVER_KEY`
  （字面量已在仓库/历史中，按已暴露处理），重启 gateway 后在 tray 设置页
  填一次新值。

## v0.5.1（2026-12-30 — D 服务端审批真闭环 + Peer Card URL 同源加固，tag `v0.5.1`）

对齐记录 2026-12-30（agent-cn v1.1.0+cn.1）落地：

- **D：`/v1` 流式审批真闭环** —
  - `lib/approvals.ts`：解析 SSE `event: approval.request`
    （`run_id`/`request_id`/`execution_generation`/`command`/`description`/
    `choices`）；回执 body 按网关形态自动区分：authority 网关严格三键
    `{request_id, execution_generation, choice}`，非 authority
    `{request_id, choice}`；`POST /v1/runs/{run_id}/approval`（新增
    `api.ts:hermesPost`，走 Rust `hermes_proxy_post`）；错误分类
    ok / gone(409·404) / rejected(400) / transport（教训 ② 不 fold）。
  - `views/approval-modal-{store,view,mount}.tsx`：审批弹窗（挂载
    `#approval-modal`，hidden 同步按教训 ④），显示 command/description，
    按 `choices` 渲染 批准一次 / 本会话允许 / 始终允许 / 拒绝（拒绝按钮
    红描边，Escape = 拒绝 fail-closed）；`execution_generation` 回传保证
    authority 网关接受。
  - `chat-stream.ts`：消费 `approval.request` 帧 → 弹窗；本轮结束/中断/
    新发送时清除残留弹窗。受保护文件写入（agent-cn protected-write 审批）
    由 `findProtectedPath` 识别并显示类别（`ProtectedFilesApproval` 旧预埋
    组件删除，由真实审批弹窗取代）。
  - 实测：WSL 网关 `POST /v1/runs/{unknown}/approval` → 404
    `{"code":"run_not_found"}`（gone 分支对齐）。
- **Peer Card URL 同源加固（对齐 agent-cn `tools.py:_rpc_endpoint`）** —
  `peer-bridge.ts:rpcUrlOf` 只在 card interface/card URL 与配置 base
  **同源**时跟随（保留 base authority、取 path/query、去 fragment），
  跨源/非法 URL 回落 base；`tenantOf` 仅取被接受的同源 interface 的
  tenant（"neither may come from a rejected interface"）。防恶意 card 把
  bearer token 改道到别的 host。
- 测试 632（+24 新增：approvals/api/approval-modal/peer-bridge/protected
  files/chat-stream）；`tsc` 干净；bundle 验证含 `approval.request` 帧
  处理与弹窗样式。

## v0.5.0（2026-12-21 — Bot Chat 退休 + Peer DM 任务化/流式，tag `v0.5.0`）

v0.5 定位结论落地（用户拍板：tray 只做客户端；平台群聊归 gateway，
机对机归 A2A，调度归 agent-cn）：

- **Bot Chat 退休** — 移除侧栏「Bot 群聊」入口 + `view-switch` 分支 +
  `src/views/bot-chat/`（view/store/mount/测试）+ `peer-catalog.toBotPeers`
  / `mentionFor` / `roleFor`。hermes 的 Bot 群聊是 gateway 平台插件能力
  （QQ/Telegram/Slack 群 bot），tray 不再复制 mock。
- **Peer DM 任务化/流式（A2A `SendStreamingMessage`）** — 新增 Rust 命令
  `hermes_proxy_peer_stream`（SSE 代理，事件 `hermes-peer-chunk/done`，
  600s 超时）；`peer-bridge` 新增 `sendPeerMessageStreaming` +
  `parsePeerStreamFrame`（task/statusUpdate/artifactUpdate/`: done` 帧解析）；
  store 记录 `taskId`/`taskState`，header 显示任务状态 chip，**支持
  `CancelTask` 取消按钮**；流式气泡占位「⏳ 对方处理中…」。
  同步 `SendMessage` 保留为 fallback（fake bridge / 测试）。
- **说明**：A2A 服务端整轮仍受 `A2A_REPLY_TIMEOUT`（默认 300s）限制；
  审批缺口由 agent-cn 侧解决中（12-21 日志实证每次审批 300s、整轮 630s）。

## v0.4.8（2026-12-21 — 气泡宽度/样式修复 + 输入区微调，tag `v0.4.8`）

v0.4.7 试用反馈（纯 CSS，0 改逻辑）：

- **用户气泡竖排 bug** — 根因：`.message-content { width: fit-content }` 的
  containing block 是 `.message.user`（其 cross-size 也是 fit-content），
  Chromium 对 cyclic 百分比 intrinsic 折叠为 **min-content** → 短消息（"你好"）
  被按单字符宽度换行、竖着排。修复：`.message.user` 给定义宽度 `width: 100%`
  （行本身透明、子元素仍右对齐，气泡仍是 shrink-to-fit）→ fit-content 按行宽
  正常解析。**主聊天同样受益**（同一套 CSS）。
- **气泡样式** — 尾角从 `border-bottom-left-radius: 4px` 改
  `border-bottom-right-radius: 4px`（用户气泡在右侧，尾巴朝右/iMessage 风格）；
  用户气泡加 `--shadow-sm`。
- **输入区微调** — `textarea.peer-dm-textarea:hover` 描边加深（`--border-strong`）；
  `.peer-dm-send-btn` 加阴影 + `:focus-visible` ring。
- **`[agent did not reply in time]` 说明（非模型超时）** — 12-21 13:32–13:43
  实证：A2A 面 approval 无应答 → terminal 等 300.36s BLOCKED、execute_code 再
  300.03s BLOCKED，整轮 630.7s > `A2A_REPLY_TIMEOUT` 300s → 返回该文案。
  需 agent-cn 侧按方案 b（非交互面快速拒绝）处理；单纯升超时无效。

## v0.4.7（2026-12-19 — Peer DM / 长 turn 代理超时修复，tag `v0.4.7`）

修复"Peer DM 发消息报 `无法连接 Peer … error sending request for url`"（本轮唯一
Rust 改动，0 改前端逻辑）：

- **根因** — A2A `SendMessage` 是同步 JSON-RPC（服务端等到整轮 agent 回复才写
  响应，`A2A_REPLY_TIMEOUT` 默认 300s），而 tray 的 `hermes_proxy_post` reqwest
  总超时只有 **30s**。12-19 11:44 实测一轮 A2A 回复耗时 **83.9s**（7 次模型调用 /
  19 工具轮）→ tray 30s 超时断连报 "error sending request"，服务端 83.9s 后写
  响应 `BrokenPipeError`（日志实证）。此前有轮 15s 恰好没超时才偶然能通。
- **修复** — `hermes_proxy_post` 超时 30s → **330s**（对齐服务端 300s + 余量；
  该命令唯一调用方是 peer-bridge）。
- **同类加固** — `hermes_proxy_post_stream` 总超时 120s → **600s**（长 agent
  turn 也会掐断主聊天流）。
- 验证：`cargo fmt --check` / `clippy -D warnings` / `cargo test` 全过。

## v0.4.6（2026-12-19 — Peer DM / Bot Chat 样式落地 + 首次报错根因，tag `v0.4.6`）

v0.4.5 体验反馈：视图仍简陋。**根因 = 本项目 Tailwind 未接 `@tailwind` 指令**
（dist CSS 里 `.flex{}` / `text-sm` / `bg-red-100` 全 0 命中），peer-dm/bot-chat
用的全是 Tailwind + shadcn Card/Button → 实际裸样式；主聊天/设置页正常是因
手写类。本轮全改 `styles.css` 手写类 + CSS vars：

- **Peer DM 完整样式** — 空态卡片（`--bg-elevated` / `--radius-lg` / `--shadow`
  / 20px padding）+ peer 选择按钮 hover 态 + `.btn btn-secondary`；header
  （16px 标题 / chip 历史徽章 / 13px 切换按钮）；消息 14.5px / 1.65 行高；
  `.peer-dm-error` 错误块（`--error` 描边 + 左粗条 + `--bg-secondary`）；
  输入区 `textarea.peer-dm-textarea`（对齐主聊天 `#message-input` 观感 +
  focus 光晕）+ `.peer-dm-send-btn` 主色按钮。
- **Bot Chat 同步** — 复用 peer-dm 布局类 + `.bot-peer-badge` / `.bot-msg-meta`
  / `.bot-mention-chip`；气泡同主聊天 `.message`；测试按钮断言 Send→发送。
- **首次 Peer DM 报错根因（已查实，非 tray bug）** — 12-19 08:25:46
  `Approval prompt handed to gateway notifier (... session=agent:main:a2a:dm:ctx-f6e42b…, surface=gateway)`
  → A2A 面无人应答审批 → 278.86s `BLOCKED: Command timed out without user response`
  → 撞 `A2A_REPLY_TIMEOUT` 300s → `TASK_STATE_FAILED` `[agent did not reply in time]`。
  同轮 auxiliary 回退本地 llamacpp MiniCPM5-1B-Q4_K_M（GPU +4G 来源）。

## v0.4.5（2026-12-19 — Peer DM 美化 + 历史持久化 + 关于页，tag `v0.4.5`）

v0.4.4 试用反馈收口（纯前端，0 改 Rust）：

- **Peer DM 布局美化** — 独立 `.peer-dm-header`（名称 15px / URL muted /「切换
  peer」轻按钮）、消息区 padding 16 + gap 16 对齐主聊天 `.messages`、输入行包
  `.peer-dm-input-wrap`；view-switch 在非 chat 视图隐藏主聊天输入框（不再双输入框）。
- **Peer DM 历史持久化（#3/#4）** — 新增 `peer-dm-history.ts`（localStorage 按
  peer gateway 分桶存 messages + A2A contextId + last error）；切 peer / 重进
  同一 peer / 重启 app 不再丢聊天记录，报错也保留。
- **关于（#5）** — vite define `__HERMES_VERSION__`（读 tauri.conf.json）+ 设置页
  新增「关于」组：应用版本 + 网关版本（`getGatewayCapabilities`）。
- **#2 GPU/本地模型** — 非 tray 侧问题：A2A SendMessage 触发 WSL gateway 内部
  真 agent turn，若路由到本地模型（local_runtime）会加载进 GPU；属 agent-cn 侧
  模型路由配置。
- **测试** — 新增 `peer-dm-history.test.ts`（3 用例）；settings 组数断言 5→6。

## v0.4.4（2026-12-13 — Peer DM 界面重做 + 删除自愈 bug 修复，tag `v0.4.4`）

v0.4.3 发布后，B app 侧 smoke 验证 peer 真 A2A 连通通过，暴露两个问题并修补
（纯前端，0 改 Rust）。**背景**：v0.4.3 里 peer DM 仍是 v0.4.0 的裸示例 UI。

- **Peer DM 界面重做** — 气泡沿用主聊天 `.message user/assistant` 设计
  （user 右对齐、assistant 左带 🤖 avatar + markdown，formatMessage 走
  chat-view-store 活链路）；顶部显示 peer 名 + URL + **「切换 peer」**按钮；
  输入行复用 `.chat-form / .chat-input-row / .send-btn`（发送按钮文案 Send→发送）。
- **删除自愈 bug 修复** — 在「Peer 管理」删除当前选中 peer 后，DM 不再挂在
  已删快照上继续用旧 token 发送（v0.4.3 血泪：GET card 公开不校验 token，
  "验证连接"通过≠token 对；删除后仍拿旧快照 401）。peerDMStore 新增
  `clearPeer()`；PeerDMView 订阅 peerCatalog，删除时 reconcile 回空态选择器。
- **测试** — 新增 `peer-dm-view.test.tsx`（3 用例：空态引导 / 选 peer+切换 /
  删除自愈）；旧 `peer-dm.test.tsx` 发送按钮断言同步为「发送」。

## v0.4.3（2026-12-13 — v0.4.1 之后小步收口，tag `v0.4.3`）

v0.4.1 发布后，11-29 跨项目盘点起累计 6 件小步代码改动（纯前端，0 改
Rust），v0.4.2+v0.4.3 两批一次 tag。**背景**：11-29 与 hermes-agent-cn
协议面对齐，确认 A2A 插件已在 K-72 恢复、S12 usage 透传落地、
approval.request 面存在。

- **training tier catalog 同步**（v0.4.2）— `dataTrainingTier.ts` 补 17 个
  tier-0 provider 前缀并对齐 `v0.23.1+cn.1` 源（26 键，Kimi 实际 id =
  moonshot）；pinning 测试同步源注记更新。
- **peer 错误注记（A，K-72 勘误）**— `peerBridgeErrorText()` 文案从早前
  "A2A 已退役"改为"面已随 K-72 恢复，若仍失败核对对端 ≥ `1a8059f444`"，
  按 server 侧/tray 输入类 kind 分流（教训②）。
- **state.ts fallback**（v0.4.2）— 硬编码 WSL NAT IP `172.31.98.230` →
  `127.0.0.1:8642`（Mimosa 标记项；dev key 维持）。
- **tool.progress chip（C）**— `chat-stream.ts` 解析 SSE
  `event: hermes.tool.progress`（running→chip / completed→清），
  StreamingBubble 显示 `⚙️ 正在运行 {tool}…`。
- **capabilities 启动探测（E）**— `/health` version + `/v1/capabilities`
  auth/features best-effort 缓存，settings 连接组展示。
- **B 真联通 smoke** — 服务器侧已验证（A2A adapter 9900 card 200 协议
  兼容）；app 侧待手动（保持 WSL 存活防 vmIdleTimeout ~60s 空闲关机）。
- **记录（非修复）** — `TrainingTierWarning` 全仓无挂载点（教训⑤：catalog
  同步只落 helper 层，UI 不可达）→ v0.4.4 挂载点待裁定；`ProtectedFiles
  Approval` 为 v0.5 预埋。

## v0.4.1（2026-11-29 — MSI 三轮人工验证收口，tag `v0.4.1`）

alpha-41/42 收口 + 三轮 MSI 人工验证（10-22 首轮 → 11-28 重打 →
11-29 终验全过）。清单见
[`verification/v0.4.1-msi-checklist.md`](./verification/v0.4.1-msi-checklist.md)。

- **10-22 首轮验证反馈修复**（`3569329` + `deca296`）— CJK 搜索走
  LIKE 回退（FTS5 unicode61 不切中文，"音频"搜不到"音频频谱"）；
  P13 shareLink 后端 round-trip 重写 + P14 humanizeError last-mile；
  用户试用反馈四项（搜索定位高亮 / 清空会话欢迎卡片 / 导入后侧栏
  刷新 / 通知点击 → **LT-1 挂长尾**）。
- **P10 碎图真根因 = 死模块回归（AGENTS.md 教训⑤）** — v0.3.0 P1-10
  的 DOMPurify 修复与首个 P10 修复（`7e4fcaf`）都落在
  `src/formatMessage.ts`（只被自己的测试 import，bundle tree-shake
  掉）；活链路 chat-view-store → `lib/chat-formatters.ts` 自
  alpha-16/17 拆分起就是裸 `marked.parse` 零 sanitize，仅 CSP 兜底。
  `0f6becc` 硬化活管线（html token 转义 + DOMPurify 纵深）+ 删死
  模块 + 17 用例经 chat-view-store 链路测活路径。终验：恶意 HTML
  原样显示为文本，不弹 alert。
- **备份恢复自动刷新**（`4a61174`）— 恢复成功后自动刷新侧栏/聊天区
  （onRestored 回调，0 改 Rust）；"备份后无变动直接恢复无可见变化"
  = 整库快照覆盖的预期行为。
- **11-29 修复后 bundle 防回归验证** — dist grep 确认
  `renderer:{html...}` override 存在于产物。

**Stats**: 596/596 frontend tests；`tsc --noEmit` 0 error；MSI
第三轮（11-29 08:36）人工验证 8/8 + 第 9 项全过 → tag `v0.4.1`。

---

## alpha-42（2026-09-19 — v0.4.1 收口：peer 管理 UI + 视图切换接入）

v0.4.1 剩余 4 项收口（**纯前端 + 0 改 Rust**）。完整结论见 [`ROADMAP.md`](./ROADMAP.md) § v0.4.x 状态。

- **peer 管理 UI**（`src/views/peers/` 三件套）— 侧栏 ⚙ 打开 Peer 管理 modal：列表 / 新增 / 编辑 / 删除 + `discoverAgent` 验证连接（拉 Agent Card 确认对端可达）。持久化走 db_config `peer_endpoints` KV（JSON 数组，0 改 Rust）；URL 走 `normalizePeerUrl` 校验，token 可选。`mentionFor` 把名称归一成喂得进 `@(\w+)` 路由的 mention，`roleFor` 关键词推断 researcher/coder/tester。
- **bot-chat / peer-dm 接入 app 可达** — v0.4.0 两个 surface 的 mount 函数 0 caller（运行中的应用里不可达），本轮补 `src/views/view-switch.ts` 切换层 + 侧栏 segmented 控件（会话 / Bot 群聊 / Peer DM）。切换前 `render(null, root)` 正规 unmount（防 Preact container stale tree diff）；`mountChatView` 的 actions 在 main.ts 捕获注册，切回 chat 重挂同 actions（0 改 chat happy path）。`peer-dm/mount.tsx` 补齐（v0.4.0 缺件）；PeerDMView 空态改为 catalog 选择器。
- **training tier 收口** — 查证 CN gateway `/v1/models` 无 tier 字段（只广播虚拟模型名），维持静态 catalog；`DEFAULT_TIER_CATALOG` 导出 + pinning 测试防漂移（改动必须显式更新测试并注明 agent-cn 同步源）。
- **protected files 收口** — 查证 tray SSE 解析 `toolCalls` 固定 null，且真审批闭环必须 agent-cn 端配合；维持 blocked（alpha-40 弹窗 UI + matcher 已就绪等协议），结论落 ROADMAP。

**Stats**: 597/597 frontend tests passing（alpha-41 578 → +19：peer-catalog 10 + PeersModal 5 + view-switch 3 + tier pinning 1）；`tsc --noEmit` 0 error；`npm run build` 通过；本地 `npm run tauri build` 产出 MSI（alpha-36 CSP / capability 收紧后打包路径首次验证）。

---

## alpha-41（2026-09-19 — v0.4.1 第一步：peer IPC bridge）

v0.4.0 release 遗留的 "4 块 UI 走 mock, 留 v0.4.1 接 IPC bridge" 本体收尾（**纯前端 + 0 改 Rust**）。协议层对照 WSL `~/hermes-agent-cn/plugins/platforms/a2a/tools.py` 客户端路径 1:1 实施（`agent/peer.py` peer_call → a2a_call → `_send_task`），0 重新发明。

- **`src/lib/peer-bridge.ts` — A2A v1.0 JSON-RPC client** — discovery（`/.well-known/agent-card.json` → 404 → legacy `agent.json`，跟 `_fetch_card` 1:1）；rpc url 解析（`supportedInterfaces[JSONRPC].url` → `card.url` → base，跟 `_rpc_url` 1:1）；发送 `SendMessage` JSON-RPC（v1.0 Message，`contextId` 在 Message 内；服务端 adapter.py 双 method 兼容 `message/send`）；回复三级提取（artifacts → status.message → bare message，跟 `_reply_text_from_result` 1:1）；错误 8 分类独立 kind（invalid-url / invalid-request / network / auth / rate-limited / http / rpc / invalid-response，跟 AGENTS.md 教训 ② "validator 不 fold failure case" 1:1）。
- **transport 复用现有 Rust 代理** — `hermes_proxy_get` / `hermes_proxy_post`（跟 `lib/api.ts` 同 pattern），0 新 Tauri command、0 改 Rust；bridge 依赖注入（store 只认 `PeerBridgeLike` 接口，测试走 fake transport / fake bridge）。
- **peer-dm-store** — 新增 `sendViaBridge`（真实 A2A 发送 + `contextId` 续聊，切 peer 重置 context 0 串味）+ `abortPeerStream`（错误中止不清 user 消息，可重试）。
- **bot-chat-store** — 新增 `trySendViaBridge`（@ mention 路由 + per-bot `contextIds` 续聊；路由目标无 url 返回 false 走 mock fallback）；`BotPeer` 加可选 `url` / `token`。
- **PeerDMView / BotChatView** — peer 配置为 http(s) URL 时走真实 bridge，否则保留 v0.4.0 mock reply（0 改现有 happy path，跟 mavis "UX 倒退审计" 1:1）。

**Stats**: 578/578 frontend tests passing（v0.4.0 558 → +20：bridge 协议 12 + store 集成 9 + 视图 bridge 分支 1）；`tsc --noEmit` 0 error；`npm run build` 通过；`cargo test` 不涉及（0 Rust 改动）。仍走 mock 的部分：training tier catalog 与 protected files approval 的后端联动（等 agent-cn 端 IPC 暴露方式确定）、peer 管理 UI（discoverAgent 已在 bridge 导出待接）。

---

## v0.4.0 (2026-09-04)

**v0.2.2 上的 minor — 4 块新 UI 跟 hermes-agent-cn Sprint 16 档 D 1:1 配对**
(跟 plan §1.6-1.8 1:1 配对, 跟 mavis 9-03 12:40 拍 "CN 没跟 upstream desktop,
只做轻量 hermes-tray" 1:1 配对). 0 改现有 happy path (跟 mavis "UX 倒退审计"
1:1 配对), additive 13 file new + 1 file mod, **0 Rust 改**.

- **Bot Chat 消息列表 UI (alpha-37 `227227d`)** — 单聊 + 群组简版 ≤ 6 bot, 跟
  `agent/peer.py` 协议 1:1 配对; @ mention 路由 (researcher/coder/tester);
  mock reply 0.5s 模拟 (0 实际 Tauri invoke, 留 v0.4.1 接 IPC bridge);
  0 头像/0 Discord 风格 (跟 mavis 9-03 12:40 拍 1:1).
- **peer DM UI (alpha-38 `3ec18d6`)** — 单聊模式 跟 BotChat 60% 复用; Tailscale
  100.64.0.0/10 私网段 gateway URL 显示; 切 peer 重置 streaming + messages
  (跟 mavis "Verified badge input 变更时重置" 1:1 配对).
- **data training tier warning UI (alpha-39 `a37d449`)** — 3 tier 分类
  (国内 0 / 国外付费 1 / 国外训练免费 2, 跟 `hermes_cli/data_training_catalog.py`
  1:1 配对); modal 弹窗 (tier 0/1 0 弹, 跟 mavis "UX 倒退审计" 1:1 配对 0 改
  happy path).
- **protected files approval modal (alpha-40 `eb8054c`)** — AGENTS.md / skills /
  memories 3 类 pattern 跟 `agent/safety/protected_files.py` 1:1 配对; 非受保护
  文件 0 弹窗 (跟 mavis 4 件套 1:1 配对 0 改现有 write_file flow).

**Stats**: 558/558 frontend tests pass (v0.2.2 464 → v0.4.0 +94: 10 BotChat +
10 peerDM + 7 training tier + 10 protected files + 57 collateral alpha-33a/33b
/34/35a/36); `cargo test` 0 改 Rust; `tsc --noEmit` 0 error; vitest 4 件套 grep
0 现有引用 (3 file 全部 self-contained). 0 借鉴 AGPL-3.0 (18 sprint 连续
跟 hermes-agent-cn 1:1 配对).

**Version bump** — `package.json` 0.2.0-beta → 0.4.0, `src-tauri/Cargo.toml`
0.2.2 → 0.4.0, `src-tauri/tauri.conf.json` 0.2.2 → 0.4.0 (3 处 1:1 配对 v0.2.2
release 1:1).

**Tauri IPC bridge 状态** — 4 块 UI 走 mock (setTimeout 模拟 reply / mock
catalog / mock approve), 0 实际调 CN 后端. 留 v0.4.1 接 Tauri IPC bridge 跟
hermes-agent-cn v0.21.0+cn.3 (Sprint 16 档 A/B/C 收尾) 集成.

---

## alpha-35a（已合并 — master `334e264`）

post-manual-verification polish 第 1 轮（**纯前端，0 Rust 变更**）。源：alpha-34 PR #3 MERGED 后用户装 MSI 试用时反馈的 2 个问题。完整 plan 见 [`verification/alpha-35-plan.md`](./verification/alpha-35-plan.md) §B / §F'。

- **B：assistant 复制按钮 CSS 补全 + 文案简化** — `src/styles.css` 加 `.bubble-copy-btn` 完整规则 (28×28 圆角矩形，absolute 定位 top 6px right 8px；hover 渐现 (opacity 0→1)，hover bg 走 `--bg-tertiary`，focus-visible 走 `--ring`，copied 状态色翻 `--success` + 锁 `pointer-events`) + `.message.assistant { position: relative }` 作为锚点。`src/views/chat-view.tsx` button `title` / `aria-label` 从 "复制 Markdown 源码" 简化成 "复制"，emoji `📋 / ✓` 换成 inline Material SVG (content_copy / check, 14×14, `fill="currentColor"`)。
- **F'：Ctrl+/ 中文 IME 文档 gap** — `src/views/shortcuts-modal-store.ts` 把 `ShortcutRow` 改为 discriminated union (`{ type?: "shortcut"; keys; description } | { type: "note"; text }`)；SHORTCUT_GROUPS 的"全局"组 `Ctrl+/` 行下方追加一条 note row。`src/views/shortcuts-modal-view.tsx` 加 `isShortcutRow` 类型谓词 + row 渲染 dispatch。`src/styles.css` 加 `.shortcuts-note` muted 文字 + dashed 上边框 + ⓘ icon。`src/views/shortcuts-modal.test.tsx` 改写 2 断言 + 新增 2 测试。**不开 `?` 绑定**（`?` 物理键就是 `Shift+/`，会冲突英文输入问号 + 跟 IME 拦截路径相同）。

**Stats**: 475/475 frontend tests passing（alpha-34 473 → alpha-35a +2，含新增 IME note 断言测试 + DOM 渲染测试）；`cargo clippy --all-targets -- -D warnings` 0;`cargo fmt --check` clean;production build 通过（JS 1.24 MB / CSS 59.82 kB, +1.33 kB CSS）。`shortcuts-modal.test.tsx` 子套增加到 16 个,全过。

---

## alpha-34（已合并 — [PR #3](https://github.com/xyshanren/hermes-tray/pull/3) squash）

纯前端 polish 一锅端（Plan 1 = A 美学 + C 容器 + F 焦点陷阱 + G 全局细节）。完整 diff 见分支 `feat/alpha-34`。

- **F: 焦点陷阱接入 8 个 modal** — `src/lib/focus-trap.ts` 增加可选 `initialFocusRef` 参数；8 个 modal-view 接入 `useFocusTrap`：settings / shortcuts / backup / persona / search / share-import（含 paste 子 view）/ stats / confirm。confirm-modal 透传 `confirmBtnRef` 让 Enter-to-dismiss 保持原行为，search-modal 透传 `inputRef` 让搜索框仍自动获焦；同时移除 confirm-modal 里手写的 `confirmBtnRef.current?.focus()` effect 和 search-modal 的 `queueMicrotask(() => inputRef.current?.focus())`（useFocusTrap 的 `requestAnimationFrame` 已替代）。
- **F: backup-modal 补 ARIA** — alpha-9 写的根 `<div class="modal modal-backup">` 缺 `role="dialog" aria-modal="true"`，顺手补齐。
- **G3: kbd 灰底圆角** — `.shortcut-key` 背景由 `var(--bg-tertiary)` 升档到 `var(--bg-secondary)`（slate-50 / gray-900），圆角由 4px 加到 6px，让快捷键 chip 从 row hover 中更突出。

**A1 / A2 / C1 / C2 / G1 / G2 已在 alpha-33a / 33b 完成**（Inter + Sarasa Gothic SC 字体、btn:active、settings 640px / shortcuts 480px / stats 640px / backup 560px / share-import 520px、sonner toast 4px 语义色竖条 + top-right、--accent #FF7A45 token、settings "默认模型" label 清理），本轮只在「剩余真实工作」上推进。

**Stats**: 473/473 frontend tests passing（alpha-33b 不变，无新增测试 — 焦点陷阱是行为层面增强，端到端 manual Tauri 验收），production build 通过（JS 1.24 MB / CSS 58.5 kB）。

---

## alpha-33b（已合并 — [PR #2](https://github.com/xyshanren/hermes-tray/pull/2) squash）

四件 P1 修复全到位，端到端测试覆盖，对应 ROADMAP §v0.3.0 P1-2 / P1-3 / P1-7 / P1-12。完整 diff 见分支 `feat/alpha-33b`。

- **P1-2：assistant 外部链接走系统默认浏览器**（PR #2） — assistant Markdown 渲染里点 `<a href>` 之前会把整 WebView 替换成外网页面（无返回按钮、卡死），现在改走 `@tauri-apps/plugin-shell.open()`，协议白名单限制为 `http:` / `https:` / `mailto:`，其他协议静默拒绝；capability `shell:allow-open` 已添加；plugin-shell@2.3.3 + 4 个 mock 测试 (`chat-view.test.tsx` 44/44 pass)。
- **P1-3：图片附件 DB 持久化 + 切 session 回放**（PR #2） — 新增 `message_attachments` BLOB 子表（migration 0006，`schema_version: 6`），FK 级联删除保证 session 清理时附件一并清掉；DAO 新增 `attach` / `list_attachments` (MIME 限定 `image/*`，最大 10 MiB)，Tauri commands 新增 `hermes_message_attach` / `hermes_message_attachments`；前端 `main.ts` 切换 session 时拉 attachments 重建 data URL，发送 user 消息时先等 `message_append` 返回 id 再写附件；5 个新 Rust 测试 (`message_attachments_round_trip_and_cascade_with_message` 等) 通过。
- **P1-7：SSE 错误分三类路径**（PR #2） — `chat-stream.ts` catch 块区分 handshake 失败（已发请求但无 SSE payload → 把 connectionStatus 改 disconnected + fatal banner error）、mid-stream 中断（已收到 SSE chunk 后报错 → 只在 assistant bubble 末尾 append 错误，不动 connection dot）、本地准备失败（system prompt / message 准备阶段报错 → 不污染连接状态）。3 个新测试覆盖全三类。
- **P1-12：后台回复系统通知 + 点击回前台**（PR #2） — 加 `tauri-plugin-notification@2.3.3`（Cargo + npm），capability `notification:default`；`reply-notification.ts` 封装通知逻辑：窗口在前台直接跳过，通知 body 用用户提问前 30 字符（不泄漏 assistant 长文本），点击通知通过 `getCurrentWindow().show() + setFocus()` 把隐藏窗口拉回前台；4 个新测试覆盖（提示词压缩/截断、前台跳过、后台发送、点击聚焦）。

**Stats**: 473/473 frontend tests passing（alpha-33a 465 → alpha-33b +8，新增 3 个 SSE 错误分类 + 4 个通知 + 1 个已合并）、164/164 Rust lib + integration tests passing（133 + 12 + 19，含 5 个新 attachment round-trip + cascade 测试）；production build 通过（JS 1.24 MB / CSS 58.49 kB），`cargo check` 通过。

---
## alpha-33a（已合并 — [PR #1](https://github.com/xyshanren/hermes-tray/pull/1) squash）

- **前端体验修复**：persona 欢迎卡选择、粘贴图片附件、附件布局、30 秒健康检查防止选中文本丢失、用户气泡右对齐、assistant Markdown 源码复制。
- **Markdown 样式完善**：段落、标题层级、链接、列表、task list、表格、分隔线和 inline code 样式补全。
- **输出文件路径问题记录**：确认临时文件和最终文档落入 WSL home 顶层的根因跨越 tray 与 hermes-agent-cn；新增联合 workspace/output policy，待 agent-cn K-6 先定义工具执行 cwd、路径安全和 artifact SSE schema 后，由 tray alpha-34+ 接入。
---

## v0.2.2 (2026-07-27)

**v0.2.1 上的 patch** — rebrand 真正走到 binary (产品名/zh-CN installer/tray tooltip 都跟),外加 master CI 红了一段的 alpha-23/31 drift 全清。装 v0.2.1 的用户**不用强升**(业务代码 0 改动);想要中文产品名 / zh-CN MSI / 装/卸一致中文界面的装这版。

- **rebrand + zh-CN MSI 落地** (`e040736`) — 4 个文件:
  - `src-tauri/tauri.conf.json`: productName `hermes-tray-tauri` → `Hermes 助手`;version `0.2.0` → `0.2.1`(v0.2.1 release 时漏补的修);identifier → `com.admin.hermes-tray`;window title `Hermes 助手`;`bundle.windows.wix.language: ["zh-CN"]`
  - `src-tauri/Cargo.toml`: name `hermes-tray-tauri` → `hermes-tray`;version `0.2.0` → `0.2.1`;description 重写
  - `src-tauri/src/lib.rs:1544`: tray tooltip `"Hermes Tray - Hermes 助手"` → `"Hermes 助手"`(去掉 hardcoded 重复)
  - `src/config.ts`: `productName: 'Hermes Chat'` → `'Hermes 助手'`
  - 中途 `bundle.wix` 错位置被 Tauri 2 schema 拒,改 `bundle.windows.wix`
- **docs sync** (`374056a`) — HANDOFF.md / ROADMAP.md / AGENTS.md headers 同步 "v0.2.0 STABLE + v0.2.1 patch shipped + next v0.3.0 cycle"
- **CHANGELOG.md + release.yml 修相对路径坑** (`198490b`) — release.yml 改绝对 URL 模板(`softprops/action-gh-release` 在 release page 上 relative link 会 404);CHANGELOG 加 v0.2.0 STABLE + v0.2.1 entries;v0.1.4/v0.1.5 "Full notes" 链接改绝对 URL;`gh release edit --notes-file` 重传 4 个 release body;CHANGELOG.md 顺序 v0.2.x 移到 top
- **ROADMAP.md anchor** (`be63d3d`) — Phase 1 加 "aimc SSE 注入 + tray 端 consumed" (~0.8d cross-project);记录 v0.2.1.1 post-release rebrand 不打 hotfix tag(走 D 方案)
- **gitignore** (`626d4dd`) — `.qoder/` (Qoder IDE repowiki cache) 加进既有 `.mavis/ .atomcode/ .agent-teams/` 同段
- **master CI 修复 (alpha-23/31 drift sweep)** (`e283d61`) — 4 文件清 23 errors:
  - `src-tauri/src/db/project.rs:506` `clippy::manual_strip` 1 line(用 `strip_prefix` 替 `starts_with + &s[4..]`)
  - `src-tauri/src/db/session.rs:275` `unused_imports`(删 `use super::*;`,inline tests 早就不用 super 任何东西)
  - 20 E0061 sites: 18 in `tests/db_session_message_test.rs` + 2 in `tests/db_persona_config_feedback_test.rs`(alpha-23 加了 `model: Option<&str>` 第 5 参数,只改了 src/db/session.rs::tests inline,integration test 漏 sweep)
  - 1 E0063 site: `tests/db_session_message_test.rs:719` 的 TokenStats 字面量缺 `unknown_model_buckets` 字段
- **version bump** — 这次 release bump 0.2.1 → 0.2.2 (`tauri.conf.json` + `Cargo.toml`)。`package.json` 0.2.0-beta 保留(internal alpha-style 编号,e040736 rebrand 当时也没动)

**Stats**: 464/464 frontend + 133/133 Rust lib 测试 pass;`cargo clippy --all-targets -- -D warnings` **0 errors**;`cargo test --no-run` 4 个 test executable 编译通过(lost `pauseWhenPageIsHidden` 历史 build fix + tech debt)。Bundle 1.23 MB JS / 55.41 kB CSS(跟 v0.2.1 一致,业务代码 0 改动,纯 housekeeping)。

---

## v0.2.1 (2026-07-21)

**v0.2.0 STABLE 上的 patch** — 用户在 v0.2.0 发布后手动验证时发现的 5 个 post-release fix,加 1 个 cherry-pick 冲突解决附带的 build fix。

- **fix: 语音转写参数名不匹配** (`2c0f4a8`) — 前端原来发 camelCase 的 `audioBase64` / `mimeType`,但 Rust `TranscribeArgs` struct 是 snake_case 的 `audio_base64` / `mime_type` 而且没 `serde(rename_all)`,每次录音都反序列化失败。改前端发 snake_case,后端保持冻结。
- **fix: error toast 关不掉** (`2c0f4a8`) — error toast 用 `duration: Infinity`(设计上手动关闭),但 Sonner Toaster 没 `closeButton`,红色的 OctagonX 状态图标被误当成关闭按钮。给 Toaster 加 `closeButton`,每个 toast 都有真 × 按钮。
- **feat: footer 显示 SSE 实际路由的 model** (`b4cae62`) — footer 的 model pill 之前在重连后读的是本地 `defaultModel` fallback;现在绑到 SSE `routing_decision.model` chunk 实际选的 model,pill 跟当前 session 的服务方对齐。
- **feat: 分享链接加 paste 入口** (`aa9892c`) — 分享链接 import 弹窗加 paste 框,除 URL hash 自动检测外,可以直接贴复制的链接内容。
- **style: persona 库改单列竖排** (`cb4b60e`) — 替换原本在窄视口下会破版的 2 列网格。
- **fix: 删 `pauseWhenPageIsHidden`** (`2790386`) — sonner 2.0.7 的 `ToasterProps` 不声明这个 prop。这个 prop 之前在 `b911ee2`(v0.2-beta-pre-release)就因为同样的 TS2322 被删过,这次 cherry-pick `2c0f4a8` 用 `--theirs` 解决冲突时又被带回来了。`closeButton`(`2c0f4a8` 的实际修改)保留,只删掉 `pauseWhenPageIsHidden` 这行死的。

**Stats**: 464/464 frontend + 133/133 Rust lib 测试 pass。Bundle 1.23 MB JS / 55.41 kB CSS(chunk size warning,1.5 MB 预算内)。v0.2.0 STABLE 仍然 tag 在 `d7ee96f` 给 8/8 验证基线做可复现锚点;v0.2.1 给需要 patch 的人用。

---

## v0.2.0 (2026-07-21) — STABLE

**v0.2 STABLE — 8/8 手动 MSI 验证全过** (commit `d7ee96f`, tag `v0.2.0`)。完整 Preact 重写 v0.1.5 的 vanilla-DOM 前端,外加长尾清理。v0.2 历经 33 个 alpha(alpha-0 ~ alpha-32.4);最后一天下午压成 5 个 alpha-3x drop(32, 32.1, 32.2, 32.3, 32.4) — 用户装完 alpha-32 msi 立刻暴露 bug 触发的加速发布。

- **前端重写 (Tauri 2 + Preact 10 + Vite + Tailwind v3 + shadcn/ui via preact/compat)** — 11 个视图全从 innerHTML vanilla DOM 迁到 Preact JSX。main.ts: 2681 行(v0.1.5) → 1294 行(alpha-19) → ~1350 行(收尾后),净减 ~50%。
- **原生 `window.confirm()` / `alert()` 全清** — confirm modal(alpha-19) + share-import modal(alpha-15) 覆盖最后 2 个 callsite。
- **Tauri 2 插件**: `tauri-plugin-window-state`(alpha-22)、`tauri-plugin-shell`、`tauri-plugin-fs`、`tauri-plugin-global-shortcut`(alpha-32.4)、`tauri-plugin-dialog`(alpha-32,backup 原生 file picker)。
- **设置弹窗重设计 (alpha-11 ~ alpha-13, alpha-25)** — 4 个组:连接(自动 vs 远程 radio toggle) / 新建会话默认值 / 偏好(主题 + 货币 + 启动时自动连接 + 自动重命名) / 数据危险操作区。后端 `db_config_set` 本来就是 generic key-value,不需新 Tauri command。
- **备份弹窗 (alpha-9 + alpha-32)** — 分离卡片(非 tab nav)按 AGENTS.md §4 硬性要求。原生 `tauri-plugin-dialog` file picker;2 步恢复确认(verify badge + checkbox + 5s 倒计时)。14+ 条 CSS 规则补全;弹窗 560px / max-height 90vh。
- **5 个 alpha-3x 手动 MSI 验证触发的 hotfix** — 32.1 干掉 Linux + macOS matrix;32.2 修 WebView2 双眼睛、密码 mismatch 误触发、设置 close-on-open;32.3 打磨"默认项目路径是 metadata 不是 storage"UX(📂 chip + ℹ️ 强调 + 📂 数据存储位置 collapsible);32.4 把 2 个死开关接上 + DB migration 0005 修 `\?\` 前缀。
- **设计 token 重写 (alpha-24)** — `--primary #5B6CFF` → `#4338CA`(indigo-700);`--bg-primary` light/dark 对齐 SVG 01/02 palette;所有 `@media (prefers-color-scheme)` → `.dark` class。
- **消息气泡对齐修复 (alpha-25)** — `.message.user` `align-self: flex-end`(原本错写成 `flex-start`);user 气泡去掉 avatar。
- **CJK hljs 可见性 (alpha-30/31.1)** — `message-content pre a/strong/em` 之前被叠了 `color: var(--primary)`;强制 `color: inherit` + `pre { background: var(--code-bg) }`。
- **DB migration 0005: strip Windows verbatim prefix** (alpha-31 + alpha-32.4) — SQLite JSON1 `json_extract` + `substr` + `json_replace` 给 alpha-13..30 写的 `sessions.project_context` 旧行 retro-fix。WHERE clause 幂等。
- **4 个安全弹窗 click-outside 关闭 (alpha-32.5 → 收尾)** — settings / search / shortcuts / stats。confirm / persona / backup 故意不做(unsaved state)。

**Stats**: 451/451 frontend(v0.1.5 是 408)+ 133/133 Rust lib 测试 pass。Bundle 1.20 MB JS / 53.13 kB CSS。完整 v0.2-alpha-3x 时间线 + 5 条经验教训见 [HANDOFF.md](https://github.com/xyshanren/hermes-tray/blob/v0.2.0/HANDOFF.md)。

---

## v0.1.5 (2026-07-03)

**S12 metadata 增强 — 7 个新 stats tile + by_rule breakdown + per-turn CLI bar** — 配合 hermes-agent-cn NEEDS_BACKLOG §需求 1 (commits `a192442d8` + `b49ef1a31`) 收尾 S12 P3 (tray T-Q-S9 真值替换)。
- **真实 cost 落地**: SSE `usage.cost_estimate_usd` 顶层真值 + `routing_decision.cost_threshold_exceeded` 写到 `messages.cost_estimate_usd REAL` + `cost_threshold_exceeded INTEGER` 单独列 (schema v4 迁移); 同样字段镜像到 `messages.metadata` JSON blob 给 legacy json_extract 读者.
- **7 个新 stats tile**: 本月 Cost (S12 真值 / 预估成本自动切换 label) / Fallback 命中率 / 平均 Latency / Cost Threshold 触发 — 4 个 S12 新 tile + S14 已有 2 个 + 1 个原有 = 7 个 new total surface; 4 个新 aggregate 走 `compute_token_stats` 一次扫表, 不开新 Tauri command.
- **By Rule breakdown**: `routing_decision.rule_id` group by, 命中数 / 成本 (USD), hit_count DESC; pre-S12 messages bucket 到 `no_rule`.
- **Per-turn CLI bar**: assistant 消息下方一行 muted 文字 `💰 $0.0234 · ⏱ 3.4s · 🛡 vision_fallback_config`; threshold breach 加 `message-bar-warn` CSS class (amber). 缺数据时不显示 (pre-S12 message 无 bar).
- **123 vitest + 150 cargo 测试 pass** (16 new: 4 backend S12 + 12 messageBar). cargo fmt + clippy -D warnings clean.

Full notes: [docs/RELEASE_v0.1.5.md](https://github.com/xyshanren/hermes-tray/blob/v0.1.5/docs/RELEASE_v0.1.5.md)

---

## v0.1.4 (2026-07-03)

**S14-agent 集成 — image_tokens + routing_decision + 多图 UI 提示** — 配合 hermes-agent-cn NEEDS_BACKLOG §需求 3 (commits `a716f33e6` + `125cc93c0` + `8882270e7`) 收尾。
- **真实 usage 落地**: SSE `usage` chunk 现在被消费，tray 把 `prompt_tokens + completion_tokens` 写回 `messages.tokens`（替换之前的 char/4 启发式），session `total_tokens` 跟着 delta 调整。
- **图片 cost 可视化**: stats modal 加 "图片 Token (S14)" tile + "最近 Vision" trace（`vision native: openai/gpt-5` / `vision fallback: anthropic/claude-opus-4-6 (primary primary_unavailable)` + `3.4s` latency badge）。
- **多图 UI 提示**: 用户拖图达到 `max - 2` (4-2=2) 时显示 info toast 提示用 vision_analyze 预生成描述，超过 max 仍 block 提交。
- **数据层**: `messages.metadata` JSON blob 复用（之前 unused），`record_usage` Tauri command + Rust `MessageDao::record_usage` 增量更新 image_tokens / routing_decision / elapsed_ms。
- **111 vitest + 14 cargo 测试 pass**（4 new multimodal scenarios 1/4/16/50 + 9 attachmentLimit + 8 routingTrace + 4 record_usage）。

Full notes: [docs/RELEASE_v0.1.4.md](https://github.com/xyshanren/hermes-tray/blob/v0.1.4/docs/RELEASE_v0.1.4.md)

---

## v0.1.3 (2026-07-03)

**S5+ quick capture global shortcut** — `Ctrl+Shift+H` 现在直接开新会话（不只是唤起），复用 `createSession()` 路径。
**S13 升级** — `hermes_proxy_transcribe` Rust command 提取 2 个 pure helper (`pick_audio_extension` / `parse_openai_transcribe_response`) + 10 个 unit test，锁住 OpenAI-shape 协议契约。
**Version bump** — `package.json` / `Cargo.toml` / `tauri.conf.json` 三处从 0.1.0 升到 0.1.3（之前 git tag 跟 binary filename 不一致）。

Full notes: [docs/RELEASE_v0.1.3.md](https://github.com/xyshanren/hermes-tray/blob/v0.1.3/docs/RELEASE_v0.1.3.md)

---

## v0.1.2 (2026-06-26)

**Tauri 2.x 完整 v2.0 基础 + S0-S10 + S12-light + S13 + S14 多模态** — SQLite + FTS5 + Persona 库 + Project context 扫描 + Token / 成本追踪 + 导出/分享 + 加密本地备份 + 模型选择器 + 语音输入 + 图片拖拽上传。
**408 tests baseline** — Rust 230 + Frontend 129 + src-tauri 49。URMP 5 乐器 CREPE avg 77.87；RAG/VLM 端到端通。

Full notes: [docs/RELEASE_v0.1.2.md](https://github.com/xyshanren/hermes-tray/blob/v0.1.2/docs/RELEASE_v0.1.2.md)

---

## v0.1.1 (2026-06-23)

**T-Q-NEW config location fix** — `write_config_json` 改用 `app_config_dir()` (Tauri 2 canonical path)，修 MSI 安装到 `C:\Program Files\` 时 silent write 失败。
**Legacy fallback** — exe dir + CWD 读，保证 v0.1.0 用户升级保留设置。

Full notes: [docs/RELEASE_v0.1.1.md](https://github.com/xyshanren/hermes-tray/blob/v0.1.1/docs/RELEASE_v0.1.1.md)

---

## v0.1.0 (2026-06-05)

**首个公开版本** — Tauri 2 桌面客户端 (Windows + WSL2 hermes-agent-cn gateway)。
- 全栈：Rust backend (Tauri commands) + Svelte frontend + SQLite DB + WSL gateway proxy
- 基础：session list / message / FTS5 搜索 / global shortcut (`Ctrl+Shift+H` 唤起窗口，**v0.1.3 升级为 quick capture**)

Full notes: [docs/RELEASE_v0.1.0.md](https://github.com/xyshanren/hermes-tray/blob/v0.1.0/docs/RELEASE_v0.1.0.md)
