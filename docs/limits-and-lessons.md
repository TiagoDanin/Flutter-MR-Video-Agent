# Limits and lessons

What does not work, what went wrong while building this, and what each mistake taught. Written so the next person does not repeat them.

## Not built

- **No GitLab support in the server.** The trigger file exists (`ci/gitlab-ci.yml`) but it is untested, and the server reads the merge request and posts the comment through the GitHub connector only. For GitLab you would add a Custom API connector for `gitlab.com` and a GitLab branch in `server/server.mjs`. GitLab is easier on one point: the project uploads API takes the video directly, so the attachment workaround is not needed.
- **No per-job isolation.** All jobs run as the same user on one Sprite (see `docs/security.md`).
- **Peak memory and the compute cost of a job were not measured.**

## The first design waited for the Sprite, and that was wrong

The first version of the workflow waited for the Sprite to finish, downloaded the video and commented from the Action. It worked, but the pipeline ran 84 to 89 s per pull request and the Action stored artifacts nobody had asked for. The design that stayed: the Action sends one request and leaves (3 to 5 s), and the Sprite does everything else, including the comment. Lesson: a CI job that waits for an agent pays for the waiting.

## Mistakes that were mine

- **A connector created before testing the alternative.** The upload connector (`uploads.github.com`) was built on an assumption that the OAuth connector could not do the upload. It was tested afterwards: the OAuth connector forwards to `api.github.com`, where `/user-attachments/assets` answers 404. The assumption was right, but it should have been tested first.
- **A permission rule that blocked the job's own code.** Claude was denied reading the server folder, and the job folders were inside it, so Claude could not read the pull request. The result was an empty 9-second video. Fix: the code now lives in `~/work`, outside the protected folder, and a scenario that is still the skeleton counts as a failed attempt.
- **Checking too early.** A leftover folder looked like data kept after a job; it was the cleanup still running.

## Things that broke and how they were fixed

| Symptom | Cause | Fix |
|---|---|---|
| `ENOENT ... src/tool/demo_video/demo_app.dart` | Three of the apps keep the Flutter project in `app/`, and the server looked at the repository root | The server finds the project folder (root or `app/`) and uses it everywhere |
| `<app> requires SDK version ^3.13.4` | Each app pins its Flutter version in `.fvmrc`; the Sprite had 3.41.1 | The server reads `.fvmrc` and installs that version on demand, after checking it is a plain `x.y.z` |
| `fvm: command not found` | The skill called `fvm flutter` because the app has `.fvmrc`; the Sprite has only `flutter` | Use `fvm` only if it exists |
| Dialogs missing from the video, test green | `showDialog` opens on the root Navigator, which was outside the recorded stage | The stage enters through the MaterialApp `builder`, so the app's Navigator is the phone's |
| Text as squares | `flutter test` uses the Ahem font by default | The runner loads Roboto and MaterialIcons from the SDK and the app's own fonts |
| `claude exited with code 1` | The Claude subscription's 5-hour limit | Wait for the reset. The server now reports the message Claude sends instead of carrying on |
| Comment said `A ?s video` | The Action runner had no `ffprobe` | The server measures the duration and the comment no longer needs it |
| `claude exited with code 1: Not logged in` on a new Sprite | The server read `~/mrvideo/claude_token` once, at startup, and was started before the file existed | The token is read on every use, so writing it later works without a restart |
| 3 failed attempts, `MissingPluginException` | The scenario did not fake a plugin that has no test implementation (audio) | The skill has a "When the test fails" table and the skeleton carries the audio and `SharedPreferences` fakes, commented |
| `claude setup-token` printed a URL and quit | It needs an interactive terminal | Run it in your own terminal. To do it from a script, run it inside a pseudo-terminal at least 300 columns wide: at 80 columns the token wraps and is saved cut at 79 characters (401 on first use) |
| `sprite file push -r` made `\home\sprite\...` files | The CLI treated the path as a file name | Push a tarball and extract it inside the Sprite |
| Two sed/regex patches broke JSON | The translation files have mixed CRLF and LF line endings, and an anchor swallowed a line break | Insert text by single-line anchors, then parse the JSON to validate |

## What the demo videos do not prove

The video shows the app's real widgets, not a device. Native plugins are fakes, WebViews and platform views do not render, and the app's own audio is silent in the test. It complements QA on an emulator; it does not replace it. Each new app still needs a screen, plugin fakes and a scenario. Claude writes them from the diff, and that can fail for an app it has never seen. What was actually observed on apps other than the one the skill was built on: the first run on three other apps failed for infrastructure reasons (project folder, usage limit) before any scenario was tested. After the fix, one of them recorded a video on the first try, with a scenario Claude wrote for an app it had not seen. The other two pull requests were closed before they ran again. So the evidence for unfamiliar apps is one success, which is not enough to promise it works everywhere.
