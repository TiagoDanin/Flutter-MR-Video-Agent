// Generic runner. Do not edit per app: what changes lives in demo_app.dart.
import "dart:convert";
import "dart:io";

import "package:flutter/material.dart";
import "package:flutter/services.dart";
import "package:flutter_test/flutter_test.dart";

import "demo_director.dart";
import "demo_logo.dart";
import "demo_stage.dart";

/// The app-specific part.
abstract class DemoApp {
  Color get brand => const Color(0xFF1E88E5);
  Color get brandDark => const Color(0xFF1A237E);

  /// Fakes for plugins (audio, Firebase, permissions), translations, DI.
  Future<void> setUp();

  /// MaterialApp with theme and localization. Pass `builder` and `home` on to the
  /// MaterialApp untouched: the stage enters through the builder, so the app's
  /// Navigator is the phone's (dialogs and sheets show up in the video).
  Widget wrap({required TransitionBuilder builder, required Widget home});

  /// The real screen the video shows (the content, not the route with Provider).
  Widget buildHome();

  /// Waits for anything that loads with real IO, such as translations. Runs before the scene.
  Future<void> waitReady(WidgetTester tester) async {}

  Future<void> scenario(DemoDirector director, WidgetTester tester);
}

Future<void> _loadFont(String family, List<String> paths) async {
  final loader = FontLoader(family);
  for (final path in paths) {
    final bytes = await File(path).readAsBytes();
    loader.addFont(Future.value(ByteData.sublistView(bytes)));
  }
  await loader.load();
}

// Without these fonts text and icons render as squares. The SDK ships both,
// so no file from the app is needed. The file name casing varies by OS, so
// the search ignores case.
Future<void> _loadSdkFonts() async {
  final root = Platform.environment["FLUTTER_ROOT"];
  if (root == null) return;
  final dir = Directory("$root/bin/cache/artifacts/material_fonts");
  if (!dir.existsSync()) return;
  final roboto = <String>[];
  String? icons;
  for (final file in dir.listSync().whereType<File>()) {
    final name = file.uri.pathSegments.last.toLowerCase();
    if (name == "materialicons-regular.otf") icons = file.path;
    if (name.startsWith("roboto-") && name.endsWith(".ttf")) {
      roboto.add(file.path);
    }
  }
  if (icons != null) await _loadFont("MaterialIcons", [icons]);
  if (roboto.isNotEmpty) await _loadFont("Roboto", roboto);
}

// Fonts declared under `flutter: fonts:` in the app's pubspec.
// shortcut: only reads the app's own fonts (not package fonts), review if a glyph is missing.
Future<void> _loadPubspecFonts() async {
  final file = File("pubspec.yaml");
  if (!file.existsSync()) return;
  final families = <String, List<String>>{};
  String? family;
  var inFonts = false;
  for (final line in file.readAsLinesSync()) {
    final text = line.trim();
    if (text.isEmpty || text.startsWith("#")) continue;
    final indent = line.length - line.trimLeft().length;
    if (!inFonts) {
      if (indent == 2 && text == "fonts:") inFonts = true;
      continue;
    }
    if (indent <= 2) break;
    final fam = RegExp(r"family:\s*['\x22]?([^'\x22#]+?)['\x22]?\s*$").firstMatch(text);
    if (fam != null) family = fam.group(1);
    final asset = RegExp(r"asset:\s*['\x22]?([^'\x22#\s]+)").firstMatch(text);
    if (asset != null && family != null) {
      final path = asset.group(1)!;
      if (path.endsWith(".ttf") || path.endsWith(".otf")) {
        families.putIfAbsent(family, () => []).add(path);
      }
    }
  }
  for (final entry in families.entries) {
    final existing = entry.value.where((path) => File(path).existsSync()).toList();
    if (existing.isNotEmpty) await _loadFont(entry.key, existing);
  }
}

void runDemo(DemoApp app) {
  setUpAll(() async {
    TestWidgetsFlutterBinding.ensureInitialized();
    await _loadSdkFonts();
    await _loadPubspecFonts();
    await app.setUp();
  });

  testWidgets(
    "generates the change video",
    timeout: const Timeout(Duration(minutes: 15)),
    (tester) async {
      tester.view.physicalSize = demoStageSize;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);

      final meta = DemoMeta.fromJson(
        jsonDecode(File("build/demo_video/meta.json").readAsStringSync())
            as Map<String, dynamic>,
      );
      final outputPath =
          Platform.environment["DEMO_VIDEO_OUTPUT"] ??
          "build/demo_video/demo.mp4";
      await tester.runAsync(
        () => Directory(File(outputPath).parent.path).create(recursive: true),
      );

      final encoder = (await tester.runAsync(
        () => Process.start("ffmpeg", [
          "-y",
          "-loglevel",
          "error",
          "-f",
          "rawvideo",
          "-pix_fmt",
          "rgba",
          "-s",
          "${demoStageSize.width.toInt()}x${demoStageSize.height.toInt()}",
          "-framerate",
          "30",
          "-i",
          "-",
          "-c:v",
          "libx264",
          "-pix_fmt",
          "yuv420p",
          "-crf",
          "18",
          "-movflags",
          "+faststart",
          outputPath,
        ]),
      ))!;

      final logo = (await tester.runAsync(
        () => loadDemoLogo(meta.logoPath, 440),
      ))!;
      final state = DemoState();
      final boundaryKey = GlobalKey();

      await tester.pumpWidget(
        app.wrap(
          builder: (context, child) => DemoStage(
            state: state,
            boundaryKey: boundaryKey,
            meta: meta,
            logo: logo,
            phoneChild: child ?? const SizedBox.shrink(),
            brand: app.brand,
            brandDark: app.brandDark,
          ),
          home: app.buildHome(),
        ),
      );
      await app.waitReady(tester);

      final director = DemoDirector(
        tester: tester,
        state: state,
        boundaryKey: boundaryKey,
        encoder: encoder,
      );

      await director.showIntro();
      await app.scenario(director, tester);
      await director.fadeToBlack(const Duration(milliseconds: 1800));
      await director.wait(const Duration(milliseconds: 300));
      await tester.runAsync(
        () => File("build/demo_video/sfx.json").writeAsString(jsonEncode(director.events)),
      );

      await tester.runAsync(() async {
        await encoder.stdin.close();
        final exitCode = await encoder.exitCode;
        expect(exitCode, 0);
        await Future<void>.delayed(const Duration(milliseconds: 500));
      });

      debugPrint(
        "Video written: $outputPath (${director.framesWritten} frames)",
      );
    },
  );
}
