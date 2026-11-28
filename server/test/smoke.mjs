// Smoke test: starts the server on a throwaway home folder and checks the routes, the secret and
// that the public status page leaks nothing. No Sprite, no network needed (the connector checks
// simply fail). Run: node server/test/smoke.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SECRET = "smoke-secret-9f3a1c";
const CONNECTION = "conn_smoke_0a1b2c";
const REPO = "acme/private-smoke-repo";
const PORT = 20000 + Math.floor(Math.random() * 20000);
const server = join(dirname(fileURLToPath(import.meta.url)), "..", "server.mjs");

// A home folder with the three files the server needs and the skill files the doctor looks for.
const home = mkdtempSync(join(tmpdir(), "mrvideo-smoke-"));
mkdirSync(join(home, "mrvideo"), { recursive: true });
writeFileSync(join(home, "mrvideo", "secret"), SECRET);
writeFileSync(join(home, "mrvideo", "config.json"), JSON.stringify({ connectionId: CONNECTION, uploadBase: "http://127.0.0.1:9/none", allowedRepos: [REPO] }));
const skill = join(home, "skills", "flutter-mr-video");
for (const file of ["SKILL.md", "bin/mrvideo.mjs", "bin/music.sh", "templates/demo_runner.dart", "templates/demo_stage.dart", "templates/demo_director.dart", "templates/demo_app.dart.tmpl"]) {
  mkdirSync(dirname(join(skill, file)), { recursive: true });
  writeFileSync(join(skill, file), "");
}

const child = spawn(process.execPath, [server], { env: { ...process.env, MRVIDEO_HOME: home, PORT: String(PORT) }, stdio: "pipe" });
let output = "";
child.stdout.on("data", (c) => (output += c));
child.stderr.on("data", (c) => (output += c));

const url = (path) => `http://127.0.0.1:${PORT}${path}`;
const post = (path, body, headers = {}) => fetch(url(path), { method: "POST", headers: { "content-type": "application/json", ...headers }, body });

let failed = false;
try {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(url("/healthz"))).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }

  const health = await fetch(url("/healthz"));
  assert.equal(health.status, 200, "healthz");
  assert.equal((await health.json()).ok, true);

  const page = await (await fetch(url("/"))).text();
  assert.match(page, /Flutter MR Video Agent/);
  assert.match(page, /Doctor: the skill/);

  const json = await (await fetch(url("/status.json"))).json();
  assert.ok(json.groups.length >= 5, "status.json has the groups");
  const skillItem = json.groups.find((g) => g.name === "Doctor: the skill").items[0];
  assert.equal(skillItem.state, "ok", "the doctor finds the skill files");

  // The page is public: it must not carry the secret, the connector id or the repository name.
  const everything = page + JSON.stringify(json);
  for (const secret of [SECRET, CONNECTION, REPO, "acme"]) assert.ok(!everything.includes(secret), `the public page leaks ${secret}`);

  assert.equal((await fetch(url("/nothing"))).status, 403, "unknown route needs the secret");
  assert.equal((await post("/jobs", "{}")).status, 403, "POST /jobs without the secret");
  assert.equal((await post("/jobs", "{}", { "x-webhook-secret": "wrong" })).status, 403, "POST /jobs with a wrong secret");

  const auth = { "x-webhook-secret": SECRET };
  assert.equal((await post("/jobs", "not json", auth)).status, 400, "invalid json");
  assert.equal((await post("/jobs", JSON.stringify({ repo: "other/repo", number: 1 }), auth)).status, 400, "repository not allowed");
  assert.equal((await post("/jobs", JSON.stringify({ repo: REPO, number: 0 }), auth)).status, 400, "number must be a positive integer");
  assert.equal((await fetch(url("/jobs/00000000-0000-0000-0000-000000000000"), { headers: auth })).status, 404, "unknown job");

  console.log("smoke test: all checks passed");
} catch (error) {
  failed = true;
  console.error("smoke test FAILED:", error.message);
  console.error("server output:\n" + output);
} finally {
  child.kill();
  rmSync(home, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
