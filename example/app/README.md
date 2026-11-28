# Sample Counter

The Flutter app that pull requests against this repository change. When a pull request touches
`example/app/`, the Sprite wakes up, records a short video of the change and comments it on the
pull request (see the workflow in `.github/workflows/mr-video.yml`).

It is a counter you can change by 1, 5 or 10, and it only uses Flutter's own widgets, no plugins, so
anything you add to it can be filmed.

```bash
cd example/app
flutter pub get
flutter test
flutter run
```

The Flutter version is pinned in `.fvmrc`. Do not commit `tool/demo_video/` or `build/`: the Sprite
generates them for every video.
