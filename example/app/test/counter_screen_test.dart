import 'package:flutter/material.dart';
import 'package:flutter_mr_demo/main.dart';
import 'package:flutter_test/flutter_test.dart';

// The step buttons also show "1", "5" and "10", so the count is read by its key.
String count(WidgetTester tester) => tester.widget<Text>(find.byKey(const Key('count'))).data!;

void main() {
  testWidgets('adds and subtracts by the chosen step', (tester) async {
    await tester.pumpWidget(const SampleCounterApp());
    expect(count(tester), '0');

    await tester.tap(find.text('Add 1'));
    await tester.pump();
    expect(count(tester), '1');

    await tester.tap(find.text('10'));
    await tester.pump();
    await tester.tap(find.text('Add 10'));
    await tester.pump();
    expect(count(tester), '11');

    await tester.tap(find.text('Subtract 10'));
    await tester.pump();
    expect(count(tester), '1');
  });

  testWidgets('reset goes back to zero', (tester) async {
    await tester.pumpWidget(const SampleCounterApp());
    await tester.tap(find.text('Add 1'));
    await tester.pump();
    await tester.tap(find.text('Reset'));
    await tester.pump();
    expect(count(tester), '0');
  });
}
