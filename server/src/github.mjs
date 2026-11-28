// Everything the server does with GitHub, and all of it goes through Fly connectors:
//   gateway/github/<id>/...         the OAuth connector, for reading the pull request and commenting
//   gateway/custom_api/<id>/...     the Custom API connector for uploads.github.com, for the video
// The server holds no GitHub credential. The gateway recognises the Sprite and adds it.
import { createWriteStream, readFileSync } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import { BOT, CONFIG, MARKER } from "./config.mjs";

export const gateway = (path, init = {}) =>
  fetch(`https://api.sprites.dev/v1/gateway/github/${CONFIG.connectionId}${path}`, {
    ...init,
    headers: { "user-agent": "mr-video", ...init.headers },
  });

async function github(path, init) {
  const res = await gateway(path, init);
  if (!res.ok) throw new Error(`GitHub ${init?.method ?? "GET"} ${path.split("?")[0]} answered ${res.status}`);
  return res.json();
}

// The pull request, who opened it, who else committed, and the diff. Throws when it should not be filmed.
export async function loadPullRequest(repo, number) {
  const pr = await github(`/repos/${repo}/pulls/${number}`);
  if (pr.state !== "open") throw new Error("the pull request is not open");
  if (pr.head.repo?.full_name !== pr.base.repo.full_name) throw new Error("pull requests from forks are not processed");

  const user = await github(`/users/${pr.user.login}`).catch(() => null);
  const openedBy = user?.name || pr.user.login;

  const commits = await github(`/repos/${repo}/pulls/${number}/commits?per_page=100`);
  const names = [...new Set(commits.map((c) => c.commit?.author?.name).filter((n) => n && !BOT.test(n)))];
  const commitAuthors = names.filter((n) => n.toLowerCase() !== openedBy.toLowerCase());

  const diffRes = await gateway(`/repos/${repo}/pulls/${number}`, { headers: { accept: "application/vnd.github.diff" } });
  if (!diffRes.ok) throw new Error(`could not read the diff (${diffRes.status})`);
  return { pr, openedBy, commitAuthors, diff: await diffRes.text() };
}

// Saves the tarball of a commit to `file`.
export async function downloadCode(repo, sha, file) {
  const res = await gateway(`/repos/${repo}/tarball/${sha}`);
  if (!res.ok || !res.body) throw new Error(`could not download the code (${res.status})`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(file));
}

// Uploads the MP4 as a GitHub attachment and returns its URL. GitHub only plays a video that was
// uploaded this way. The endpoint is undocumented and needs a user token, which the connector holds.
export async function uploadVideo(file, repositoryId) {
  const query = new URLSearchParams({ name: "demo.mp4", content_type: "video/mp4", repository_id: String(repositoryId) });
  const res = await fetch(`${CONFIG.uploadBase}/user-attachments/assets?${query}`, {
    method: "POST",
    headers: { accept: "application/json", "content-type": "video/mp4" },
    body: readFileSync(file),
  });
  if (res.status !== 201) throw new Error(`the upload answered ${res.status}`);
  const { url } = await res.json();
  if (!/^https:\/\/github\.com\/user-attachments\/assets\/[0-9a-f-]{36}$/i.test(url ?? "")) {
    throw new Error("the upload returned an unexpected URL");
  }
  return url;
}

// One comment per pull request: created the first time, edited after that.
async function upsertComment(job, body) {
  const comments = await github(`/repos/${job.repo}/issues/${job.number}/comments?per_page=100`);
  const mine = comments.filter((c) => c.body?.includes(MARKER)).pop();
  const init = { headers: { "content-type": "application/json" }, body: JSON.stringify({ body }) };
  if (mine) await github(`/repos/${job.repo}/issues/comments/${mine.id}`, { ...init, method: "PATCH" });
  else await github(`/repos/${job.repo}/issues/${job.number}/comments`, { ...init, method: "POST" });
}

// Posted the moment a job starts, so the pull request shows at once that a video is on its way.
// The same comment is edited into the video (or into the failure note) when the job ends.
export const postPendingComment = (job) =>
  upsertComment(job, `**Generating a demo video of this pull request**

This comment is replaced by the video when it is ready.

${MARKER}`);

// The attachment URL alone on its own line is what GitHub turns into a video player.
export const postVideoComment = (job, summary, url) =>
  upsertComment(job, `**Demo video of this pull request**\n\n${summary}\n\n${url}\n\n${MARKER}`);

// Says which step failed, never why: the details stay in the job log for 24 hours.
export const postFailureComment = (job) =>
  upsertComment(job, `**Demo video failed**\n\nStep: ${job.step ?? "unknown"}. No video was recorded for this commit.\n\n${MARKER}`);
