import 'package:material_ui/material_ui.dart';

import '../theme/app_theme.dart';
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
    final t = context.tokens;
    return Container(
      decoration: BoxDecoration(
        border: Border.all(color: t.colors.frame, width: t.metrics.border),
      ),
      child: Row(
        children: [
          for (var index = 0; index < options.length; index += 1) ...[
            if (index > 0)
              Container(
                width: t.metrics.border,
                height: t.metrics.buttonHeight,
                color: t.colors.frame,
              ),
            Expanded(
              child: GestureDetector(
                onTap: () => onChanged(index),
                behavior: HitTestBehavior.opaque,
                child: Container(
                  height: t.metrics.buttonHeight,
                  color: index == selected
                      ? t.colors.shade
                      : Colors.transparent,
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(
                        options[index].icon,
                        size: t.metrics.iconSmall,
                        color: index == selected
                            ? t.colors.text
                            : t.colors.muted,
                      ),
                      SizedBox(width: t.metrics.xs + 1),
                      Text(
                        options[index].label,
                        style: index == selected
                            ? t.type.body.copyWith(color: t.colors.text)
                            : t.type.body.copyWith(color: t.colors.muted),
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
    final t = context.tokens;
    final foreground = primary ? t.colors.page : t.colors.label;
    return Opacity(
      opacity: enabled ? 1 : 0.6,
      child: GestureDetector(
        onTap: enabled ? onTap : null,
        behavior: HitTestBehavior.opaque,
        child: Container(
          height: t.metrics.buttonHeight + 20,
          decoration: BoxDecoration(
            color: primary ? t.colors.accent : t.colors.panel,
            border: Border.all(
              color: primary ? t.colors.accent : t.colors.frame,
              width: t.metrics.border,
            ),
          ),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: t.metrics.icon, color: foreground),
              SizedBox(height: t.metrics.xs),
              Text(label, style: t.type.button.copyWith(color: foreground)),
            ],
          ),
        ),
      ),
    );
  }
}

/// 像素复选框：选中是强调色底。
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
    final t = context.tokens;
    return GestureDetector(
      onTap: () => onChanged(!checked),
      behavior: HitTestBehavior.opaque,
      child: Row(
        children: [
          Container(
            width: t.metrics.icon,
            height: t.metrics.icon,
            decoration: BoxDecoration(
              color: checked ? t.colors.accent : Colors.transparent,
              border: Border.all(
                color: checked ? t.colors.accent : t.colors.frame,
                width: t.metrics.border,
              ),
            ),
            child: checked
                ? Icon(
                    Icons.check,
                    size: t.metrics.iconSmall,
                    color: t.colors.page,
                  )
                : null,
          ),
          SizedBox(width: t.metrics.md - 2),
          Expanded(child: Text(label, style: t.type.body)),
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
    final t = context.tokens;
    return GestureDetector(
      onTap: onTap,
      behavior: HitTestBehavior.opaque,
      child: PixelWell(
        padding: EdgeInsets.symmetric(
          horizontal: t.metrics.md,
          vertical: t.metrics.sm + 2,
        ),
        child: Row(
          children: [
            Expanded(child: Text(value, style: t.type.body)),
            Icon(
              Icons.expand_more,
              size: t.metrics.icon,
              color: t.colors.muted,
            ),
          ],
        ),
      ),
    );
  }
}

/// 可编辑输入框：与 [PixelField] 同一套 token，用于设置页。
class PixelTextField extends StatelessWidget {
  const PixelTextField({
    super.key,
    required this.controller,
    this.hint,
    this.obscure = false,
    this.minLines = 1,
    this.maxLines = 1,
    this.keyboardType,
    this.onSubmitted,
    this.onChanged,
    this.readOnly = false,
  });

  final TextEditingController controller;
  final String? hint;
  final bool obscure;
  final int minLines;
  final int maxLines;
  final TextInputType? keyboardType;
  final bool readOnly;
  final ValueChanged<String>? onSubmitted;
  final ValueChanged<String>? onChanged;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return PixelWell(
      padding: EdgeInsets.symmetric(
        horizontal: t.metrics.md - 2,
        vertical: t.metrics.xs,
      ),
      child: TextField(
        controller: controller,
        obscureText: obscure,
        minLines: minLines,
        maxLines: maxLines,
        keyboardType: keyboardType,
        readOnly: readOnly,
        textInputAction: maxLines == 1
            ? TextInputAction.done
            : TextInputAction.newline,
        onSubmitted: onSubmitted,
        onChanged: onChanged,
        style: t.type.body,
        cursorColor: t.colors.accent,
        decoration: InputDecoration(
          isDense: true,
          border: InputBorder.none,
          hintText: hint,
          hintStyle: t.type.caption,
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
    final t = context.tokens;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: t.type.label),
        SizedBox(height: t.metrics.xs),
        PixelWell(
          padding: EdgeInsets.symmetric(horizontal: t.metrics.md - 2),
          child: SizedBox(
            height: t.metrics.fieldHeight,
            child: Align(
              alignment: Alignment.centerLeft,
              child: Text(
                obscure ? '••••••••' : value,
                style: t.type.body.copyWith(
                  color: value.isEmpty ? t.colors.muted : t.colors.text,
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
    final t = context.tokens;
    final button = GestureDetector(
      onTap: onTap,
      behavior: HitTestBehavior.opaque,
      child: Container(
        height: t.metrics.buttonHeight,
        padding: EdgeInsets.symmetric(horizontal: t.metrics.lg),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: primary ? t.colors.accent : t.colors.sunk,
          border: Border.all(
            color: primary ? t.colors.accent : t.colors.frame,
            width: t.metrics.border,
          ),
        ),
        child: Text(
          label,
          style: t.type.button.copyWith(
            color: primary ? t.colors.page : t.colors.label,
          ),
        ),
      ),
    );
    final target = expanded
        ? SizedBox(width: double.infinity, child: button)
        : button;
    // 没有回调即禁用：按钮变暗，也不响应点击。
    return onTap == null ? Opacity(opacity: 0.45, child: target) : target;
  }
}

/// 小标签：格式化 / 压缩 / 校验。
class PixelChip extends StatelessWidget {
  const PixelChip({super.key, required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Container(
      padding: EdgeInsets.symmetric(
        horizontal: t.metrics.sm,
        vertical: t.metrics.xs / 2,
      ),
      decoration: BoxDecoration(
        border: Border.all(color: t.colors.frame, width: t.metrics.border / 2),
      ),
      child: Text(label, style: t.type.caption.copyWith(color: t.colors.label)),
    );
  }
}
