#!/usr/bin/env node
// CLI for the flutter-mr-video skill. No dependencies: Node 20+, git and ffmpeg.
//
//   mrvideo.mjs init   [--app DIR]
//   mrvideo.mjs logo   [--app DIR]
//   mrvideo.mjs meta   [--app DIR] [--base REF] [--head REF] [--title T] [--summary S] [--mr 123] [--author NOME] [--lang en] [--name NOME]
//   mrvideo.mjs run    [--app DIR]          (flutter test + finish)
//   mrvideo.mjs music  --duration S [--out FILE]
//   mrvideo.mjs finish [--app DIR]
//   mrvideo.mjs doctor
import {
  copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { basename, dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const templates = resolve(here, "../templates");

const [cmd, ...rest] = process.argv.slice(2);
const flags = {};
for (let i = 0; i < rest.length; i++) {
  if (!rest[i].startsWith("--")) continue;
  const key = rest[i].slice(2);
  flags[key] = rest[i + 1] && !rest[i + 1].startsWith("--") ? rest[++i] : true;
}

const fail = (message) => {
  console.error(`error: ${message}`);
  process.exit(1);
};
const sh = (command, args, options = {}) =>
  spawnSync(command, args, { encoding: "utf8", shell: false, ...options });

// ---------- projeto ----------

// Apps live at the repository root or in app/ (monorepo). Both work.
function findProject() {
  const base = resolve(flags.app && flags.app !== true ? flags.app : process.cwd());
  for (const candidate of [base, join(base, "app")]) {
    if (existsSync(join(candidate, "pubspec.yaml"))) return candidate;
  }
  fail(`pubspec.yaml not found in ${base} or in ${join(base, "app")}`);
}

const read = (path) => readFileSync(path, "utf8");
const pubspecOf = (project) => read(join(project, "pubspec.yaml"));
const hasDependency = (pubspec, name) => new RegExp(`^\\s+${name}\\s*:`, "m").test(pubspec);

function pubspecName(pubspec) {
  return /^name:\s*([\w]+)/m.exec(pubspec)?.[1] ?? "app";
}

function humanize(name) {
  return name.replace(/_app$/, "").split("_").map((w) => w[0]?.toUpperCase() + w.slice(1)).join(" ");
}

// ---------- logo ----------

const SKIP_DIRS = new Set([
  ".git", ".dart_tool", "build", "node_modules", ".fvm", ".gradle", "Pods", ".claude",
  ".trunative", "skills", "test", "tool", "windows", "linux", "macos", ".idea",
]);

function walk(dir, depth = 0, out = []) {
  if (depth > 7 || !existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(join(dir, entry.name), depth + 1, out);
    } else if (/\.(png|svg)$/i.test(entry.name)) {
      out.push(join(dir, entry.name));
    }
  }
  return out;
}

const stem = (file) => basename(file, extname(file)).toLowerCase();
const sizeOf = (file) => statSync(file).size;
const isRaster = (file) => extname(file).toLowerCase() === ".png";
const NOT_A_LOGO = /foreground|background|monochrome|round|adaptive|splash|notification|small/;

function launcherIconsPath(project, pubspec) {
  for (const key of ["image_path", "image_path_android"]) {
    const found = new RegExp(`^\\s*${key}:\\s*['"]?([^'"\\s#]+)`, "m").exec(pubspec)?.[1];
    if (found && existsSync(join(project, found))) return join(project, found);
  }
  return null;
}

function detectLogo(project) {
  const pubspec = pubspecOf(project);
  const allowSvg = hasDependency(pubspec, "flutter_svg");
  const usable = (file) => allowSvg || isRaster(file);
  const files = walk(project).filter((file) => !NOT_A_LOGO.test(basename(file).toLowerCase()));
  const biggest = (list) => list.filter(usable).sort((a, b) => {
    // SVG beats PNG; among PNGs, the biggest file is the highest resolution.
    if (!isRaster(a) !== !isRaster(b)) return isRaster(a) ? 1 : -1;
    return sizeOf(b) - sizeOf(a);
  })[0];

  const underAssets = (file) => /[\\/](assets|store|images|img)[\\/]/i.test(file);
  const rules = [
    ["flutter_launcher_icons in pubspec", () => launcherIconsPath(project, pubspec)],
    ["logo file in assets", () => biggest(files.filter((f) => underAssets(f) && /^(logo|app_logo|logo_app|brand)(_.*)?$/.test(stem(f))))],
    ["app icon in assets/store", () => biggest(files.filter((f) => underAssets(f) && /^(app_icon|appicon|icon|ic_launcher)(_.*)?$/.test(stem(f)) && sizeOf(f) > 4000))],
    ["Android ic_launcher", () => biggest(files.filter((f) => /[\\/]mipmap-[^\\/]*[\\/]ic_launcher\.png$/i.test(f)))],
    ["iOS AppIcon", () => biggest(files.filter((f) => /AppIcon\.appiconset/i.test(f)))],
    ["web icon", () => biggest(files.filter((f) => /[\\/]web[\\/]icons[\\/]/i.test(f) && !/maskable/i.test(f)))],
  ];
  for (const [source, find] of rules) {
    const file = find();
    if (file && usable(file)) return { file, source };
  }
  return null;
}

function cmdLogo(project) {
  const found = detectLogo(project);
  if (!found) fail("no logo found. Pass one with --logo PATH on the meta command.");
  const ext = extname(found.file).toLowerCase();
  const target = join(project, "build/demo_video", `logo${ext}`);
  // --dry only shows what would be used and writes nothing to the app.
  if (!flags.dry) {
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(found.file, target);
  }
  const result = { source: found.source, from: relative(project, found.file), to: relative(project, target), kind: ext.slice(1) };
  console.log(JSON.stringify(flags.dry ? { ...result, appName: detectAppName(project, "en") } : result));
  return result;
}

// ---------- app name ----------

// Android resource folders for the video language: pt-BR becomes values-pt-rBR, then values-pt, then values.
function valuesDirs(lang) {
  const [language, region] = lang.split("-");
  return [region ? `values-${language}-r${region.toUpperCase()}` : null, `values-${language}`, "values"].filter(Boolean);
}

function detectAppName(project, lang = "en") {
  const manifest = join(project, "android/app/src/main/AndroidManifest.xml");
  if (existsSync(manifest)) {
    const label = /android:label="([^"]+)"/.exec(read(manifest))?.[1];
    if (label && !label.startsWith("@")) return label;
    if (label?.startsWith("@string/")) {
      const key = label.slice("@string/".length);
      for (const values of valuesDirs(lang)) {
        const strings = join(project, `android/app/src/main/res/${values}/strings.xml`);
        if (!existsSync(strings)) continue;
        const value = new RegExp(`<string name="${key}"[^>]*>([^<]+)</string>`).exec(read(strings))?.[1];
        if (value) return value;
      }
    }
  }
  const plist = join(project, "ios/Runner/Info.plist");
  if (existsSync(plist)) {
    const name = /<key>CFBundleDisplayName<\/key>\s*<string>([^<$]+)<\/string>/.exec(read(plist))?.[1];
    if (name) return name;
  }
  return humanize(pubspecName(pubspecOf(project)));
}

