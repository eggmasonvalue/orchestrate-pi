# Pi JSON Event Stream & RPC Reference

Use this reference when running `pi --mode json` or `pi --mode rpc`.

## Framing and process I/O (both modes)

- **Strict LF JSONL**: every record is one JSON object terminated by `\n`. Split records strictly on LF (`\n`) and strip an optional trailing `\r`.
- **Avoid generic line readers that split on Unicode line/paragraph separators**: Node.js `readline` splits on `U+2028` and `U+2029`, which are valid inside JSON strings and will corrupt records. Use a binary/UTF-8 byte decoder splitting on `\n` (in Python, binary `stdout.readline()` splits only on `\n`).
- **Drain stdout continuously**: Pi respects stdout backpressure; a consumer that stops reading can stall the child process once the pipe buffer fills.
- **Streams**: stdout is strictly reserved for protocol JSONL; diagnostics and logs go to stderr.

---

## JSON Event Stream (`--mode json`)

```bash
pi --mode json --no-session "Inspect src/ and summarize entrypoints" </dev/null
```

### Record sequence and completion boundary

1. First record is the session header:
   ```json
   {"type":"session","version":3,"id":"...","timestamp":"...","cwd":"/path"}
   ```
2. Session events follow: `agent_start`, `turn_start`, `message_start`, `message_update`, `message_end`, `tool_execution_start`, `tool_execution_update`, `tool_execution_end`, `turn_end`, `agent_end`, `agent_settled`.
3. **Completion boundary**: `agent_end` (`messages`, `willRetry`) closes one low-level run; automatic retries, compaction/overflow recovery, or queued work can still follow. **`agent_settled`** (`aborted`) marks the end of all automatic work.

### Detecting failures (exit-code trap)

In JSON mode, a failed or aborted assistant turn emits normally on stdout and exits with status `0` (Pi exits nonzero only if the invocation itself throws). Check the stream:

- Inspect the final assistant `message_end.message`:
  - `stopReason`: `"stop"` | `"length"` | `"toolUse"` | `"error"` | `"aborted"` | `"deferred"`
  - `errorMessage`: present on error
  - `usage`: `{input, output, cacheRead, cacheWrite, reasoning?, totalTokens, cost: {...}}` (`reasoning` is already included in `output`)
- Inspect `agent_settled.aborted` (`true` if aborted).

### Reconstructing streaming messages

- `message_update` records are **delta-only** (no cumulative `partial` snapshots). They carry `usage` and `assistantMessageEvent` (`text_start`/`text_delta`/`text_end`, `thinking_start`/`thinking_delta`/`thinking_end`, `toolcall_start`/`toolcall_delta`/`toolcall_end`, keyed by `contentIndex`).
- Buffer deltas for live progress, then treat `text_end`/`toolcall_end` and especially **`message_end.message`** as the authoritative final data.

### Tool, compaction, and retry events

- `tool_execution_start`: `{toolCallId, toolName, args}`
- `tool_execution_update`: `{toolCallId, toolName, args, partialResult}`
- `tool_execution_end`: `{toolCallId, toolName, result, isError, durationMs}`
- `compaction_start` (`reason`: `"manual" | "threshold" | "overflow"`) / `compaction_end` (`result?`, `aborted`, `willRetry`, `errorMessage?`)
- `auto_retry_start` (`attempt`, `maxAttempts`, `delayMs`, `errorMessage`) / `auto_retry_end` (`success`, `attempt`, `finalError?`)

### Quick extraction with `jq`

Extract the final assistant message's stop reason, error, usage, and text from an `events.jsonl` file:

```bash
jq -s '
  (map(select(.type == "message_end" and .message.role == "assistant")) | last | .message) as $m
  | {
      stopReason: $m.stopReason,
      error: $m.errorMessage,
      usage: $m.usage,
      text: ($m.content | map(select(.type == "text") | .text) | join("\n"))
    }
' events.jsonl
```

---

## RPC Mode (`--mode rpc`)

Long-lived subprocess controlled by newline-delimited JSON commands on stdin, emitting `response` records and session events on stdout.

```bash
pi --mode rpc --no-session --offline -ne
```

### Startup and correlation rules

