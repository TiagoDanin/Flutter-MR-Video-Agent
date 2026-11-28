import "dart:io";
import "dart:ui" as ui;

import "package:flutter/material.dart";
import "package:flutter/rendering.dart";
import "package:flutter_test/flutter_test.dart";

import "demo_stage.dart";

class DemoDirector {
  DemoDirector({
    required this.tester,
    required this.state,
    required this.boundaryKey,
    required this.encoder,
    this.framesPerSecond = 30,
  });

  final WidgetTester tester;
  final DemoState state;
  final GlobalKey boundaryKey;
  final Process encoder;
  final int framesPerSecond;

  int framesWritten = 0;

  /// Taps and swipes with their time in seconds, for the sound (sfx.json).
  final List<Map<String, Object>> events = [];

  double get _now => framesWritten / framesPerSecond;

  Duration get _frameDuration =>
      Duration(microseconds: 1000000 ~/ framesPerSecond);

  Future<void> advance(
    Duration duration, {
    void Function(double progress)? onFrame,
  }) async {
    final frames = (duration.inMilliseconds * framesPerSecond / 1000).round();
    for (var frame = 1; frame <= frames; frame++) {
      onFrame?.call(Curves.easeInOutCubic.transform(frame / frames));
      state.refresh();
      await tester.pump(_frameDuration);
      await _captureFrame();
    }
  }

  Future<void> wait(Duration duration) => advance(duration);

  void caption(String title, String subtitle) {
    state.caption = DemoCaption(title: title, subtitle: subtitle);
    state.refresh();
  }

  /// First screen (logo, what changed, who opened the MR): fades in, holds and
  /// fades out before the app appears.
  Future<void> showIntro({
    Duration fadeIn = const Duration(milliseconds: 700),
    Duration hold = const Duration(milliseconds: 3600),
    Duration fadeOut = const Duration(milliseconds: 600),
  }) async {
    await advance(fadeIn, onFrame: (progress) => state.introOpacity = progress);
    await advance(hold);
    await advance(
      fadeOut,
      onFrame: (progress) => state.introOpacity = 1 - progress,
    );
    state.introOpacity = 0;
    state.refresh();
  }

  /// The video fades to black. No logo at the end.
  Future<void> fadeToBlack(Duration duration) async {
    await advance(
      duration,
      onFrame: (progress) => state.fadeProgress = progress,
    );
  }

  Future<void> moveCamera({
    Finder? focusOn,
    required double scale,
    required Duration duration,
  }) async {
    state.touchPosition = null;
    final startScale = state.cameraScale;
    final startFocus = state.cameraFocus;
    final endFocus = focusOn == null
        ? demoCameraCenter
        : Offset(
            demoCameraCenter.dx,
            _stagePointOf(tester.getCenter(focusOn)).dy,
          );

    await advance(
      duration,
      onFrame: (progress) {
        state.cameraScale = ui.lerpDouble(startScale, scale, progress)!;
        state.cameraFocus = Offset.lerp(startFocus, endFocus, progress)!;
      },
    );
  }

  Future<void> tap(Finder finder) async {
    final target = tester.getCenter(finder);
    final start = state.touchPosition ?? Offset(target.dx, demoStageSize.height);

    await advance(
      const Duration(milliseconds: 450),
      onFrame: (progress) =>
          state.touchPosition = Offset.lerp(start, target, progress),
    );

    state.touchPressed = true;
    events.add({"type": "tap", "at": _now});
    await tester.tap(finder, warnIfMissed: false);
    await advance(const Duration(milliseconds: 160));

    state.touchPressed = false;
    await advance(const Duration(milliseconds: 300));
  }

  /// Drags by [delta] around the center of [finder], with the finger visible.
  Future<void> swipe(Finder finder, Offset delta) async {
    // The gesture is centered on the widget: it starts at -delta/2 and ends at +delta/2.
    final from = tester.getCenter(finder) - delta / 2;
    final start = state.touchPosition ?? Offset(from.dx, demoStageSize.height);

    await advance(
      const Duration(milliseconds: 450),
      onFrame: (progress) =>
          state.touchPosition = Offset.lerp(start, from, progress),
    );

    final gesture = await tester.startGesture(from);
    state.touchPressed = true;
    const steps = 18;
    events.add({"type": "swipe", "at": _now, "duration": steps * 33 / 1000});
    var moved = Offset.zero;
    for (var step = 1; step <= steps; step++) {
      final target = delta * Curves.easeInOut.transform(step / steps);
      await gesture.moveBy(target - moved);
      moved = target;
      state.touchPosition = from + moved;
      await advance(const Duration(milliseconds: 33));
    }
    await gesture.up();
    state.touchPressed = false;
    await advance(const Duration(milliseconds: 700));
  }

  /// Long press with the finger visible, to open menus and editors.
  Future<void> longPress(
    Finder finder, {
    Duration hold = const Duration(milliseconds: 700),
  }) async {
    final target = tester.getCenter(finder);
    final start = state.touchPosition ?? Offset(target.dx, demoStageSize.height);

    await advance(
      const Duration(milliseconds: 450),
      onFrame: (progress) =>
          state.touchPosition = Offset.lerp(start, target, progress),
    );

    final gesture = await tester.startGesture(target);
    state.touchPressed = true;
    events.add({"type": "tap", "at": _now});
    await advance(hold);
    await gesture.up();
    state.touchPressed = false;
    await advance(const Duration(milliseconds: 400));
  }

  /// Types key by key so the text shows in the video, with one click per key.
  Future<void> typeText(
    Finder field,
    String text, {
    Duration perKey = const Duration(milliseconds: 260),
  }) async {
    for (var i = 1; i <= text.length; i++) {
      await tester.enterText(field, text.substring(0, i));
      events.add({"type": "tap", "at": _now});
      await advance(perKey);
    }
  }

  Future<void> hideTouch() async {
    state.touchPosition = null;
    state.refresh();
  }

  Offset _stagePointOf(Offset globalPoint) {
    final inverse = Matrix4.inverted(state.cameraMatrix);
    return MatrixUtils.transformPoint(inverse, globalPoint);
  }

  Future<void> _captureFrame() async {
    final boundary =
        boundaryKey.currentContext!.findRenderObject()! as RenderRepaintBoundary;

    await tester.runAsync(() async {
      final image = await boundary.toImage();
      final bytes = await image.toByteData(format: ui.ImageByteFormat.rawRgba);
      image.dispose();
      encoder.stdin.add(bytes!.buffer.asUint8List());
      await encoder.stdin.flush();
    });
    framesWritten++;
    if (framesWritten % 60 == 1) stdout.writeln("frame $framesWritten");
  }
}
