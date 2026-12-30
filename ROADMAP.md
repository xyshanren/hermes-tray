# Hermes Tray — Roadmap (v0.5.0 shipped → v0.5.x 规划中)

> **长尾问题 (2026-10-23 记录)**
>
> | # | 问题 | 状态 |
> |---|---|---|
> | LT-1 | Windows 通知卡片点击无法唤起/聚焦窗口。已做: tauri-plugin-notification JS+Rust 两侧从 2.3.3 升到 2.4.0 (桌面端点击上报 #3671 在 2.4.0 才引入); 前端 onAction 去掉 extra.kind 过滤 (Windows 不回传 extra)。用户重测仍不响应。**用户裁定: 小瑕疵, 挂长尾**。后续诊断方向: ① 确认点击时 toast 仍在屏 (Action Center 点击不上报是 2.4.0 文档明示限制); ② WebView2 环境下 onAction 事件是否真正到达前端 (Rust 侧 `NotificationExt::on_action` 打日志验证); ③ 必要时改走 Rust 侧 handler + `window.emit` 事件桥。 | 挂起 |

> **v0.4.0** shipped on master (tag `v0.4.0`, commit `7f9ce3f`):
> Sprint 16 档 D 4 块 UI (Bot Chat / peer DM / training tier warning /
> protected files approval) 全部落地, **mock 实现, 0 改 Rust**。
> alpha-34 (focus-trap × 8 modal, PR #3) / alpha-35a (复制按钮 CSS +
> IME 文档) / alpha-36 (安全加固 P5/P9-P15, 依
> `docs/hermes-tray-architecture-review.md`) 已全部合入 master。
> **alpha-41** (2026-09-19) 落地 v0.4.1 第一步: peer IPC bridge
> (`src/lib/peer-bridge.ts`, A2A v1.0 JSON-RPC client, 对照 WSL
> `~/hermes-agent-cn/plugins/platforms/a2a/tools.py` 客户端路径 1:1,
> transport 复用 `hermes_proxy_get/post`, 0 Rust 改)。
> **Next**: v0.4.2 patch（plan-only，待开工 — catalog 漂移同步 + peer A2A
> 退役注记 + state.ts WSL IP，见 § v0.4.2 规划）。
> 下方 v0.3.0 章节 (P3 modal-by-modal / audit) 为历史计划记录 —
> alpha-33a/33b (P1 修复) 已完成, 其余 P2-P4 未实施, 归入后续版本评估。

---

## v0.4.x 状态 (2026-09-19 更新)

### 已落地

| 项 | commit | 说明 |
|---|---|---|
| v0.4.0 4 块 UI | `227227d` / `3ec18d6` / `a37d449` / `eb8054c` | Bot Chat (≤6 bot + @mention) / peer DM / training tier 3 档 / protected files 3 pattern — 全 mock, tag 打在 feat/alpha-36-security 后已 ff-merge 回 master |
| alpha-36 安全加固 | `4abbd56` | P5 (withGlobalTauri=false + 显式 CSP) / P9-P15 (shareLink 重写 / sanitize / humanizeError / capability 收紧 / lib.rs defense-in-depth) — 唯一动 Rust 的 v0.4 提交 |
| alpha-41 peer IPC bridge | `9d2b6cf` | `src/lib/peer-bridge.ts` A2A v1.0 client: discovery (card.json → legacy agent.json) / rpc url 三级解析 / `SendMessage` JSON-RPC / reply 三级提取 / 错误 8 分类独立 kind; peer-dm `sendViaBridge` + `contextId` 续聊; bot-chat `trySendViaBridge` (per-bot contextIds + 无 url fallback mock); 578/578 tests (+20) |

### v0.4.1 剩余 — 2026-09-19 第二轮收口更新

> 第一轮 (alpha-41) 落了 IPC bridge。第二轮 (alpha-42) 收口结果如下。

**已完成 (alpha-42)**:

1. **peer 管理 UI** ✅ — `src/views/peers/` 三件套 (peer-catalog 数据层 +
   peers-modal store/view/mount): 侧栏 ⚙ 按钮打开 Peer 管理 modal
   (列表/新增/编辑/删除 + discoverAgent 验证连接); 持久化走 db_config
   `peer_endpoints` KV (JSON, 0 改 Rust); Bot Chat 进房时 catalog 全体
   hydrate (≤6 cap 沿用 store), Peer DM 空态改为 catalog 选择器。
2. **bot-chat / peer-dm 接入 app 可达** ✅ — v0.4.0 两 surface 的 mount
   0 caller (运行中应用不可达), 补 `src/views/view-switch.ts` 切换层 +
   侧栏 segmented 控件 (会话 / Bot 群聊 / Peer DM); 切换前
   `render(null, root)` 正规 unmount (Preact container WeakMap 防 stale
   tree diff); `mountChatView` 的 actions 在 main.ts 捕获注册,
   切回 chat 重挂同 actions (0 改 chat happy path)。

**有结论的阻塞 (维持不做, 原因如下)**:

3. **training tier catalog 后端联动** — 2026-09-19 查证: CN gateway
   `/v1/models` 只广播 `hermes-agent` 虚拟模型名 + aliases
   (grep data_training 0 命中), 无 tier 字段。tray 维持静态 catalog
   (已 1:1 对齐 WSL `hermes_cli/data_training_catalog._DEFAULT_TIER_CATALOG`,
   同步源 v0.21.0+cn.2); 防漂移: `dataTrainingTier.test.ts` catalog
   pinning 测试 + `DEFAULT_TIER_CATALOG` 导出注释钉死同步源。
   等 agent-cn 端确定暴露方式 (model catalog IPC / 静态同步) 再接真源。
4. **protected files approval 后端联动** — 2026-09-19 查证: tray SSE
   解析 (chat-stream.ts) 的 `toolCalls` 固定 null, 拿不到工具调用事件;
   且真审批闭环 (拦截 write_file → 等用户回执 → 放行/拒绝) 必须 agent-cn
   端 emit 审批请求事件 + 挂起等待, 单 tray 侧最多做"检测+中止"。
   维持 blocked, 等 agent-cn 定审批事件协议 (SSE event? IPC?)。
   alpha-40 的弹窗 UI + protectedFiles matcher 已就绪, 协议定了即可接。

**MSI 验证**: 本地 `npm run tauri build` 产出 MSI (验证 alpha-36
CSP / withGlobalTauri=false / capability 收紧后的打包路径)。首轮
10-22 验证发现的问题 (CJK 搜索 / P13 / P14 / 清空会话) 修复合入后
11-28 重打, 11-29 用户复测: 搜索+定位高亮 / P13 往返 / 清空+欢迎卡 /
P15 emoji / P14 文案 全过; **P10 碎图复发** — 真根因是 v0.3.0 P1-10
与首个 P10 修复都落在死模块 `src/formatMessage.ts` (活链路
chat-view-store → chat-formatters 自 alpha-16/17 拆分起裸
`marked.parse` 零 sanitize, 见 AGENTS.md 教训⑤), 活管线修复
`0f6becc` + 备份恢复自动刷新 `4a61174` 后再次重打 MSI, 11-29 终验
全过 (8/8 + 追加第 9 项) → **tag `v0.4.1`**。清单正文见
[`verification/v0.4.1-msi-checklist.md`](./verification/v0.4.1-msi-checklist.md)
(8 项 = alpha-36 安全加固 P5/P9-P15 + 追加第 9 项清空会话)。

**外部依赖 (阻塞中, 2026-09-19 确认无变化)**

| 依赖 | 状态 | tray 侧动作 |
|---|---|---|
| hermes-agent-cn **K-5** SSE event schema (`/learn` / `/journey`, 5 event) | 仍未落地 — alpha-34+ 规划时约定"跟 hermes-cn 端 K-5 PR 一起 review", 单方面实施会撞名/错配 | 等 schema 定稿后接 `chat-stream.ts` 现有 `routing_decision` 同 pattern listener |
| hermes-agent-cn **K-6** workspace/output policy (artifact SSE schema + WSL→Windows 路径映射) | 仍未落地 — alpha-33a 输出文件路径问题的前置 | 等 artifact event 定稿后做消息下文件列表 + 打开目录入口 |
| assistant 👍/👎 反馈按钮 | 2026-08-03 grep 确认 agent-cn 无 feedback pipeline, **不做** | 无 |

---

## v0.4.2 规划（2026-11-29 跨项目盘点；三件已实施，待 tag）

> 触发：v0.4.1 发布当天对 hermes-agent-cn（两侧同步在 `af4ea2cc94`，
> v0.23.1+cn.1）做协议面盘点，发现 2 个新问题 + 1 个可关闭挂账。
> 第一轮 plan-only 收口后用户令开工三件代码改动，**当日已全部落地**
> （见下方候选项表状态列），全量测试过；**tag / MSI 重打待用户令**。

### 盘点结论

| # | 发现 | 依据 | 对 tray 的影响 |
|---|---|---|---|
| 1 | **A2A peer 面已退役** 🔴 | `plugins/platforms/a2a/` 整目录在 10-21 v0.22 减法 `9ad817e7a6` 中删除（adapter/protocol/security/tools 全裁）；`agent/peer.py` 5 个 peer_* 工具 fail-fast "A2A plugin 不在 CN 分支" | **alpha-41 peer-bridge（A2A v1.0 JSON-RPC）目标服务面没了**。peer DM / Bot Chat 真联通路径 discovery 必失败，仅剩 mock fallback（不炸，但隐性失效）。幸存 `gateway/session_a2a.py` 只是 session 存储侧转发记账，非服务面 |
| 2 | **training tier catalog 漂移** 🟡 | v0.22 bump `a43a3da90e` 给 `_DEFAULT_TIER_CATALOG` 补 17 个 tier-0 provider 前缀（moonshot/zhipu/zai-org/alibaba/dashscope/volcengine/doubao/tencent/hunyuan/bytedance/seed/baidu/ernie/xiaomi/stepfun/siliconflow/inclusionai），10-20 核对注记明确 "Kimi 的 provider id 是 moonshot 不是 kimi" | tray `dataTrainingTier.ts` pin v0.21.0+cn.2（9 键）→ `getProviderTier("moonshot")` 误判 tier 1 → **Kimi 走 gateway 时错误弹训练警告**。用户可见 drift |
| 3 | **gateway WSL crash loop 已修** ✅ | agent-cn 11-29 `60b2e2c890`（v0.23.1 bump 残留 relay 硬 import，restart counter 32+ 端口从未监听）+ `36f99baa39`（CAND-085 门检双 asyncio.run 跨循环关 httpx） | tray 记忆里挂的 "crash loop 由用户自查" 项**关闭**，tray 无辜结论不变 |
| 4 | K-5 / K-6 维持 blocked | 11-29 grep 复核 gateway 面 learn/journey/artifact SSE 事件 0 命中 | 无变化 |
| 5 | `approval_transport.py` 不是解锁项 | 上游 9-02 就有的 plugin transport 契约（ApprovalRequest/Decision：request_id/digest/choice），platform 面非 gateway SSE 面 | protected files approval 维持 blocked；其 request_id/digest/choice 语义可作将来协议设计 reference |

### v0.4.2 候选项（纯前端，0 改 Rust，~0.5-1d）— 三件已实施 ✅

| # | 项 | 内容 | 状态 |
|---|---|---|---|
| 1 | training tier catalog 同步 | 补 17 个 tier-0 keys（moonshot/zhipu/dashscope/volcengine/doubao/…）+ 更新 `dataTrainingTier.test.ts` pin 注明同步源 `v0.23.1+cn.1`；两侧 catalog 26 键程序化比对全等 | ✅ 已实施 |
| 2 | peer DM / Bot Chat 降级注记 | `peer-bridge.ts` 新增 `peerBridgeErrorText()` — server 侧 kind（network/auth/rate-limited/http/rpc/invalid-response）错误文案附加 A2A 退役注记，tray 侧输入类（invalid-url/invalid-request）不附加；peer-dm / bot-chat / peers-modal 三处消费点切换；peer-bridge 测试 +4 用例 | ✅ 已实施 |
| 3 | state.ts 处置 | `FALLBACK_GATEWAY_URL` 硬编码 WSL IP `172.31.98.230` → `127.0.0.1:8642`（Mimosa 标记项；`DEFAULT_API_KEY` 为 dev 默认值与 Rust 侧默认 1:1 配对，**处置另行裁定，本项不动**） | ✅ 已实施 |

### 决策点（用户裁定 / 跨项目对齐）

- **Peer 协议方向 — 方案 A 已由 agent-cn 侧落地** ✅（2026-11-29，K-72
  `1a8059f444`）：`plugins/platforms/a2a/` 已从 `9ad817e7a6^` 逐字节恢复
  （8 插件 + 5 测试），`cn-divergences.md` 加**豁免注记**，`tests/plugins/
  test_a2a_cn_guardrail.py` 防下次 bump 再裁。adapter 服务面
  `/.well-known/agent-card.json`（legacy `agent.json` 亦应答）+ SendMessage
  JSON-RPC，跟 tray `fetchCard` 三级路径 1:1 兼容（**0 改**）；默认端口
  **9900**，无 bearer token 时 localhost-only bind。tray 侧剩：注记文案
  更新（v0.4.2 写的"已退役"过时）+ 真联通 smoke test。
- **检查节奏 — 已拍板** ✅（用户 2026-11-29 确认）：**三周一次跨项目协议面
  检查**，跟 agent-cn "三周一次上游检查"（`28f11e8014`）对齐，user 发起。
  首次基准 = 11-29 对齐记录 `hermes-agent-cn/docs/tray-protocol-alignment.md`；
  **12-30 已补做**（agent-cn v1.1.0+cn.1，见 § v0.5 规划「12-30 对齐」）；
  **下次 ≈ 2027-01-20**。
- **v0.5 主菜候选（11-30 更新）** — K-5/K-6 仍 blocked（/learn /journey UI、
  artifact 文件列表 + 打开目录维持等待）；**protected files approval 已解锁为
  v0.5 候选**（见 § v0.4.3 / v0.5 候选）。

---

## v0.4.3 / v0.5 候选（2026-11-30 对齐后新事实）

> 来源：agent-cn 11-29 对齐记录 `docs/tray-protocol-alignment.md` +
> 对齐批次 `4aff6af8f2`（S12 usage 透传 / relay 残留清理 / K-72 恢复）。
> 两条 tray 侧收口项 + 两条可选增强 + 一条 v0.5 主菜。

| # | 项 | 依据 | 状态 |
|---|---|---|---|
| A | peer 退役注记更新 | v0.4.2 注记写 "A2A 已退役" 已被 K-72 推翻 → 改版本门文案（"面已恢复，仍失败核对对端 ≥ `1a8059f444`"）+ 测试断言同步 | ✅ 已实施（11-30） |
| B | 真联通 smoke test | **服务器侧 ✅（12-03 复验）**：A2A env 已启用（`~/.hermes/.env` 四行，9900 监听、card 200、bearer/JSONRPC v1.0/streaming）；hermes-web i18n 构建崩溃已修（NRestarts=0）；早前"重启循环"实为 **WSL VM ~60s 空闲关机**（非 env/gateway 问题）。**app 侧 = user 手动**：peer URL `http://<wsl-ip>:9900`（必须 WSL IP 形式，card 回显 Host 头）+ `.env` 的 `A2A_BEARER_TOKEN` → peers 验证连接 → peer DM 真发送；routing_decision 真 turn → stats | ⚠️ 服务器侧 ✅ / app 侧 user 手动进行中 |
| C | tool.progress 工具进度条 | `chat-stream.ts` 解析 `event: hermes.tool.progress`（running→chip / completed→清）+ `chatStore.toolProgress` + StreamingBubble `⚙️ 正在运行 {tool}…` chip（`.tool-progress-chip` CSS） | ✅ 已实施（11-30） |
| D | **protected files approval 真闭环** | SSE `event: approval.request` + resolve `POST /v1/runs/{completion_id}/approval`（#51871）真存在；`ProtectedFilesApproval` 组件 + matcher 已就绪（**当前未挂载，v0.5 预埋**）；接前先核 payload 形状 + 回执 choice 语义（对齐 `approval_transport.py` ApprovalDecision） | v0.5 主菜（待开工） |
| E | `/v1/capabilities` 启动探测 | `gateway-capabilities.ts`（/health version + /v1/capabilities auth/features，best-effort 缓存）+ boot 接线 + settings 连接组展示 | ✅ 已实施（11-30） |
| F | **training tier warning 接线（新发现，教训⑤）** | `dataTrainingTier` + `TrainingTierWarning` 全仓**无挂载点**（仅测试 import）→ v0.4.2 catalog 同步只落在 helper 层、UI 不可达；bundle grep "训练" 0 命中。需要决定挂载点（模型选择器选中时 / 发送前检查）后接 UI | v0.4.4 候选（待设计决定） |
| G | **A2A 面 approval 缺口（12-19 首次 Peer DM 报错根因）** | 实证：`agent.log.1` 08:25:46 `Approval prompt handed to gateway notifier ... session=agent:main:a2a:dm:ctx-f6e42b…, surface=gateway` → A2A 面无人应答审批 → 278.86s 超时 `BLOCKED: Command timed out without user response` → 撞上 `A2A_REPLY_TIMEOUT` 默认 300s → task 标 `TASK_STATE_FAILED` `[agent did not reply in time]`（`a2a_conversations/ctx-f6e42b…jsonl` + `a2a_audit.jsonl` 佐证）。**方向**：a) A2A 面提供审批通道（tray 能回执）或 b) 非交互面快速拒绝/明确报错（别拖 300s）；tray 侧 v0.5 的 SSE approval 闭环只覆盖 `/v1` 主聊天，A2A 面需跨项目另设计。另：同轮 `auxiliary_client` 回退到本地 llamacpp MiniCPM5-1B-Q4_K_M（127.0.0.1:49863/8080）→ 本地模型加载 ≈ GPU +4G 的来源 | v0.5 设计输入（待裁定） |

