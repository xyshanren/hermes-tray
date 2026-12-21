# Hermes Chat (hermes-tray) — Agent Memory

> Project memory for hermes-tray. Read this first before touching any file.
> Updated 2026-12-21 — **v0.5.0 shipped on master** (tag `v0.5.0`) —
> **Bot Chat 退休**（平台群 bot 归 gateway，tray 只做客户端）+ **Peer DM
> 任务化/流式**（A2A `SendStreamingMessage` SSE + `CancelTask` + 任务状态 chip；
> Rust 新命令 `hermes_proxy_peer_stream`）。v0.4.8 = 气泡竖排 bug 修复 +
> 气泡/输入样式；v0.4.7 = `hermes_proxy_post` 30s→330s / stream 120s→600s；
> v0.4.6 = Peer DM/Bot Chat 手写样式（未接 `@tailwind` 工具类全死）。
> **A2A 审批缺口**（每次审批 300s、整轮 630s > reply timeout 300s →
> `[agent did not reply in time]`）由 agent-cn 侧解决中。
> alpha-41 peer IPC bridge + alpha-42 peer 管理 UI /
> 侧栏视图切换正式随包发布；P10 碎图真根因 = 安全修复落在死模块
> （教训⑤，活管线在 `lib/chat-formatters.ts`）；备份恢复自动刷新。
> **Next**: v0.5.x 候选（见 ROADMAP § v0.5 规划）— **D protected files
> approval 真闭环**（`/v1` SSE `approval.request` + `POST /v1/runs/{id}/approval`
> 面已就绪，主菜）；J 多 peer orchestrate UI（all/first/best）；K hosted rooms
> 预研（需跨项目确认）；L 无人值守观测面（低优先）。F training tier warning
> 挂载点仍待裁定。下次三周跨项目检查 ≈ 2026-12-20 已过 → 尽快补一次。

---

## Project Snapshot

| 项 | 值 |
|---|---|
| 产品形态 | Tauri 2 桌面应用（Rust 后端 + WebView 前端） |
| 当前版本 | **v0.5.0** on master (tag `v0.5.0`) — Bot Chat 退休 + Peer DM 任务化/流式 |
| 上一版本 | v0.4.8（气泡宽度/样式 + 输入区微调） |
| 下一版本 | v0.5 候选：F training warning 挂载点待裁定；v0.5 主菜 = approval 真闭环（含 A2A 面审批缺口设计） |
| 项目根 | `D:\work\workspace\Qoder\hermes-tray` |
| 前端 | Preact 10 + Vite + Tailwind v3 + shadcn/ui via preact/compat |
| 后端 | Rust + rusqlite + tokio + aes-gcm + argon2 |
| 测试 | 50 个 .test.ts/.tsx 文件，597 tests passing (vitest + happy-dom)；Rust 174 (lib 143 + integration 31) |
| 设计稿位置 | `D:\work\workspace\MiniMax\projects\hermes-tray-notes\`（20 张 SVG + 验收报告 + UI 设计要求） |
| 路线图 | [`ROADMAP.md`](./ROADMAP.md) — § v0.4.2 规划（2026-11-29 盘点：A2A 退役 / catalog 漂移 / crash loop 关闭）+ § v0.4.x 状态（K-5/K-6 外部依赖） |

---

## 跨项目依赖状态（2026-11-30 更新；基准 = 11-29 对齐记录 + K-72）

> **动 peer-bridge / dataTrainingTier / 连 gateway 前必读。** 两侧
> repo（Windows `D:\work\workspace\Qoder\hermes-agent-cn` 与 WSL
> `~/hermes-agent-cn`）已过 `af4ea2cc94`；对齐记录 =
> `hermes-agent-cn/docs/tray-protocol-alignment.md`（首次基准 11-29）。

| # | 事实 | 动 tray 代码前的影响 |
|---|---|---|
| 1 | **A2A 插件已恢复（K-72，2026-11-29）** — `1a8059f444` 从 `9ad817e7a6^` 逐字节恢复 8 插件 + 5 测试；`cn-divergences.md` 豁免注记 + `test_a2a_cn_guardrail.py` 防再裁护栏；WSL 实测（12-03）`0.0.0.0:9900` card 200、`security:[{"bearer":[]}]`、`supportedInterfaces` JSONRPC v1.0、streaming=true | **peer-bridge 目标面复活**：tray `fetchCard` 路径与服务面 1:1（**0 改**）；peer URL 必须配 **WSL IP 形式**（`http://<wsl-ip>:9900`）—— card 会回显 Host 头作 interface url，配 `127.0.0.1` 会指向 Windows 本地。adapter 默认端口 **9900**；无 token 时 localhost-only bind。**A2A env（A2A_PORT/A2A_HOST/A2A_BEARER_TOKEN/A2A_ALLOW_ALL_USERS）已启用**（12-03，smoke 窗口）；早前"env 触发重启循环"是误判——真因 = hermes-web 构建崩溃（已修，NRestarts=0）+ **WSL VM vmIdleTimeout ~60s 空闲关机**（命令间隙 uptime 归零，产生伪循环观感；用户测试时保持 VM 存活，不加 vmIdleTimeout） |
| 2 | **training tier catalog** — 26 键已与 tray 同步（v0.4.2 落地）；agent-cn 侧 11-29 复核确认 26 键无漂移 | 已闭合（v0.4.2 第 1 项） |
| 3 | **gateway WSL crash loop 已修**（agent-cn 11-29 `60b2e2c890` relay 硬 import + `36f99baa39` 门检 httpx）+ 对齐批次清了 relay 残留启动噪音（`4aff6af8f2`） | tray 侧挂账关闭；连 gateway 失败排查时先确认 agent-cn ≥ 该修复版本 |
| 4 | **S12 usage 透传已落地**（`4aff6af8f2`）：`s12_usage_extras()` 把 `routing_decision` + `elapsed_ms` 盖到 OpenAI `usage` 块（`_chat_usage_payload` 透传） | tray stats modal 的 `usage.routing_decision` 此前恒空的问题**在 agent-cn 侧已修**；tray 读取路径已是 `usage.routing_decision`，大概率 0 改，待真 turn smoke 验证 |
| 5 | **approval 面存在**：SSE `event: approval.request`（`api_server_openai_routes.py:802-809/1187`，run status `waiting_for_approval`）+ resolve 端点 `POST /v1/runs/{completion_id}/approval` | **protected files approval 解锁候选（v0.5）**：tray 现可消费 approval.request → 走 alpha-40 审批弹窗 → POST 回执。回执 choice 语义（once/session/always/deny）与 `approval_transport.py` 的 ApprovalDecision 契约可对齐，接之前先核实 payload 形状 |
| 6 | K-5 / K-6 维持 blocked（11-29 对齐记录复核：/learn /journey SSE 路由 0、artifact 0 命中） | /learn /journey UI、artifact 文件列表继续等协议 |
| 7 | agent-cn 上游检查节奏：三周一次、user 发起（`28f11e8014`） | **tray 侧已拍板对齐**：三周一次跨项目协议面检查，首次基准 = 11-29 对齐记录；**下次 ≈ 2026-12-20** |

