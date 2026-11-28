// Small helpers for the status page.
import { spawn } from "node:child_process";

export const MINUTE = 60_000;

export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// "34 min ago" from an ISO date.
export function ago(iso) {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 90) return `${s} s ago`;
  if (s < 5400) return `${Math.round(s / 60)} min ago`;
  return `${Math.round(s / 3600)} h ago`;
}

// Runs a command with a timeout. Resolves with { code, out } and never rejects.
export const run = (cmd, args, { timeoutMs = 8000, env, cwd } = {}) =>
  new Promise((resolve) => {
    const child = spawn(cmd, args, { env: env ?? process.env, cwd });
    let out = "";
    child.stdout.on("data", (c) => (out += c));
    child.stderr.on("data", (c) => (out += c));
    child.stdin.end();
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ code: 127, out: String(error.message) });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, out });
    });
  });

// A check runs in the background when its answer is older than `ttl`. The page never waits for it:
// it gets the last answer, or null the first time. With skipWhenBusy, a check that already has an
// answer is not refreshed while a job runs (the Claude Code check must not compete with a job).
export function createCache(isBusy) {
  const entries = new Map();
  return function cached(key, ttl, fn, { skipWhenBusy = false } = {}) {
    let entry = entries.get(key);
    if (!entry) entries.set(key, (entry = { value: null, at: 0, running: null }));
    const stale = Date.now() - entry.at > ttl;
    if (stale && !entry.running && !(skipWhenBusy && entry.value && isBusy())) {
      entry.running = fn()
        .then((value) => (entry.value = value))
        .catch(() => (entry.value = { state: "fail", detail: "the check crashed" }))
        .finally(() => {
          entry.at = Date.now();
          entry.running = null;
        });
    }
    return entry.value;
  };
}