**待用户令**：v0.4.2 + v0.4.3 小步（A/C/E 已实施）commit + tag + MSI；B 的 app 侧 smoke 手动；F 挂载点决定。

---

## v0.5 规划（2026-12-21 定位结论，用户拍板）

> 用户核对 hermes 语义后拍板：**tray 只做客户端**。平台群聊（QQ/Telegram/
> Slack/Discord 群 bot）归 gateway 平台插件；机对机通信（DM / 任务 / 房间）
> 归 A2A + hosted rooms；调度/无人值守归 agent-cn（cron deliver=a2a / push）。
> 能力面已核实（agent-cn `635dc0210d`）：A2A adapter 支持 `SendMessage` /
> `SendStreamingMessage` / `GetTask` / `ListTasks` / `CancelTask` /
> `SubscribeToTask` / push config（`adapter.py:47`）；`a2a_orchestrate`
> （capability fan-out `all`/`first`/`best`）；hosted rooms
> （`gateway/hosted_room_*` + api_server `/v1/room-members/*` with
> `hermesroom` bearer）；cron `deliver=a2a`（`A2A_HOME_CHANNEL`）。

| # | 项 | 结论 | 归属 |
|---|---|---|---|
| H | **Bot Chat 退休** | tray 的 "Bot 群聊" 与 hermes 平台群 bot 语义不符（只是向 catalog peer 发消息的 mock）→ **移除 surface + 删除代码/测试**；群组 bot 交回 gateway 平台插件（文档引导） | ✅ 本版执行（2026-12-21） |
| I | **Peer DM 任务化/流式** | 现状只用同步 `SendMessage`（300s 内无进度、不可取消）。改 `SendStreamingMessage`（SSE：task submitted → statusUpdate working → terminal，带 keepalive）+ `CancelTask`；UI 显示"对方处理中"+ 取消按钮。注意：服务端整轮仍受 `A2A_REPLY_TIMEOUT` 300s 限制（真长任务需 agent-cn 侧配合） | **v0.5 第一步（本版执行）** |
| J | 多 peer 编排 UI（orchestrate 风格） | 选 N 个 peer + capability，`all`/`first`/`best` 三模式，按 peer 分列汇总（对应 agent 侧 `a2a_orchestrate`） | v0.5.x 候选 |
| K | hosted rooms 接入（多 agent 房间） | 需先与 agent-cn 确认 CN 分支房间 API 的开放面/权限模型，之后 tray 做房间列表/加入/发言 | v0.5.x 预研（跨项目） |
| L | 无人值守观测面（cron deliver=a2a 记录） | 执行/调度留在 agent-cn；tray 可选做"任务/投递记录"面板（读 `ListTasks`/push） | v0.5.x 候选（低优先） |
| D | protected files approval 真闭环 | 仍为 v0.5 主菜（`/v1` SSE `approval.request` + `POST /v1/runs/{id}/approval`）；A2A 面审批缺口由 agent-cn 侧解决（用户已在着手） | ✅ 已实施（v0.5.1，待发版） |
| D-契约 | **12-30 对齐核实**：事件 `{run_id(=completion_id), command, description, request_id, execution_generation, choices, …}`；回执 authority 网关 body **恰好** `{request_id, execution_generation, choice}`、非 authority `{choice, request_id?}` | 5 | ✅ 已实施（v0.5.1）：`lib/approvals.ts` + `approval-modal-{store,view,mount}` + `chat-stream` 帧消费 + `hermesPost`；旧 `ProtectedFilesApproval` 组件删除，`findProtectedPath` 在真实弹窗中识别受保护类别 |
| M | **Peer Card URL 同源加固**（tray 侧，对齐 agent-cn `tools.py:_rpc_endpoint`） | 12-30 对齐：agent-cn 已加 card 同源绑定（`fa8558cfa3b` 等），tray `rpcUrlOf` 仍无条件跟随 card URL | ✅ 已实施（v0.5.1）：同源才跟随 + 保留 base authority + `tenantOf` 仅同源 interface |

