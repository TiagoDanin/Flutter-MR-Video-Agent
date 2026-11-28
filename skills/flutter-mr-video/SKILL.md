---
name: flutter-mr-video
description: Records a vertical demo video (1080x1920, up to 1 minute) of a merge request or pull request on any Flutter app, using only flutter test and ffmpeg, with no emulator, device or backend. The first screen shows the app logo, its name, what changed and who opened the MR. It ends by fading to black, with no logo. It has an upbeat background track and a sound on every tap and swipe. Always in English. Use when asked for an MR video, a feature demo, a what's-new video or a video changelog.
---

# MR video for Flutter apps

Renders the app's real screens inside a `flutter test`, taps the widgets, pipes every frame to ffmpeg and mixes a synthesized soundtrack. It works on any Flutter app: the generic part lives in the skill, and only one file per app is edited.

## Structure of the video

1. **First screen (about 5 s):** app logo, app name, a "WHAT'S NEW" badge, the change title, a summary, the MR number ("MERGE REQUEST #57") and "Opened by NAME".
2. **Walkthrough:** the app inside a phone frame, a short caption at the top, a visible finger and zoom on the points that matter. Dialogs, bottom sheets and snackbars open inside the phone.
3. **Ending:** the video fades to black. No logo, no end card.
4. **Audio:** a synthesized 120 bpm track, always present, plus a click on every tap, long press and typed key, and a whoosh on every swipe.

## Rules

- At most 1 minute long. 30 to 45 s is ideal.
- Flat look: solid colors, no gradients. Short captions at the top.
- The video starts by showing the way to the feature (home, menu, an already open modal).
- **The video is always in English**: captions, title, summary, labels and the app UI (run the app with the `en` locale). No em dashes in the text.
- "Opened by" is whoever opened the MR, **not the app's author**. It comes from `--author` (or from the top committer). Anyone who committed but did not open the MR appears separately, as "Commits by ...". Git names only (`%an`), never emails. Bots (dependabot, renovate, github-actions) are left out.
- The MR number comes from `--mr` (or the `MR_NUMBER` variable). Without it the video shows "#000".
- The title and summary are written by whoever makes the video, from the diff: the title says what the user gains, not the commit name.
- Do not claim in a caption anything the video does not show. The app's own sound, for example, is silent in the test.

## Commands

`mrvideo` is `node skills/flutter-mr-video/bin/mrvideo.mjs`. `--app` accepts the repository root or the app folder (`app/`).

```bash
mrvideo doctor                       # ffmpeg, ffprobe, git, bash and flutter
mrvideo init  --app DIR              # finds the logo and installs tool/demo_video/ in the app
mrvideo logo  --app DIR [--dry]      # only prints the detected logo and name
mrvideo meta  --app DIR --base REF --head REF --title "..." --summary "..." --mr 57 --author "Name" [--lang en] [--name "..."] [--logo FILE]
mrvideo run   --app DIR              # flutter test + soundtrack + mix
mrvideo finish --app DIR
```

Output: `build/demo_video/demo_final.mp4` (`demo.mp4` is the version without audio).

## How the logo and the name are chosen

Logo, in order: `image_path` of `flutter_launcher_icons`, a `logo*` file under `assets/`, `icon` or `app_icon` under `assets/` or `store/`, the Android `ic_launcher` (highest resolution), the iOS `AppIcon`, the web icon. An SVG is only used if the app has `flutter_svg`; otherwise the PNG wins. If the pick is wrong, pass `--logo PATH` to `meta`.

Name: `android:label` (resolved in `values-<language>/strings.xml`), then `CFBundleDisplayName`, then the package name. `--name` overrides it.

Authors and change: `git log BASE..HEAD`. In CI, pass `--base` with the MR's base commit. Without `--base` it uses the merge base with `origin/main` or `main`. A server that gets the code without git history passes `--commit-authors "A,B"` instead.

## What is per app

`init` copies these from `skills/flutter-mr-video/templates/` into the app's `tool/demo_video/`:

- `demo_director.dart`, `demo_stage.dart`, `demo_runner.dart` and `demo_logo.dart` (the PNG or the SVG variant, `demo_logo_png.dart` or `demo_logo_svg.dart`): generic, overwritten on every `init`.
- `demo_app.dart`, written from the skeleton `demo_app.dart.tmpl`: **the only file the agent edits.** `init` creates it only if it does not exist.

In `demo_app.dart`:

1. `buildHome()`: the real screen the MR changed. Use the screen's content, not the route with Provider and navigation.
2. `wrap({builder, home})`: a MaterialApp with the app's theme and localization. **Pass `builder` and `home` on to the MaterialApp untouched.** The stage enters through the `builder`, which makes the app's Navigator the phone's, so dialogs show up in the video.
3. `setUp()`: fakes for plugins that have no test implementation (audio, Firebase, permissions, `shared_preferences`).
4. `waitReady()`: waits for anything that loads with real IO, such as translations.
5. `scenario()`: the script (`caption`, `moveCamera(focusOn:, scale:)`, `tap`, `longPress`, `swipe`, `typeText`, `wait`). Every gesture records its time for the sound.
6. `brand` and `brandDark`: the brand colors.

