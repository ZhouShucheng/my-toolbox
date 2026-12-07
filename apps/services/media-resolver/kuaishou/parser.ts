import type { MediaHost } from '../src/host.ts'
import type { PlatformParser, ResolveOptions } from '../src/platform.ts'
import { resolveKuaishou } from './resolve.ts'
import { extractUrl, KUAISHOU_HOSTS } from './url.ts'

export const kuaishouParser: PlatformParser = {
  id: 'kuaishou',
  hosts: [...KUAISHOU_HOSTS],
  match(input) {
    return extractUrl(input) !== null
  },
  async resolve(input, signal, options: ResolveOptions | undefined, host: MediaHost) {
    const settings = options ?? {}
    const timeoutMs = settings.direct ? host.directTimeoutMs : host.resolveTimeoutMs
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
    return resolveKuaishou(input, timeout, settings, host)
  }
}
