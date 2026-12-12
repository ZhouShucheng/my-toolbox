import 'dart:async';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../capabilities/files/app_files.dart';
import '../../capabilities/parse/parse_engine.dart';
import '../../core/media/failure.dart';
import '../../core/media/plan.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/pixel_controls.dart';
import '../../core/widgets/pixel_panel.dart';
import 'media_format.dart';
import 'parse_history_page.dart';
import 'parse_session.dart';
import 'task.dart';
import 'task_runner.dart';
import 'tasks_page.dart';

/// 解析页：先解析出作品信息，再由用户选择要下载的资源。
class MediaPage extends StatefulWidget {
  const MediaPage({super.key});

  @override
  State<MediaPage> createState() => _MediaPageState();
}

class _MediaPageState extends State<MediaPage> {
  final _input = TextEditingController();
  late final AppFiles _files;
  late final ParseEngine _engine;
  late final ParseHistoryStore _parseHistory;
  late final MediaTaskStore _tasks;
  late final ParseSession _session;

  final Set<int> _selected = {};
  bool _coverSelected = false;
  bool _submitted = false;
  MediaPlan? _lastPlan;

  @override
  void initState() {
    super.initState();
    _files = createAppFiles();
    _engine = createParseEngine();
    _parseHistory = ParseHistoryStore(JsonParseHistorySink(_files))..init();
    _tasks = MediaTaskStore(
      runner: DefaultMediaTaskRunner(files: _files),
      history: JsonMediaHistorySink(_files),
    )..init();
    _session = ParseSession(engine: _engine, history: _parseHistory)
      ..addListener(_onSessionChanged);
    _tasks.addListener(_onStoreChanged);
  }

  @override
  void dispose() {
    _session
      ..removeListener(_onSessionChanged)
      ..dispose();
    _tasks
      ..removeListener(_onStoreChanged)
      ..dispose();
    _parseHistory.dispose();
    _input.dispose();
    super.dispose();
  }

  void _onSessionChanged() {
    if (!mounted) return;
    final plan = _session.plan;
    if (plan != null && !identical(plan, _lastPlan)) {
      _lastPlan = plan;
      _selected
        ..clear()
        ..addAll(defaultSelection(plan));
      _coverSelected = false;
      _submitted = false;
    }
    setState(() {});
  }

  void _onStoreChanged() {
    if (mounted) setState(() {});
  }

  Future<void> _paste() async {
    try {
      final data = await Clipboard.getData(Clipboard.kTextPlain);
      final text = data?.text?.trim();
      if (text == null || text.isEmpty || !mounted) return;
      _input.text = text;
      setState(() {});
    } catch (_) {
      // 剪贴板不可用时让用户手动粘贴
    }
  }

  void _parse() {
    final text = _input.text.trim();
    if (text.isEmpty) return;
    _lastPlan = null;
    _selected.clear();
    _coverSelected = false;
    _submitted = false;
    unawaited(_session.parse(text));
  }

  void _download() {
    final plan = _session.plan;
    if (plan == null) return;
    if (_selected.isEmpty && !_coverSelected) return;
    _tasks.submit(plan, _selected, cover: _coverSelected);
    setState(() => _submitted = true);
  }

  void _toggle(int index, bool value) {
    setState(() {
      if (value) {
        _selected.add(index);
      } else {
        _selected.remove(index);
      }
      _submitted = false;
    });
  }

  void _selectAllImages(List<MediaAsset> images, bool selected) {
    setState(() {
      for (final image in images) {
        if (image.downloadUrl == null) continue;
        if (selected) {
          _selected.add(image.index);
        } else {
          _selected.remove(image.index);
        }
      }
      _submitted = false;
    });
  }

  void _openTasks() {
    Navigator.of(
      context,
    ).push(MaterialPageRoute<void>(builder: (_) => TasksPage(store: _tasks)));
  }

