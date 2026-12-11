---
name: orchestrate-pi
description: Orchestrate the `pi` coding agent CLI from a shell—one-shot tasks, multi-turn resumable sessions, parallel workers, cross-model delegation, JSON event streaming, or bidirectional RPC control. Use whenever delegating work to `pi`, running `pi` non-interactively, fanning out subtasks across `pi` instances, or invoking another model/provider through `pi`.
disable-model-invocation: true
---

# Orchestrating Pi

`pi` is an autonomous coding agent with its own models, sessions, tools, skills, and MCP servers. Reach for it when it adds real leverage—another model or provider, an isolated context window for noisy or bulk work, parallel independent subtasks, or tools/skills/MCP installed in Pi—rather than delegating work you can finish faster directly.

`pi --help` is the authoritative flag reference for the installed version. Pi's `cwd` scopes `@path` resolution, project config (`.pi/`, `AGENTS.md`), tool path defaults, and session grouping.

## Discovering capabilities

Pi installations vary widely in installed extension tools, skills, MCP servers, and models. All discovery commands below make zero LLM calls:

- **Tools, skills, prompt templates, default model, and trust state** (bundled read-only extension `scripts/inspect.ts`, resolved relative to this skill's directory):
  ```bash
  pi -p --no-session --offline -e <skill-dir>/scripts/inspect.ts </dev/null
  ```
  Prints JSON with `cwd`, `projectTrusted`, `defaultModel`, `tools` (`name`, `active`, `exposure`, `source`, `description`), `skills` (`name`, `command`, `auto`, `scope`, `description`), and `prompts` (output scales with installed tools/skills—pipe through `jq` if you only need a subset). Accepts any Pi flag (`--approve`, `--tools`, `--no-mcp`, `--agent-dir`; omit `-ne` so discovered extensions load). Extension slash commands are deliberately omitted: Pi exposes no headless-safe metadata for them (`SlashCommandInfo` is only name/description/source/sourceInfo, and `registerCommand` has no mode flag), and in print/JSON mode (`hasUI` false) their TUI/dialog calls are no-ops—`pi -p "/cmd"` silently does nothing and exits 0. Use the extension's tools (in `tools`) instead; a human can list them via interactive autocomplete.
  - Skills with `auto: false` (`disable-model-invocation: true`) are hidden from Pi's automatic skill list—trigger them explicitly by prefixing the prompt with their `command` (e.g. `pi -p "/skill:name <request>" </dev/null`). Prompt templates (`/name`) expand the same way.
- **Authenticated models & readiness**: `pi --list-models [search]` (provider, ID, context window, max output, thinking, images) and `pi auth check --provider <provider> --json` (exit `0` ready, `1` not_ready, `2` invalid).
- **MCP server status & connection errors**: `pi mcp list --json`.

## Modes and invocation

| Mode | Command | Stdout | Exit code | Use when |
|---|---|---|---|---|
| Print | `pi -p ...` | Final assistant text (partial text + stderr warning on `length`) | Nonzero on `error`, `aborted`, or `length` | One-shot answer or file/command side effects |
| JSON | `pi --mode json ...` | LF-delimited JSONL events | `0` even on assistant `error`/`aborted` (inspect `message_end` & `agent_settled`) | Structured progress, usage telemetry, or reliable failure metadata |
| RPC | `pi --mode rpc ...` | Bidirectional JSONL over stdin/stdout | Long-lived until stdin EOF / SIGTERM | Mid-run steering, aborting, live model switching, or multi-turn control in one process |

- **Pass `-p` explicitly** for print mode; `--mode text` stays interactive when attached to a PTY (which some agent shells allocate).
- **Close stdin when passing prompts as arguments** (`</dev/null` in POSIX shells; `stdin=subprocess.DEVNULL` or `stdio: ["ignore", ...]` from scripts). On an open non-TTY pipe, Pi blocks waiting for EOF before starting.
- **Pipe multi-line or complex prompts via stdin** (`pi -p <<'EOF' … EOF`) or attach files/images with `@path` to avoid shell quoting bugs and Windows command-line length limits. Piped stdin is prepended to the first positional prompt, or serves as the prompt on its own.
- **Quote prompts as one argument** (extra positional arguments run sequentially as separate turns) and put `--` before any positional prompt that starts with `-`.
- **For `--mode json` or `--mode rpc`**, read [`references/json-and-rpc.md`](references/json-and-rpc.md) for event schemas, streaming reconstruction, RPC commands, and framing hazards.

## Controlling a run

- **Model and effort**: select with `--model provider/id:level` or `--model <pattern> --thinking <level>` (`off`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`; `--thinking` overrides `:level` and clamps to model capabilities). Control reasoning depth via `--thinking` rather than prompt urgency language.
- **Sessions**: Pi persists sessions under `~/.pi/agent/sessions/` by default.
  - `--no-session` for throwaway runs; `--session-id <id>` (alphanumeric start/end, chars `A-Za-z0-9._-`; benign stderr notice on first create) for deterministic multi-turn resume; `--fork <path|id>` (combinable with `--session-id <new-id>`) to branch into current `cwd`; `--session-dir <dir>` to isolate storage; `-n/--name <name>` to label.
  - Use explicit `--session-id` or `--no-session` in orchestrated/parallel runs—`-c`/`--continue` targets the latest session in `cwd` and races across concurrent instances.
  - `--session <path|id>` runs in the session's original `cwd`, whereas `--session-id` and `--fork` run in current `cwd`. Neither `--session-id` nor `--fork` can be combined with `--session`, `-c`, or `-r` (`--fork` also rejects `--no-session`).
- **Tools and MCP**:
  - `--tools` accepts either a **replacement allowlist** supporting `*` globs (e.g. `--tools read,grep,find,ls` for read-only inspection) or an **all-`+`/`-` delta** over defaults with exact names (e.g. `--tools +codemode,-write`)—the two forms cannot be mixed.
  - Plain `--tools` keeps MCP tools reachable unless an entry starts with `mcp__` (which filters MCP tools by pattern). Strip MCP completely with `--no-mcp` or `--exclude-tools 'mcp__*'`; disable all tools for pure text with `-nt`/`--no-tools`.
  - Use `--exclude-tools` to drop interactive or recursive extension tools surfaced by `inspect.ts` (such as user-prompt dialogs or nested subagent tools) during unattended runs.
- **Headless trust and startup isolation**:
  - Non-interactive modes cannot display the trust prompt, so untrusted project resources (`.pi/settings.json`, `.pi/mcp.json`, `.pi/extensions`, `.pi/skills`, `.pi/prompts`, `.pi/SYSTEM.md`, `.agents/skills`) are silently skipped unless you pass `-a`/`--approve` (or `-na`/`--no-approve` to decline explicitly). `AGENTS.md`/`CLAUDE.md` still load unless suppressed with `-nc`.
  - Combine `--offline` (skip startup network checks), `-ne` (disable discovered extensions; explicit `-e` still loads), `-ns`, `-np`, and `--no-mcp` for fast, predictable workers. Use `--append-system-prompt <text|path>` to add concise constraints without replacing Pi's coding prompt.

## Coordinating delegated work

- **Specify the goal, context, and completion criteria**—relevant paths, constraints, and what "done" looks like—and let Pi choose how to reach it.
- **Partition parallel writes**: run independent Pi processes concurrently via normal shell/process concurrency with disjoint write scopes (separate paths, separate git worktrees, or read-only toolsets).
- **Surface real limits**: size shell timeouts for multi-step coding work, and state any real wall-clock or scope budget in the prompt so Pi can pace itself instead of being cut off mid-edit.
- **Verify finished output and resume to fix**: check the completed result against your completion criteria; on failures or follow-ups, resume the same `--session-id` with the specific issue rather than discarding Pi's context.
