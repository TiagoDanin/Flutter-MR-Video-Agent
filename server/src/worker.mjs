// The queue and the loop that runs jobs, one at a time.
import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";

import { HOME, JOBS, MAX_QUEUED, WORK } from "./config.mjs";
import { postFailureComment } from "./github.mjs";
import { runJob } from "./pipeline.mjs";
import { hold, release } from "./runtime.mjs";
import { flags, jobs, queue, save } from "./store.mjs";

export const isBusy = () => flags.working;

// Adds a job. A newer trigger for the same pull request replaces one that has not started yet.
// Returns the job, or null when the queue is full.
export function enqueue(repo, number) {
  if (queue.length >= MAX_QUEUED) return null;
  for (const waiting of queue) {
    if (waiting.repo === repo && waiting.number === number && waiting.status === "queued") {
      waiting.status = "superseded";
      save(waiting);
    }
  }
  const id = randomUUID();
  mkdirSync(join(JOBS, id), { recursive: true });
  const job = { id, repo, number, status: "queued", createdAt: new Date().toISOString() };
  jobs.set(id, job);
  save(job);
  queue.push(job);
  void pump();
  return job;
}

async function pump() {
  if (flags.working) return;
  flags.working = true;
  while (queue.length) {
    const job = queue.shift();
    if (job.status !== "queued") continue;
    job.status = "running";
    job.startedAt = new Date().toISOString();
    save(job);

    // A task keeps the Sprite awake while the job runs; renewing it covers a long job.
    job.hold = await hold();
    const beat = setInterval(hold, 60_000);
    try {
      await runJob(job);
      job.status = "done";
    } catch (error) {
      job.status = "error";
      job.error = String(error.message ?? error);
      await postFailureComment(job).catch(() => {});
    }
    clearInterval(beat);
    await release();

    job.step = undefined;
    job.finishedAt = new Date().toISOString();
    // Nothing from the repository is kept.
    rmSync(join(WORK, job.id), { recursive: true, force: true });
    rmSync(join(HOME, ".claude", "projects"), { recursive: true, force: true });
    if (job.status === "done") rmSync(join(JOBS, job.id, "log.txt"), { force: true });
    save(job);
  }
  flags.working = false;
}