  Future<void> _openHistory() async {
    final input = await Navigator.of(context).push<String>(
      MaterialPageRoute<String>(
        builder: (_) => ParseHistoryPage(store: _parseHistory),
      ),
    );
    if (input == null || !mounted) return;
    _input.text = input;
    _parse();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return ListView(
      padding: t.metrics.pagePadding,
      children: [
        Row(
          children: [
            Text('解析', style: t.type.display),
            const Spacer(),
            _HeaderIcon(
              icon: Icons.downloading,
              label: '下载任务',
              count: _tasks.unfinishedCount,
              onTap: _openTasks,
            ),
            SizedBox(width: t.metrics.sm),
            _HeaderIcon(
              icon: Icons.history,
              label: '解析历史',
              onTap: _openHistory,
            ),
          ],
        ),
        SizedBox(height: t.metrics.sm),
        Text('先解析作品信息，再选择要下载的视频、图片或音频。', style: t.type.caption),
        SizedBox(height: t.metrics.lg + 2),
        PixelPanel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('分享链接', style: t.type.label),
              SizedBox(height: t.metrics.sm),
              PixelWell(
                padding: EdgeInsets.symmetric(
                  horizontal: t.metrics.md - 2,
                  vertical: t.metrics.xs,
                ),
                child: TextField(
                  controller: _input,
                  minLines: 1,
                  maxLines: 3,
                  style: t.type.body,
                  cursorColor: t.colors.accent,
                  keyboardType: TextInputType.url,
                  textInputAction: TextInputAction.done,
                  onSubmitted: (_) => _parse(),
                  decoration: InputDecoration(
                    isDense: true,
                    border: InputBorder.none,
                    hintText: 'https://v.douyin.com/…',
                    hintStyle: t.type.caption,
                  ),
                ),
              ),
              SizedBox(height: t.metrics.md),
              Row(
                children: [
                  Expanded(
                    child: PixelButton(
                      label: _session.phase == ParsePhase.parsing
                          ? '解析中…'
                          : '解析',
                      primary: true,
                      expanded: true,
                      onTap: _session.phase == ParsePhase.parsing
                          ? null
                          : _parse,
                    ),
                  ),
                  SizedBox(width: t.metrics.sm),
                  if (_session.phase == ParsePhase.parsing)
                    PixelButton(label: '取消', onTap: _session.cancel)
                  else
                    PixelButton(label: '粘贴', onTap: _paste),
                ],
              ),
              SizedBox(height: t.metrics.sm),
              Text('链接只用于本次解析；解析历史保存在本机，可随时清空。', style: t.type.caption),
            ],
          ),
        ),
        if (_session.phase == ParsePhase.failed) ...[
          SizedBox(height: t.metrics.lg),
          _FailureCard(failure: _session.failure, onRetry: _parse),
        ],
        if (_session.plan != null) ...[
          SizedBox(height: t.metrics.lg),
          _ResultCard(
            plan: _session.plan!,
            audioExtraction: _tasks.runner.supportsAudioExtraction,
            selected: _selected,
            coverSelected: _coverSelected,
            submitted: _submitted,
            onToggle: _toggle,
            onCoverChanged: (value) => setState(() {
              _coverSelected = value;
              _submitted = false;
            }),
            onSelectAllImages: _selectAllImages,
            onDownload: _download,
            onOpenTasks: _openTasks,
          ),
        ],
      ],
    );
  }
}

