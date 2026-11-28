// Status page for the Sprite's public URL: a "doctor" that says what is installed and connected,
// written like the README. The URL is public, so the page shows only yes or no answers and counts:
// no secrets, no connector ids, no repository names, no error details. Expensive checks are cached,
// so a visitor can never cost more than one tiny Claude call an hour or a few gateway calls.
import { createChecks } from "./checks.mjs";
import { renderPage, summarize } from "./page.mjs";
import { ago, createCache, MINUTE } from "./util.mjs";

const PENDING = { state: "pending", detail: "checking..." };

export function createStatus({ home, config, claudeToken, model, effort, jobs, isBusy, queued, gateway }) {
  const check = createChecks({ home, config, claudeToken, model, effort, gateway });
  const cached = createCache(isBusy);

  // The groups of the page, built from the cached answers and the job records.
  function collect() {
    const all = [...jobs.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    const lastDone = all.find((j) => j.status === "done");
    const lastJob = all[0];
    const recent = all.filter((j) => Date.parse(j.createdAt) > Date.now() - 24 * 60 * MINUTE);

    const github = cached("github", 5 * MINUTE, check.github) ?? PENDING;
    let upload = cached("upload", 5 * MINUTE, check.upload) ?? PENDING;
    if (upload.state === "ok") {
      upload = lastDone
        ? { state: "ok", detail: `${upload.detail}. The last video was uploaded ${ago(lastDone.finishedAt ?? lastDone.updatedAt)}` }
        : { state: "warn", detail: `${upload.detail}, but no video was uploaded in the last 24 hours, so the token is not proven` };
    }
    const claude = cached("claude", 60 * MINUTE, check.claude, { skipWhenBusy: true }) ?? PENDING;
    const tools = cached("tools", 5 * MINUTE, check.tools) ?? [{ name: "Tools", ...PENDING }];

    const lastJobState = { done: "ok", error: "warn", superseded: "warn" }[lastJob?.status] ?? "pending";
    return [
      { name: "Doctor: the Sprite", items: [
        { name: "Server", state: "ok", detail: `running for ${Math.round(process.uptime() / 60)} min on Node ${process.version.slice(1)}` },
        { name: "Disk", ...check.disk() },
        ...tools,
        { name: "Flutter", ...check.flutter() },
      ] },
      { name: "Doctor: the skill", items: [{ name: "flutter-mr-video", ...check.skill() }] },
      { name: "Doctor: connectors", items: [
        { name: "GitHub (OAuth)", ...github },
        { name: "GitHub uploads (Custom API)", ...upload },
      ] },
      { name: "Doctor: Claude Code", items: [{ name: `Authenticated, model ${model}, effort ${effort}`, ...claude }] },
      { name: "Doctor: configuration", items: check.configuration() },
      { name: "Jobs", items: [
        { name: "Queue", state: "ok", detail: `${queued()} waiting, ${isBusy() ? "a job is running" : "idle"}` },
        lastJob
          ? { name: "Last job", state: lastJobState, detail: `${lastJob.status}, ${ago(lastJob.createdAt)}${lastJob.claude?.costUsd ? `, model cost US$ ${lastJob.claude.costUsd.toFixed(2)}` : ""}${lastJob.flutter ? `, Flutter ${lastJob.flutter}` : ""}` }
          : { name: "Last job", state: "warn", detail: "none on record (records are kept for 24 hours)" },
        { name: "Last 24 hours", state: "ok", detail: `${recent.filter((j) => j.status === "done").length} done, ${recent.filter((j) => j.status === "error").length} failed` },
      ] },
    ];
  }

  return {
    page: () => {
      const groups = collect();
      return renderPage(groups, summarize(groups));
    },
    json: () => {
      const groups = collect();
      return { summary: summarize(groups), generatedAt: new Date().toISOString(), groups };
    },
  };
}
