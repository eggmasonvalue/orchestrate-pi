# orchestrate-pi

An agent skill that teaches any shell-capable coding agent (Antigravity CLI, Claude Code, Codex, etc.) how to orchestrate the [`pi`](https://pi.dev) CLI directly—covering mode selection (`-p`, `--mode json`, `--mode rpc`), shell/stdin hazards, model and thinking selection, resumable and parallel sessions, tool/MCP filtering, and headless project trust.

## Contents

- `SKILL.md` — Primary skill instructions loaded on invocation.
- `scripts/inspect.ts` — Read-only Pi extension for zero-LLM-call introspection of live tools, skills (`auto` vs manual `/skill:<name>`), prompt templates, extension commands, and project trust state.
- `references/json-and-rpc.md` — Disclosed wire reference for `--mode json` event streams and `--mode rpc` bidirectional control.

## License

MIT — see [LICENSE](LICENSE).