// ---------- git: authors and change ----------

function git(project, ...args) {
  const r = sh("git", ["-C", project, ...args]);
  return r.status === 0 ? r.stdout.trim() : null;
}

function defaultBase(project) {
  for (const ref of ["origin/main", "origin/master", "main", "master"]) {
    const base = git(project, "merge-base", "HEAD", ref);
    if (base && base !== git(project, "rev-parse", "HEAD")) return base;
  }
  return "HEAD~1";
}

const BOT = /\[bot\]|dependabot|renovate|github-actions|^bot$/i;
const CONVENTIONAL = /^(feat|fix|refactor|chore|docs|test|perf|style|build|ci)(\([^)]*\))?!?:\s*/i;

function cmdMeta(project) {
  const base = typeof flags.base === "string" ? flags.base : defaultBase(project);
  const head = typeof flags.head === "string" ? flags.head : "HEAD";
  const names = (git(project, "log", `${base}..${head}`, "--format=%an") ?? "").split("\n").filter(Boolean);
  const counts = new Map();
  for (const name of names) {
    if (BOT.test(name)) continue;
    const key = name.toLowerCase();
    counts.set(key, { name, count: (counts.get(key)?.count ?? 0) + 1 });
  }
  const authors = [...counts.values()].sort((a, b) => b.count - a.count).map((a) => a.name);
  // Whoever opened the MR is not the app's author. Without --author, the top committer counts.
  const openedBy =
    (typeof flags.author === "string" && flags.author) || process.env.MR_AUTHOR || authors[0] || "";
  // --commit-authors "A,B" replaces the git lookup (a Sprite gets the code without history).
  const given = typeof flags["commit-authors"] === "string"
    ? flags["commit-authors"].split(",").map((name) => name.trim()).filter(Boolean)
    : null;
  const commitAuthors = given ?? authors.filter((name) => name.toLowerCase() !== openedBy.toLowerCase());
  const lang = typeof flags.lang === "string" ? flags.lang : "en";
  const commits = (git(project, "log", `${base}..${head}`, "--format=%s") ?? "").split("\n").filter(Boolean);

  const rawTitle =
    (typeof flags.title === "string" && flags.title) || process.env.MR_TITLE || commits[0] || "New version";
  // "feat(fan): add fan speed button" becomes "Add fan speed button" on screen.
  const title = rawTitle.replace(CONVENTIONAL, "").replace(/^./, (c) => c.toUpperCase());

  const logo = typeof flags.logo === "string" ? flags.logo : null;
  const logoInfo = logo ? { to: logo, kind: extname(logo).slice(1) } : cmdLogoQuiet(project);

  const meta = {
    appName: (typeof flags.name === "string" && flags.name) || detectAppName(project, lang),
    title,
    summary: typeof flags.summary === "string" ? flags.summary : "",
    mr: String(flags.mr ?? process.env.MR_NUMBER ?? "000").replace(/^#/, ""),
    openedBy,
    commitAuthors,
    lang,
    logoPath: logoInfo.to.replaceAll("\\", "/"),
    base,
    head,
    commits,
  };
  const target = join(project, "build/demo_video/meta.json");
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, JSON.stringify(meta, null, 2));
  console.log(JSON.stringify(meta, null, 2));
}

