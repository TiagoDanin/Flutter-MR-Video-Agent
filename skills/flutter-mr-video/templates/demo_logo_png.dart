// PNG logo (works for any app, does not need flutter_svg).
import "dart:io";
import "dart:ui" as ui;

import "package:flutter/widgets.dart";

/// Run inside `tester.runAsync`: decoding an image is real IO.
Future<Widget> loadDemoLogo(String path, double size) async {
  final bytes = await File(path).readAsBytes();
  final codec = await ui.instantiateImageCodec(bytes);
  final frame = await codec.getNextFrame();
  // A launcher icon is square edge to edge: round it as the store does.
  return ClipRRect(
    borderRadius: BorderRadius.circular(size * 0.22),
    child: RawImage(
      image: frame.image,
      width: size,
      height: size,
      fit: BoxFit.contain,
    ),
  );
}
