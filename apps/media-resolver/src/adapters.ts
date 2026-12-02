import { douyinAdapter } from '../douyin/index.ts'
import type { PlatformAdapter } from './platform.ts'

export const adapters: PlatformAdapter[] = [douyinAdapter]

export function pickAdapter(list: PlatformAdapter[], input: string) {
  return list.find((adapter) => adapter.match(input)) ?? null
}
