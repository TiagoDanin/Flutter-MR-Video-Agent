// The HTTP routes.
//
//   GET  /             public status page (a doctor: skill, connectors, Claude Code)
//   GET  /status.json  the same data as JSON
//   GET  /healthz      public liveness probe
//   POST /jobs         {repo, number, sha}   needs X-Webhook-Secret   -> 202 {id}
//   GET  /jobs/:id     job state (no code)   needs X-Webhook-Secret
import { timingSafeEqual } from "node:crypto";
import http from "node:http";

import { createStatus } from "../status/index.mjs";
import { gateway } from "./github.mjs";
import { CLAUDE_TOKEN, CONFIG, EFFORT, HOME, MODEL, SECRET } from "./config.mjs";
import { flags, jobs, queue } from "./store.mjs";
import { enqueue, isBusy } from "./worker.mjs";

const status = createStatus({
  home: HOME,
  config: CONFIG,
  claudeToken: CLAUDE_TOKEN,
  model: MODEL,
  effort: EFFORT,
  jobs,
  isBusy,
  queued: () => queue.length,
  gateway,
});

const send = (res, code, body) => {
  res.writeHead(code, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};

function authorized(req) {
  const given = Buffer.from(String(req.headers["x-webhook-secret"] ?? ""));
  const wanted = Buffer.from(SECRET);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

// Reads a small JSON body. Resolves null when it is not valid JSON.
function readJson(req) {
  return new Promise((resolve) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 4096) req.destroy();
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(body));
      } catch {
        resolve(null);
      }
    });
  });
}

async function createJob(req, res) {
  const input = await readJson(req);
  if (!input) return send(res, 400, { error: "invalid json" });
  const { repo, number } = input;
  if (!CONFIG.allowedRepos.includes(repo) || !Number.isInteger(number) || number < 1) {
    return send(res, 400, { error: "repository or number not allowed" });
  }
  const job = enqueue(repo, number);
  return job ? send(res, 202, { id: job.id }) : send(res, 429, { error: "queue is full" });
}

function route(req, res) {
  const url = new URL(req.url, "http://sprite");
  if (url.pathname === "/healthz") return send(res, 200, { ok: true, queued: queue.length, working: flags.working });

  // The status page is public and read only. It shows yes or no answers, never a secret.
  if (req.method === "GET" && url.pathname === "/") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    return res.end(status.page());
  }
  if (req.method === "GET" && url.pathname === "/status.json") return send(res, 200, status.json());

  // First line of defense: refuse without processing anything, so a bot visit costs milliseconds.
  if (!authorized(req)) return send(res, 403, { error: "forbidden" });

  if (req.method === "POST" && url.pathname === "/jobs") return void createJob(req, res);

  const match = /^\/jobs\/([0-9a-f-]{36})$/.exec(url.pathname);
  const job = match && jobs.get(match[1]);
  return job ? send(res, 200, job) : send(res, 404, { error: "not found" });
}

export function startHttp(port) {
  return http.createServer(route).listen(port, () => console.log(`mrvideo server on :${port}`));
}
