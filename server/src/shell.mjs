// Runs a command for a job and writes everything it prints to the job's log.
import { spawn } from "node:child_process";
import { appendFileSync } from "node:fs";
import { join } from "node:path";

import { JOBS } from "./config.mjs";

const clip = (a) => (a.length > 80 ? `${a.slice(0, 80)}...` : a);

// Resolves with { code, tail, stdout }; it never rejects. `tail` is the last 6000 characters of output.
export function sh(job, command, args, { cwd, env, timeoutMs } = {}) {
  const logFile = join(JOBS, job.id, "log.txt");
  return new Promise((resolve) => {
    appendFileSync(logFile, `\n$ ${command} ${args.map(clip).join(" ")}\n`);
    const child = spawn(command, args, { cwd, env: env ?? process.env });
    let tail = "";
    let stdout = "";
    const keep = (chunk) => {
      appendFileSync(logFile, chunk);
      tail = (tail + chunk.toString()).slice(-6000);
    };
    child.stdout.on("data", (chunk) => {
      if (stdout.length < 2_000_000) stdout += chunk.toString();
      keep(chunk);
    });
    child.stderr.on("data", keep);
    const timer = timeoutMs
      ? setTimeout(() => {
          appendFileSync(logFile, `\n[timeout after ${timeoutMs / 1000}s]\n`);
          child.kill("SIGKILL");
        }, timeoutMs)
      : null;
    child.on("error", (error) => {
      keep(`spawn error: ${error.message}\n`);
      resolve({ code: 127, tail, stdout });
    });
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      resolve({ code: code ?? 1, tail, stdout });
    });
  });
}
