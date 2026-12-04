export interface QualityCandidate {
  width?: number
  height?: number
}

/** 画质档位按画面短边判断：竖屏视频的 height 是长边 */
export function shortSide(item: QualityCandidate): number {
  const width = item.width ?? 0
  const height = item.height ?? 0
  if (width > 0 && height > 0) return Math.min(width, height)
  return Math.max(width, height)
}

export function qualityRange(items: QualityCandidate[]): { min: number; max: number } | null {
  const sides = items.map((item) => shortSide(item)).filter((side) => side > 0)
  if (sides.length === 0) return null
  return { min: Math.min(...sides), max: Math.max(...sides) }
}

/**
 * 过滤掉高于上限的候选；没有低于上限的候选时退回最低档，尽量保证能下载。
 * 不传上限时返回原列表。
 */
export function filterByMaxHeight<T extends QualityCandidate>(items: T[], maxHeight?: number): T[] {
  if (!maxHeight || maxHeight <= 0 || items.length === 0) return items

  const capped = items.filter((item) => {
    const side = shortSide(item)
    return side > 0 && side <= maxHeight
  })
  if (capped.length > 0) return capped

  const known = items.filter((item) => shortSide(item) > 0)
  if (known.length === 0) return items

  const minSide = Math.min(...known.map((item) => shortSide(item)))
  return known.filter((item) => shortSide(item) === minSide)
}
