// The HTML of the status page, written like the README. Only yes or no answers and counts get here.
import { esc } from "./util.mjs";

const ICON = { ok: "✓", warn: "!", fail: "✗", pending: "…" };
const WORD = { ok: "OK", warn: "Warning", fail: "Problem", pending: "Checking" };

// The banner on top: the worst thing found, or "everything checks out".
export function summarize(groups) {
  const items = groups.flatMap((g) => g.items);
  const fails = items.filter((i) => i.state === "fail").length;
  const warns = items.filter((i) => i.state === "warn").length;
  if (fails) return { state: "fail", text: `${fails} problem${fails > 1 ? "s" : ""} found` };
  if (items.some((i) => i.state === "pending")) return { state: "pending", text: "Checking..." };
  if (warns) return { state: "warn", text: `Working, with ${warns} warning${warns > 1 ? "s" : ""}` };
  return { state: "ok", text: "Everything checks out" };
}

const STYLE = `
:root{--bg:#fff;--fg:#1c1f24;--mut:#5b6470;--line:#e3e6ea;--ok:#127a3d;--warn:#9a6700;--fail:#b3261e;--code:#f3f5f7}
@media(prefers-color-scheme:dark){:root{--bg:#14171b;--fg:#e8eaed;--mut:#9aa3ad;--line:#2a2f36;--ok:#4cc27a;--warn:#e3b341;--fail:#ff7b72;--code:#1e2227}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.55 system-ui,sans-serif}
main{max-width:46rem;margin:0 auto;padding:2rem 1rem 4rem}
h1{font-size:1.7rem;margin:0 0 .25rem}h2{font-size:1.05rem;margin:2rem 0 .5rem;border-bottom:1px solid var(--line);padding-bottom:.25rem}
p.lead{color:var(--mut);margin:.25rem 0 1.25rem}
.banner{display:flex;gap:.6rem;align-items:center;border:1px solid var(--line);border-radius:.6rem;padding:.8rem 1rem;font-weight:600}
.banner .icon{font-size:1.3rem}.banner.ok{color:var(--ok)}.banner.warn{color:var(--warn)}.banner.fail{color:var(--fail)}.banner.pending{color:var(--mut)}
table{width:100%;border-collapse:collapse}td,th{padding:.4rem .5rem;text-align:left;vertical-align:top;border-bottom:1px solid var(--line);font-weight:400}
th{font-weight:600;width:34%}td.icon{width:1.6rem;font-weight:700;text-align:center}
tr.ok .icon{color:var(--ok)}tr.warn .icon{color:var(--warn)}tr.fail .icon{color:var(--fail)}tr.pending .icon{color:var(--mut)}
pre,code{background:var(--code);border-radius:.35rem}pre{padding:.8rem 1rem;overflow:auto;font-size:.85rem}code{padding:.1rem .3rem}
ul{padding-left:1.2rem}footer{color:var(--mut);font-size:.85rem;margin-top:2.5rem}`;

const HOW_IT_WORKS = `pull request opened or updated
  GitHub Action: one request, a few seconds, then it leaves
    Sprite: wakes, holds a task, takes a disk checkpoint
      GitHub connector   reads the pull request, the diff and the code
      Claude Code        writes a test scenario from the diff
      flutter test       plays it on the real screens, ffmpeg records and mixes
      upload connector   sends the MP4 to GitHub as an attachment
      GitHub connector   comments on the pull request
    deletes the code and the video, goes back to sleep`;

const table = (group) =>
  `<h2>${esc(group.name)}</h2><table>${group.items
    .map((i) => `<tr class="${i.state}"><td class="icon" aria-label="${WORD[i.state]}">${ICON[i.state]}</td><th scope="row">${esc(i.name)}</th><td>${esc(i.detail ?? "")}</td></tr>`)
    .join("")}</table>`;

export function renderPage(groups, summary) {
  // While a check is still running, the page reloads itself.
  const refresh = summary.state === "pending" ? '<meta http-equiv="refresh" content="8">' : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${refresh}
<title>Flutter MR Video Agent</title>
<style>${STYLE}</style></head><body><main>
<h1>Flutter MR Video Agent</h1>
<p class="lead">A Fly.io Sprite that films your pull requests. Open a pull request on a Flutter app and this machine wakes up, reads it through connectors, records a short demo video of the change and comments on the pull request.</p>
<div class="banner ${summary.state}"><span class="icon">${ICON[summary.state]}</span><span>${esc(summary.text)}</span></div>
${groups.map(table).join("")}
<h2>How it works</h2>
<pre>${esc(HOW_IT_WORKS)}</pre>
<h2>What this page shows</h2>
<ul>
<li>Yes or no answers and counts only. No secrets, connector ids, repository names or error details are shown.</li>
<li>The connector checks are cached for 5 minutes, and the Claude Code check for an hour, so opening this page costs almost nothing.</li>
<li><code>/status.json</code> has the same data. <code>/healthz</code> is the cheap liveness probe. Everything else needs the webhook secret.</li>
</ul>
<footer>Generated ${esc(new Date().toISOString())}. Built for Fly.io Hacksgiving 2026.</footer>
</main></body></html>`;
}
