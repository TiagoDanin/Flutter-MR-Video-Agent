// The pull request comment: a "generating" note first, then the same comment edited into the video.
// No network: fetch is replaced by a fake of the GitHub comments endpoints. Run: node server/test/comments.mjs
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const home = mkdtempSync(join(tmpdir(), "mrvideo-comments-"));
mkdirSync(join(home, "mrvideo"), { recursive: true });
writeFileSync(join(home, "mrvideo", "secret"), "s");
writeFileSync(join(home, "mrvideo", "config.json"), JSON.stringify({ connectionId: "c", uploadBase: "http://x", allowedRepos: ["o/r"] }));
process.env.MRVIDEO_HOME = home;

const comments = []; // what the fake pull request holds
const calls = [];
globalThis.fetch = async (url, init = {}) => {
  const method = init.method ?? "GET";
  const path = new URL(url).pathname.replace(/.*\/gateway\/github\/c/, "");
  calls.push(`${method} ${path}`);
  const json = (body) => new Response(JSON.stringify(body), { status: 200 });
  if (method === "GET") return json(comments);
  const body = JSON.parse(init.body).body;
  if (method === "POST") comments.push({ id: comments.length + 1, body });
  else comments.find((c) => `/repos/o/r/issues/comments/${c.id}` === path).body = body;
  return json({});
};

try {
  const { postFailureComment, postPendingComment, postVideoComment } = await import("../src/github.mjs");
  const job = { repo: "o/r", number: 3 };

  await postPendingComment(job);
  assert.equal(comments.length, 1, "one comment is created at the start");
  assert.match(comments[0].body, /Generating a demo video/);

  await postVideoComment(job, "Adds an undo button.", "https://github.com/user-attachments/assets/abc");
  assert.equal(comments.length, 1, "the video edits the same comment");
  assert.match(comments[0].body, /Demo video of this pull request/);
  assert.match(comments[0].body, /\nhttps:\/\/github.com\/user-attachments\/assets\/abc\n/, "the URL is alone on its line");
  assert.doesNotMatch(comments[0].body, /Generating/);

  await postPendingComment(job); // a new push: the video comment goes back to "generating"
  assert.equal(comments.length, 1);
  await postFailureComment({ ...job, step: "flutter" });
  assert.equal(comments.length, 1, "a failure edits the same comment too");
  assert.match(comments[0].body, /Demo video failed/);

  const pipeline = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", "pipeline.mjs"), "utf8");
  assert.ok(pipeline.indexOf("postPendingComment(job)") < pipeline.indexOf("await checkpoint()"), "the note is posted before any work starts");
  console.log("comments test: all checks passed");
} catch (error) {
  console.error("comments test FAILED:", error.message, "\n", calls.join("\n"));
  process.exitCode = 1;
} finally {
  rmSync(home, { recursive: true, force: true });
}
