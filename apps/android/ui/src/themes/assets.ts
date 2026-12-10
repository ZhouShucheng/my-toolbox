/**
 * 内置主题包的静态资源登记表。
 *
 * 内置包的字体是构建产物（Vite 会把它换成一个带哈希的地址），
 * 但契约里 `fonts[].path` 仍然是包内路径，导出时才把地址还原成二进制。
 * 放在独立模块里，避免 packs/*.ts 与 registry.ts 互相 import 形成循环。
 */

const urls = new Map<string, string>()
const texts = new Map<string, string>()

function key(packId: string, path: string): string {
  return `${packId}\u0000${path}`
}

export function registerBuiltinAsset(packId: string, path: string, url: string): void {
  urls.set(key(packId, path), url)
}

export function builtinAssetUrl(packId: string, path: string): string | undefined {
  return urls.get(key(packId, path))
}

/** 内置包的授权文本等小文件，随包一起导出。 */
export function registerBuiltinText(packId: string, path: string, text: string): void {
  texts.set(key(packId, path), text)
}

export function builtinFiles(packId: string): Record<string, Blob> {
  const out: Record<string, Blob> = {}
  for (const [keyValue, text] of texts) {
    const [owner, path] = keyValue.split('\u0000')
    if (owner !== packId) continue
    out[path] = new Blob([text], { type: 'text/plain;charset=utf-8' })
  }
  return out
}

export function builtinFileSize(packId: string): number {
  let total = 0
  for (const [keyValue, text] of texts) {
    if (keyValue.startsWith(`${packId}\u0000`)) total += new TextEncoder().encode(text).length
  }
  return total
}