---

## v0.2 Architecture Decisions（2026-07-04 已确认）

### 决策 ① 组件库：**A. shadcn/ui（搭配 Preact）**

- **路径**：vanilla TS 项目直接装 shadcn/ui 跑不起来（shadcn 是 React 专属）
- **解决方案**：加 Preact (3KB) + `preact/compat` 别名，shadcn 生成的源码基本不用改就能跑
- **设计哲学保留**：设计师选的"现代 + 国际化"基调，对应 shadcn/ui 的审美
- **风险**：main.ts 的 2681 行 DOM 操作要全部重写成 JSX（h()/className）—— 列入 Phase 0 子任务

### 决策 ② 状态管理：**A. 继续 ad-hoc + 模块化拆分**

- 当前没用任何状态库，5 个 modal 各自独立、会话列表用 invoke 拉数据
- 引入状态库收益不大，等真的痛了再上 nanostores
- **不引入 zustand / nanostores / pinia 等**

### 决策 ③ i18n：**A. typesafe-i18n**

- TypeScript 原生、tree-shake 友好、零运行时
- 配置：Phase 8 阶段做

---

## v0.2-alpha-26 当前状态（2026-07-07）

**Backend**: 唯一允许的越界改动 = `session_create` 加 `model: Option<&str>` 5th param
（alpha-23）。其他 Rust 代码零改动。其他"v0.2 keeps the backend frozen"约束保留。

**Frontend 完成度**:
- ✅ Phase A — chat-view Preact split (alpha-16)
- ✅ Phase B1/B2 — sessions-list + sidebar Preact split (alpha-17)
- ✅ Phase B2 — chat-input form Preact split (alpha-18)
- ✅ main.ts cleanup, lib helpers extracted (alpha-19)
- ✅ Phase B — 16 shortcuts modal + 17 splash screen (alpha-20)
- ✅ Phase B3 — 06 first-run welcome + 07 no-network cards (alpha-21)
- ✅ Phase B4 — 18 error block + fatal banner (alpha-22)
- ✅ Phase C — Step 9 mock-tauri.js + playwright pixel verification (alpha-22)
- ✅ Manual Tauri fixes — 4 bugs from manual verification (alpha-23)
- ✅ Design tokens + bubble layout + 4 manual fixes (alpha-24)
- ✅ **CRITICAL** user bubble right-alignment (alpha-25)
- ✅ Share-hash no-match toast fix (alpha-26)

