import { AppError } from './errors.ts'
import type { MediaHost } from './host.ts'
import { parsers, pickParser } from './parsers.ts'
import type { ResolvedMedia, ResolveOptions } from './platform.ts'

/** 可移植解析入口：只依赖注入的 MediaHost，不直接访问 Node、DOM 或宿主全局。 */
export async function parseInput(
  input: string,
  signal: AbortSignal,
  options: ResolveOptions,
  host: MediaHost
): Promise<ResolvedMedia> {
  const parser = pickParser(parsers, input)
  if (!parser) {
    throw new AppError('UNSUPPORTED_PLATFORM', '暂不支持该平台或链接格式', 400)
  }
  return parser.resolve(input, signal, options, host)
}
