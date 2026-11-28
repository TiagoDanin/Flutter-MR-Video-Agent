// SVG logo (only for apps that already have flutter_svg).
import "dart:io";

import "package:flutter/widgets.dart";
import "package:flutter_svg/flutter_svg.dart";

/// Run inside `tester.runAsync`: reading a file is real IO.
Future<Widget> loadDemoLogo(String path, double size) async {
  final svg = await File(path).readAsString();
  return SvgPicture.string(svg, width: size, height: size);
}
