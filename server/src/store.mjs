// Job records: the in-memory map, the queue, and their state.json files.
import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { JOBS, TTL_MS } from "./config.mjs";

export const jobs = new Map();
export const queue = [];
// One job runs at a time. A shared object, so every module sees the same flag.
export const flags = { working: false };

const stateFile = (id) => join(JOBS, id, "state.json");

export function save(job) {
  job.updatedAt = new Date().toISOString();
  writeFileSync(stateFile(job.id), JSON.stringify(job));
}

// Code never outlives a job: wipe leftovers, and fail jobs that a restart interrupted.
export function recover() {
  for (const id of readdirSync(JOBS)) {
    rmSync(join(JOBS, id, "src"), { recursive: true, force: true });
    rmSync(join(JOBS, id, "src.tgz"), { force: true });
    if (!existsSync(stateFile(id))) continue;
    const job = JSON.parse(readFileSync(stateFile(id), "utf8"));
    if (job.status === "queued" || job.status === "running") {
      job.status = "error";
      job.error = "interrupted: the Sprite restarted before the job finished";
      writeFileSync(stateFile(id), JSON.stringify(job));
    }
    jobs.set(id, job);
  }
}

// Job records (and the logs of failed jobs) live for 24 hours, then they are deleted.
function sweep() {
  for (const name of readdirSync(JOBS)) {
    const path = join(JOBS, name);
    try {
      if (Date.now() - statSync(path).mtimeMs > TTL_MS) {
        rmSync(path, { recursive: true, force: true });
        jobs.delete(name);
      }
    } catch {}
  }
}

export function startSweeper() {
  sweep();
  setInterval(sweep, 30 * 60 * 1000).unref();
}
