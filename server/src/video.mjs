// Gets a video out of a pull request: Claude writes the scenario, flutter test records it, and a
// failure goes back to Claude. Up to MAX_ATTEMPTS rounds.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { askClaude } from "./claude.mjs";
import { CLI, MAX_ATTEMPTS } from "./config.mjs";
import { buildPrompt, SKELETON_MARKER } from "./prompt.mjs";
import { save } from "./store.mjs";
import { sh } from "./shell.mjs";

const SCENARIO = "tool/demo_video/demo_app.dart";
const SUMMARY = "tool/demo_video/summary.txt";
const VIDEO = "build/demo_video/demo_final.mp4";

// `tool(...args)` runs the mrvideo command; `metaArgs(summary)` are the arguments of `mrvideo meta`;
// `runEnv` is the environment with the right Flutter on PATH. Returns { video, summary }.
export async function produceVideo(job, { appDir, pr, tool, metaArgs, runEnv }) {
  const step = (name) => {
    job.step = name;
    save(job);
  };

  let previousError = "";
  let summary = "";
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    job.attempts = attempt;
    step(`claude (attempt ${attempt}/${MAX_ATTEMPTS})`);
    await askClaude(job, appDir, buildPrompt({ number: job.number, title: pr.title }, previousError));

    // A scenario that is still the skeleton would become an empty video: count it as a failed attempt.
    if (readFileSync(join(appDir, SCENARIO), "utf8").includes(SKELETON_MARKER)) {
      previousError = `${SCENARIO} still holds the skeleton. Edit buildHome, wrap, setUp and scenario.`;
      continue;
    }

    const summaryFile = join(appDir, SUMMARY);
    summary = existsSync(summaryFile) ? readFileSync(summaryFile, "utf8").trim().split("\n")[0].slice(0, 120) : "";
    await tool(...metaArgs(summary));

    step(`recording (attempt ${attempt}/${MAX_ATTEMPTS})`);
    const run = await sh(job, "node", [CLI, "run", "--app", appDir], { env: runEnv });
    const video = join(appDir, VIDEO);
    if (run.code === 0 && existsSync(video)) return { video, summary };
    previousError = run.tail.trim();
  }
  throw new Error(`the test did not pass after ${MAX_ATTEMPTS} attempts`);
}