### 12-30 跨项目对齐结果（agent-cn v1.1.0+cn.1；完整记录 = `hermes-agent-cn/docs/tray-protocol-alignment.md` § 2026-12-30）

| 事实 | 结论 / tray 动作 |
|---|---|
| A2A 插件存活并加固（upstream v1.1.0 安全合入，wire 不变） | v0.5 流式解析 0 改；**tray `rpcUrlOf` 无同源校验 → v0.5.x 小修**（对齐 agent-cn `tools.py:_rpc_endpoint`）；context 归属落盘（换 token 旧 contextId 可能被拒） |
| **D-06：A2A 审批缺口关闭**（`a2a` 并入 unattended 平台，`approvals.unattended_mode` 默认 deny 快速裁决） | **G 项关闭**，tray 零改；Peer DM 危险命令应秒回 BLOCKED（不再 300s 超时） |
| **`/v1` 流式审批契约全量落地**（`_register_stream_approval`，completion_id 双作 run_id；authority 严格 body） | **D 解锁**：tray 解析 `approval.request` → 弹窗（`ProtectedFilesApproval` 现未挂载）→ POST 回执，`request_id`/`execution_generation` 原样回传兼容两形态 |
| catalog 26 键零漂移；SSE 事件仍 6 类（`hermes.tool.progress` 加 `emoji`/`label`，tray 忽略多余字段兼容） | 无动作 / 可选优化 chip 文案 |
| `/v1/capabilities` 26 endpoints（`approval_events`/`run_approval_response`/`tool_progress_events` 均 true）；`/health` version `1.1.0`；`X-Hermes-Session-Id` 连续头可用 | tray 兼容；会话连续性头为 v0.5.x 观察项 |
| 新 `hermes peer`（`bot_peers`，api_server Bot Chat）与 tray A2A Peer DM 并存 | 命名撞车无冲突，无动作 |
| K-5 / K-6 仍 blocked；hosted rooms `/v1/room-members/*` 5 路由仍在 | K 预研依据不变 |

---

## Current state (2026-07-22 14:30) [历史记录]

- v0.2.0 STABLE shipped (tag `v0.2.0`, commit `d7ee96f`).
- v0.2.1 patch shipped (tag `v0.2.1`, commit `2790386`,
  Release run `29835017855` ✅). 5 post-release fixes on top of
  v0.2.0: voice transcription snake_case + closeable error toasts,
  routed model display in footer, persona library single-column,
  paste-import share link entry, build fix (drop
  pauseWhenPageIsHidden).
- **v0.2.1.1 post-release rebrand** (commit `e040736` on master,
  **no hotfix tag** — 走 D 方案,v0.3.0 第一个 release 才显形):
  - `productName`: `hermes-tray-tauri` → `Hermes 助手`
  - `version` bump: `0.2.0` → `0.2.1`(v0.2.1 release 时漏补的修)
  - `bundle.windows.wix.language: ["zh-CN"]` — MSI 内部 string table
    走中文("添加/删除程序" 面板里的 Publisher / Install location)
  - 托盘 tooltip: `Hermes Tray - Hermes 助手` → `Hermes 助手`(去尾巴)
  - 接下来的 msi 出来会是 `Hermes 助手_0.2.1_x64_zh-CN.msi`
- 464 frontend tests + 133 Rust lib tests passing. Bundle 1.23 MB JS /
  55.41 kB CSS.
- P3.2 备份/恢复 modal **SHIPPED** (alpha-32 + 32.2 hotfixes).
- **2026-07-21 UI design audit** completed against
  `D:\work\workspace\Qoder\hermes-tray设计\` (交互说明文档 + 交付物清单
  + 20 张 PNG/SVG 设计稿). See § UI Design Audit below.
- **Next**: v0.3.0 — Phase 1 (CSS catch-up + design token fix) →
  Phase 2 (Toast + Persona redesign) → Phase 3 (Search keyboard nav +
  Stats grid + 细节) → Phase 4 (3 long-tail + mavis-team audit).
- **Cross-project**: aimc(`D:\work\workspace\Qoder\aimc`) 是新的中介
  gateway,hermes-tray 这边 v0.2.1 的 `routing_decision` SSE chunk 设计
  是为它准备的,但 aimc 还没实现 SSE 注入。Phase 1 一并做。

## What this round covers (P3 modal-by-modal, ordered)

Each item ships as an independent `alpha-N` release, **verified
end-to-end by you via a checklist** before the next item starts.
No batch releases; no ship-then-verify-later.

### Long-tail issues carried into v0.3.0 (caught during v0.2-beta manual MSI verification, 2026-07-08)

These three are deferred because they survived a complete uninstall
+ reinstall of the v0.2-beta alpha-31.1 hotfix msi and a forced
hard-reload of the Tauri WebView — meaning we cannot reliably
determine if they are bugs in code, msi-bundling, or Windows
installer behaviour without a deeper cross-tool audit. They are
NOT in scope for v0.3 release-blocking fixes; they land in
v0.3.0 alongside the agent-team audit pass:

| # | Long-tail bug | Likely root cause hypothesis | Recommended diagnostic |
|---|---|---|---|
| 1 | One specific session has dark code bubbles where CJK text is invisible | Marked.js highlight.ts output for pre code blocks has a hard-coded `#…` colour that doesn't inherit `--code-text`. Possibly session-specific because the source markdown happened to have characters that triggered a different grammar scope. | Standalone HTML repro with raw `markdown-it` → see if the rendered HTML uses `<span class="hljs-…">` with colour overrides. |
| 2 | Header model selector still reads `hermes-agent` even after gateway is reachable | `fetchModelInfo()` cached the CONFIG.defaultModel fallback on initial boot when gateway was unreachable; never re-fetched after the WebSocket-style reconnect. | Add a `reload` button to the model pill + listen to `connectionStatus === 'connected'` and re-fetch. Trigger from main.ts. |
| 3 | User bubble still left-aligned after fresh install + Ctrl+Shift+R | The Tauri WebView cache invalidation appears to not cover the alpha-25/alpha-27 styles.css edits when the msi was rebuilt from a fresh tag. Maybe a `dist/` cache hit on the release side or the user installed over an earlier unreleased install that had no right-align rule. | Open the WebView DevTools (right-click → Inspect) and read `getComputedStyle(document.querySelector('.message.user')).alignSelf` — should be `flex-end`. If it is and the bubble is still left, the issue is `.messages` flex container direction. If it isn't, CSS didn't load. |

### Cross-cutting audit that requires multi-agent review

