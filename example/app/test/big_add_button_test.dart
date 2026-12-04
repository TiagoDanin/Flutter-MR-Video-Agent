import 'package:flutter/material.dart';
import 'package:flutter_mr_demo/main.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('the add button is at least 100 high and still adds', (tester) async {
    await tester.pumpWidget(const SampleCounterApp());

    expect(tester.getSize(find.byKey(const Key('add'))).height, greaterThanOrEqualTo(100));

    await tester.tap(find.byKey(const Key('add')));
    await tester.pump();
    expect(tester.widget<Text>(find.byKey(const Key('count'))).data, '1');
  });
}
