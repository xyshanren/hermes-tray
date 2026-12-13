// v0.4.0 — Data training tier helper (Cat 4 借鉴 hermes-agent-cn
// hermes_cli/data_training_catalog.py 1:1 配对, 跟 mavis 9-03 12:44 拍
// "Cat 4 借鉴 + Cat 2 原创" 1:1 配对).
//
// 跟 plan §1.3 1:1 配对: 3 tier 分类 (国内 0 / 国外付费 1 / 国外训练免费 2)
// 跟 Sprint 16 档 C.3 hermes_cli/data_training_catalog.py 1:1 配对.
//
// 0 改 modelPicker.ts (跟 mavis "Cherry-pick split bug class" 1:1 配对
// 0 改现有 happy path), additive helper, mock 0 实际 IPC (跟 D.1 1:1 配对
// 0 调 hermes-agent-cn 后端).

/** 3 tier 分类 (跟 Sprint 16 档 C.3 §1.5 1:1 配对) */
export type TrainingTier = 0 | 1 | 2;

export interface TierProvider {
  /** Provider id (e.g. "deepseek", "openai"), 跟 hermes_cli/data_training_catalog
   *  `_DEFAULT_TIER_CATALOG` 1:1 配对 */
  id: string;
  /** 跟 hermes_cli/data_training_catalog `get_tier()` 1:1 配对 */
  tier: TrainingTier;
}

/** 默认 3 tier catalog (跟 hermes-agent-cn hermes_cli/data_training_catalog
 *  ._DEFAULT_TIER_CATALOG 1:1 配对, 跟 mavis 9-03 12:35 "国内方案" 1:1 配对)
 *
 *  同步源 (v0.4.2 钉死): WSL ~/hermes-agent-cn v0.23.1+cn.1 (af4ea2cc94)
 *  Sprint 16 档 C.3。v0.22 bump (a43a3da90e) 给 tier 0 补 17 个 provider id
 *  前缀 — 上表原 key 是规范名, 实际注册名对不上的一批 (Kimi 的 provider id
 *  是 moonshot 不是 kimi), 不补齐就会落默认 tier 1 误弹训练警告。
 *  gateway /v1/models 只广播虚拟模型名 (grep data_training 0 命中), live 同步
 *  等 agent-cn 端暴露方式确定; 在那之前以 dataTrainingTier.test.ts 的
 *  catalog pinning 测试防漂移 — 改这里必须同步改 agent-cn 源或改测试并注明。
 */
export const DEFAULT_TIER_CATALOG: Readonly<Record<string, TrainingTier>> = {
  // tier 0: 国内 (5 厂商, 0 警告)
  deepseek: 0,
  qwen: 0,
  glm: 0,
  minimax: 0,
  kimi: 0,
  // tier 0 补充: 上表的 key 是 **provider id 前缀**, 实际注册名对不上的一批
  // (2026-10-20 agent-cn 核对注记 1:1 镜像): Kimi 的 provider id 是 moonshot
  // (不是 kimi)、智谱是 zhipu、阿里是 alibaba/dashscope、火山是 volcengine、
  // 腾讯混元是 tencent、字节是 bytedance/seed —— 不补齐会落默认 tier 1,
  // 与"国内厂商不训练 user prompt"的意图相反。
  moonshot: 0,
  zhipu: 0,
  "zai-org": 0,
  alibaba: 0,
  dashscope: 0,
  volcengine: 0,
  doubao: 0,
  tencent: 0,
  hunyuan: 0,
  bytedance: 0,
  seed: 0,
  baidu: 0,
  ernie: 0,
  xiaomi: 0,
  stepfun: 0,
  siliconflow: 0,
  inclusionai: 0,
  // tier 1: 国外付费 (opt-out 默认, 0 警告)
  openai: 1,
  anthropic: 1,
  google: 1,
  openrouter: 1,
  // tier 2: 国外训练免费档 (Meta `-contributor` 等) — agent-cn 端不按 provider
  // 分档 (同一 provider 下付费档/免费档并存, 粒度在模型 id, 由
  // model_data_policy_guard 规则表判定), tray 静态 catalog 同样不列 tier 2 键。
};

/** 跟 hermes_cli/data_training_catalog.get_tier 1:1 配对 (mock, 0 实际 IPC) */
export function getProviderTier(provider: string): TrainingTier {
  if (!provider) return 1; // 0 provider → 默认 tier 1 (国外付费 0 警告)
  const lower = provider.toLowerCase();
  if (lower in DEFAULT_TIER_CATALOG) {
    return DEFAULT_TIER_CATALOG[lower];
  }
  return 1; // 0 已知 → 默认 tier 1 (跟 mavis "UX 倒退审计" 1:1 配对
  // 0 误警告打扰 user)
}

/** 跟 hermes_cli/data_training_catalog 1:1 配对判断是否需要警告
 *  (跟 plan §1.3 "tier 0 0 警告, tier 1-2 警告" 1:1 配对) */
export function requiresDataTrainingWarning(provider: string): boolean {
  return getProviderTier(provider) === 2;
}

/** 警告消息 (跟 plan §1.3 "弹警告气泡" 1:1 配对, 跟 upstream Meta contributor
 *  message 1:1 配对结构) */
export const DATA_TRAINING_WARNING_MESSAGE =
  "This provider uses your prompts and completions to train future models.\n" +
  "\n" +
  "Pricing is heavily discounted in exchange. Do NOT use it for\n" +
  "confidential, proprietary, personal, or otherwise sensitive data.\n" +
  "\n" +
  "Source: hermes-cli/data_training_catalog (跟 Sprint 16 档 C.3 1:1 配对).";
