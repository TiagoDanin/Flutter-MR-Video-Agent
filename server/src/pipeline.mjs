// One job, start to finish: read the pull request, record the video, upload it, comment.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";

import { CLI, WORK } from "./config.mjs";
import { ensureFlutter, findAppDir } from "./flutter.mjs";
import { downloadCode, loadPullRequest, postPendingComment, postVideoComment, uploadVideo } from "./github.mjs";
import { checkpoint } from "./runtime.mjs";
import { sh } from "./shell.mjs";
import { save } from "./store.mjs";
import { produceVideo } from "./video.mjs";

export async function runJob(job) {
  const step = (name) => {
    job.step = name;
    save(job);
  };
  const src = join(WORK, job.id, "src");
  const tarball = join(WORK, job.id, "src.tgz");
  mkdirSync(src, { recursive: true });

  step("announce"); // the comment appears at once; a failure here must not stop the job
  await postPendingComment(job).catch(() => {});

  step("checkpoint"); // a disk snapshot before any pull-request code lands on disk
  job.checkpoint = await checkpoint();

  step("github");
  const { pr, openedBy, commitAuthors, diff } = await loadPullRequest(job.repo, job.number);
  job.sha = pr.head.sha;

  step("download");
  await downloadCode(job.repo, pr.head.sha, tarball);
  if ((await sh(job, "tar", ["-xzf", tarball, "--strip-components=1", "-C", src])).code !== 0) {
    throw new Error("could not extract the code");
  }
  rmSync(tarball, { force: true });
  const appDir = findAppDir(src);
  writeFileSync(join(appDir, "pr.diff"), diff);

  const tool = (...args) => sh(job, "node", [CLI, ...args, "--app", appDir]);
  const metaArgs = (summary) => [
    "meta", "--title", pr.title, "--mr", String(job.number), "--author", openedBy,
    ...(commitAuthors.length ? ["--commit-authors", commitAuthors.join(",")] : []),
    "--lang", "en", "--summary", summary,
  ];

  step("init");
  if ((await tool("init")).code !== 0) throw new Error("mrvideo init failed");
  if ((await tool(...metaArgs(""))).code !== 0) throw new Error("mrvideo meta failed");

  step("flutter");
  const flutterBin = await ensureFlutter(job, appDir, src);
  const runEnv = { ...process.env, PATH: `${flutterBin}${delimiter}${process.env.PATH}` };

  const { video, summary } = await produceVideo(job, { appDir, pr, tool, metaArgs, runEnv });

  step("upload");
  const probe = await sh(job, "ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", video]);
  job.seconds = Math.round(parseFloat(probe.stdout.trim())) || undefined;
  const url = await uploadVideo(video, pr.base.repo.id);

  step("comment");
  await postVideoComment(job, summary, url);
}