The skeleton `templates/demo_app.dart.tmpl` shows where each of these goes. `waitReady()` is optional and does nothing by default.

## Steps for one MR

1. `mrvideo doctor`, then `mrvideo init --app DIR`.
2. Read the diff and the affected screen. Pick the starting point and the path to the feature.
3. `mrvideo meta ...` with a title and summary written from the diff.
4. Edit `demo_app.dart`: screen, fakes and script.
5. `mrvideo run --app DIR`.
6. Look at the frames before delivering: `ffmpeg -i demo_final.mp4 -vf "fps=1/2.5,scale=270:-1,tile=6x2" -frames:v 1 sheet.png`.
7. Check that there is an audio track and the volume does not clip (`finish` prints `max_volume`).

## When the test fails: fix it yourself

Work from the test output you are given, change only `demo_app.dart`, and do not stop at the first guess. Read the error, name the cause, fix that cause, and check the file against the next likely error before finishing.

| Error in the output | Cause | Fix in `demo_app.dart` |
|---|---|---|
| `MissingPluginException(No implementation found for method X on channel Y)` | A plugin the screen uses has no test implementation. The channel name says which one (for example `xyz.luan/audioplayers` is `audioplayers`) | Find the package in `pubspec.yaml`, then fake it in `setUp()`: its platform interface (`<package>_platform_interface`) with a fake that returns empty streams and `Future.value()`, or a mock handler for the channel. For audio, uncomment the fakes in the skeleton. A `listen` or `init` call usually means a second interface (a global one) also needs a fake |
| The exception is thrown "after the test had completed" | A fake covers only part of the plugin: some call or stream is still unfaked | Fake every interface the package has, not only the first one reported |
| `LateInitializationError`, `Null check operator`, `Provider not found` | The screen needs an object that the real app provides above it | Mount the screen with that object (a provider, a fake that `implements` the ViewModel) in `buildHome()` or `wrap()` |
| `No MediaQuery`, `No Directionality`, `No Material widget` | The screen was mounted outside a MaterialApp | Return it from `buildHome()` and pass `builder` and `home` to MaterialApp in `wrap()` |
| `A RenderFlex overflowed` | The screen is built for another size | Not a failure of the video: leave it, or wrap the content in a `SizedBox` with a phone size |
| `Bad state: No element`, `Found 0 widgets` | The finder does not match what is on screen | Read the widget code for the real text, key or type. Do not invent labels |
| Timeout, `pumpAndSettle timed out` | An animation or a timer never ends | Use `director.wait` instead of settling, and fake the periodic service |
| Square glyphs in the frames | A font is not loaded | See the fonts pitfall below |

If a plugin or service is not in this table, apply the same method: the stack trace names the package, the package's `pubspec.yaml` and its source in `.pub-cache` or `~/.pub-cache` show its platform interface, and a fake that returns empty values is enough because the video never needs the real result.

## Known pitfalls

- Fonts: the runner loads Roboto and MaterialIcons from the SDK (`$FLUTTER_ROOT/bin/cache/artifacts/material_fonts`) and the fonts declared in the app's `pubspec`. Package fonts and `google_fonts` are not loaded: if squares show up, download the `.ttf` and declare it under `flutter: fonts:` or register it in `setUp()`.
- `showDialog` opens on the root Navigator. If the stage is placed outside the MaterialApp `builder`, the dialog disappears from the video (the test passes but the viewer sees nothing). Always use `wrap` with `builder` and `home`, and check in the frames that the dialog shows.
- A plugin with no test implementation throws `MissingPluginException`. Swap the platform for a fake in `setUp()` (for example `audioplayers`: a silent fake of the platform interface, shown commented in `templates/demo_app.dart.tmpl`).
- Real IO (reading a file, loading a translation) hangs on the fake clock. Use `tester.runAsync`.
- `find.text(...)` can match more than one widget (a title and a menu item). Use `.last` or another finder.
- A screen that fetches data from the network needs fixed data. No backend.
- `flutter test` may run `pub get` and touch `pubspec.lock`. Check `git status` before committing.
- Plugin audio is silent in the test. The video's sound is the track plus tap and swipe sounds, never the app's own sound.
- A screen with a ViewModel and Provider can be mounted with a fake that `implements` the ViewModel. Widgets that depend on a pure engine can use the real engine.

## Limits

- The video shows the app's real interface, but it is not a device: native plugins are fakes, and WebViews and platform views do not render. It does not replace QA on an emulator or a device.
- The track is synthesized with ffmpeg filters. It is energetic, but simple.
