import 'package:flutter/material.dart';

/// A counter you can change by 1, 5 or 10. Small on purpose: it is the app that pull requests
/// against this repository change, and the one the demo videos are recorded on.
class CounterScreen extends StatefulWidget {
  const CounterScreen({super.key});

  @override
  State<CounterScreen> createState() => _CounterScreenState();
}

class _CounterScreenState extends State<CounterScreen> {
  static const _steps = [1, 5, 10];

  int _count = 0;
  int _step = 1;

  void _change(int delta) => setState(() => _count += delta);

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Sample Counter')),
      body: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Count', textAlign: TextAlign.center, style: text.titleMedium),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                IconButton.filledTonal(
                  key: const Key('down'),
                  onPressed: () => _change(-_step),
                  icon: const Icon(Icons.arrow_downward),
                  tooltip: 'Down',
                ),
                const SizedBox(width: 16),
                Text(
                  '$_count',
                  key: const Key('count'),
                  textAlign: TextAlign.center,
                  style: text.displayLarge?.copyWith(fontWeight: FontWeight.w700),
                ),
                const SizedBox(width: 16),
                IconButton.filledTonal(
                  key: const Key('up'),
                  onPressed: () => _change(_step),
                  icon: const Icon(Icons.arrow_upward),
                  tooltip: 'Up',
                ),
              ],
            ),
            const SizedBox(height: 32),
            Text('Step', textAlign: TextAlign.center, style: text.titleMedium),
            const SizedBox(height: 8),
            SegmentedButton<int>(
              segments: [
                for (final step in _steps)
                  ButtonSegment(value: step, label: Text('$step')),
              ],
              selected: {_step},
              onSelectionChanged: (selection) =>
                  setState(() => _step = selection.first),
            ),
            const SizedBox(height: 24),
            FilledButton.icon(
              onPressed: () => _change(_step),
              icon: const Icon(Icons.add),
              label: Text('Add $_step'),
            ),
            const SizedBox(height: 12),
            OutlinedButton.icon(
              onPressed: () => _change(-_step),
              icon: const Icon(Icons.remove),
              label: Text('Subtract $_step'),
            ),
            const SizedBox(height: 12),
            TextButton(
              onPressed: () => setState(() => _count = 0),
              child: const Text('Reset'),
            ),
          ],
        ),
      ),
    );
  }
}
