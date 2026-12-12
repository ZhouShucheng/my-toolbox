/// 封面的尺寸 / 字节数。解析计划本身没有这两项，设备侧按需探测一次。
class CoverInfo {
  const CoverInfo({this.bytes, this.width, this.height});

  final int? bytes;
  final int? width;
  final int? height;

  bool get isEmpty => bytes == null && width == null && height == null;
}

abstract interface class CoverProbe {
  /// 只取图片开头的一小段：从响应头拿总大小，从文件头拿宽高。
  /// 失败或平台不支持时返回 null，不影响解析结果。
  Future<CoverInfo?> probe(
    String url, {
    Map<String, String> headers = const {},
  });
}

/// 从图片文件头解析宽高（支持 JPEG / PNG / GIF / WebP）。
CoverInfo? probeImageDimensions(List<int> data) {
  final dims =
      _pngDimensions(data) ??
      _gifDimensions(data) ??
      _jpegDimensions(data) ??
      _webpDimensions(data);
  if (dims == null) return null;
  return CoverInfo(width: dims.$1, height: dims.$2);
}

(int, int)? _pngDimensions(List<int> data) {
  if (data.length < 24) return null;
  const signature = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
  for (var index = 0; index < signature.length; index += 1) {
    if (data[index] != signature[index]) return null;
  }
  if (data[12] != 0x49 ||
      data[13] != 0x48 ||
      data[14] != 0x44 ||
      data[15] != 0x52) {
    return null;
  }
  return (_uint32(data, 16), _uint32(data, 20));
}

(int, int)? _gifDimensions(List<int> data) {
  if (data.length < 10) return null;
  final header = String.fromCharCodes(data.sublist(0, 6));
  if (header != 'GIF87a' && header != 'GIF89a') return null;
  return (data[6] | data[7] << 8, data[8] | data[9] << 8);
}

(int, int)? _jpegDimensions(List<int> data) {
  if (data.length < 4 || data[0] != 0xFF || data[1] != 0xD8) return null;
  var index = 2;
  while (index + 9 < data.length) {
    if (data[index] != 0xFF) {
      index += 1;
      continue;
    }
    final marker = data[index + 1];
    // SOF0..SOF15，排除 DHT(C4) / JPG(C8) / DAC(CC)
    if (marker >= 0xC0 &&
        marker <= 0xCF &&
        marker != 0xC4 &&
        marker != 0xC8 &&
        marker != 0xCC) {
      final height = data[index + 5] << 8 | data[index + 6];
      final width = data[index + 7] << 8 | data[index + 8];
      return (width, height);
    }
    if (marker == 0xD8 ||
        marker == 0x01 ||
        (marker >= 0xD0 && marker <= 0xD7)) {
      index += 2;
      continue;
    }
    final length = data[index + 2] << 8 | data[index + 3];
    if (length < 2) return null;
    index += 2 + length;
  }
  return null;
}

(int, int)? _webpDimensions(List<int> data) {
  if (data.length < 30) return null;
  final riff = String.fromCharCodes(data.sublist(0, 4));
  final webp = String.fromCharCodes(data.sublist(8, 12));
  if (riff != 'RIFF' || webp != 'WEBP') return null;
  final chunk = String.fromCharCodes(data.sublist(12, 16));
  if (chunk == 'VP8X') {
    final width = _uint24(data, 24) + 1;
    final height = _uint24(data, 27) + 1;
    return (width, height);
  }
  if (chunk == 'VP8 ') {
    // 帧头位于 chunk 数据内：3 字节 tag + 起始码后是宽高。
    if (data.length < 30) return null;
    final width = (data[26] | data[27] << 8) & 0x3FFF;
    final height = (data[28] | data[29] << 8) & 0x3FFF;
    return (width, height);
  }
  if (chunk == 'VP8L') {
    // 14 位宽高，从 5 字节头里按位取。
    final bits = data[21] | data[22] << 8 | data[23] << 16 | data[24] << 24;
    final width = (bits & 0x3FFF) + 1;
    final height = ((bits >> 14) & 0x3FFF) + 1;
    return (width, height);
  }
  return null;
}

int _uint32(List<int> data, int offset) =>
    data[offset] << 24 |
    data[offset + 1] << 16 |
    data[offset + 2] << 8 |
    data[offset + 3];

int _uint24(List<int> data, int offset) =>
    data[offset] | data[offset + 1] << 8 | data[offset + 2] << 16;
