// Finding the Flutter project in a repository, and the Flutter SDK it asks for.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { HOME } from "./config.mjs";
import { sh } from "./shell.mjs";

// The Flutter project is the repository root, its app/ folder or its example/app/ folder.
const PROJECT_FOLDERS = ["", "app", "example/app"];

export function findAppDir(src) {
  const found = PROJECT_FOLDERS.map((folder) => join(src, folder)).find((dir) => existsSync(join(dir, "pubspec.yaml")));
  if (!found) throw new Error("no pubspec.yaml at the root, in app/ or in example/app/");
  return found;
}

// The Flutter version the project pins in .fvmrc, installed on demand and cached on disk.
// The file comes from the pull request, so the version is checked before it reaches a path or a URL.
const DEFAULT_VERSION = "3.41.1";

function pinnedVersion(appDir, src) {
  for (const dir of [appDir, src]) {
    const rc = join(dir, ".fvmrc");
    if (!existsSync(rc)) continue;
    try {
      return JSON.parse(readFileSync(rc, "utf8")).flutter ?? DEFAULT_VERSION;
    } catch {
      return DEFAULT_VERSION;
    }
  }
  return DEFAULT_VERSION;
}

// Returns the folder to put on PATH. Records the version on the job.
export async function ensureFlutter(job, appDir, src) {
  const version = pinnedVersion(appDir, src);
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error("the Flutter version in .fvmrc is not a plain x.y.z version");
  job.flutter = version;

  const sdk = version === DEFAULT_VERSION ? join(HOME, "flutter") : join(HOME, "sdk", `flutter-${version}`);
  if (!existsSync(join(sdk, "bin", "flutter"))) {
    const tmp = join(HOME, "sdk", `.tmp-${version}`);
    const url = `https://storage.googleapis.com/flutter_infra_release/releases/stable/linux/flutter_linux_${version}-stable.tar.xz`;
    const install = await sh(job, "bash", [
      "-c",
      `set -e; rm -rf "${tmp}"; mkdir -p "${tmp}"; curl -fsSL "${url}" | tar -xJ -C "${tmp}"; mv "${tmp}/flutter" "${sdk}"; rm -rf "${tmp}"`,
    ]);
    if (install.code !== 0) throw new Error(`could not install Flutter ${version}`);
  }
  return join(sdk, "bin");
}
