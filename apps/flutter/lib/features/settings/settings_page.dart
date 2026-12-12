import 'package:material_ui/material_ui.dart';

import '../../capabilities/parse/quickjs_self_test.dart';
import '../../core/theme/pixel.dart';
import '../../core/widgets/pixel_controls.dart';
import '../../core/widgets/pixel_panel.dart';

/// Spike C：设置页的视觉样张。
///
/// 目标是对齐旧版像素主题的观感（描边、抖动、点阵字、硬投影），
/// 交互只保留分段控件与复选框，真实设置项在 Phase 1 接入。
class SettingsPage extends StatefulWidget {
  const SettingsPage({super.key});

  @override
  State<SettingsPage> createState() => _SettingsPageState();
}

class _SettingsPageState extends State<SettingsPage> {
  int _mode = 0;
  bool _quickButton = true;
  bool _testing = false;
  ParseSelfTestResult? _selfTest;

  Future<void> _runSelfTest() async {
    setState(() {
      _testing = true;
      _selfTest = null;
    });
    final result = await runParseEngineSelfTest();
    if (!mounted) return;
    setState(() {
      _testing = false;
      _selfTest = result;
    });
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 24, 20, 120),
      children: [
        const Text('设置', style: Pixel.title),
        const SizedBox(height: 6),
        Text(
          '外观、账号与数据同步；解析画质、Cookie 和文件名模板在解析页的解析设置里。',
          style: Pixel.small.copyWith(height: 1.6),
        ),
        const SizedBox(height: 22),
        PixelPanel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _sectionTitle(Icons.palette_outlined, '外观'),
              const SizedBox(height: 14),
              const Text('默认主题', style: Pixel.fieldLabel),
              const SizedBox(height: 6),
              PixelSegmented(
                options: const [
                  (icon: Icons.desktop_windows_outlined, label: '跟随系统'),
                  (icon: Icons.wb_sunny_outlined, label: '浅色'),
                  (icon: Icons.nightlight_outlined, label: '深色'),
                ],
                selected: _mode,
                onChanged: (value) => setState(() => _mode = value),
              ),
              const SizedBox(height: 12),
              Container(height: 1, color: const Color(0xFF2A2A3D)),
              const SizedBox(height: 12),
              const Text('自定义主题', style: Pixel.fieldLabel),
              const SizedBox(height: 6),
              const PixelSelect(value: '像素（深）'),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: PixelActionButton(
                      icon: Icons.edit_outlined,
                      label: '编辑',
                      enabled: false,
                    ),
                  ),
                  const SizedBox(width: 6),
                  const Expanded(
                    child: PixelActionButton(
                      icon: Icons.copy_all_outlined,
                      label: '另存',
                    ),
                  ),
                  const SizedBox(width: 6),
                  const Expanded(
                    child: PixelActionButton(
                      icon: Icons.add,
                      label: '新建',
                      primary: true,
                    ),
                  ),
                  const SizedBox(width: 6),
                  const Expanded(
                    child: PixelActionButton(
                      icon: Icons.file_upload_outlined,
                      label: '安装',
                    ),
                  ),
                  const SizedBox(width: 6),
                  const Expanded(
                    child: PixelActionButton(
                      icon: Icons.file_download_outlined,
                      label: '导出',
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Text('内置主题可直接选择；新建或安装后会出现在这里。', style: Pixel.small),
              const SizedBox(height: 10),
              PixelCheckbox(
                checked: _quickButton,
                label: '显示全局快捷主题按钮',
                onChanged: (value) => setState(() => _quickButton = value),
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        PixelPanel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _sectionTitle(Icons.person_outline, '账号'),
              const SizedBox(height: 10),
              Text(
                '注册需要邀请码。登录后可在多台设备同步书签；平台 Cookie 同步只在 App 里提供。',
                style: Pixel.small.copyWith(height: 1.6),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  const Expanded(
                    child: PixelButton(label: '登录', expanded: true),
                  ),
                  const SizedBox(width: 10),
                  const Expanded(
                    child: PixelButton(label: '注册', expanded: true),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              const PixelField(label: '邮箱', value: ''),
              const SizedBox(height: 10),
              const PixelField(label: '密码', value: '', obscure: true),
            ],
          ),
        ),
        const SizedBox(height: 16),
        PixelPanel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _sectionTitle(Icons.health_and_safety_outlined, '诊断'),
              const SizedBox(height: 10),
              Text(
                '在设备上跑一次解析引擎自检：QuickJS 启动、parse bundle 加载、URL shim 与命名逻辑。',
                style: Pixel.small.copyWith(height: 1.6),
              ),
              const SizedBox(height: 12),
              PixelButton(
                label: _testing ? '自检中…' : '运行解析引擎自检',
                primary: true,
                onTap: _testing ? null : _runSelfTest,
              ),
              if (_selfTest != null) ...[
                const SizedBox(height: 10),
                Text(
                  '结果：${_selfTest!.headline}',
                  style: Pixel.body.copyWith(
                    color: _selfTest!.ok ? Pixel.green : Pixel.danger,
                  ),
                ),
                if (_selfTest!.error != null)
                  Text(
                    _selfTest!.error!,
                    style: Pixel.small.copyWith(color: Pixel.danger),
                  ),
                for (final line in _selfTest!.lines)
                  Text(line, style: Pixel.small),
              ],
            ],
          ),
        ),
      ],
    );
  }

  Widget _sectionTitle(IconData icon, String text) {
    return Row(
      children: [
        Icon(icon, size: 16, color: Pixel.label),
        const SizedBox(width: 6),
        Text(text, style: Pixel.section),
      ],
    );
  }
}
