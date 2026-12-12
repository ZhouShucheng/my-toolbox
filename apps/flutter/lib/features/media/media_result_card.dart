import 'package:material_ui/material_ui.dart';

import '../../capabilities/probe/probe_types.dart';
import '../../core/media/plan.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/pixel_controls.dart';
import '../../core/widgets/pixel_panel.dart';
import 'media_format.dart';

/// 解析结果卡：作品信息 + 下载项选择。
///
/// 单独成文件，方便 golden 覆盖「视频 / 图片 / 音频 / 封面」混合结果。
class MediaResultCard extends StatelessWidget {
  const MediaResultCard({
    super.key,
    required this.plan,
    required this.audioExtraction,
    required this.selected,
    required this.coverSelected,
    required this.submitted,
    required this.onToggle,
    required this.onCoverChanged,
    required this.onSelectAllImages,
    required this.onToggleAll,
    required this.onDownload,
    required this.onOpenTasks,
    this.coverInfo,
  });

  final MediaPlan plan;
  final bool audioExtraction;
  final Set<int> selected;
  final bool coverSelected;
  final bool submitted;
  final void Function(int index, bool value) onToggle;
  final ValueChanged<bool> onCoverChanged;
  final void Function(List<MediaAsset> images, bool selected) onSelectAllImages;
  final ValueChanged<bool> onToggleAll;
  final VoidCallback onDownload;
  final VoidCallback onOpenTasks;
  final CoverInfo? coverInfo;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final images = plan.assets
        .where((asset) => asset.role == MediaAssetRole.image)
        .toList(growable: false);
    final videos = plan.assets
        .where((asset) => asset.role == MediaAssetRole.video)
        .toList(growable: false);
    final audios = plan.kind == MediaPlanKind.images
        ? const <MediaAsset>[]
        : plan.assets
              .where((asset) => asset.role == MediaAssetRole.audio)
              .toList(growable: false);
    final cover = coverAssetFor(plan, info: coverInfo);
    final duration = formatDuration(plan.durationMs);
    final selectable = selectableAssets(plan, audioExtraction: audioExtraction);
    final selectedAssets = selectable
        .where((asset) => selected.contains(asset.index))
        .length;
    final selectedCount =
        selectedAssets + (coverSelected && cover != null ? 1 : 0);
    final totalSelectable = selectable.length + (cover == null ? 0 : 1);
    final allSelected = totalSelectable > 0 && selectedCount == totalSelectable;

    final selectableImages = images
        .where((image) => image.downloadUrl != null)
        .toList(growable: false);
    final selectedImages = selectableImages
        .where((image) => selected.contains(image.index))
        .length;
    final allImagesSelected =
        selectableImages.isNotEmpty &&
        selectedImages == selectableImages.length;
    final someImagesSelected = selectedImages > 0 && !allImagesSelected;

