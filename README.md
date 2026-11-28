# Flutter MR Video Agent

https://github.com/user-attachments/assets/bf1e4365-a3d0-41b5-afec-8ce838e0ce66

The 60-second demo, and the pull requests it shows: [demo.md](demo.md).

Open a pull request on a Flutter app. A [Fly.io Sprite](https://fly.io/sprites) wakes up, reads the pull request through **Sprites connectors**, writes a short test scenario with Claude Code, records a vertical demo video of the change, uploads it to GitHub and comments on the pull request, where the video plays inline. Then it deletes everything and goes back to sleep.

- No emulator, no device and no code on the reviewer's machine: the app's real screens are rendered inside `flutter test`, and every frame is piped to ffmpeg.
- The CI job costs seconds: it sends one request and leaves. The Sprite does the rest, so the pipeline never pays for the waiting.
- The Sprite holds no GitHub credential. It reaches GitHub only through connectors, and their policies limit it to one repository.
- Open the Sprite URL and you get a status page, a doctor that checks the skill, both connectors and Claude Code without revealing any secret.
- The Sprite keeps nothing: the code is deleted when the job ends, and the video lives on GitHub as an attachment.

Built for [Fly.io Hacksgiving 2026](https://fly.io/hacksgiving/) (23 to 29 November 2026).

## See it working

Three pull requests against the sample app in [`example/app`](example/app) were filmed by the Sprite. Open one and the video is in the comment at the bottom of the conversation:

| Pull request | What it changes |
|---|---|
| [#1 Up and down arrow buttons](https://github.com/TiagoDanin/Flutter-MR-Video-Agent/pull/1) | Two arrows beside the count add and subtract the chosen step |
| [#2 A bigger Add button](https://github.com/TiagoDanin/Flutter-MR-Video-Agent/pull/2) | The Add button gets twice the height, a larger icon and a larger label |
| [#3 An Undo button](https://github.com/TiagoDanin/Flutter-MR-Video-Agent/pull/3) | Undo takes changes back one at a time and shows how many are left |

Open your own pull request that touches `example/app/` and the same thing happens to it.

## What the video looks like

1. A first screen with the app logo, the app name, a "WHAT'S NEW" badge, the change title, a summary, "MERGE REQUEST #N" and "Opened by NAME" (whoever opened the pull request, not the app's author).
2. The app in a phone frame, a visible finger, short captions and zoom on the feature. Dialogs and bottom sheets open inside the phone.
3. A synthesized soundtrack, a click on every tap and a whoosh on every swipe.
4. A fade to black.

It is always in English, 20 to 40 seconds long.

## How it works

```
pull_request opened or updated
        |
GitHub Action: one curl, 3 to 5 seconds, then it leaves
  POST /jobs {repo, number, sha}  with X-Webhook-Secret
        |
Sprite
  - GitHub connector:  at once, comments "Generating a demo video of this pull request"
  - holds a task so it stays awake, takes a disk checkpoint
  - GitHub connector:  reads the PR, the author, the commits, the diff and the code
  - mrvideo init / meta       finds the logo and the app name, sets the MR number and author
  - claude -p                 (Sonnet 5.5, low effort) writes tool/demo_video/demo_app.dart from the diff
  - flutter test              plays the scenario on the real screens, records every frame
  - ffmpeg                    mixes the soundtrack and the tap sounds
  - up to 3 attempts          a failing test, or an untouched skeleton, goes back to Claude
  - upload connector:         sends the MP4 to GitHub as an attachment
  - GitHub connector:         edits that same comment into the video (the attachment URL on its own line),
                              or into a short failure note
  - deletes the code and the video, releases the task, goes back to sleep
```

## Sprites features used

| Feature | How |
|---|---|
| **Connectors** (required by the competition) | GitHub OAuth for everything the Sprite reads and writes on the PR; a Custom API connector for `uploads.github.com` to upload the video |
| Public URL that wakes the Sprite | The Action's single request wakes it; a cold Sprite answered in 0.95 s |
| Services | `server/server.mjs` runs as a service and survives the Sprite sleeping |
| Tasks API | A task, renewed every 60 s, keeps the Sprite awake during a job and is released at the end |
| Checkpoints | One snapshot before any pull-request code lands on disk |
| Persistent disk | Flutter SDKs are installed on demand per `.fvmrc` and cached |
| Sleep when idle | The Sprite went `cold` about 65 s after the last activity |

See [docs/fly-sprites.md](docs/fly-sprites.md) for the details and what was measured.

## Repository layout

| Path | What it is |
|---|---|
| `skills/flutter-mr-video/` | The skill: the `mrvideo.mjs` command, the Dart templates, the music generator and `SKILL.md` |
| `server/server.mjs` | The entry point of the server that runs on the Sprite (port 8080, no dependencies) |
| `server/src/` | The server, one small module per job: config, store, runtime, github, shell, flutter, prompt, claude, video, pipeline, worker, http |
| `server/status/` | The status page served at the Sprite URL: a doctor for the skill, the connectors and Claude Code |
| `server/test/smoke.mjs` | A smoke test: starts the server on a throwaway folder and checks the routes, the secret and that the public page leaks nothing |
| `server/bootstrap.sh` | Installs ffmpeg and Flutter on the Sprite |
| `ci/github-actions.yml` | The workflow to copy into the Flutter repository (tested) |
| `ci/gitlab-ci.yml` | The same trigger for GitLab CI (reference only, not tested) |
| `example/app/` | **The sample Flutter app** (a counter). Pull requests that change it get a demo video |
| `.github/workflows/mr-video.yml` | Runs the automation on this repository, for pull requests that touch `example/app/` |
| `docs/setup.md` | **Everything from scratch**: accounts, tokens, Sprite, connectors, the CI trigger and the tests |
| `docs/fly-sprites.md` | What the project uses from Sprites |
| `docs/security.md` | The security model and its known gaps |
| `docs/limits-and-lessons.md` | What does not work and what went wrong |

## Measured

- GitHub Action: **3 to 5 s** per run. The first design waited for the Sprite and took 84 to 89 s.
- Sprite job: 76 to 106 s for a 23 to 26 s video when the first attempt passed. A job that needs retries takes a few minutes.
- Model cost: US$ 0.18 to 0.55 per job on a fresh Sprite with no example scenarios (Sonnet 5.5, low effort), 1 to 3 attempts, about US$ 0.40 on average over 6 pull requests in 4 apps. One run of an app that uses an audio plugin failed all 3 attempts (US$ 0.38) before the skill had the plugin-fake guide. The model is pinned, and a job that reports an Opus model fails.
- Upload: a 1.9 MB video in one request (the gateway accepts up to 8 MB).
- The same pipeline produced videos for four different Flutter apps.

Not measured: peak memory, and the compute cost of a job.

## Status and honest limits

- **GitHub only.** The GitLab CI trigger is a reference; the server does not talk to GitLab yet.
- **The video upload uses an undocumented GitHub endpoint** and a user token with `repo` scope inside the connector. It can change without notice.
- **Code from a pull request runs as the same user as the server**, so a malicious test could read the Claude token. Use it for pull requests you trust.
- The video shows real widgets, not a device. It complements QA on an emulator and does not replace it.
- Each new app needs a scenario. Claude writes it from the diff; for apps it has not seen, that has worked once so far.

## Quick start

Follow [docs/setup.md](docs/setup.md). In short: create a Sprite, push `skills/` and `server/`, create the two connectors with an access policy, write three small files on the Sprite (`config.json`, `secret`, `claude_token`), start the service, set `SPRITE_URL` and `SPRITE_SECRET` in your Flutter repository and add `ci/github-actions.yml` as a workflow.
