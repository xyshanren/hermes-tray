// v0.2-alpha-16 — Chat view pure formatters.
//
// These helpers were originally inlined in src/main.ts. They have no
// side effects and don't touch the DOM, so they belong in src/lib/ for
// unit-test coverage (the messageBar + routingTrace test files already
// imported them from src/main.ts via the re-export below).
//
// Why a dedicated module instead of keeping them in main.ts:
//   - alpha-16 splits the chat view into a Preact component that imports
//     formatters directly (no need to plumb them through main.ts).
//   - alpha-17 will likely split the streaming chunk handler into a
//     helper; these formatters are the leaf layer it will consume.
//
// Backward compatibility: src/main.ts re-exports `formatMessageBar`,
// `formatRoutingTrace`, and `formatLatencyMs` from this module so the
// existing src/messageBar.test.ts + src/routingTrace.test.ts suites
// keep importing from src/main.ts without changes.

import { marked } from "marked";
import type { Tokens } from "marked";
// v0.4.1 P10 — isomorphic build so vitest+happy-dom works (the browser
// path inside the Tauri WebView is the same sanitizer surface).
import DOMPurify from "isomorphic-dompurify";
import { escapeHtml } from "./sanitize";

// 复刻 main.ts 顶层的 marked.setOptions (marked 是单例,setOptions 幂等;
// 这里也设一遍让本模块在测试里独立于 main.ts 的加载顺序)
marked.setOptions({
  breaks: true,
  gfm: true,
});

// v0.4.1 P10 — raw HTML in assistant markdown renders as **literal
// text**, never as tags. 2026-11-29 MSI re-verification still showed a
// broken-image icon for the `<img src=x onerror=alert(1)>` echo — root
// cause: the v0.3.0 P1-10 DOMPurify fix (and the first v0.4.1 P10 fix)
// had landed in `src/formatMessage.ts`, a **dead module** only its own
// test imports. The live path is THIS module (chat-view.tsx →
// chat-view-store re-export → chat-formatters), which since the
// alpha-16/17 Preact split did `marked.parse` with **no sanitization
// at all** — only app-layer CSP kept the payloads inert. Now: raw HTML
// tokens are escaped at the marked renderer level (a malicious tag
// never exists as a tag; a model legitimately explaining HTML shows
// the real markup), and DOMPurify stays as defense-in-depth for
// markdown-generated attributes (href protocol allowlist etc.).
// Autolinks (`<https://…>`) are `link` tokens in marked, not `html`
// tokens, so real URLs still render as links. GFM task-list checkboxes
// are emitted by marked itself, not via html tokens.
marked.use({
  renderer: {
    // marked 18 passes either Tokens.HTML or Tokens.Tag here (both carry
    // the html source in `text`; Tag is the inline-tag variant and lacks
    // `pre`, which is why the parameter must be the union — tsc rejects
    // the narrower Tokens.HTML signature).
    html(token: Tokens.HTML | Tokens.Tag): string {
      return escapeHtml(token.text ?? "");
    },
  },
});

/**
 * DOMPurify config tuned for assistant markdown output:
 *
 * - ALLOWED_TAGS: standard markdown tags + hljs <span class="hljs-...">
 *   wrapping + GFM table cells. <img>, <iframe>, <form>, <button> are
 *   NOT in the list so DOMPurify strips them (belt-and-suspenders — raw
 *   HTML tokens are already escaped above and never reach this stage
 *   as tags).
 *
 * - ALLOWED_ATTR: only class (for hljs theming) + href + target + rel
 *   on anchors + type/checked/disabled for GFM task lists. No `style`,
 *   no event handlers, no `src`.
 *
 * - ALLOWED_URI_REGEXP: protocol allowlist — http / https / mailto.
 *   Blocks javascript:, data:, file:, vbscript:.
 */
const PURIFY_CONFIG = {
  ALLOWED_TAGS: [
    "p", "br", "hr",
    "h1", "h2", "h3", "h4", "h5", "h6",
    "strong", "em", "b", "i", "u", "s", "del", "ins", "mark", "small",
    "ul", "ol", "li",
    "blockquote",
    "code", "pre",
    "a",
    "table", "thead", "tbody", "tfoot", "tr", "th", "td",
    "span",  // highlight.js uses <span class="hljs-...">
    "input", // GFM task list: `- [ ]` / `- [x]` → <input disabled type="checkbox">
  ],
  ALLOWED_ATTR: ["class", "href", "target", "rel", "type", "checked", "disabled"],
  ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto):)/i,
  // KEEP_CONTENT: keep text inside stripped tags (so stripped markup
  // doesn't swallow neighbouring text). Raw HTML never survives to this
  // stage as tags anyway (renderer-level escape above).
  KEEP_CONTENT: true,
};

