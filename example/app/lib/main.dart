import 'package:flutter/material.dart';

import 'counter_screen.dart';

void main() => runApp(const SampleCounterApp());

class SampleCounterApp extends StatelessWidget {
  const SampleCounterApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      title: 'Sample Counter',
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF1E88E5)),
        useMaterial3: true,
      ),
      home: const CounterScreen(),
    );
  }
}