    return PixelPanel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _CoverThumb(
                url: plan.cover,
                headers: imageHeadersFor(plan),
                size: t.metrics.coverThumb,
              ),
              SizedBox(width: t.metrics.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Wrap(
                      spacing: t.metrics.sm,
                      runSpacing: t.metrics.xs,
                      children: [
                        _Badge(
                          label: kindLabel(plan.kind.name),
                          icon: Icons.movie_outlined,
                        ),
                        _Badge(
                          label: platformLabel(plan.platform),
                          icon: Icons.public,
                        ),
                        if (duration.isNotEmpty)
                          _Badge(label: duration, icon: Icons.schedule),
                      ],
                    ),
                    SizedBox(height: t.metrics.sm),
                    Text(
                      plan.title,
                      style: t.type.heading,
                      maxLines: 3,
                      overflow: TextOverflow.ellipsis,
                    ),
                    if ((plan.author ?? '').isNotEmpty) ...[
                      SizedBox(height: t.metrics.xs),
                      Text(plan.author!, style: t.type.caption),
                    ],
                  ],
                ),
              ),
            ],
          ),
          if (plan.notices.isNotEmpty) ...[
            SizedBox(height: t.metrics.md),
            for (final notice in plan.notices)
              Padding(
                padding: EdgeInsets.only(bottom: t.metrics.xs),
                child: Text(notice, style: t.type.caption),
              ),
          ],
          if (plan.requiresMerge) ...[
            SizedBox(height: t.metrics.sm),
            Text(
              audioExtraction ? '选中的视频与音频会自动合流为完整视频。' : '当前平台不支持合流，会保存两条独立流。',
              style: t.type.caption.copyWith(color: t.colors.label),
            ),
          ],
          _divider(t),
          Row(
            children: [
              Expanded(
                child: Text(
                  submitted ? '已加入下载任务' : '已选 $selectedCount 项',
                  style: t.type.caption.copyWith(
                    color: submitted ? t.colors.success : t.colors.muted,
                  ),
                ),
              ),
              if (submitted)
                PixelButton(label: '查看任务', onTap: onOpenTasks)
              else ...[
                PixelButton(
                  label: allSelected ? '全不选' : '全选',
                  onTap: totalSelectable == 0
                      ? null
                      : () => onToggleAll(!allSelected),
                ),
                SizedBox(width: t.metrics.sm),
                PixelButton(
                  label: '开始下载',
                  primary: true,
                  onTap: selectedCount == 0 ? null : onDownload,
                ),
              ],
            ],
          ),
          if (!submitted && shouldZip(selectedCount)) ...[
            SizedBox(height: t.metrics.xs),
            Text('下载项超过 2 个，将打包为一个 ZIP。', style: t.type.caption),
          ],
          if (videos.isNotEmpty) ...[
            SizedBox(height: t.metrics.md),
            for (final asset in videos)
              _AssetRow(
                asset: asset,
                selected: selected.contains(asset.index),
                onChanged: asset.downloadUrl == null
                    ? null
                    : (value) => onToggle(asset.index, value),
              ),
          ],
          if (audios.isNotEmpty) ...[
            SizedBox(height: t.metrics.md),
            for (final asset in audios)
              _AssetRow(
                asset: asset,
                selected: selected.contains(asset.index),
                note: asset.needsExtract && !audioExtraction ? '当前平台不支持' : null,
                onChanged:
                    (asset.downloadUrl == null &&
                        !(asset.needsExtract && audioExtraction))
                    ? null
                    : (value) => onToggle(asset.index, value),
              ),
          ],
          if (images.isNotEmpty) ...[
            SizedBox(height: t.metrics.md),
            GestureDetector(
              onTap: selectableImages.isEmpty
                  ? null
                  : () => onSelectAllImages(images, !allImagesSelected),
              behavior: HitTestBehavior.opaque,
              child: Row(
                children: [
                  _CheckBox(
                    checked: allImagesSelected,
                    partial: someImagesSelected,
                  ),
                  SizedBox(width: t.metrics.md - 2),
                  Text('图片 ${images.length} 张', style: t.type.heading),
                ],
              ),
            ),
            SizedBox(height: t.metrics.md),
            GridView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: images.length,
              gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: 3,
                mainAxisSpacing: t.metrics.sm,
                crossAxisSpacing: t.metrics.sm,
              ),
              itemBuilder: (context, index) {
                final image = images[index];
                return _ImageTile(
                  asset: image,
                  selected: selected.contains(image.index),
                  onTap: image.downloadUrl == null
                      ? null
                      : () => onToggle(
                          image.index,
                          !selected.contains(image.index),
                        ),
                );
              },
            ),
          ],
          if (cover != null) ...[
            SizedBox(height: t.metrics.md),
            _AssetRow(
              asset: cover,
              selected: coverSelected,
              onChanged: onCoverChanged,
            ),
          ],
        ],
      ),
    );
  }

  Widget _divider(ThemeTokens t) => Padding(
    padding: EdgeInsets.symmetric(vertical: t.metrics.md),
    child: Container(height: t.metrics.border / 2, color: t.colors.shade),
  );
}

class _CoverThumb extends StatelessWidget {
  const _CoverThumb({
    required this.url,
    required this.headers,
    required this.size,
  });

