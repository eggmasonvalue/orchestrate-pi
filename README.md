# orchestrate-pi

An [Agent Skill](https://agentskills.io) that lets any shell-capable coding agent (Antigravity CLI, Claude Code, Codex, Cursor, etc.) orchestrate the [`pi`](https://pi.dev) CLI directly—covering live capability discovery, one-shot print mode, structured JSON streaming, bidirectional RPC control, cross-model delegation, resumable sessions, and parallel workers.

## Why this skill

- **True zero-LLM-call capability discovery (`scripts/inspect.ts`)**: Every Pi installation has a different set of custom extension tools (web search, subagents, codemode, etc.), skills, MCP servers, and trust settings—and Pi has no built-in `--list-tools` flag. The bundled 80-line read-only extension runs inside `pi` with zero LLM calls (~1s) and outputs exact live JSON for active/inactive tools, loaded skills (including `auto: false` skills that only fire via explicit `/skill:<name>`), prompt templates, extension commands, default model, and `projectTrusted` status—while respecting any flags (`--approve`, `--tools`, `--no-mcp`, `--agent-dir`, `cwd`).
- **Unhobbled by design**: Built around [unhobbling agent harnesses](https://claude.dev/blog/unhobbling-agent-harnesses/)—no narrow wrapper scripts, no rigid org-chart subagent roles, no mandatory delegation rules, no verification rituals, and no `CRITICAL`/`MUST` prompt boosters. `SKILL.md` stays at 59 lines of verified, non-obvious Pi mechanics and traps (PTY behavior with `--mode text`, non-TTY stdin pipe hangs, JSON mode's `0`-exit-code trap on assistant errors, headless project-trust silent skips, `--tools` allowlist vs delta rules, and `-c` concurrency races).
- **Progressive disclosure**: Deep `--mode json` event schemas and `--mode rpc` wire protocol commands live in `references/json-and-rpc.md`, loaded only when an agent actually uses streaming or RPC control.

## Contents

- `SKILL.md` — Concise skill instructions loaded on invocation (59 lines).
- `scripts/inspect.ts` — Read-only Pi extension for zero-LLM-call live introspection of tools, skills, commands, and project trust.
- `references/json-and-rpc.md` — Disclosed wire reference for `--mode json` event streams and `--mode rpc` bidirectional control.

## Installation

Place this repository in your agent's skills directory (for example `~/.agents/skills/orchestrate-pi` or `.agents/skills/orchestrate-pi`):

```bash
git clone https://github.com/eggmasonvalue/orchestrate-pi.git ~/.agents/skills/orchestrate-pi
```

Requires [`pi`](https://pi.dev) on `PATH`.

## License

MIT