function cmdLogoQuiet(project) {
  const log = console.log;
  console.log = () => {};
  try {
    return cmdLogo(project);
  } finally {
    console.log = log;
  }
}

// ---------- init ----------

function cmdInit(project) {
  const pubspec = pubspecOf(project);
  const logo = cmdLogoQuiet(project);
  const toolDir = join(project, "tool/demo_video");
  mkdirSync(toolDir, { recursive: true });
  for (const file of ["demo_director.dart", "demo_stage.dart", "demo_runner.dart"]) {
    copyFileSync(join(templates, file), join(toolDir, file));
  }
  const variant = logo.kind === "svg" ? "svg" : "png";
  copyFileSync(join(templates, `demo_logo_${variant}.dart`), join(toolDir, "demo_logo.dart"));
  const appFile = join(toolDir, "demo_app.dart");
  const keptApp = existsSync(appFile);
  if (!keptApp) {
    writeFileSync(appFile, read(join(templates, "demo_app.dart.tmpl")).replaceAll("__PACKAGE__", pubspecName(pubspec)));
  }
  console.log(JSON.stringify({
    project,
    package: pubspecName(pubspec),
    tool: relative(project, toolDir),
    logo,
    demo_app: keptApp ? "kept (already existed)" : "created, edit buildHome/wrap/setUp/scenario",
  }, null, 2));
}

// ---------- music and mixing ----------