Going beyond single-CSS-rule fixes, the following cross-file
audits are good candidates for the **mavis-team** skill (per
the user's 2026-07-08 instruction "代码量大/问题复杂/需要交叉审
查等情况时可以用专门的 agent 去做"). They are intentionally
NOT done as a single-pass fix in alpha-N form, because they
need:

- One agent to enumerate the regression sources (WebView cache
  vs CSS rule vs JSX render vs Tailwind utility vs design token
  cascade vs theme class).
- One agent to triage.
- One agent to apply the fix and write the regression test.
- One agent to do the manual MSI verification step before
  claiming "fixed".

| # | Audit | Why one-shot fix won't work |
|---|---|---|
| A | **Tauri WebView CSS cache behaviour** — five different alpha-* commits since 2026-07-04 have shipped styles.css edits that required user-side Ctrl+Shift+R or full reinstall to take effect (alpha-24, alpha-25, alpha-27, alpha-30, alpha-31.1). Need to either (a) embed a dev-mode CSS cache-bust button in the settings page, or (b) document the "always uninstall + reinstall, never hot-patch" workflow into the release-runbook. | Requires WebView / dist pipeline investigation across tauri-build → bundle → msi → WebView rendering. Multi-system audit. |
| B | **Markdown highlight colour chain** — long-tail #1 (CJK invisible in dark code bubbles for one session). Needs: (a) one agent to capture an HTML repro, (b) one to audit marked.js + highlight.js config, (c) one to fix `.message-content pre span` colour overrides in styles.css. | Highlighting layer + design tokens + specific CJK characters behave differently. |
| C | **fetchModelInfo lifecycle + connection-event-driven refresh** — long-tail #2. Needs (a) audit of where `state.connectionStatus` is set in main.ts, (b) decide re-fetch trigger (per-state-change vs explicit button), (c) implement + test. | Lifecycle + 3 OS bundle paths. |

### 3.2 · Backup / Restore modal — SHIPPED (alpha-32 + 32.2)

**Design refs**: `03-create-backup-light.svg`, `04-restore-backup-light.svg`,
`09-create-backup-dark.svg`, `10-restore-backup-dark.svg`.

**Shipped in alpha-32**: single backup modal with 2 stacked cards (not
tab nav) per AGENTS.md §4. Rust `tauri-plugin-dialog = "2"` + native
file picker. 14+ missing CSS rules added. Tests: 430 → 433.

**Hotfixed in alpha-32.2** (3 bugs): hide WebView2 native password
reveal; mismatch validation requires both sides ≥8 chars; settings
modal stays open when backup opens (z-index 150 vs 100).

**Hard requirements all met**: ✅ 2-step restore (checkbox + 5s
countdown) · ✅ password eye + strength bar · ✅ danger outline (NOT
solid red) · ✅ modal 560px + max-height 90vh.

**Out of scope (deferred)**:
- Auto-backup schedule
- Argon2id memory cost tuning

### 3.1 · Token 用量与成本统计 (after 3.2 verified)

**Design ref**: `05-token-usage-modal.svg` + dark variant.
- Top 6 stat cards (Total Token / Estimated Cost / Messages / Sessions
  / Image Token / Recent Vision) in a 3×2 grid with consistent heights.
- Segmented control 时间切换: 今日 / 本周 / 本月 / 全部.
- 每日 token 用量 SVG bar chart (alpha-21 has a partial 实现 but
  with alpha-21 chart svg + design 05 mismatch in spacing).
- 按模型 table: Model / Input tok / Output tok / 费用 (CNY default).
  - alpha-23 added `unknown_model_buckets` + `is_pricing_known` filter;
    design 05 shows 4 columns + 可排序 header.
- Currency format:
  - `< 0.01` → `￥0.0001`
  - `< 1` → `￥0.123`
  - `< 100` → `￥1.23`
  - `>= 100` → `￥1,234`

### 3.3 · Search modal + Ctrl+K trigger (after 3.1)

**Design ref**: `12-search-modal.svg`.
- Cmd palette style: input at top, results below.
- Ctrl+K global hotkey to open; Escape closes.
- Search across: sessions (title + first message excerpt), personas
  (name + description), tokens (cost-above-threshold sessions).
- Empty / no-results state with helpful hints.

### 3.4 · Persona library + form

**Design ref**: `13-persona-library.svg`, `14-persona-form.svg`.
- Library: avatar grid + category filter chips + drag-reorder.
- Form: avatar picker (emoji + SVG upload), name + description,
  tone-of-voice presets, default-model override.

### 3.5 · Inline rename (sidebar 双击)

**Design ref**: `20-inline-rename.svg`.
- Hover only: show ✏️ icon next to title.
- Validation state (empty / too-long) inline.
- Escape cancels, Enter commits, blur also commits (v0.1.5 behaviour).

### 3.6 · Attachment preview

**Design ref**: `19-attachment-preview.svg`.
- Thumbnail strip below input box (alpha-21 has partial).
- Click → full preview in modal (image / PDF / text).
- Per-attachment ✕ delete button.

### 3.7 · Per-session project override picker (alpha-32.5)

**Why**: users can only set a *default* project path in settings.
Backend `session_update` already accepts `project_dir` +
`project_context` patches (alpha-23); frontend never exposed it.

**Design**: clickable dropdown on chat-view header project chip:
- Current → shows current project (or "未关联项目")
- Recent → last 5 unique project paths (MRU, db_config `recent_project_paths`)
- 📂 浏览... → native folder picker → `scanProject` + `session_update`
- 🚫 清除项目关联 → `project_dir = null`

**Hard requirements**: re-runs `scanProject` on pick; scan failure
toast + keep old value; per-session override ≠ default path.

---

## UI Design Audit (2026-07-21)

> 对照 `D:\work\workspace\Qoder\hermes-tray设计\` 设计文档（交互说明
> 文档 + 交付物清单 + 20 张 PNG/SVG）与当前实现的全面审查。

### 系统性问题

| # | 问题 | 严重度 | 影响范围 |
|---|---|---|---|
| U1 | **CSS 类缺失** — 12 个视图共 47 个 JSX class 在 styles.css 无对应规则，元素裸奔 | 🔴 致命 | 设置(12)、快捷键(10)、分享导入(8)、聊天(9)、输入(3)、会话列表(2)、确认(2)、统计(2) |
| U2 | **Design Token 偏移** — bg-primary/secondary/tertiary 整体偏暗一档；dark 模式 text-primary 偏暗；缺 `--accent` token | 🔴 高 | 全局 |
| U3 | **字体未引入** — 设计稿要求 Inter / Sarasa Gothic SC，当前用系统字体栈 | 🟡 中 | 全局 |
| U4 | **Toast 位置+结构** — 设计稿要求右上角 + 4px 语义色竖条 + error 手动关闭；当前 sonner 默认右下角 | 🔴 高 | Toast |
| U5 | **Modal 动画** — 设计稿 120ms + translateY(+8px→0)；当前 200ms + scale(0.95) + translateY(-10px→0) | 🟡 中 | 所有 Modal |
| U6 | **Focus trap 缺失** — Modal 无 Tab 循环 + 首元素自动聚焦 | 🔴 高 (a11y) | 所有 Modal |
| U7 | **Button active 态** — 设计稿要求 scale(0.98) + #3A48CC；当前无 | 🟡 中 | 全局按钮 |

### U1 全量 CSS 类缺失清单 (47 个 class, 按组件分组)

**根因**: alpha-16~22 Preact 拆分时 JSX 中写了语义化 class，但对应 CSS
规则从未补入 styles.css（部分由 Tailwind utility 覆盖了基本布局，
但视觉细节如背景/边框/间距/颜色全部丢失）。

#### ① 设置窗口 (12 个) — 最严重
- `.settings-group` 分区容器 (无卡片背景/圆角/间距)
- `.settings-danger-zone` 危险区红色描边容器
- `.settings-danger-grid` 4 按钮 2×2 网格
- `.settings-danger-btn` 红色描边按钮
- `.settings-danger-icon` 按钮内 emoji 图标
- `.settings-danger-confirm` 二次确认面板
- `.settings-danger-confirm-actions` 确认按钮行
- `.settings-danger-warning` 警告文字
- `.settings-test-row` 连接测试行
- `.settings-status` 状态圆点
- `.settings-url-preview` URL 预览 code 块
- `.settings-confirm-row` 确认行布局

#### ② 快捷键面板 (10 个) — 完全裸奔
- `.modal-shortcuts` 宽度定义 (设计稿 480px)
- `.shortcuts-body` 滚动区域
- `.shortcuts-group` 分组容器
- `.shortcuts-group-name` 分组标题
- `.shortcuts-list` 列表
- `.shortcuts-row` 每行 flex
- `.shortcut-desc` 描述文字
- `.shortcut-keys` 键组容器
- `.shortcut-key` 单个 kbd 键帽
- `.shortcuts-footer-hint` 底部提示

#### ③ 分享导入 (8 个) — 完全裸奔
- `.modal-share-import` 宽度定义
- `.share-import-content` 内容区
- `.share-import-field` 字段行
- `.share-import-value` 字段值
- `.share-import-role` 角色标签
- `.share-import-messages` 消息预览列表
- `.share-import-preview` 预览容器
- `.share-import-warning` 警告提示

#### ④ 聊天视图 (9 个)
- `.chat-view` 主容器
- `.first-run-welcome` 首次欢迎卡片
- `.no-network-card` 无网络卡片
- `.is-streaming` 流式状态指示
- `.message-attachments` 附件容器
- `.message-attachment` 单个附件
- `.message-attachment-file` 文件附件
- `.message-attachment-thumb` 缩略图
- `.welcome-message` 欢迎消息

#### ⑤ 聊天输入 (3 个)
- `.send-btn` 发送按钮
- `.char-count` 字数统计
- `.password-input` 密码输入框

#### ⑥ 会话列表 (2 个)
- `.sessions-list-view` 容器
- `.session-persona-emoji` persona 图标

#### ⑦ 确认对话框 (2 个)
- `.modal-confirm` 宽度定义
- `.confirm-message` 消息文字

#### ⑧ Token 统计 (2 个)
- `.stats-totals-cell-vision` 视觉 token 卡
- `.stats-totals-trace` 追踪卡

### 设置窗口额外修复项 (非 CSS 缺失)

1. Modal 宽度 400px → **640px**
2. 去掉 "默认模型 (T-Q-S12-light)" 中的内部编号

### 组件级差异

| # | 组件 | 设计稿 | 当前 | 优先级 |
|---|---|---|---|---|
| C1 | Persona 库 | 卡片网格 2×2 + 彩色圆头像 + 绿色默认徽章 | 纵向列表行 + emoji | 🔴 |
| C2 | Persona 表单 | 深色底 prompt 编辑器 + 字数计数 + 清空 | 普通 textarea | 🔴 |
| C3 | 搜索键盘导航 | ↑↓ + Enter + meta + 黄色高亮 | 仅点击 | 🔴 |
| C4 | Token 统计卡片 | 6 张 3×2 网格 | 3 张 1 行 | 🟡 |
| C5 | Token 模型表 | 可排序表头 | 不可排序 | 🟡 |
| C6 | 行内重命名 | 4 态 (默认/编辑/保存中/错误) | 2 态 | 🟡 |
| C7 | 附件预览 | 80×80 缩略图网格 + 点击预览 | 行内预览条 | 🟡 |
| C8 | 快捷键面板 | 搜索过滤 + kbd 灰底圆角 | 无搜索 | 🟡 |
| C9 | 货币格式 | ¥ 分级精度 + 千分位 | 未完整实现 | 🟡 |

### Modal 尺寸

| Modal | 设计稿 | 当前 | 状态 |
|---|---|---|---|
| Settings | 640px | 400px | ❌ |
| Search | 560px | 560px | ✅ |
| Persona | 640px | 640px | ✅ |
| Token Stats | 640px | 720px | ⚠️ 偏大 |
| Backup | 560px | 560px | ✅ |
| Shortcuts | 480px | 400px | ❌ |

---

## v0.3.0 开发计划 (2026-07-21 更新)

```
alpha-32.5  per-session project override picker     (0.5d)
       ↓
v0.3.0 大发版:
  ┌─ 已完成 ─────────────────────────────────────────┐
  │ alpha-32.3 (Issue 4 三件套)             ✅ done  │
  │ alpha-32.4 (5 修复)                     ✅ done  │
  └──────────────────────────────────────────────────┘
  ┌─ Phase 1: 基础层 + CSS 补全              2d ─────┐
  │ · Design Token 修正 (bg 档位 + accent)           │
  │ · 引入 Inter + Sarasa Gothic SC 字体             │
  │ · Modal 遮罩/阴影/动画参数修正                   │
  │ · Button active 态 + Input focus 光晕            │
  │ · U1 全量 CSS 补全 (47 class, 8 组件)            │
  │   - 设置窗口 12 + 快捷键 10 + 分享导入 8         │
  │   - 聊天视图 9 + 输入 3 + 列表 2 + 确认 2 + 统计 2│
  │ · Settings 640px / Shortcuts 480px / Stats 640px │
  │ · **aimc SSE 注入 + tray 端 consumed**  ←  cross-project│
  │   - aimc 侧: gateway/proxy.py _forward_stream 在 first │
  │     chunk 后注入 `event: routing_decision` SSE event,  │
  │     payload: {chosen_channel, model, cost_estimate_usd}│
  │     (~0.5d aimc 侧)                               │
  │   - tray 侧: chat-stream.ts 解析新字段 → 写到      │
  │     state.routingDecision;footer pill 读 chosen_channel│
  │     + model;stats page by_model 表加 "渠道" 列     │
  │     (key 改 model+channel 二元组);~0.3d tray 侧     │
  │   - 详见 § aimc SSE 注入 (v0.3.0 kickoff 后再开 sub- │
  │     section 列全 spec)                            │
  │ · **FirstRunWelcome: persona chip = set, not create**  ← 2026-07-27 试用发现│
  │   - bug: 在"新会话"空页点推荐 Persona 卡片会**再创 1 个新 session** (跟点 │
  │     "创建第一个会话" 按钮完全等价). 截图证据: sidebar 立刻多 1 个"新会话/刚│
  │     刚". alpha-20 留的 known shortcut: code 注释 `cosmetic for now`         │
  │     (chat-view.tsx:87-89) + test `Persona chip click should also call      │
  │     onCreateSession` (chat-view.test.tsx:357) 都 mirror 了同一行为,        │
  │     chip 还没把 persona 名字传给 createSession()                          │
  │   - 修: chip onClick = set state.selectedWelcomePersona(name) + 视觉高亮   │
  │     (`persona-chip.selected` + `aria-pressed`); CTA 按钮文案随选中变      │
  │     "用 {name} 开始 →"; CTA 才真创建,把 persona 传给 createSession(),    │
  │     创建完 state 清空 (一次性). 下游 `sessions.persona_id` schema 已就绪   │
  │     (alpha-23 加 model 字段时一并预留)                                     │
  │   - 涉及: views/chat-view.tsx (~20 行) + chat-view-store.ts (新 state 1 行)│
  │     + chat-view.test.tsx (改 1 个 expectation). 估时: ~0.3d               │
  │ · **External link: 走系统默认浏览器, 不要再替换 WebView**  ← 2026-07-27 试用 │
  │   - bug: 在 assistant 消息里点 `<a href>` (例如 AI 给的 aliyun 链接), 整个   │
  │     WebView 被替换成外网页面 (用户看到 aliyun 登录页占满整个 app 窗口), 无  │
  │     返回按钮, **卡死**. 比 first-run-welcome 严重 — 那个能继续用, 这个直接  │
  │     困在外网.                                                          │
  │   - 根因: `chat-view.tsx:228` `dangerouslySetInnerHTML={{__html:           │
  │     formatMessage(msg.content)}}` 把 marked.parse 的 HTML 直接渲染, 没拦  │
  │     截 click. `tauri-plugin-shell` (Cargo.toml:26) 装了但前端 0 import;   │
  │     `grep @tauri-apps/plugin-shell` 0 命中. CSP `security: {}` 也是空,   │
  │     整个 WebView 默认 in-app navigation.                                  │
  │   - 修: chat-view 顶层 useEffect 挂 `document.addEventListener("click",   │
  │     ...)` 拦截 `tagName === "A"` → `e.preventDefault()` →                 │
  │     `@tauri-apps/plugin-shell` 的 `open(href)`. 跟 Slack / VS Code /      │
  │     Notion 一致: 点外链 → 系统默认浏览器打开, app 不动, alt-tab 切回.       │
  │   - 涉及: 1 npm 包 (`@tauri-apps/plugin-shell`) + chat-view.tsx ~20 行    │
  │     + chat-view.test.tsx (mock plugin-shell, 验 open 被 call + prevent).   │
  │     估时: ~0.2d                                                          │
  │ · **Image attachment: DB 持久化丢 dataUrl, reload 后看不到图**  ← 试用    │
  │   - 现象: 上传图片发送后**当前 session** user 消息气泡能正常显示缩略图    │
  │     (chat-input-store attachment thumb + chat view AttachmentStrip 都对).  │
  │     但**切到别的 session 再切回来** / **关 app 重开**, user 消息里的图     │
  │     全消失. 时点 B + C 确认. 截图证据: 用户 7-27 试发 2 张图, 当前 session  │
  │     显示正常, 切 session / 重启后图空.                                     │
  │   - 根因 (DB 持久化路径): `main.ts:1466-1470` 把 attachment metadata 存   │
  │     `messages.metadata` JSON blob 时**只写 {name, type, size}, 丢 dataUrl │
  │     + id**. 加载 session 时从 metadata 读回 attachment 对象没 dataUrl,     │
  │     `<img src={undefined}>` 不显示. 省 DB 空间初衷 OK, 但没设计 re-fetch   │
  │   - 修法 sketch (~0.5-0.8d):                                              │
  │     1. 新表 `message_attachments` (id, message_id, name, mime, size, data  │
  │        BLOB, sort_idx) — 把 attachment bytes 跟 metadata 分离, 不挤 JSON   │
  │     2. schema migration 0006 (跟 v0.2-alpha-23 unknown_model_buckets 一类  │
  │        idempotent 加表, `IF NOT EXISTS` + index on `message_id`)          │
  │     3. 新 Tauri command `hermes_message_attach(message_id, attachment)`  │
  │        + `hermes_message_attachments(message_id)` (返回完整 list 含       │
  │        dataUrl, 转成 data: URL 给前端)                                    │
  │     4. chat-view.tsx loadSession: 拉 attachments 注入到 chatStore 内存    │
  │        message, 渲染层 0 改动 (AttachmentStrip 仍读 a.dataUrl)            │
  │   - 备选更轻方案: 直接把 dataUrl 塞 `messages.metadata` JSON blob (0       │
  │     schema 改动), 但 4 张图 × 10MB base64 ≈ 53MB/msg, SQLite JSON blob     │
  │     单条会卡 — 不推荐                                                      │
  │   - 不阻塞 v0.2.2 (用户截图显示当前 session OK). 严重度: 高 (multi-modal   │
  │     体验折半, 但不是 critical 卡死 — 切 session 还能聊). alpha-33 必修   │
  │ · **Chat input: paste 截图/剪贴板图变 attachment**  ← 2026-07-27 试用     │
  │   - 现象: 在 chat input textarea 里 Ctrl+V 粘贴截图工具/剪贴板里的图,  完  │
  │     全没反应 (浏览器默认把图片当 text 塞进 textarea, 出现一坨 base64 字符  │
  │     看着像卡住, 实际 fileToAttachment 没被调, attachment 流程完全没走).  跟│
  │     drop / 点 📎 按钮走的不是同条路径, 只是 1 个 listener 缺失.          │
  │   - 根因: `main.ts:1097` 有 `drop` listener 调 `addAttachments`, 但**没有  │
  │     对应的 `paste` listener**; chat-input-view.tsx 的 form / textarea 也  │
  │     没 onPaste. 全局 `addEventListener("paste", ...)` 0 命中. 唯一 paste  │
  │     handler 在 share-modal (paste-import 分享链接), 跟 chat input 无关.  │
  │   - 修法 sketch (~15 min): main.ts drop listener 旁边加 paste 同款,     │
  │     `e.clipboardData.items` 里 `kind === "file"` → `getAsFile()` 收集     │
  │     File[] → `addAttachments(files)` (复用现有路径). `files.length === 0`│
  │     时不 preventDefault, 浏览器纯文本 paste 行为正常.                    │
  │   - 边界: 纯文本 paste → 不拦; 多图 paste → 走 attachment (10MB / 4 张  │
  │     上限已就绪); drop 跟 paste 共用 addAttachments, MIME / 体积检查复用.  │
  │   - 涉及: main.ts ~15 行, 0 新依赖, 0 新 Tauri command, 0 新 state.    │
  │     估时: ~0.05d                                                          │
  │ · **Attachment strip: 跟 text bubble 并排, 把 user 气泡撑宽**  ← 试用     │
  │   - 现象: user 消息里有 12 字短文本 + 2 张缩略图, 整个 user 气泡宽度 ~340px │
  │     (text bubble + 12px gap + 168px 缩略图 strip), 视觉上"短文本 + 图"应该│
  │     紧贴 ~140px 而不是 ~340px. user 觉得"把对话框撑大了, 不太美观".     │
  │   - 根因 (styles.css): `.message.user` row `max-width: 100%` 满 chat 宽, │
  │     但 row 内的两个 flex child — `.message-content` (fit-content, max 80%)│
  │     + `.message-attachments` (display:flex, 2 张 80x80 thumb + 8px gap)   │
  │     — 默认横向并排. `flex-wrap: wrap` 写在 .message-attachments 内部, 但   │
  │     只 wrap 缩略图之间的行, 不 wrap .message-attachments 跟 .message-content│
  │     之间. 2 张缩略图 + 168px < 80% chat width, flex 算法判断"一行够" →  │
  │     不 wrap → text + 2 thumbs 横排, 撑宽 user 气泡.                     │
  │   - 修法 sketch (~5-10 min): `.message-attachments` 加 `flex-basis: 100%`│
  │     (或 `width: 100%`), 强制换到 text bubble 下面另起一行. 缩略图 80x80   │
  │     保留 OK; 若 2 张图想保持并排 (168px < 140px user bubble 时会 wrap),  │
  │     可降 64x60 → 128px ≈ user bubble 140px.                              │
  │   - 备选: 给 user 气泡加 max-width 兜底, 但会盖过现有 80% cap, 不推荐.  │
  │   - 涉及: styles.css 1-2 行, 0 新逻辑. 估时: ~0.02d. 跟 CSS catch-up      │
  │     (alpha-33a) 天然合拍, 一并收.                                       │
  │ · **30s health check 推 chatStore, ChatView 全树 re-render, 选中文丢失** │
  │   - 现象: 对话框每 ~30s "快速刷新一下" (限 chat 容器内). 用户选中 chat 内│
  │     文字后, 30s 内被清掉. 视觉上跟 alpha-32.4 那个 health check 加的 30s  │
  │     interval 同时段出现.                                                │
  │   - 根因链路: main.ts:1414 `setInterval(checkConnection, 30000)` →        │
  │     line 1553 `checkConnection` 进入时 `updateConnectionStatus('connecting')`│
  │     → line 1726 `chatStore.setConnectionStatus(offline)` → chat-view-store.ts│
  │     284-287 `state.connectionStatus = status; notify()` → ChatView line 424│
  │     `useState(state)` 整引用变 → line 434 `useEffect(()=>scrollTop=…, [state])`│
  │     auto-scroll 到底 + 整树 re-render → 浏览器在 reflow 时清掉 text   │
  │     selection. 30s 周期: connected→connecting(2 次不同值)→connected  →  │
  │     early return (`chat-view-store.ts:285`) 挡不住, 至少 notify 2 次.   │
  │   - 修法 sketch (~3 行 fix, ~0.05d): `main.ts:1552-1557` 把 'connecting' │
  │     中间态**不**走 chatStore 路径, 只改 DOM (statusText / className 已经 │
  │     在 line 1727-1729 直接改). terminal 态 ('connected' / 'disconnected')│
  │     仍走 store, 但稳定时 next tick 早 return → 0 notify. 30s 健康时 0   │
  │     re-render, 断网时 1 次 re-render (之前是 2 次).                  │
  │   - 附: ChatView line 434 `useEffect [state]` 是 over-eager — 改成     │
  │     `[state.messages, state.streaming, state.fatal]` 也行, 但更彻底的   │
  │     是修源头 (不让 store 抖), 推荐前者.                                │
  │   - 涉及: main.ts ~3 行, 0 新依赖, 0 新 store. 估时: ~0.05d.            │
  │ · **SSE 错误一报错就上 fatal banner, 跟 connection dot 矛盾**  ← 试用    │
  │   - 现象: 用户在 assistant streaming 中途, 偶尔出现红色 fatal banner    │
  │     "连接失败: error decoding response body (http://127.0.0.1:8642)",   │
  │     但右上角 dot 仍显示绿"已连接". health check 跟 SSE 错误走的是两条  │
  │     独立的 truth source, 互不更新.                                       │
  │   - 根因: `src/lib/chat-stream.ts:340-351` catch 块无差别 `setError`   │
  │     + 进 fatal banner; 但没调 `updateConnectionStatus` → dot 仍 connected.│
  │     "error decoding response body" 几乎都是 mid-stream 偶发 (网络瞬断   │
  │     / agent 端 JSON 略变), 不是真断网.                                  │
  │   - 修法 sketch (~0.3d): 区分"send 握手失败" vs "mid-stream chunk 失败"│
  │     - 握手失败 (openStream 之前) → setError + updateConnectionStatus    │
  │       ('disconnected') + 上 fatal banner                                  │
  │     - mid-stream chunk 失败 (openStream 之后) → 只在 assistant bubble  │
  │       末尾 append 错误 (abortStream 已 done) + **不**上 banner, **不**动 │
  │       dot. 这样下次 send 仍能正常连.                                     │
  │   - 实现: chat-stream.ts 在 try 块顶部放 `let isFirstChunk = true;`    │
  │     进 catch 看 flag 走两条路径. 估时 ~0.3d. alpha-33b 收.            │
  │ · **User bubble 真正没 right-align**  ← 2026-08-03 试用 (修正)        │
  │   - 现象: 截图里两个 user 气泡的"右边沿"明显不对齐到同一条垂直线, 第一  │
  │     个 2 行 wrap 的气泡更靠左, 没贴到 chat 容器右边缘. 用户 (跟 mavis 之前│
  │     错估) 都以为是中文断行问题, 实际是 CSS 布局层问题.                  │
  │   - 根因: `.message` 是 `display: flex` (默认 row), `.message.user`    │
  │     row 整体 right-align (align-self: flex-end + margin-left: auto),   │
  │     但 row **内部** default `justify-content: flex-start` → child     │
  │     (text bubble) 仍然 left-align in row. 视觉上 row 跟 chat 容器右边缘│
  │     贴齐了, 但 child 还在 row 最左 → 看起来 text bubble 没贴右.         │
  │   - 修法 sketch (~0.02d): `.message.user` 加 `flex-direction: column; │
  │     align-items: flex-end;` — children 内部 stack 上下 + 横向 right.  │
  │     不动 `.message.assistant` (它在左, 不需要改). 跟 alpha-33a CSS     │
  │     catch-up 一起收.                                                    │
  │ · **Assistant bubble: 加 Copy markdown 按钮 (右上 hover)**  ← 试用     │
  │   - 现象: assistant 消息气泡右上没 copy 按钮. 业界 baseline (ChatGPT /  │
  │     飞书 AI / Slack) 全有 — 用户选中 → 复制 → 粘到 IDE / 文档.        │
  │   - 修法 sketch (~0.2d): assistant bubble 容器加 `position: relative` │
  │     + child `<CopyButton content={msg.content} />` 绝对定位右上, 默认  │
  │     opacity 0 / hover opacity 1. 点击 → `navigator.clipboard.writeText  │
  │     (rawContent)` (复制 raw markdown, 不是渲染后 HTML — 粘到 IDE 仍可用)│
  │     . 0 新依赖, ~30 行. alpha-33a 收.                                  │
  │ · **Markdown CSS polish: 跟 ChatGPT 那种 "polish" 还差一截**  ← 试用  │
  │   - 现状: marked@18 + highlight.js@11 + 基础 ul/ol/li/code/pre/h1-3   │
  │     /blockquote 都已配. 但跟 ChatGPT / 飞书 AI 比:                      │
  │     1. h1-h3 字号差太小 (1.25/1.15/1.05em) → 层级拉不开                  │
  │     2. `p` 段落没 margin → 段落连成一片                                  │
  │     3. inline code 跟 text 同色 (只换 bg) → "代码字" 不分明              │
  │     4. `a` 链接无下划线 (hover 才有) → 不像"可点"                       │
  │     5. task list (`- [ ]`) 没配 → checkbox 不显示                       │
  │     6. `table` 表格没配 → 没法用                                          │
  │     7. `hr` 横线没配 → 没法用                                            │
  │     8. code block 没头部 (filename / Copy 按钮) → 复制要等 #9           │
  │   - 修法 (~0.5-0.8d, CSS only, 不动 markdown 库):                       │
  │     Phase A (~0.3d): p 间距 / h1-h3 字号差拉到 1.4/1.25/1.1 / a 默认下划 │
  │     线 (lightgray) / inline code 加 color #c7254e / li 缩进 1.5em      │
  │     Phase B (~0.5d): table 边框 + cell padding / task list checkbox    │
  │     (marked v18 默认 GFM) / hr border-top / code block 包一层 div +   │
  │     Copy 头部按钮                                                        │
  │   - 跟 alpha-33a "U1 全量 CSS 补全 (47 class, 8 组件)" 天然合拍.       │
  │ · **Assistant bubble: 点赞 / 点踩 / 重新生成 / 分享按钮**  ← 试用,   │
  │   alpha-34+ 评估                                                          │
  │   - 用户视角: 跟 #9 (Copy 按钮) 同位 (assistant bubble 底部 action bar)│
  │   - 价值方: 跟 #9 不一样 — Copy 是 user convenience; 反馈按钮是       │
  │     **agent-facing** (RLHF / 微调数据 / 路由权重调整).                  │
  │   - 关键前提: **hermes-agent-cn 端是否接 feedback pipeline**. 如果      │
  │     endpoint 已存在 (`/v1/feedback` 之类) 且 agent 端会消费,          │
  │     tray 端就接 → 真有 data flywheel. 如果 endpoint 接收但 dead field, │
  │     **不**做 — UI 是 dead code 占地方.                                │
  │   - 重新生成 (~0.3d): abort + resend 当前 chat-stream 实现不一定干净.  │
  │     估时保守.                                                            │
  │   - 分享 (~0.05d): share-modal.tsx 已有, 直接调.                       │
  │   - 状态: 等用户跟 hermes-agent-cn 确认 feedback 用途后再定.            │
  │   - 估时: ~0.05d (分享) / ~0.3d (重答) / ~0.3d tray + ~0.5d agent (反馈)│
  │ · **Agent reply 后 tray 不会通知用户 (没装 tauri-plugin-notification)**   │
  │   - 现象: agent 回复 final chunk 后, ChatView 渲染消息, 但**窗口不在前台时│
  │     完全无信号** — user 切到别的 app / 屏幕锁定后, 不知道 agent 已经回.  │
  │     Slack / 飞书 / ChatGPT desktop / Discord 全部有系统 toast + 任务栏闪烁 │
  │     + (部分)声音, hermes-tray 这块整个缺失. 8-3 试用时 user 切走几次回来  │
  │     都"不知道 agent 啥时候回的".                                       │
  │   - 根因 (4 个独立 factor 都缺):                                       │
  │     1. `Cargo.toml:25-33` 列了 5 个 tauri-plugin (window-state / shell /   │
  │        fs / global-shortcut / dialog), **唯独没装 `tauri-plugin-notification`**
  │     2. JS 端 `@tauri-apps/plugin-notification` import 0 hit                │
  │     3. in-app toast (`lib/toast.ts` sonner wrapper) 存在, 但 Toaster mount│
  │        在 app 顶部, **只在 chat view 内部可见**; 而且 `lib/chat-stream.ts`│
  │        finishStream() 收 final chunk 时**根本没调 showToast** (grep 0 hit)│
  │        — secondary issue, 即使窗口在前台, 也没 toast 反馈                 │
  │     4. **没窗口 focus/blur 监听** — 即使装上 plugin, 也不知道"窗口不在前台"│
  │        何时触发通知, 容易 spam                                         │
  │   - 修法 sketch (~0.5-0.8d):                                            │
  │     1. 装 `tauri-plugin-notification` (Cargo.toml + JS npm), 配            │
  │        `capabilities`: `notification:default`                            │
  │     2. `lib/chat-stream.ts:finishStream()` final chunk 后:                │
  │        - 窗口在前台 → 跳过系统通知 (甚至跳过 in-app toast, user 看到了)   │
  │        - 窗口不在前台 → `sendNotification({ title: "Hermes Chat", body:  │
  │          user 消息前 30 字符 + "已回复" })` 触发 Windows toast            │
  │     3. Rust 端 `on_notification_action` handler: 点击通知 →              │
  │        `window.show()` + `window.set_focus()` + 滚到底 (现有 chat view  │
  │        已有 auto-scroll, focus 后 user 看到完整 reply)                  │
  │     4. 通知内容: **不**用 agent 回复文本 (太长), 改用 "user 问什么" +     │
  │        "已回复, 点击查看" — baseline 跟 Slack / 飞书 一致                │
  │   - per-app 静音开关: 暂不做 (alpha-34+ 评估), user 想静音走 Windows 系统 │
  │     级"专注助手"设置                                                    │
  │   - 编号: Phase 1 段第 12 个, 跟 alpha-34 section 的 entry 12-14 不同段   │
  │     独立编号 (用 P1-12 前缀避免歧义)                                    │
  │   - 估时: ~0.5-0.8d. 严重度: **高** (desktop app baseline, 缺这个等于     │
  │     app "默默干活", user 体验降一档)                                    │
  └──────────────────────────────────────────────────┘
  ┌─ Phase 2: Toast + Persona 重做            1.5d ──┐
  │ · Toast → 右上角 + 4px 竖条 + error 手动关闭    │
  │ · Persona 库 → 卡片网格 + 默认徽章              │
  │ · Persona 表单 → 深色 prompt 编辑器 + 字数计数   │
  └──────────────────────────────────────────────────┘
  ┌─ Phase 3: 搜索 + Token 统计 + 细节       1.5d ──┐
  │ · 搜索 ↑↓ 键盘导航 + meta + 黄色高亮           │
  │ · Token 6 卡 3×2 + 可排序模型表 + ¥ 分级格式    │
  │ · 行内重命名 4 态 / 附件网格 / 快捷键搜索       │
  │ · Focus trap + aria-label 补全                   │
  └──────────────────────────────────────────────────┘
  ┌─ Phase 4: 长尾 + 审计                    1d ─────┐
  │ · 3 long-tail (CJK / model selector / bubble)    │
  │ · mavis-team 跨文件 audit (A/B/C)               │
  └──────────────────────────────────────────────────┘

总计: ~6.5d (含 alpha-32.5)
发版节奏: alpha-33 (Phase 1) → alpha-34 (Phase 2+3) → v0.3.0 (Phase 4)
```

---

## alpha-34+ tray 端跨项目增量 (2026-08-03 规划, 16:00 更新)

> 来源: 2026-08-03 v0.2.2 试用 + hermes-agent-cn 端反馈 + 16:00 SSE event schema 草稿。所有 feature 都依赖 **SSE event 协议 (B 方案, 跟 AIMC `routing_decision` event 同 pattern)**, 实施时跟 hermes-cn 端 K-5 PR 一起 review。

### 范围 (alpha-34 起, 估时合计 ~1.1d tray + ~1.2d agent)

| # | feature | tray | agent | 关联 |
|---|---|---|---|---|
| 12 | `/learn` 命令触发 UI (LearnPreview modal) | ~0.3d | ~0.5d | event: `learn_preview` |
| 13 | `/journey` 列表 + edit UI (Settings 新 section "Journeys") | ~0.5d | ~0.5d | event: `journey_list` / `journey_edit_request` |
| 14 | skill 评分 (per-skill 1-5 星 widget on /journey card, 选项 a) | ~0.3d | ~0.2d | 跟 #13 一起做 |

### 推迟 (alpha-34+ 之外, 跟 CAND-080 evolution loop + axiom 3 闭环一起)

- **评分 skill 输出 (选项 b)** — 给每条 assistant response 评 1-5 星, 喂 evolution loop 训练。~1d, **跟 CAND-080 sub-layers 实施时一起做** (跟 axiom 3 闭环 1 个 sprint 收)。先等 hermes-cn 端 axiom 3 spec 定。

### SSE Event Schema 草稿 (hermes-cn 端 K-5 决定, tray 端 consumer)

```
Event 命名 (跟 OpenAI SSE 标准, snake_case):
- learn_trigger      → 开始蒸馏 (agent 收到 /learn 后发)
- learn_preview      → SKILL.md 准备好, 等用户 review  (弹 LearnPreview modal)
- learn_commit       → 用户确认, 落库
- journey_list       → 现有 skill 列表 (弹 /journey 列表用)
- journey_edit_request → 编辑某 skill 请求 (弹 edit form)

Payload schema (snake_case JSON):
{
  "action": "<skill_name | form_field_update | commit | cancel>",
  "skill_md": "<string, optional>",
  "metadata": { "<任意字段>", ... },
  "turn_id": "<string>",
  "session_id": "<string>",
  "version": <int>
}

触发时机 (OpenAI SSE stream 兼容):
- 在 chat.completion response 流里
- 格式: event: <name>\ndata: <json>\n\n

错误路径:
- tray 解析失败 → 静默 + logger.warn (不阻断 chat flow)
- agent emit 失败 → fallback text 走普通 text path (UI 没出来
  时 user 仍能 chat 完整完成, 不卡死)
```

### tray 端实施 3 件事 (按 mavis memory "UI 设计前必查后端 pipeline" + Cherry-pick split bug 防护)

1. **走 B 方案 (SSE event, 跟 AIMC `routing_decision` event 同 pattern)** — hermes-agent-cn 端 parse `/learn` / `/journey` command, SSE 流里塞自定义 event (5 个命名见上), tray 端 `chat-stream.ts:172-180` 已经在 SSE chunk 上抓 `routing_decision` — 加新 listener 时**共用**解析路径。**两侧都不本地 parse `/`**, 零冲突。
2. **实施前 grep hermes-agent-cn 端 SSE event schema** — 避免跟 AIMC `routing_decision` 撞名 + 跟 hermes-cn 端 K-5 spec 对齐。
3. **跟 hermes-cn 端 K-5 PR 一起 review** — SSE event 协议需要双方对齐, 不是 tray 单方面定。Event 命名 (5 个) / payload schema / 触发时机 / 错误路径 都要一起 spec (上面草稿先给个 baseline)。

### 不在 alpha-34 范围 (next sprint K-5 borrow 时再评估)

- **`/goal` UI 触发** — 暂不需要, `/goal` 全 text-based, tray 现有 chat input 处理已够。如果未来 upstream `/goal` 加 modal (e.g. contract preview), 镜像即可, 标 "watch upstream `/goal`"。
- **评价 agent output 按钮 (like / dislike)** — 2026-08-03 hermes-agent-cn 端确认**没有 feedback pipeline**, grep `feedback|like|dislike|thumbs|/v1/feedback` 0 hit → **不做** (memory 2026-08-03 lesson 防护)。

### 跨项目 cross-ref

- hermes-agent-cn (WSL `~/hermes-agent-cn`) — K-5 PR 跟 tray alpha-34 同一 sprint review, SSE event schema 5 个 event 在 K-5 spec
- AIMC (`D:\work\workspace\Qoder\aimc`) — `gateway/proxy.py:_forward_stream` SSE `event: routing_decision` 注入是同 pattern, 命名风格 (snake_case JSON payload) 跟 K-5 spec 对齐
- hermes-cn (`D:\work\workspace\MiniMax\projects\hermes-agent-cn-notes\cross-pollination\2026-07-23-upstream-borrow\`) — CAND-080 剩余 sub-layers + K-5 + axiom 3 evolution loop (跟 评分 skill 输出 一并做)

---

## alpha-33a → alpha-33b 收尾进度 (2026-08-04)

### alpha-33a（[PR #1](https://github.com/xyshanren/hermes-tray/pull/1) squash merged）

- P1-1 / P1-4 / P1-5 / P1-6 / P1-8 / P1-9 / P1-10 前端修复完整收完。
- 顺手记录 hermes-tray + hermes-agent-cn WSL `~` 输出污染问题，定了联合 `workspace/output policy` 等 agent-cn K-6 完成后 tray alpha-34+ 接入。

### alpha-33b（branch `feat/alpha-33b`，基于 alpha-33a [PR #1](https://github.com/xyshanren/hermes-tray/pull/1)）

四项 P1 修复全到位，后续 alpha-34+ 接入前准备到位。

#### P1-2 外部链接走系统默认浏览器

- 根因：`chat-view.tsx:285-292` `dangerouslySetInnerHTML` 把 `formatMessage(...)` 输出直接渲染，没有拦截 click；CSP `security: {}` 空，整个 WebView 默认 in-app navigation。
- 修：assistant Markdown 容器顶层 `onClick={handleContentClick}` 拦截 anchor click → `event.preventDefault()` → `@tauri-apps/plugin-shell.open(href)`；协议白名单 (http / https / mailto)，非白名单协议 console.warn 后静默拒绝。
- npm 包：`@tauri-apps/plugin-shell@2.3.3`（已有但 0 import，本次导入）。`capabilities/default.json` 加 `shell:allow-open`。
- 测试：`chat-view.test.tsx` 4 个新 case（开外部链接走 plugin-shell.open、点击 handler 被调用、open 的字符串参数与 href 一致）— 44/44 passing。

#### P1-3 图片附件 DB 持久化

- 根因：`main.ts:1466-1470` 把 attachment metadata 写 `messages.metadata` JSON blob 时只存 `{name, type, size}`，dataUrl 没存；切 session / 重开 → 读出来 attachment object 没 dataUrl → `<img src={undefined}>` 不显示。
- 修：migration 0006 加 `message_attachments(id, message_id FK CASCADE, name, mime, size, data BLOB, sort_idx)` 表 + `message_id` 索引；schema_version 5 → 6。DAO 新增 `attach(...)` 和 `list_attachments(message_id)`，mime 限定 `image/*`，data ≤ 10 MiB，sort_idx ≥ 0；Tauri commands 新增 `hermes_message_attach` (校验 data URL 的 base64 + mime prefix 和声明的 mime 一致) 和 `hermes_message_attachments` (返回完整附件 list 含 dataUrl)。
- 前端：`main.ts` 切 session 时，每条 user msg 拉 attachments 重建 data URL；发送 user msg 改为先等 `message_append` 返回 id，再 `Promise.all` 调 `hermes_message_attach`（每个 attachment 一条 invoke，sort_idx 用数组下标）。
- 测试：5 个新 Rust 集成测试 `message_attachments_round_trip_and_cascade_with_message`（round-trip + 排序 + 级联删除 session → 附件自动清）+ DAO inline 测试。Rust 总 19/19 (alpha-33a 14 → alpha-33b +5)。
- 边界：
  - DB 写失败不阻断 Gateway 请求；内存 bubble 仍带预览。
  - 单条附件超过 10 MiB → `DbError::Invalid`。
  - 单条附件 base64 解码错 → 明确 `invalid attachment base64` 错误。

#### P1-7 SSE 错误分三类

- 根因：`chat-stream.ts:340-351` catch 块对所有 SSE / HTTP 失败无差别 `setError` + status 改 disconnected，但 `connectionStatus` 没同步；mid-stream transient 解码失败也会把 dot 弄红 + 上 fatal banner。
- 修：catch 块按错误时间线分三类
  - ① 已 dispatch 请求但没收到任何 SSE chunk（`requestDispatched && !streamHasStarted`）→ setConnectionStatus('disconnected') + `无法连接 Hermes Gateway: <err>`（带 gateway URL）
  - ② 已收到 SSE chunk 后报错（`streamHasStarted`）→ 只 setError(`回复中断: <err>。请重试本条消息。`)，**不动** connectionStatus，**不上** fatal banner
  - ③ 本地准备失败（buildSystemPrompt / message 组合抛错，连请求都没发出）→ setError(`发送失败: <err>`)，**不动** connectionStatus
- 实现：`let streamHasStarted = false` 在 `sendChatMessage()` 顶部 reset；`handleStreamChunk(payload)` 收到任意 chunk 置 `streamHasStarted = true`。
- 测试：`chat-stream.test.ts` 3 个 case 覆盖全三类，3/3 passing。`__resetForTests()` 同步清 `streamHasStarted`。

#### P1-12 agent 后台回复系统通知

- 根因：4 个 factor 都缺：① Cargo.toml 没 `tauri-plugin-notification` ② JS import 0 hit ③ `chat-stream.ts:finishStream()` 根本没调通知 ④ 没 focus 监听。
- 修：
  - Cargo：`tauri-plugin-notification = "2"`，lib.rs `tauri_plugin_notification::init()`，capability `notification:default`。
  - npm：`@tauri-apps/plugin-notification@2.3.3`。
  - `src/lib/reply-notification.ts` 封装：
    - `notifyReplyIfBackground(userPrompt)` → 窗口在前台直接 `return false`；否则申请权限后 `sendNotification({ title: "Hermes Chat", body: <30 字提示词>, extra: { kind: "reply-complete" } })`
    - body 用 `replyNotificationBody()` 压缩空白 / 截断到 30 字符 → `"<preview>"已回复，点击查看`
    - 失败 → `console.warn`，不向用户冒错
    - 点击通知：`onAction` listener (前端 init 一次) 收到 `kind === "reply-complete"` → `getCurrentWindow().show().then(setFocus)`
  - `chat-stream.ts:sendChatMessage()` 入口捕获最后一条 user msg → `lastUserPrompt`；`finishStream()` 完成 assistant bubble 后 `void notifyReplyIfBackground(lastUserPrompt)`；dispose 时清 lastUserPrompt。
  - `main.ts` 启动时 `try { disposeReplyNotificationActions = await initReplyNotificationActions() } catch { warn }`；unload 时 `try { await disposeReplyNotificationActions() }`。
- 测试：`reply-notification.test.ts` 4 个 case：body 压缩 + 截断 / 前台跳过 / 后台发送（含 extra.kind）/ 点击通知触发 show + setFocus，4/4 passing。
- 设计取舍：原计划走 Rust `on_notification_action` 事件桥；实测官方前端 `onAction()` 已足够（点击恢复窗口时 WebView 仍存活，app 关闭其实是隐藏窗口），省掉一次 IPC 桥接。

### 4 个待 alpha-34+ 处理

- assistant bubble 👍 / 👎 / 重新生成 / 分享按钮 — 等 hermes-cn 端 feedback pipeline 落地。
- agent-cn K-5 SSE event schema 同步（`/learn` / `/journey` 等 alpha-34 tray 端 feature 依赖）。
- agent-cn K-6 workspace / output policy 落地后接 tray 端 artifact event 显示 + 打开目录入口。

### 测试构建总结

- 473/473 frontend tests passing（alpha-33a 465 → alpha-33b +8）
- 164/164 Rust lib + integration tests passing（alpha-33a 159 → alpha-33b +5）
- `npm run build` 通过：JS 1.24 MB / CSS 58.49 kB
- `cargo check` + `cargo test` 全过

---

## alpha-33a 输出文件路径问题（2026-08-04 发现）

> 来源: hermes-tray + hermes-agent-cn WSL 联调。这个问题不是单纯的 tray UI bug：当前 tray 只把会话的 `project_dir` / `project_context` 注入 system prompt，真正创建文件的工具执行发生在 hermes-agent-cn 端，因此必须由两侧共同定义并落实输出目录契约。

### 现象

- 会话要求输出临时 Python / TXT / Markdown 或最终文档时，agent 可能直接写入 WSL `~`（home）。
- 输出目录可能被临时创建为不可预测的名称，用户在 Windows 侧无法稳定找到、管理或归档。
- 没有区分临时产物与最终交付物，也没有明确“当前会话工作区”与“项目目录”的关系。

### 规范方案（待 tray + agent-cn 联合实现）

1. **有项目目录时**：所有会话产物默认写入当前会话的 `project_dir`，不得写入 WSL home；建议固定子目录：`.hermes/working/<session_id>/`（临时文件）和 `.hermes/outputs/<session_id>/`（最终交付物）。
2. **无项目目录时**：由 agent 端使用显式、可配置的 Hermes 工作区根目录（例如 `~/hermes-workspaces/<session_id>/`），不得散落写入 `~` 直接层级；tray 需要能显示该目录并提供打开入口。
3. **文件分类**：临时脚本、调试日志、中间图片进入 `working`；用户明确要求保留/下载/交付的文件进入 `outputs`。禁止使用随机目录名，目录名至少包含稳定的 session 标识。
4. **路径契约**：tray 在请求上下文中传递 `session_id`、`project_dir` 和规范化的 output policy；agent 负责工具执行侧的 cwd / 路径约束，不能只依赖模型口头遵守 system prompt。
5. **可见性**：SSE 完成事件或专用 artifact event 返回生成文件的相对路径、类型和临时/最终分类；tray 在消息下提供文件列表、复制路径和打开所在目录的入口。
6. **安全边界**：agent 端必须拒绝越过 workspace/project root 的写入路径与 `..` traversal；tray 端展示的路径必须来自 agent 返回的受约束 artifact 元数据，不把任意模型文本当作可执行路径。

### 实施拆分

- **hermes-agent-cn K-6（前置）**：定义并实施 workspace/output policy、工具执行 cwd、路径校验、artifact SSE schema；覆盖无项目目录和 WSL→Windows 路径映射。
- **hermes-tray alpha-34+**：在 chat request 传递 policy/session 标识，消费 artifact 事件，展示临时/最终文件并提供打开目录；实施前先与 agent-cn schema 联合 review。
- **本轮不在 alpha-33a 直接改 Rust 或伪造 tray 侧保存逻辑**：tray 没有 agent 工具执行权限，单侧实现无法阻止 WSL home 写入。

### 验收标准

- 有项目会话不再在 WSL `~` 直接创建文件。
- 同一会话的临时文件和最终文件可预测、可区分、可定位。
- 无项目会话的产物也集中在专用 workspace，不污染 home 顶层。
- tray 能显示 artifact 相对路径，且路径越界与恶意路径不会被执行或打开。

---

## alpha-35 polish（2026-08-05 manual 试用反馈 — plan-only）

alpha-34 [PR #3 MERGED](https://github.com/xyshanren/hermes-tray/pull/3)（commit `9b9f128`，在 master 上）ship 后用户装 MSI 试用时反馈 4 个问题/改进候选，整理成 alpha-35 polish 一锅端。**纯前端，零 Rust 变更**。完整 spec 见 [`verification/alpha-35-plan.md`](./verification/alpha-35-plan.md)。

| ID | 候选 | 估时 | 拆分 |
|---|---|---|---|
| B | assistant 复制按钮 CSS 补全 + 文案改“复制” | 0.15d | **alpha-35a** |
| F' | shortcuts modal 加中文 IME 提示行（不引入 `?` 绑定） | 0.05d | **alpha-35a** |
| V | 主窗口 footer 显示版本号（`v0.2.2`，muted 文字） | 0.1d | **alpha-35b** |
| S | 分享按钮 ↗/↙ icon 强化 + 视觉分隔 | 0.2d | **alpha-35b** |
| **合计** | | **0.5d** | **2 PR**: 35a (B+F') + 35b (V+S) |

**关键决策**：

1. **版本号注入走方案 a**（vite `define.__HERMES_VERSION__` 从 `tauri.conf.json` 读，`try/catch` fallback 到 `"0.0.0-dev"`）—— 因为严禁改 Rust 排除了方案 b（运行时 invoke）。
2. **不引入 `?` 键绑定**：`?` 物理键就是 `Shift+/`，会冲突英文输入 + 跟 IME 拦截路径相同；改走 shortcuts modal 内加 note row 解释 IME。
3. **发送方按钮行为不变**：保持 copy-to-clipboard 单步快速路径；UX 改进通过 icon + 文案 + tooltip + 视觉分隔解决。
4. **测试**：F' 净增 2 个测试（asserts SHORTCUT_GROUPS + asserts view DOM）。B 不新增（纯 CSS + 文案）。
5. **拆分**：alpha-35a 2 PR ~0.2d、alpha-35b 2 PR ~0.3d；本质是避免 35b 出意外 constraint 拦 35a。

**不在范围**：

- Rust 后端代码（“v0.3 phase 后端冻结”硬性约束）；tray / settings / splash 版本号 alpha-36+ 再添。
- 发送方按钮行为变更（不变 modal-only）。
- 新增 `?` 键绑定。

**与 P4 long-tail 重叠**：本轮正好收掉了 long-tail 的“assistant 复制按钮竖条”与“调起快捷键面板 `?` 无反应”两项；alpha-36 剩余 long-tail 以 V + splash 版本号为主。

**PR 前强制检查**（alpha-35a / 35b 都跑）：

```bash
cd src-tauri
cargo clippy --manifest-path Cargo.toml -- -D warnings    # 0 改动但仍要 0 告警
cargo fmt --manifest-path Cargo.toml --check               # 0 改动仍要 clean
cd ..
npm run build                                             # 前端 tsc + vite build
npm test                                                  # vitest 单元测试
```

## P2 candidates (deferred from v0.2, eligible for v0.3)

| Item | Deferral reason | Re-eval when |
|---|---|---|
| Assistant avatar 🤖 → SVG Hermes logo | Cross-platform emoji baseline is acceptable; SVG asset bundle is a separate round | v0.3 kickoff |
| Sidebar top 5 icons (add 📊 / 🛡) | Adding all 5 makes the sidebar visually heavy; backup/stats reachable from main area | When sidebar width budget allows |
| shadcn/ui full migration (13 components) | Current Tailwind class usage is stable; migration is a separate round with risk of regressions | TBD — only if v0.3 surface area grows beyond Preact patterns |
| Animation audit (150 / 250 / 400ms ease-out tier) | alpha-22~26 already have ~150ms transitions; full audit needs dedicated round | When animation passes become a complaint topic |
| Dark mode full design-02 audit (vs current `01-main-chat-dark.png`) | alpha-24 rewrote token but no pixel comparison done | After all light-mode polish lands |
| **MSI v0.2.0-beta hyphen bug** — `0.2.0-beta` rejected by Windows bundle path; dropped to `0.2.0` in alpha-29. Lesson: keep `version` numeric in `tauri.conf.json` + `Cargo.toml` even if `package.json` says pre-release (npm allows hyphen, Rust+Windows bundles do not) | Documented in agent-memory "Re-tag operation" lesson; needs cross-ref into `tauri-release-ci` topic file | Document this round |

## Out of scope for v0.3 entirely (v0.4 or later)

- Multi-window chat (each session as its own Tauri window)
- Mobile companion app (Tauri mobile shells exist; not in v0.2 roadmap)
- Plugin marketplace (v2 was a stretch goal, deferred)
- Auto-update from GitHub releases (v0.2 sets the wiring in alpha-15
  release notes page; auto-update itself needs additional Tauri's
  `updater` plugin configuration in `tauri.conf.json`)