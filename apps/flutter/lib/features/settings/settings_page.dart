import 'package:material_ui/material_ui.dart';

import '../../capabilities/parse/self_test.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/pixel_controls.dart';
import '../../core/widgets/pixel_panel.dart';

/// 设置页：外观、账号与诊断。样式全部来自主题 token。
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
    final result = await runParseSelfTest();
    if (!mounted) return;
    setState(() {
      _testing = false;
      _selfTest = result;
    });
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return ListView(
      padding: t.metrics.pagePadding,
      children: [
        Text('设置', style: t.type.display),
        SizedBox(height: t.metrics.sm),
        Text('外观、账号与数据同步；解析画质、Cookie 和文件名模板在解析页的解析设置里。', style: t.type.caption),
        SizedBox(height: t.metrics.xl),
        PixelPanel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _sectionTitle(context, Icons.palette_outlined, '外观'),
              SizedBox(height: t.metrics.lg - 2),
              Text('默认主题', style: t.type.label),
              SizedBox(height: t.metrics.sm),
              PixelSegmented(
                options: const [
                  (icon: Icons.desktop_windows_outlined, label: '跟随系统'),
                  (icon: Icons.wb_sunny_outlined, label: '浅色'),
                  (icon: Icons.nightlight_outlined, label: '深色'),
                ],
                selected: _mode,
                onChanged: (value) => setState(() => _mode = value),
              ),
              SizedBox(height: t.metrics.md + 2),
              Container(height: 1, color: t.colors.shade),
              SizedBox(height: t.metrics.md + 2),
              Text('自定义主题', style: t.type.label),
              SizedBox(height: t.metrics.sm),
              const PixelSelect(value: '像素（深）'),
              SizedBox(height: t.metrics.md - 2),
              Row(
                children: [
                  const Expanded(
                    child: PixelActionButton(
                      icon: Icons.edit_outlined,
                      label: '编辑',
                      enabled: false,
                    ),
                  ),
                  SizedBox(width: t.metrics.sm),
                  const Expanded(
                    child: PixelActionButton(
                      icon: Icons.copy_all_outlined,
                      label: '另存',
                    ),
                  ),
                  SizedBox(width: t.metrics.sm),
                  const Expanded(
                    child: PixelActionButton(
                      icon: Icons.add,
                      label: '新建',
                      primary: true,
                    ),
                  ),
                  SizedBox(width: t.metrics.sm),
                  const Expanded(
                    child: PixelActionButton(
                      icon: Icons.file_upload_outlined,
                      label: '安装',
                    ),
                  ),
                  SizedBox(width: t.metrics.sm),
                  const Expanded(
                    child: PixelActionButton(
                      icon: Icons.file_download_outlined,
                      label: '导出',
                    ),
                  ),
                ],
              ),
              SizedBox(height: t.metrics.md - 2),
              Text('内置主题可直接选择；新建或安装后会出现在这里。', style: t.type.caption),
              SizedBox(height: t.metrics.md),
              PixelCheckbox(
                checked: _quickButton,
                label: '显示全局快捷主题按钮',
                onChanged: (value) => setState(() => _quickButton = value),
              ),
            ],
          ),
        ),
        SizedBox(height: t.metrics.lg),
        PixelPanel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _sectionTitle(context, Icons.person_outline, '账号'),
              SizedBox(height: t.metrics.md),
              Text(
                '注册需要邀请码。登录后可在多台设备同步书签；平台 Cookie 同步只在 App 里提供。',
                style: t.type.caption,
              ),
              SizedBox(height: t.metrics.md + 2),
              Row(
                children: [
                  const Expanded(
                    child: PixelButton(label: '登录', expanded: true),
                  ),
                  SizedBox(width: t.metrics.md),
                  const Expanded(
                    child: PixelButton(label: '注册', expanded: true),
                  ),
                ],
              ),
              SizedBox(height: t.metrics.lg - 2),
              const PixelField(label: '邮箱', value: ''),
              SizedBox(height: t.metrics.md),
              const PixelField(label: '密码', value: '', obscure: true),
            ],
          ),
        ),
        SizedBox(height: t.metrics.lg),
        PixelPanel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _sectionTitle(context, Icons.health_and_safety_outlined, '诊断'),
              SizedBox(height: t.metrics.md),
              Text(
                '三段自检都在设备本地完成，不访问外网：QuickJS 与 parse bundle、固定样本解析链路、ffmpeg 原生执行。',
                style: t.type.caption,
              ),
              SizedBox(height: t.metrics.md + 2),
              PixelButton(
                label: _testing ? '自检中…' : '运行解析自检',
                primary: true,
                onTap: _testing ? null : _runSelfTest,
              ),
              if (_selfTest != null) ...[
                SizedBox(height: t.metrics.md),
                Text(
                  '结果：${_selfTest!.headline}',
                  style: t.type.body.copyWith(
                    color: _selfTest!.ok ? t.colors.success : t.colors.danger,
                  ),
                ),
                for (final stage in _selfTest!.stages) ...[
                  SizedBox(height: t.metrics.md - 2),
                  Text(
                    '${stage.ok ? '✓' : '✗'} ${stage.title}',
                    style: t.type.caption.copyWith(
                      color: stage.ok ? t.colors.success : t.colors.danger,
                    ),
                  ),
                  for (final line in stage.lines)
                    Text('  $line', style: t.type.caption),
                  if (stage.error != null)
                    Text(
                      '  ${stage.error}',
                      style: t.type.caption.copyWith(color: t.colors.danger),
                    ),
                ],
              ],
            ],
          ),
        ),
      ],
    );
  }

  Widget _sectionTitle(BuildContext context, IconData icon, String text) {
    final t = context.tokens;
    return Row(
      children: [
        Icon(icon, size: t.metrics.iconSmall + 2, color: t.colors.label),
        SizedBox(width: t.metrics.sm),
        Text(text, style: t.type.heading),
      ],
    );
  }
}
