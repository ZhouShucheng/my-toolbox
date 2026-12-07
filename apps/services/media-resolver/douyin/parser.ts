import type { MediaHost } from '../src/host.ts'
import type { PlatformParser, ResolveOptions } from '../src/platform.ts'
import { resolveDouyin } from './resolve.ts'
import { DOUYIN_HOSTS, extractUrl } from './url.ts'

export const douyinParser: PlatformParser = {
  id: 'douyin',
  hosts: [...DOUYIN_HOSTS],
  match(input) {
    return extractUrl(input) !== null
  },
  async resolve(input, signal, options: ResolveOptions | undefined, host: MediaHost) {
    const settings = options ?? {}
    const timeoutMs = settings.direct ? host.directTimeoutMs : host.resolveTimeoutMs
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
    return resolveDouyin(input, timeout, settings, host)
  }
}