const probeDuration = (file) =>
  parseFloat(sh("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).stdout);

function makeMusic(out, duration) {
  const r = sh("bash", [join(here, "music.sh"), out, String(duration)]);
  if (r.status !== 0) fail(`music failed:\n${r.stderr}`);
}

function cmdMusic() {
  if (!flags.duration) fail("use --duration SECONDS");
  makeMusic(resolve(typeof flags.out === "string" ? flags.out : "music.m4a"), flags.duration);
  console.log("music generated");
}

// Short synthesized sounds: a click for taps and a whoosh for swipes.
function makeSfx(dir) {
  const out = join(dir, "sfx");
  mkdirSync(out, { recursive: true });
  const specs = {
    tap: {
      expr: "0.9*exp(-38*t)*sin(2*PI*(700+500*exp(-40*t))*t)+0.35*exp(-220*t)*(random(0)*2-1)",
      seconds: 0.16,
      filter: "volume=1.0",
    },
    swipe: {
      expr: "0.5*(random(0)*2-1)",
      seconds: 0.9,
      filter: "bandpass=f=1700:width_type=h:w=1500,afade=t=in:d=0.25,afade=t=out:st=0.5:d=0.4,volume=2.2",
    },
  };
  const paths = {};
  for (const [name, spec] of Object.entries(specs)) {
    paths[name] = join(out, `${name}.wav`);
    const r = sh("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", `aevalsrc=${spec.expr}:s=44100:d=${spec.seconds}`,
      "-af", `${spec.filter},aformat=channel_layouts=stereo`, paths[name]]);
    if (r.status !== 0) fail(`sfx ${name} failed:\n${r.stderr}`);
  }
  return paths;
}

function cmdFinish(project) {
  const dir = join(project, "build/demo_video");
  const video = join(dir, "demo.mp4");
  if (!existsSync(video)) fail(`${video} does not exist. Run the test first.`);
  const duration = probeDuration(video);
  const music = join(dir, "music.m4a");
  makeMusic(music, duration.toFixed(2));

  const inputs = ["-i", video, "-i", music];
  let next = 2;
  const parts = [];
  const effects = [];
  const fadeOut = (duration - 1.8).toFixed(2);

  // Tap and swipe sounds, at the moments the director recorded (sfx.json).
  const eventsFile = join(dir, "sfx.json");
  const events = existsSync(eventsFile) ? JSON.parse(read(eventsFile)) : [];
  if (events.length) {
    const sfx = makeSfx(dir);
    const delayed = [];
    for (const type of ["tap", "swipe"]) {
      const list = events.filter((event) => event.type === type);
      if (!list.length) continue;
      inputs.push("-i", sfx[type]);
      const index = next++;
      const names = list.map((_, k) => `[${type}${k}]`);
      parts.push(list.length === 1 ? `[${index}:a]anull${names[0]}` : `[${index}:a]asplit=${list.length}${names.join("")}`);
      list.forEach((event, k) => {
        const ms = Math.round(event.at * 1000);
        parts.push(`${names[k]}adelay=${ms}|${ms}[${type}d${k}]`);
        delayed.push(`[${type}d${k}]`);
      });
    }
    parts.push(delayed.length === 1 ? `${delayed[0]}anull[sfx]` : `${delayed.join("")}amix=inputs=${delayed.length}:normalize=0[sfx]`);
    effects.push("[sfx]");
  }

  parts.push("[1:a]volume=0.5[music]");
  parts.push(`[music]${effects.join("")}amix=inputs=${1 + effects.length}:normalize=0:duration=first,afade=t=out:st=${fadeOut}:d=1.8,alimiter=limit=0.95[a]`);

  const out = join(dir, "demo_final.mp4");
  const r = sh("ffmpeg", ["-y", "-v", "error", ...inputs, "-filter_complex", parts.join(";"), "-map", "0:v", "-map", "[a]",
    "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-t", duration.toFixed(2), out]);
  if (r.status !== 0) fail(`ffmpeg failed:\n${r.stderr}`);

  const probe = sh("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", out]).stdout;
  const volume = sh("ffmpeg", ["-hide_banner", "-i", out, "-vn", "-af", "volumedetect", "-f", "null", "-"]).stderr;
  console.log(JSON.stringify({
    out: relative(project, out),
    seconds: Number(duration.toFixed(2)),
    streams: probe.trim().split(/\s+/),
    clicks: events.filter((event) => event.type === "tap").length,
    swipes: events.filter((event) => event.type === "swipe").length,
    max_volume: /max_volume:\s*(-?[\d.]+) dB/.exec(volume)?.[1] ?? null,
  }, null, 2));
}

function cmdRun(project) {
  // .fvmrc only counts if fvm exists on this machine (a Sprite has just flutter).
  const win = process.platform === "win32";
  const fvm = existsSync(join(project, ".fvmrc")) && sh("fvm", ["--version"], { shell: win }).status === 0;
  const args = fvm ? ["flutter", "test", "tool/demo_video/demo_app.dart"] : ["test", "tool/demo_video/demo_app.dart"];
  const r = spawnSync(fvm ? "fvm" : "flutter", args, { cwd: project, stdio: "inherit", shell: win });
  if (r.status !== 0) fail(`flutter test failed${r.error ? `: ${r.error.message}` : ` (code ${r.status})`}`);
  cmdFinish(project);
}

function cmdDoctor() {
  const tools = [["ffmpeg", ["-version"]], ["ffprobe", ["-version"]], ["git", ["--version"]], ["bash", ["--version"]], ["flutter", ["--version"]]];
  for (const [tool, args] of tools) {
    const r = sh(tool, args, { shell: process.platform === "win32" });
    console.log(`${r.status === 0 ? "ok     " : "MISSING"} ${tool}`);
  }
}

const commands = {
  init: () => cmdInit(findProject()),
  logo: () => cmdLogo(findProject()),
  meta: () => cmdMeta(findProject()),
  run: () => cmdRun(findProject()),
  finish: () => cmdFinish(findProject()),
  music: cmdMusic,
  doctor: cmdDoctor,
};
if (!commands[cmd]) fail(`comando desconhecido. Use: ${Object.keys(commands).join(", ")}`);
commands[cmd]();
