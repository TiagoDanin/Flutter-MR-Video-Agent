import 'package:flutter/material.dart';
import 'package:flutter_mr_demo/main.dart';
import 'package:flutter_test/flutter_test.dart';

String count(WidgetTester tester) => tester.widget<Text>(find.byKey(const Key('count'))).data!;

void main() {
  testWidgets('up and down change the count by the chosen step', (tester) async {
    await tester.pumpWidget(const SampleCounterApp());

    await tester.tap(find.byKey(const Key('up')));
    await tester.pump();
    expect(count(tester), '1');

    await tester.tap(find.text('5'));
    await tester.pump();
    await tester.tap(find.byKey(const Key('up')));
    await tester.pump();
    expect(count(tester), '6');

    await tester.tap(find.byKey(const Key('down')));
    await tester.pump();
    expect(count(tester), '1');
  });
}
