import { douyinAdapter } from '../douyin/index.ts'
import { kuaishouAdapter } from '../kuaishou/index.ts'
import type { PlatformAdapter } from './platform.ts'

export const adapters: PlatformAdapter[] = [douyinAdapter, kuaishouAdapter]

export function pickAdapter(list: PlatformAdapter[], input: string) {
  return list.find((adapter) => adapter.match(input)) ?? null
}
