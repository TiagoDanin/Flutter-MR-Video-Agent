// One run of Claude Code on the app folder, and what the server checks in its answer.
import { join } from "node:path";

import { CLAUDE_TIMEOUT_MS, claudeToken, EFFORT, HOME, MODEL, ROOT } from "./config.mjs";
import { sh } from "./shell.mjs";

// The last JSON line of `--output-format json` output, or null.
function parseReport(stdout) {
  const line = stdout.trim().split("\n").filter((l) => l.startsWith("{")).pop();
  try {
    return line ? JSON.parse(line) : null;
  } catch {
    return null;
  }
}

// Claude edits tool/demo_video/demo_app.dart in `appDir`. It may read and write the project,
// but it cannot run commands, and it is denied reading the server's own folder (secret, token).
// Throws when Claude fails, reports an error (for example the subscription limit), or an Opus model answers.
export async function askClaude(job, appDir, prompt) {
  const result = await sh(
    job,
    "claude",
    [
      "-p", prompt,
      "--model", MODEL, "--effort", EFFORT, "--output-format", "json", "--no-session-persistence",
      "--permission-mode", "acceptEdits", "--allowedTools", "Read,Glob,Grep,Edit,Write", "--max-turns", "40",
      "--disallowedTools", `Read(/${join(ROOT, "**")}),Read(/${join(HOME, ".claude", "**")})`,
    ],
    {
      cwd: appDir,
      timeoutMs: CLAUDE_TIMEOUT_MS,
      env: { ...process.env, CLAUDE_CODE_OAUTH_TOKEN: claudeToken(), ANTHROPIC_MODEL: MODEL },
    },
  );

  // Exit code 1 with a JSON report is how Claude Code says the subscription limit was hit.
  if (result.code !== 0) {
    const said = /"result":"([^"]{0,200})/.exec(result.stdout)?.[1];
    throw new Error(`claude exited with code ${result.code}${said ? `: ${said}` : ""}`);
  }

  const report = parseReport(result.stdout);
  if (!report) return;
  if (report.is_error) throw new Error(`claude reported: ${String(report.result).slice(0, 200)}`);

  const models = Object.keys(report.modelUsage ?? {});
  job.claude = { models, costUsd: (job.claude?.costUsd ?? 0) + (report.total_cost_usd ?? 0) };
  if (models.some((m) => /opus/i.test(m))) throw new Error(`unexpected model used: ${models.join(", ")}`);
}
