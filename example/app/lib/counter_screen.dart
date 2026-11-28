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

  // Every change since the last reset, newest last, so Undo can take them back one by one.
  final List<int> _history = [];

  void _change(int delta) => setState(() {
        _count += delta;
        _history.add(delta);
      });

  void _undo() => setState(() => _count -= _history.removeLast());

  void _reset() => setState(() {
        _count = 0;
        _history.clear();
      });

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
            Text(
              '$_count',
              key: const Key('count'),
              textAlign: TextAlign.center,
              style: text.displayLarge?.copyWith(fontWeight: FontWeight.w700),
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
            FilledButton.tonalIcon(
              key: const Key('undo'),
              onPressed: _history.isEmpty ? null : _undo,
              icon: const Icon(Icons.undo),
              label: Text(_history.isEmpty ? 'Undo' : 'Undo (${_history.length})'),
            ),
            const SizedBox(height: 12),
            TextButton(onPressed: _reset, child: const Text('Reset')),
          ],
        ),
      ),
    );
  }
}
