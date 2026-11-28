// Example scenario for the sample app in example/app. It films the counter: pick the step,
// add, subtract and reset. Copy it to ~/examples on the Sprite so Claude can read it as a model.
import "package:flutter/material.dart";
import "package:flutter_mr_demo/counter_screen.dart";
import "package:flutter_test/flutter_test.dart";

import "demo_director.dart";
import "demo_runner.dart";

class AppDemo extends DemoApp {
  @override
  Color get brand => const Color(0xFF1E88E5);
  @override
  Color get brandDark => const Color(0xFF0D3C73);

  // The app uses only Flutter's own widgets: there is no plugin to fake.
  @override
  Future<void> setUp() async {}

  // Pass builder and home on to the MaterialApp untouched: the stage enters through the builder.
  @override
  Widget wrap({required TransitionBuilder builder, required Widget home}) => MaterialApp(
    debugShowCheckedModeBanner: false,
    theme: ThemeData(colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF1E88E5)), useMaterial3: true),
    builder: builder,
    home: home,
  );

  @override
  Widget buildHome() => const CounterScreen();

  @override
  Future<void> scenario(DemoDirector director, WidgetTester tester) async {
    final add = find.text("Add 1");

    director.caption("Count up", "Tap Add to add one");
    await director.wait(const Duration(milliseconds: 1200));
    await director.tap(add);
    await director.tap(add);
    await director.wait(const Duration(milliseconds: 600));

    director.caption("Pick a bigger step", "Choose 10, then add");
    await director.tap(find.text("10"));
    await director.tap(find.text("Add 10"));
    await director.wait(const Duration(milliseconds: 600));

    director.caption("Or take some away", "Subtract uses the same step");
    await director.tap(find.text("Subtract 10"));
    await director.wait(const Duration(milliseconds: 800));

    director.caption("Start over", "Reset goes back to zero");
    await director.tap(find.text("Reset"));
    await director.hideTouch();
    await director.wait(const Duration(milliseconds: 1800));
  }
}

void main() => runDemo(AppDemo());
