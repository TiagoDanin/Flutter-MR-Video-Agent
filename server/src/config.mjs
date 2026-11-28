// Paths, constants and the files the server cannot run without.
//
// On the Sprite everything lives under the home folder:
//   ~/mrvideo/secret        webhook secret
//   ~/mrvideo/config.json   { "connectionId", "uploadBase", "allowedRepos": ["owner/name"] }
//   ~/mrvideo/claude_token  Claude Code token (optional here, the status page reports it)
//   ~/skills                the skill
//   ~/work                  the code of the pull request being filmed, deleted after each job
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

// MRVIDEO_HOME and PORT exist so the server can be tried on a laptop (see test/smoke.mjs).
export const HOME = process.env.MRVIDEO_HOME ?? homedir();
export const PORT = Number(process.env.PORT ?? 8080);

export const ROOT = join(HOME, "mrvideo");
export const JOBS = join(ROOT, "jobs");
// The repository code lives outside ROOT: Claude is denied reading ROOT (secret, token).
export const WORK = join(HOME, "work");
export const CLI = join(HOME, "skills/flutter-mr-video/bin/mrvideo.mjs");

export const SECRET = readFileSync(join(ROOT, "secret"), "utf8").trim();
export const CONFIG = JSON.parse(readFileSync(join(ROOT, "config.json"), "utf8"));

// The Claude Code token stays in this process and goes only to `claude`,
// never to flutter test nor to anything else that runs the pull request's code.
const TOKEN_FILE = join(ROOT, "claude_token");
// Read on every use, so a token written after the server started works without a restart.
export const claudeToken = () => (existsSync(TOKEN_FILE) ? readFileSync(TOKEN_FILE, "utf8").trim() : "");

// Always Sonnet 5.5 at low effort. Never Opus: a job that reports an Opus model fails.
export const MODEL = "claude-sonnet-5-5";
export const EFFORT = "low";

export const TTL_MS = 24 * 60 * 60 * 1000; // how long job records live
export const MAX_ATTEMPTS = 3; // scenario attempts per job
export const MAX_QUEUED = 5; // jobs allowed to wait
export const CLAUDE_TIMEOUT_MS = 15 * 60 * 1000;

// The one comment the server owns on a pull request. It is found again by this marker and edited.
export const MARKER = "<!-- mr-video -->";
export const BOT = /\[bot\]|dependabot|renovate|github-actions/i;

export function prepare() {
  process.env.PATH = `${join(HOME, "flutter/bin")}${delimiter}${process.env.PATH}`;
  mkdirSync(JOBS, { recursive: true });
  rmSync(WORK, { recursive: true, force: true });
  mkdirSync(WORK, { recursive: true });
}
