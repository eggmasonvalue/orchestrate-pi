import { writeFileSync } from "node:fs";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

function firstLine(text?: string): string | undefined {
  if (!text) return undefined;
  const line = text.trim().split(/\r?\n/, 1)[0]?.trim();
  return line || undefined;
}

export default function (pi: ExtensionAPI) {
  let dumped = false;

  pi.on("session_shutdown", (_event, ctx) => {
    if (dumped) return;
    dumped = true;

    const active = new Set(pi.getActiveTools());
    const sysPrompt = ctx.getSystemPrompt?.() ?? "";

    const tools = pi.getAllTools().map((t) => ({
      name: t.name,
      active: active.has(t.name),
      exposure: t.exposure,
      source: t.sourceInfo?.source,
      description: firstLine(t.description),
    }));

    const commands = pi.getCommands();

    // Deliberately omit source:"extension" commands. SlashCommandInfo carries only
    // name/description/source/sourceInfo — Pi exposes no headless-safe vs TUI-only
    // metadata on RegisteredCommand or its listing — and in this print-mode context
    // (ctx.hasUI === false) such handlers' UI calls (custom/select/editor/notify/...)
    // are no-ops, so listing them invites silent no-op invocations via `pi -p "/cmd"`.
    // Their agent-usable surface is the tools above. Skills/prompts stay: both are
    // pure text expansion in prompt() in every mode.
    const skills = commands
      .filter((c) => c.source === "skill")
      .map((c) => {
        const name = c.name.replace(/^skill:/, "");
        return {
          name,
          command: `/${c.name}`,
          auto: sysPrompt.includes(`<name>${name}</name>`),
          scope: c.sourceInfo?.scope,
          description: firstLine(c.description),
        };
      });

    const prompts = commands
      .filter((c) => c.source === "prompt")
      .map((c) => ({
        command: `/${c.name}`,
        scope: c.sourceInfo?.scope,
        description: firstLine(c.description),
      }));

    const defaultModel = ctx.model
      ? {
          provider: ctx.model.provider,
          id: ctx.model.id,
          thinkingLevel: pi.getThinkingLevel(),
        }
      : null;

    const payload = {
      cwd: ctx.cwd,
      projectTrusted: ctx.isProjectTrusted(),
      defaultModel,
      tools,
      skills,
      prompts,
    };

    // Write directly to fd 1: Pi's print-mode output guard redirects process.stdout.write to stderr.
    writeFileSync(1, `${JSON.stringify(payload, null, 2)}\n`);
  });
}
