import { bilibiliParser } from '../bilibili/parser.ts'
import { douyinParser } from '../douyin/parser.ts'
import { kuaishouParser } from '../kuaishou/parser.ts'
import type { PlatformParser } from './platform.ts'

/** 纯解析器注册表；不引用下载、文件系统或 Node 专有能力。 */
export const parsers: PlatformParser[] = [douyinParser, kuaishouParser, bilibiliParser]

export function pickParser(list: PlatformParser[], input: string) {
  return list.find((parser) => parser.match(input)) ?? null
}
