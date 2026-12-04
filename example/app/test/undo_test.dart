import 'package:flutter/material.dart';
import 'package:flutter_mr_demo/main.dart';
import 'package:flutter_test/flutter_test.dart';

String count(WidgetTester tester) => tester.widget<Text>(find.byKey(const Key('count'))).data!;

void main() {
  testWidgets('undo takes changes back one by one and is off when there is nothing to undo', (tester) async {
    await tester.pumpWidget(const SampleCounterApp());

    final undo = find.byKey(const Key('undo'));
    expect(tester.widget<FilledButton>(undo).onPressed, isNull);

    await tester.tap(find.text('Add 1'));
    await tester.pump();
    await tester.tap(find.text('10'));
    await tester.pump();
    await tester.tap(find.text('Add 10'));
    await tester.pump();
    expect(count(tester), '11');
    expect(find.text('Undo (2)'), findsOneWidget);

    await tester.tap(undo);
    await tester.pump();
    expect(count(tester), '1');

    await tester.tap(undo);
    await tester.pump();
    expect(count(tester), '0');
    expect(tester.widget<FilledButton>(undo).onPressed, isNull);
  });

  testWidgets('reset also clears the undo history', (tester) async {
    await tester.pumpWidget(const SampleCounterApp());
    await tester.tap(find.text('Add 1'));
    await tester.pump();
    await tester.tap(find.text('Reset'));
    await tester.pump();
    expect(tester.widget<FilledButton>(find.byKey(const Key('undo'))).onPressed, isNull);
  });
}