- Normal CLI options (`--model`, `--thinking`, `--tools`, `--session-id`, `--session-dir`, `--no-session`, `--approve`, `-ne`, `--offline`, etc.) apply at startup.
- **No `@file` args and no session header**: RPC rejects `@path` CLI arguments (send text and optional base64 `images` via `prompt` commands) and does not emit the initial `session` header record (call `get_state` if you need `sessionId` / `sessionFile`).
- **Correlate by `id`**: attach a unique string `id` to every command. Responses echo `id` (`{"id":"req-1","type":"response","command":"...","success":true,"data":{...}}`). Commands execute asynchronously, so match by `id`, not arrival order.
- **`prompt` disposition**: a `success: true` response to `prompt` means acceptance, not completion. Check `data.disposition`:
  - `"started"` / `"queued"` — continue reading events until `agent_settled`.
  - `"handled"` — consumed immediately by a command/handler; no run started, so do not wait for `agent_settled`.
- **Prompting while streaming**: calling `prompt` during an active run requires `"streamingBehavior": "steer" | "followUp"`, or it returns `success: false`.
- **Extension UI**: interactive extensions can emit `extension_ui_request` records expecting an `extension_ui_response`. Pass `-ne` (or exclude interactive extensions) when running unattended without a UI handler.
- **Orderly shutdown**: close stdin (EOF) or send `SIGTERM` and wait for Pi to dispose and exit cleanly. A second signal forces immediate exit.

### Essential RPC commands

| Command | Payload fields | Purpose |
|---|---|---|
| `prompt` | `message`, `images?`, `streamingBehavior?` (`"steer" \| "followUp"`) | Start a run or queue a prompt; accepts `/skill:name` and `/template` |
| `steer` | `message`, `images?` | Interrupt/redirect after current tool calls finish, before the next LLM turn |
| `follow_up` | `message`, `images?` | Queue a message to run after the agent finishes its current work |
| `abort` | — | Abort the active operation and wait until idle (`clear_queue` first if you also want queued messages dropped) |
| `clear_queue` | — | Drop and return queued `steering` and `followUp` messages |
| `get_state` | — | Return `model`, `thinkingLevel`, `isStreaming`, `sessionId`, `sessionFile`, `sessionName`, `messageCount` |
| `get_last_assistant_text` | — | Return `{text}` of the last assistant message with text (skips aborted/tool-only turns) |
| `get_messages` | — | Return active conversation messages |
| `get_entries` | `since?` | Return append-order session entries + `leafId`; pass previous `leafId` as `since` for durable incremental polling |
| `get_session_stats` | — | Return token totals, cost, message/tool counts, and `contextUsage` |
| `set_model` | `provider`, `modelId` | Switch model live |
| `set_thinking_level` | `level` | Change thinking effort live (`off`..`max`) |
| `get_available_models` | — | List configured models |
| `get_available_thinking_levels` | — | List supported thinking levels for current model |
| `compact` | `customInstructions?` | Manually compact conversation context |
| `new_session` / `switch_session` / `fork` / `clone` | `parentSession?` / `sessionPath` / `entryId` / — | Manage session lifecycle within one process |
| `set_session_name` | `name` | Rename the active session |

`images` entries use `{"type":"image","data":"<base64>","mimeType":"image/png"}`.

### Minimal Python RPC driver

```python
import json, subprocess

proc = subprocess.Popen(
    ["pi", "--mode", "rpc", "--no-session", "--offline", "-ne"],
    stdin=subprocess.PIPE,
    stdout=subprocess.PIPE,
)

def send(cmd):
    proc.stdin.write(json.dumps(cmd).encode("utf-8") + b"\n")
    proc.stdin.flush()

send({"id": "p1", "type": "prompt", "message": "Summarize the repo layout."})

last_msg = None
while line := proc.stdout.readline():
    rec = json.loads(line)
    t = rec.get("type")
    if t == "response" and rec.get("id") == "p1":
        if not rec["success"] or rec.get("data", {}).get("disposition") == "handled":
            break
    elif t == "message_end" and rec["message"]["role"] == "assistant":
        last_msg = rec["message"]
    elif t == "agent_settled":
        break

proc.stdin.close()
proc.wait()
```
