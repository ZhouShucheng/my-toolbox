import '../../core/media/plan.dart';

String platformLabel(String platform) => switch (platform) {
  'douyin' => '抖音',
  'kuaishou' => '快手',
  'bilibili' => 'B 站',
  _ => platform.isEmpty ? '未知平台' : platform,
};

String kindLabel(String kind) => switch (kind) {
  'video' => '视频',
  'images' => '图文',
  'live' => '实况',
  _ => kind,
};

String roleLabel(MediaAssetRole role) => switch (role) {
  MediaAssetRole.video => '视频',
  MediaAssetRole.audio => '音频',
  MediaAssetRole.image => '图片',
};

String formatBytes(int bytes) {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return '$bytes B';
  if (bytes < 1024 * 1024) return '${(bytes / 1024).toStringAsFixed(1)} KB';
  if (bytes < 1024 * 1024 * 1024) {
    return '${(bytes / 1024 / 1024).toStringAsFixed(1)} MB';
  }
  return '${(bytes / 1024 / 1024 / 1024).toStringAsFixed(2)} GB';
}

String formatTime(DateTime time) {
  final local = time.toLocal();
  String pad(int value) => value.toString().padLeft(2, '0');
  return '${pad(local.month)}-${pad(local.day)} ${pad(local.hour)}:${pad(local.minute)}';
}

String formatDuration(int? ms) {
  if (ms == null || ms <= 0) return '';
  final total = (ms / 1000).round();
  final hours = total ~/ 3600;
  final minutes = (total % 3600) ~/ 60;
  final seconds = total % 60;
  String pad(int value) => value.toString().padLeft(2, '0');
  return hours > 0
      ? '$hours:${pad(minutes)}:${pad(seconds)}'
      : '${pad(minutes)}:${pad(seconds)}';
}

/// 默认勾选：视频 / 图片；音频与封面需要用户主动选择。
Set<int> defaultSelection(MediaPlan plan) {
  final result = <int>{};
  for (final asset in plan.assets) {
    if (asset.downloadUrl == null || asset.needsExtract) continue;
    if (asset.role == MediaAssetRole.video ||
        asset.role == MediaAssetRole.image) {
      result.add(asset.index);
    }
  }
  return result;
}

/// 图片请求头：优先复用服务端为图片资源给出的头，其次按平台补 Referer。
Map<String, String> imageHeadersFor(MediaPlan plan) {
  for (final asset in plan.assets) {
    if (asset.role == MediaAssetRole.image && asset.headers.isNotEmpty) {
      return asset.headers;
    }
  }
  return switch (plan.platform) {
    'bilibili' => const {'referer': 'https://www.bilibili.com/'},
    'kuaishou' => const {'referer': 'https://www.kuaishou.com/'},
    _ => const {},
  };
}

/// 把封面当成一个可选下载项。
MediaAsset? coverAssetFor(MediaPlan plan) {
  final url = plan.cover;
  if (url == null || !url.startsWith('http')) return null;
  final extension = _imageExtension(url);
  return MediaAsset(
    index: -1,
    role: MediaAssetRole.image,
    label: '封面',
    fileName: '${safeFileBase(plan.title)}_封面.$extension',
    url: url,
    headers: imageHeadersFor(plan),
  );
}

String safeFileBase(String value) {
  final cleaned = value
      .replaceAll(RegExp(r'[\\/:*?"<>|\r\n\t]+'), ' ')
      .replaceAll(RegExp(r'\s+'), ' ')
      .trim();
  if (cleaned.isEmpty) return '未命名';
  return cleaned.length > 80 ? cleaned.substring(0, 80) : cleaned;
}

String _imageExtension(String url) {
  final path = Uri.tryParse(url)?.path ?? '';
  final dot = path.lastIndexOf('.');
  if (dot >= 0) {
    final extension = path.substring(dot + 1).toLowerCase();
    const allowed = {'jpg', 'jpeg', 'png', 'webp', 'gif'};
    if (allowed.contains(extension)) {
      return extension == 'jpeg' ? 'jpg' : extension;
    }
  }
  return 'jpg';
}
