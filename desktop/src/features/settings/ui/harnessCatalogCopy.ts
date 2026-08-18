/**
 * Curated one-line descriptions for harness catalog entries.
 *
 * Content policy (agreed in the BYOH UX thread): exactly ONE neutral,
 * vendor-sourced category sentence per entry — what kind of tool it is —
 * with provenance cited inline. No feature inventories, no marketing
 * superlatives, no volatile model/provider claims. Operational setup copy
 * (status, hints) stays generated from runtime state, never hand-authored
 * here. Research: ~/.buzz/RESEARCH/BYOH_CATALOG_IA.md.
 */

const HARNESS_DESCRIPTIONS: Record<string, string> = {
  // Built-in runtimes.
  "buzz-agent": "Hlink 的内置 agent 运行时,随应用打包。",
  // Source: https://code.claude.com/docs/en/overview — "Claude Code is an
  // agentic coding tool" that lives in the terminal.
  claude: "Anthropic 的代理式编码工具,在终端中运行。",
  // Source: https://developers.openai.com/codex — "Codex is OpenAI's coding
  // agent".
  codex: "OpenAI 的编码 agent,通过 codex-acp 适配器连接。",
  // Source: https://block.github.io/goose/ — "an open source, extensible AI
  // agent".
  goose: "Block 的开源、可扩展 AI agent。",

  // Bundled presets — sources per RESEARCH/BYOH_CATALOG_IA.md.
  // Source: https://cursor.com/docs/cli/acp
  cursor: "Cursor 的编码 agent,通过其 ACP 服务器连接到 Hlink。",
  // Source: https://github.com/can1357/oh-my-pi
  omp: "带有集成开发工具的终端编码 agent。",
  // Source: https://build.x.ai (docs unavailable during research; kept
  // deliberately conservative).
  grok: "xAI 的编码 agent,通过其 ACP 入口连接到 Hlink。",
  // Source: https://github.com/anomalyco/opencode
  opencode: "一个开源的编码 agent。",
  // Sources: https://github.com/MoonshotAI/kimi-cli,
  // https://moonshotai.github.io/kimi-cli/en/
  kimi: "用于软件开发和命令行任务的终端编码 agent。",
  // Sources: https://ampcode.com, https://ampcode.com/manual
  amp: "可在任何地方运行的编码 agent 和开发环境。",
  // Sources: https://github.com/NousResearch/hermes-agent,
  // https://hermes-agent.nousresearch.com/docs/
  hermes: "来自 Nous Research 的通用 AI agent。",
  // Sources: https://github.com/openclaw/openclaw,
  // https://docs.openclaw.ai/start/getting-started
  openclaw: "可在你自己的设备上运行的个人 AI 助手。",
};

/**
 * One neutral sentence describing the harness, or null for entries we don't
 * curate (customs, unknown ids). Callers must render nothing rather than
 * invent copy.
 */
export function harnessDescription(id: string): string | null {
  return HARNESS_DESCRIPTIONS[id.trim().toLowerCase()] ?? null;
}
