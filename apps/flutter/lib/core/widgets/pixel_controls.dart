import 'package:material_ui/material_ui.dart';

import '../theme/pixel.dart';
import 'pixel_panel.dart';

/// 分段控件：带图标的选项，选中项底色更亮。
class PixelSegmented extends StatelessWidget {
  const PixelSegmented({
    super.key,
    required this.options,
    required this.selected,
    required this.onChanged,
  });

  final List<({IconData icon, String label})> options;
  final int selected;
  final ValueChanged<int> onChanged;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        border: Border.all(color: Pixel.frame, width: 2),
      ),
      child: Row(
        children: [
          for (var index = 0; index < options.length; index += 1) ...[
            if (index > 0) Container(width: 2, height: 36, color: Pixel.frame),
            Expanded(
              child: GestureDetector(
                onTap: () => onChanged(index),
                behavior: HitTestBehavior.opaque,
                child: Container(
                  height: 36,
                  color: index == selected
                      ? const Color(0xFF1F1F2C)
                      : Colors.transparent,
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(
                        options[index].icon,
                        size: 14,
                        color: index == selected ? Pixel.text : Pixel.muted,
                      ),
                      const SizedBox(width: 5),
                      Text(
                        options[index].label,
                        style: index == selected
                            ? Pixel.body.copyWith(color: Pixel.text)
                            : Pixel.body.copyWith(color: Pixel.muted),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// 外观卡片里那排方形操作键。
class PixelActionButton extends StatelessWidget {
  const PixelActionButton({
    super.key,
    required this.icon,
    required this.label,
    this.primary = false,
    this.enabled = true,
    this.onTap,
  });

  final IconData icon;
  final String label;
  final bool primary;
  final bool enabled;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final foreground = primary ? Pixel.page : Pixel.label;
    return Opacity(
      opacity: enabled ? 1 : 0.6,
      child: GestureDetector(
        onTap: enabled ? onTap : null,
        behavior: HitTestBehavior.opaque,
        child: Container(
          height: 56,
          decoration: BoxDecoration(
            color: primary ? Pixel.yellow : Pixel.panel,
            border: Border.all(
              color: primary ? Pixel.yellow : Pixel.frame,
              width: 2,
            ),
          ),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: 18, color: foreground),
              const SizedBox(height: 4),
              Text(label, style: Pixel.button.copyWith(color: foreground)),
            ],
          ),
        ),
      ),
    );
  }
}

/// 像素复选框：选中是黄底黑勾。
class PixelCheckbox extends StatelessWidget {
  const PixelCheckbox({
    super.key,
    required this.checked,
    required this.label,
    required this.onChanged,
  });

  final bool checked;
  final String label;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: () => onChanged(!checked),
      behavior: HitTestBehavior.opaque,
      child: Row(
        children: [
          Container(
            width: 18,
            height: 18,
            decoration: BoxDecoration(
              color: checked ? Pixel.yellow : Colors.transparent,
              border: Border.all(
                color: checked ? Pixel.yellow : Pixel.frame,
                width: 2,
              ),
            ),
            child: checked
                ? const Icon(Icons.check, size: 12, color: Pixel.page)
                : null,
          ),
          const SizedBox(width: 8),
          Expanded(child: Text(label, style: Pixel.body)),
        ],
      ),
    );
  }
}

/// 下拉入口：只展示当前值，点击交给后续页面。
class PixelSelect extends StatelessWidget {
  const PixelSelect({super.key, required this.value, this.onTap});

  final String value;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      behavior: HitTestBehavior.opaque,
      child: PixelWell(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
        child: Row(
          children: [
            Expanded(child: Text(value, style: Pixel.body)),
            const Icon(Icons.expand_more, size: 16, color: Pixel.muted),
          ],
        ),
      ),
    );
  }
}

/// 带标题的输入框占位。
class PixelField extends StatelessWidget {
  const PixelField({
    super.key,
    required this.label,
    required this.value,
    this.obscure = false,
  });

  final String label;
  final String value;
  final bool obscure;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: Pixel.fieldLabel),
        const SizedBox(height: 4),
        PixelWell(
          padding: const EdgeInsets.symmetric(horizontal: 8),
          child: SizedBox(
            height: 32,
            child: Align(
              alignment: Alignment.centerLeft,
              child: Text(
                obscure ? '••••••••' : value,
                style: Pixel.body.copyWith(
                  color: value.isEmpty ? Pixel.muted : Pixel.text,
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

/// 普通描边按钮。
class PixelButton extends StatelessWidget {
  const PixelButton({
    super.key,
    required this.label,
    this.primary = false,
    this.expanded = false,
    this.onTap,
  });

  final String label;
  final bool primary;
  final bool expanded;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final button = GestureDetector(
      onTap: onTap,
      behavior: HitTestBehavior.opaque,
      child: Container(
        height: 36,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: primary ? Pixel.yellow : Pixel.sunk,
          border: Border.all(
            color: primary ? Pixel.yellow : Pixel.frame,
            width: 2,
          ),
        ),
        child: Text(
          label,
          style: Pixel.button.copyWith(
            color: primary ? Pixel.page : Pixel.label,
          ),
        ),
      ),
    );
    return expanded ? SizedBox(width: double.infinity, child: button) : button;
  }
}

/// 小标签：格式化 / 压缩 / 校验。
class PixelChip extends StatelessWidget {
  const PixelChip({super.key, required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      decoration: BoxDecoration(
        border: Border.all(color: Pixel.frame, width: 1),
      ),
      child: Text(label, style: Pixel.small.copyWith(color: Pixel.label)),
    );
  }
}