  final String? url;
  final Map<String, String> headers;
  final double size;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final image = url;
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: t.colors.sunk,
        border: Border.all(color: t.colors.frame, width: t.metrics.border),
      ),
      child: image == null
          ? Icon(Icons.image_outlined, color: t.colors.muted)
          : Image.network(
              image,
              headers: headers,
              fit: BoxFit.cover,
              cacheWidth: (size * MediaQuery.devicePixelRatioOf(context))
                  .round(),
              gaplessPlayback: true,
              errorBuilder: (_, _, _) =>
                  Icon(Icons.broken_image_outlined, color: t.colors.muted),
            ),
    );
  }
}

class _ImageTile extends StatelessWidget {
  const _ImageTile({required this.asset, required this.selected, this.onTap});

  final MediaAsset asset;
  final bool selected;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final url = asset.downloadUrl;
    return GestureDetector(
      onTap: onTap,
      behavior: HitTestBehavior.opaque,
      child: Container(
        decoration: BoxDecoration(
          color: t.colors.sunk,
          border: Border.all(
            color: selected ? t.colors.accent : t.colors.frame,
            width: selected ? t.metrics.border + 1 : t.metrics.border,
          ),
        ),
        child: Stack(
          fit: StackFit.expand,
          children: [
            if (url == null)
              Icon(Icons.image_not_supported_outlined, color: t.colors.muted)
            else
              Image.network(
                url,
                headers: asset.headers,
                fit: BoxFit.cover,
                // 缩略图按实际显示尺寸解码：多图时不会占满 image cache，
                // 从任务页 / 历史页返回后不需要重新下载。
                cacheWidth:
                    (MediaQuery.sizeOf(context).width /
                            3 *
                            MediaQuery.devicePixelRatioOf(context))
                        .round(),
                gaplessPlayback: true,
                errorBuilder: (_, _, _) =>
                    Icon(Icons.broken_image_outlined, color: t.colors.muted),
              ),
            if (selected)
              Positioned(
                right: t.metrics.xs,
                bottom: t.metrics.xs,
                child: Container(
                  width: t.metrics.lg,
                  height: t.metrics.lg,
                  color: t.colors.accent,
                  child: Icon(
                    Icons.check,
                    size: t.metrics.iconSmall,
                    color: t.colors.page,
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _CheckBox extends StatelessWidget {
  const _CheckBox({required this.checked, this.partial = false});

  final bool checked;
  final bool partial;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final active = checked || partial;
    return Container(
      width: t.metrics.icon,
      height: t.metrics.icon,
      decoration: BoxDecoration(
        color: active ? t.colors.accent : Colors.transparent,
        border: Border.all(
          color: active ? t.colors.accent : t.colors.frame,
          width: t.metrics.border,
        ),
      ),
      child: checked
          ? Icon(Icons.check, size: t.metrics.iconSmall, color: t.colors.page)
          : partial
          ? Icon(Icons.remove, size: t.metrics.iconSmall, color: t.colors.page)
          : null,
    );
  }
}

class _AssetRow extends StatelessWidget {
  const _AssetRow({
    required this.asset,
    required this.selected,
    required this.onChanged,
    this.note,
  });

  final MediaAsset asset;
  final bool selected;
  final ValueChanged<bool>? onChanged;
  final String? note;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final enabled = onChanged != null;
    final line = assetSummary(asset, note: note);
    return Opacity(
      opacity: enabled ? 1 : 0.65,
      child: GestureDetector(
        onTap: enabled ? () => onChanged!(!selected) : null,
        behavior: HitTestBehavior.opaque,
        child: Padding(
          padding: EdgeInsets.symmetric(vertical: t.metrics.sm),
          child: Row(
            children: [
              _CheckBox(checked: selected),
              SizedBox(width: t.metrics.md - 2),
              Expanded(
                child: Text(
                  line,
                  style: t.type.body,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Badge extends StatelessWidget {
  const _Badge({required this.label, required this.icon});

  final String label;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: t.metrics.iconSmall, color: t.colors.muted),
        SizedBox(width: t.metrics.xs / 2),
        Text(label, style: t.type.caption),
      ],
    );
  }
}