class _HeaderIcon extends StatelessWidget {
  const _HeaderIcon({
    required this.icon,
    required this.label,
    required this.onTap,
    this.count = 0,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final int count;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Semantics(
      button: true,
      label: label,
      child: GestureDetector(
        onTap: onTap,
        behavior: HitTestBehavior.opaque,
        child: Stack(
          clipBehavior: Clip.none,
          children: [
            Container(
              width: t.metrics.buttonHeight,
              height: t.metrics.buttonHeight,
              decoration: BoxDecoration(
                color: t.colors.sunk,
                border: Border.all(
                  color: t.colors.frame,
                  width: t.metrics.border,
                ),
              ),
              child: Icon(icon, size: t.metrics.icon, color: t.colors.accent),
            ),
            if (count > 0)
              Positioned(
                right: -3,
                top: -3,
                child: Container(
                  padding: EdgeInsets.symmetric(
                    horizontal: t.metrics.xs,
                    vertical: t.metrics.xs / 4,
                  ),
                  decoration: BoxDecoration(
                    color: t.colors.accent,
                    border: Border.all(
                      color: t.colors.page,
                      width: t.metrics.border / 2,
                    ),
                  ),
                  child: Text(
                    '$count',
                    style: t.type.button.copyWith(
                      fontSize: t.type.micro.fontSize,
                      color: t.colors.page,
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _FailureCard extends StatelessWidget {
  const _FailureCard({required this.failure, required this.onRetry});

  final MediaFailure? failure;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return PixelPanel(
      bracket: t.colors.danger,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(
                Icons.error_outline,
                size: t.metrics.icon,
                color: t.colors.danger,
              ),
              SizedBox(width: t.metrics.sm),
              Text('解析失败', style: t.type.heading),
            ],
          ),
          SizedBox(height: t.metrics.sm),
          Text(
            failure?.message ?? '未知错误',
            style: t.type.body.copyWith(color: t.colors.danger),
          ),
          if (failure?.hint != null) ...[
            SizedBox(height: t.metrics.xs),
            Text(failure!.hint!, style: t.type.caption),
          ],
          SizedBox(height: t.metrics.md),
          PixelButton(label: '重新解析', onTap: onRetry),
        ],
      ),
    );
  }
}

class _ResultCard extends StatelessWidget {
  const _ResultCard({
    required this.plan,
    required this.audioExtraction,
    required this.selected,
    required this.coverSelected,
    required this.submitted,
    required this.onToggle,
    required this.onCoverChanged,
    required this.onSelectAllImages,
    required this.onDownload,
    required this.onOpenTasks,
  });

  final MediaPlan plan;
  final bool audioExtraction;
  final Set<int> selected;
  final bool coverSelected;
  final bool submitted;
  final void Function(int index, bool value) onToggle;
  final ValueChanged<bool> onCoverChanged;
  final void Function(List<MediaAsset> images, bool selected) onSelectAllImages;
  final VoidCallback onDownload;
  final VoidCallback onOpenTasks;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final images = plan.assets
        .where((asset) => asset.role == MediaAssetRole.image)
        .toList(growable: false);
    final videos = plan.assets
        .where((asset) => asset.role == MediaAssetRole.video)
        .toList(growable: false);
    final audios = plan.assets
        .where((asset) => asset.role == MediaAssetRole.audio)
        .toList(growable: false);
    final cover = coverAssetFor(plan);
    final duration = formatDuration(plan.durationMs);
    final selectedCount =
        selected
            .where((index) => plan.assets.any((a) => a.index == index))
            .length +
        (coverSelected && cover != null ? 1 : 0);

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
          if (images.isNotEmpty) ...[
            Row(
              children: [
                Text('图片 ${images.length} 张', style: t.type.heading),
                const Spacer(),
                PixelButton(
                  label: '全选',
                  onTap: () => onSelectAllImages(images, true),
                ),
                SizedBox(width: t.metrics.sm),
                PixelButton(
                  label: '全不选',
                  onTap: () => onSelectAllImages(images, false),
                ),
              ],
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
            SizedBox(height: t.metrics.md),
          ],
          if (videos.isNotEmpty) ...[
            Text('视频 ${videos.length} 项', style: t.type.heading),
            SizedBox(height: t.metrics.sm),
            for (final asset in videos)
              _AssetRow(
                asset: asset,
                selected: selected.contains(asset.index),
                onChanged: asset.downloadUrl == null
                    ? null
                    : (value) => onToggle(asset.index, value),
              ),
            SizedBox(height: t.metrics.sm),
          ],
          if (audios.isNotEmpty) ...[
            Text('音频 ${audios.length} 项', style: t.type.heading),
            SizedBox(height: t.metrics.sm),
            for (final asset in audios)
              _AssetRow(
                asset: asset,
                selected: selected.contains(asset.index),
                note: asset.needsExtract
                    ? (audioExtraction ? '下载后从视频无损抽轨' : '需要音轨处理，当前平台不支持')
                    : null,
                onChanged:
                    (asset.downloadUrl == null &&
                        !(asset.needsExtract && audioExtraction))
                    ? null
                    : (value) => onToggle(asset.index, value),
              ),
            SizedBox(height: t.metrics.sm),
          ],
          if (cover != null) ...[
            _AssetRow(
              asset: cover,
              selected: coverSelected,
              onChanged: onCoverChanged,
            ),
            SizedBox(height: t.metrics.sm),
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
              else
                PixelButton(
                  label: '开始下载',
                  primary: true,
                  onTap: selectedCount == 0 ? null : onDownload,
                ),
            ],
          ),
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
    final size = asset.size;
    final meta = [
      roleLabel(asset.role),
      if (size != null && size > 0) formatBytes(size),
      ?note,
    ].join(' · ');
    return Opacity(
      opacity: enabled ? 1 : 0.65,
      child: GestureDetector(
        onTap: enabled ? () => onChanged!(!selected) : null,
        behavior: HitTestBehavior.opaque,
        child: Padding(
          padding: EdgeInsets.symmetric(vertical: t.metrics.sm),
          child: Row(
            children: [
              Container(
                width: t.metrics.icon,
                height: t.metrics.icon,
                decoration: BoxDecoration(
                  color: selected ? t.colors.accent : Colors.transparent,
                  border: Border.all(
                    color: selected ? t.colors.accent : t.colors.frame,
                    width: t.metrics.border,
                  ),
                ),
                child: selected
                    ? Icon(
                        Icons.check,
                        size: t.metrics.iconSmall,
                        color: t.colors.page,
                      )
                    : null,
              ),
              SizedBox(width: t.metrics.md - 2),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(asset.label, style: t.type.body),
                    Text(meta, style: t.type.caption),
                  ],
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
