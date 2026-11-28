// The individual checks of the doctor. Each returns { state, detail } (or a list of them), where
// state is ok, warn, fail or pending. They give yes or no answers and counts, never a secret.
import { existsSync, readdirSync, readFileSync, statfsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { run } from "./util.mjs";

export function createChecks({ home, config, claudeToken: getToken, model, effort, gateway }) {
  async function tools() {
    const wanted = [
      ["ffmpeg", "ffmpeg", ["-version"], /version (\S+)/],
      ["ffprobe", "ffprobe", ["-version"], /version (\S+)/],
      ["git", "git", ["--version"], /version (\S+)/],
      ["Claude Code", "claude", ["--version"], /^(\S+)/],
    ];
    return Promise.all(
      wanted.map(async ([name, cmd, args, re]) => {
        const r = await run(cmd, args);
        const version = r.code === 0 ? re.exec(r.out.trim())?.[1] : null;
        return version ? { name, state: "ok", detail: `version ${version}` } : { name, state: "fail", detail: "not installed" };
      }),
    );
  }

  // A tiny real call to Claude Code. This is the only check that costs money, so the caller caches it for an hour.
  async function claude() {
    if (!getToken()) return { state: "fail", detail: "no token on the Sprite" };
    const r = await run(
      "claude",
      ["-p", "Reply with the single word: ok", "--model", model, "--effort", effort, "--no-session-persistence", "--output-format", "json"],
      { timeoutMs: 90_000, env: { ...process.env, CLAUDE_CODE_OAUTH_TOKEN: getToken() }, cwd: tmpdir() },
    );
    let report = null;
    try {
      report = JSON.parse(r.out.slice(r.out.indexOf("{")));
    } catch {}
    if (!report) return { state: "fail", detail: "Claude Code did not answer" };
    if (report.is_error) {
      const message = String(report.result).slice(0, 140);
      return { state: /limit/i.test(message) ? "warn" : "fail", detail: message };
    }
    return { state: "ok", detail: `authenticated, answers as ${Object.keys(report.modelUsage ?? {}).join(", ") || model}` };
  }

  // Can the OAuth connector read every allowed repository?
  async function github() {
    const repos = config.allowedRepos ?? [];
    const codes = await Promise.all(
      repos.map(async (repo) => {
        try {
          // The policy allows /repos/<repo>/*, so the probe asks for something below it.
          const res = await gateway(`/repos/${repo}/pulls?per_page=1`);
          await res.arrayBuffer();
          return res.status;
        } catch {
          return 0;
        }
      }),
    );
    const ok = codes.filter((c) => c === 200).length;
    if (repos.length && ok === repos.length) return { state: "ok", detail: `reads ${ok} of ${repos.length} allowed repositories` };
    const bad = [...new Set(codes.filter((c) => c !== 200))].join(", ") || "no repositories configured";
    return { state: "fail", detail: `${ok} of ${repos.length} repositories reachable (HTTP ${bad})` };
  }

  // Does the upload connector reach uploads.github.com? Only a real upload proves the token, so the
  // page adds when the last video went up.
  async function upload() {
    try {
      const res = await fetch(`${config.uploadBase}/user-attachments/assets`, { headers: { accept: "application/json", "user-agent": "mr-video" } });
      const text = (await res.text()).slice(0, 200);
      if (res.status === 401 || (res.status === 403 && /allowed list|not supported|forbidden/i.test(text))) {
        return { state: "fail", detail: `the gateway refused the call (HTTP ${res.status})` };
      }
      return { state: "ok", detail: "the connector reaches the upload host" };
    } catch {
      return { state: "fail", detail: "the upload host could not be reached" };
    }
  }

  function skill() {
    const dir = join(home, "skills", "flutter-mr-video");
    const files = ["SKILL.md", "bin/mrvideo.mjs", "bin/music.sh", "templates/demo_runner.dart", "templates/demo_stage.dart", "templates/demo_director.dart", "templates/demo_app.dart.tmpl"];
    const missing = files.filter((f) => !existsSync(join(dir, f)));
    return missing.length
      ? { state: "fail", detail: `${missing.length} of ${files.length} skill files are missing` }
      : { state: "ok", detail: `${files.length} skill files found` };
  }

  function flutter() {
    const versionOf = (dir) => {
      try {
        return JSON.parse(readFileSync(join(dir, "bin", "cache", "flutter.version.json"), "utf8")).frameworkVersion;
      } catch {
        return null;
      }
    };
    const found = [];
    const main = join(home, "flutter");
    if (existsSync(join(main, "bin", "flutter"))) found.push(versionOf(main) ?? "installed");
    try {
      for (const name of readdirSync(join(home, "sdk"))) {
        if (name.startsWith("flutter-")) found.push(name.slice("flutter-".length));
      }
    } catch {}
    return found.length
      ? { state: "ok", detail: `installed: ${found.join(", ")} (others are installed on demand from .fvmrc)` }
      : { state: "fail", detail: "Flutter is not installed" };
  }

  function disk() {
    try {
      const s = statfsSync(home);
      return { state: "ok", detail: `${((s.bavail * s.bsize) / 1e9).toFixed(0)} GB free` };
    } catch {
      return { state: "warn", detail: "unknown" };
    }
  }

  function configuration() {
    const repos = config.allowedRepos?.length ?? 0;
    return [
      { name: "Webhook secret", state: "ok", detail: "set" },
      { name: "Configuration", state: config.connectionId && config.uploadBase && repos ? "ok" : "fail", detail: repos ? `${repos} repositories allowed` : "no repositories allowed" },
      { name: "Claude Code token", state: getToken() ? "ok" : "fail", detail: getToken() ? "present (never shown)" : "missing" },
    ];
  }

  return { tools, claude, github, upload, skill, flutter, disk, configuration };
}
