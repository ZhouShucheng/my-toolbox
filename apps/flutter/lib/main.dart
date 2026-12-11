import 'dart:async';

import 'package:flutter/widgets.dart';

import 'dev/spike/spike_runner.dart';

void main() {
  runApp(const SpikeApp());
}

/// Phase 0 的临时外壳：只在 `?spike=1` 时跑解析样本，结果同时写日志和界面。
class SpikeApp extends StatefulWidget {
  const SpikeApp({super.key});

  @override
  State<SpikeApp> createState() => _SpikeAppState();
}

class _SpikeAppState extends State<SpikeApp> {
  String _status = '等待启动';
  String _payload = '';

  @override
  void initState() {
    super.initState();
    _run();
  }

  Future<void> _run() async {
    final enabled = Uri.base.queryParameters['spike'] == '1';
    if (!enabled) {
      setState(() => _status = 'spike 未启用（加 ?spike=1）');
      return;
    }
    try {
      final result = await runParseSpike();
      debugPrint('SPIKE_OK $result');
      setState(() {
        _status = '通过';
        _payload = result;
      });
    } catch (error, stack) {
      debugPrint('SPIKE_FAIL $error\n$stack');
      setState(() => _status = '失败：$error');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.ltr,
      child: ColoredBox(
        color: const Color(0xFF000000),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: DefaultTextStyle(
            style: const TextStyle(
              color: Color(0xFFE8E8F0),
              fontSize: 12,
              height: 1.4,
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Spike A · $_status'),
                const SizedBox(height: 8),
                Expanded(child: SingleChildScrollView(child: Text(_payload))),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