/**
 * Render an assistant message body as **safe** HTML. The canonical
 * markdown pipeline for the chat view (chat-view.tsx renders its return
 * value via dangerouslySetInnerHTML).
 *
 * Regression note (2026-11-29): DO NOT move this implementation back
 * into a "cleaner" mirror module — `src/formatMessage.ts` used to be a
 * mirror whose only importer was its own test file, and both the
 * v0.3.0 P1-10 DOMPurify fix and the first v0.4.1 P10 fix landed there
 * while the live path (this module) silently regressed to unsanitized
 * `marked.parse`. One pipeline, one home.
 */
export function formatMessage(content: string): string {
  return DOMPurify.sanitize(marked.parse(content) as string, PURIFY_CONFIG);
}

/**
 * v0.1.5 S12: pure formatter for the per-turn CLI bar (💰 cost ·
 * ⏱ latency · 🛡 rule). The bar appears under each assistant message
 * so the user sees the per-turn routing cost at a glance.
 *
 * Pure function — tested in src/messageBar.test.ts (12 cases).
 */
export function formatMessageBar(args: {
  costUsd: number;
  elapsedMs: number | null;
  ruleId: string | null;
  costThresholdExceeded: boolean;
}): string | null {
  const parts: string[] = [];
  if (args.costUsd > 0) {
    parts.push(`💰 $${args.costUsd.toFixed(4)}`);
  }
  if (args.elapsedMs != null && args.elapsedMs > 0) {
    parts.push(`⏱ ${formatLatencyMs(args.elapsedMs)}`);
  }
  if (args.ruleId) {
    parts.push(`🛡 ${args.ruleId}`);
  } else if (args.costThresholdExceeded) {
    // Threshold was tripped but the agent didn't surface a rule_id —
    // surface the breach anyway so the user can see something fired.
    parts.push(`🛡 cost_threshold_exceeded`);
  }
  if (parts.length === 0) return null;
  return parts.join(" · ");
}

/**
 * DOM wrapper around `formatMessageBar`. Returns the
 * `<div class="message-bar">` element (with the `-warn` modifier when
 * the S12 cost-aware fallback flagged a budget overrun), or null when
 * the bar would be empty.
 *
 * Kept here (rather than in the Preact view) because the caller in
 * main.ts (finishStream) still appends the bar imperatively to the
 * message DOM during the streaming finalization path. alpha-17 will
 * move the append into the Preact component once streaming is fully
 * migrated.
 */
export function buildMessageBar(args: {
  costUsd: number;
  elapsedMs: number | null;
  ruleId: string | null;
  costThresholdExceeded: boolean;
}): HTMLElement | null {
  const text = formatMessageBar(args);
  if (text == null) return null;
  const div = document.createElement("div");
  div.className = "message-bar";
  if (args.costThresholdExceeded) div.classList.add("message-bar-warn");
  div.textContent = text;
  return div;
}

/**
 * S14-agent: turn the routing_decision JSON blob into a one-line trace
 * for the stats modal. The agent pushes a structured dict like:
 *   { mode: "native" | "text", primary_provider, primary_model,
 *     resolved_provider, resolved_model, fallback_used, fallback_reason,
 *     fallback_provider, fallback_model }
 * We render the bits the user cares about and ignore unknown fields so
 * future agent-side additions don't break the UI.
 *
 * Pure function — tested in src/routingTrace.test.ts (8 cases).
 */
export function formatRoutingTrace(blob: string | null): string {
  if (!blob) return "";
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(blob) as Record<string, unknown>;
  } catch {
    return "";
  }
  const mode = typeof parsed.mode === "string" ? parsed.mode : null;
  const provider = typeof parsed.resolved_provider === "string" ? parsed.resolved_provider : null;
  const model = typeof parsed.resolved_model === "string" ? parsed.resolved_model : null;
  const fallbackUsed = parsed.fallback_used === true;
  const fallbackReason = typeof parsed.fallback_reason === "string" ? parsed.fallback_reason : null;
  const fallbackProvider = typeof parsed.fallback_provider === "string" ? parsed.fallback_provider : null;
  if (fallbackUsed && fallbackProvider) {
    return `vision fallback: ${provider}/${model} (primary ${fallbackReason ?? "unavailable"})`;
  }
  if (mode && provider) {
    return `vision ${mode}: ${provider}/${model}`;
  }
  return "";
}

/** S14-agent: render elapsed_ms as a human latency string. */
export function formatLatencyMs(ms: number | null): string {
  if (ms == null || ms < 0) return "";
  if (ms < 1000) return `${ms}ms`;
  const s = (ms / 1000).toFixed(1);
  return `${s}s`;
}