**Outstanding (next)**:
- 🚧 v0.2 UI 第二轮改造 — 按设计稿深度像素级比对
- 🚧 Tag `v0.2-beta` push + GitHub Actions CI release
- 🚧 v0.2.0 stable tag + post-beta checklist (from HANDOFF.md)

---

## 关键技术约束（违反要回退重做）

### 1. 后端零改动原则（v0.2 范围）

所有 Tauri command 已实现并测试通过。v0.2 只动前端 + 1 个 migration（设置页新增字段）。

**后端已实现的 command（不要重新实现）**：
- `session_*`（create / get / list / search / update / delete / touch）
- `persona_*`（get / list / update）
- `token_stats`
- `export_session_markdown / json`
- `backup_create / verify / restore`（AES-256-GCM + Argon2id）
- `db_config_get / set`（设置页用这个存新字段）

**唯一允许的后端改动**：Phase 7 给 `config` 表加新 key 时写 1 个 migration。其他 Rust 代码不动。

### 2. CSS / 主题系统

- v0.1.5 的 `src/styles.css` 用 `:root` + `@media (prefers-color-scheme: dark)` 已经是双主题
- v0.2 起迁 Tailwind，**但 CSS 变量保留作为 token 来源**（双主题切换由 CSS 变量驱动）
- **不要硬编码颜色**，全部用 Tailwind class（颜色从 CSS 变量映射）
- alpha-24 起所有 dark-mode `@media (prefers-color-scheme)` 改 `.dark` class toggle
- alpha-24 起设计 token 在 `:root` + `.dark`，所有下游 var(--xxx) 引用
- **v0.4.6 教训：`styles.css` 从未接入 `@tailwind` 指令 → Tailwind 工具类
  （`flex`/`text-sm`/`bg-red-100`/shadcn Card/Button 的 `bg-card` 等）在 dist
  CSS 里 0 命中，全是死样式！** 新 UI 一律手写 `styles.css` 类 + `var(--*)`；
  shadcn Card/Button/Input 勿再用于新 surface（主聊天/设置页都是手写类）。

### 3. 设计还原度

- 每个 Phase 结束都要做"像素级对比"：Playwright 截图 vs 设计师 SVG，差异 < 5px
- 20 张 SVG 在 `D:\work\workspace\MiniMax\projects\hermes-tray-notes\assets\svg-pages\`
- 设计要求清单：`hermes-tray-UI设计要求.md`（同目录）

### 4. 用户截图暴露的硬性要求（绝对不能漏）

- ✅ 备份 modal 用**分离卡片式入口**（不再用 tab，绕开 CSS bug）
- ✅ 恢复操作**双重确认**：勾选 + 5s 倒计时按钮
- ✅ Token 统计用 **￥（人民币）**，不用 $
- ✅ 国内模型定价要加（qwen / kimi / ernie / doubao / glm / deepseek-cn），不能 fallback to USD
- ✅ 密码字段**眼睛图标 + 强度条**
- ✅ 危险操作必须**二次确认** + **视觉警示**（红色描边按钮，不实心红）

---

## v0.2 Manual Verification 教训（alpha-23 ~ alpha-26）

> 这 4 条是从 alpha-23~26 manual Tauri 验证里抠出来的可复用教训。**新功能
> 验收前先扫一遍**避免重复踩坑。

### 教训 ① 像素级 design 比对必须先确认左右 / 上下

**踩坑**：alpha-24 把 `.message.user` 写成 `align-self: flex-start`（左对齐），
但 design 01 SVG 实际是 user **右对齐**（iMessage 风格），assistant 在
左边带 avatar。**4 轮 CSS 改动才被用户用红框 + "左"/"右"标图纠正**。

**根因**：只看 chip 颜色不看**行的结构**（avatar 在哪边 + 哪边有 gap）。
SVG mockup 单一信号（chip 蓝）容易读反。

**防护**：
1. 改 bubble / 容器 alignment 之前，先把设计稿截图里 avatar 位置 / 文本
   起点 / chip 终点三个标记点用线标出来，确认 user 行 avatar 在哪一侧。
2. 用 image viewer 标注 "avatar side" + "chip side" 再写 CSS。

### 教训 ② Validator 函数不要 fold 不同 failure case

**踩坑**：`validateShareHash` 把 `no-match`（空 hash / 不匹配 `#share=`）
和 `decode-failed`（匹配但 base64 解码抛错）fold 成同一个
`{ reason: "decode-failed" }`，导致 `share-ui.ts` 在**每次冷启动**都弹
"URL 片段格式错误或已损坏"红 toast。

