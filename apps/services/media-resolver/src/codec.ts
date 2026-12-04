/**
 * 同分辨率下的编码兼容性排序。
 *
 * 同一档清晰度只留一条时，优先选浏览器和硬件解码支持面最广的编码：
 * AVC (h264) → HEVC (h265) → AV1 → VP9 → VP8。数字越小越优先。
 *
 * 抖音播放接口不暴露可选编码，这个排序只用于快手 manifest 和 B 站 DASH。
 */
export function codecRank(codec: string | undefined | null): number {
  const value = codec?.trim().toLowerCase() ?? ''
  if (!value) return 5
  if (value.startsWith('avc') || value.startsWith('h264')) return 0
  if (value.startsWith('hev') || value.startsWith('hvc') || value.startsWith('h265')) return 1
  if (value.startsWith('av01') || value.startsWith('av1')) return 2
  if (value.startsWith('vp9') || value.startsWith('vp09')) return 3
  if (value.startsWith('vp8')) return 4
  return 5
}

/** B 站 DASH 的 codecid：7 = AVC，12 = HEVC，13 = AV1 */
export function bilibiliCodecRank(codecid: number | undefined): number {
  if (codecid === 7) return 0
  if (codecid === 12) return 1
  if (codecid === 13) return 2
  return 5
}

/** 升序比较，返回值符合 Array.prototype.sort */
export function compareCodec(
  left: string | undefined | null,
  right: string | undefined | null
): number {
  return codecRank(left) - codecRank(right)
}