**根因**：上游 helper（`parseShareHash`）returns null 表示两种
case，下游 validator 不区分就一路传到 UI。

**防护**：
1. Validator 函数**先 pattern-test**，再调 decode。
2. 每个 distinct failure case 给独立 reason，UI 按 case 决定 toast /
   silently ignore / fallback。
3. 写 validator 之前列出"这个函数可能返回的所有状态"，确保 UI
   处理路径全覆盖。

### 教训 ③ Tauri WebView CSS cache ≠ Vite HMR

**踩坑**：alpha-25 改了 `align-self: flex-end`，HMR reload 后用户截图
仍左对齐。**原因是 Tauri WebView 不一定 reload 纯 CSS value 改动**
（HMR 检测到 Preact 组件没结构变化，可能跳过 style reload）。

**防护**：
1. CSS-only fix 让用户**Ctrl+Shift+R 强刷**而不是"再试一次"。
2. 如果强刷后还不生效，那才是真 bug。
3. v0.3 candidate: 在 dev mode 加一个 "DevTools toggle CSS cache" 按钮
   让用户能自己清。

### 教训 ④ Modal mount 必须 sync parent `.hidden` class

**踩坑**：同样的 bug 在 v0.2 命中了 3 个不同 modal：
- alpha-22 — shortcuts-modal-mount.tsx
- alpha-24 — confirm-modal-mount.tsx（session delete × 无反应）

**根因**：index.html 写 `<div id="confirm-modal" class="modal-overlay hidden">`，
Preact panel render 进 shell 但父级 `display: none` 没被同步。

**防护**：
1. 每个 `*-modal-mount.tsx` 必须 subscribe to its store + toggle parent
   `.hidden` class。
2. v0.3 candidate: 抽 helper `mountOverlay(store, root, view)` 包这套
   sync 逻辑，避免 4 处复制粘贴。

### 教训 ⑤ 安全修复必须验证它落在**活链路**上（死模块回归，2026-11-29）

**踩坑**：P10 markdown sanitize 修了两次都"全绿"（单测 17/17 过、tsc
干净）但真机碎图依旧。第三次追查才发现：v0.3.0 P1-10 的 DOMPurify
修复和第一次 P10 修复都打在 `src/formatMessage.ts` —— 一个只被自己
测试 import 的**死模块**（alpha-16/17 Preact 拆分时活路径切到
`lib/chat-formatters.ts`，镜像被遗忘）。真机的 formatMessage 自拆分起
就是裸 `marked.parse`，零 sanitize，只有 CSP 兜底了两年。

**根因**：
1. 拆分时留了镜像模块没删，安全修复对着"看起来该改的文件名"下手；
2. 测试只覆盖死模块（连 import 链都没测活路径）；
3. 修复后没有验证 bundle 里的确有修复（同源码重建 hash 不变 =
   改的是死代码的第一信号）。

**防护**：
1. 修 bug 前先从**调用点**反向追 import（谁 re-export？谁 import？），
   确认目标文件在 bundle 里活着——`grep 'renderer:{html' dist/assets/*.js`
   或同源码重建比 hash 都行；
2. 安全/渲染类修复的测试必须从**活 import 链**入口（chat-view-store
   re-export）发起，不从"同名文件"发起；
3. 删除镜像/死模块而不是继续维护两份（`src/formatMessage.ts` 已删，
   唯一实现在 `lib/chat-formatters.ts`，测试经 chat-view-store 链路）。

---

## 不在本项目 Memory 的（避免污染跨项目决策）

- Cargo 配置 / Tauri release 流程 / cherry-pick bug 模式 → 已下沉到全局 agent memory
- 通用 Tauri 开发技巧 → 不记录，下次 session 自己读 Cargo.toml + lib.rs
- 教训 ①②③④ 通用部分（看 SVG 不读结构 / validator fold case / WebView cache / modal hidden sync）→ 跨项目 reusable，下沉到 Mavis agent memory

---

## References

- **设计要求**：`D:\work\workspace\MiniMax\projects\hermes-tray-notes\hermes-tray-UI设计要求.md`
- **验收报告**：`D:\work\workspace\MiniMax\projects\hermes-tray-notes\验收报告.md`
- **开发计划**：`D:\work\workspace\MiniMax\projects\hermes-tray-notes\开发计划.md`
- **设计稿 SVG**：`D:\work\workspace\MiniMax\projects\hermes-tray-notes\assets\svg-pages\01-20*.svg`
- **本轮 session 记录**：`HANDOFF.md` v0.2-alpha-23 → alpha-26 section