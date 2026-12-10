import { readFileSync } from 'node:fs'
import { strToU8, zipSync } from 'fflate'

/** 复用仓库里的像素字体做「带字体的主题包」样本，避免再造一个二进制。 */
const FIXTURE_FONT = readFileSync(new URL('../src/themes/packs/pixel-font.woff2', import.meta.url))

const BASE_TOKENS = {
  '--bg': '#101820',
  '--surface': '#16202c',
  '--surface-2': '#1b2733',
  '--border': '#2a3a4a',
  '--text': '#e8f1f8',
  '--muted': '#93a6b8',
  '--primary': '#38bdf8',
  '--primary-soft': 'rgba(56, 189, 248, 0.16)',
  '--on-primary': '#06121c',
  '--success': '#34d399',
  '--danger': '#f87171',
  '--radius-sm': '4px',
  '--radius': '6px',
  '--radius-lg': '8px',
  '--font-size': '16px'
}

/**
 * 生成一个 `.tooltheme` 测试包。
 *
 * 冒烟和视觉回归都用它走真实的「文件选择 → 解压 → 校验 → 入库」路径，
 * 而不是直接往 IndexedDB 里塞数据，schema 改了测试会跟着报错。
 */
export function buildThemePack(overrides = {}) {
  const { withFont = false, ...rest } = overrides
  const manifest = {
    schema: 1,
    id: 'fixture-pack',
    name: '测试主题包',
    version: '1.2.3',
    author: '冒烟',
    description: '自动化测试用的主题包',
    base: 'dark',
    tokens: { ...BASE_TOKENS },
    ...rest
  }

  const entries = {
    'theme.json': [strToU8('{}'), { level: 6 }],
    LICENSE: [strToU8('Fixture license for tests only.'), { level: 0 }]
  }

  if (withFont) {
    manifest.fonts = [{ path: 'fonts/fixture.woff2', family: 'Fixture Pixel', weight: 400 }]
    manifest.tokens = { ...manifest.tokens, '--font-family': 'Fixture Pixel' }
    entries['fonts/fixture.woff2'] = [new Uint8Array(FIXTURE_FONT), { level: 0 }]
  }

  entries['theme.json'] = [strToU8(JSON.stringify(manifest, null, 2)), { level: 6 }]
  return zipSync(entries)
}

/** Playwright setInputFiles 直接吃内存文件，不用落盘。 */
export function themePackFile(overrides = {}) {
  return {
    name: `${overrides.id ?? 'fixture-pack'}.tooltheme`,
    mimeType: 'application/zip',
    buffer: Buffer.from(buildThemePack(overrides))
  }
}

/** 故意做错的包，用来验证安装时的拦截。 */
export function brokenThemePack(kind) {
  const manifest = {
    schema: 1,
    id: 'broken-pack',
    name: '坏包',
    version: '1.0.0',
    base: 'light',
    tokens: { '--bg': '#ffffff', '--text': '#000000' }
  }
  const entries = { 'theme.json': [strToU8(JSON.stringify(manifest)), { level: 0 }] }

  if (kind === 'traversal') entries['../evil.txt'] = [strToU8('x'), { level: 0 }]
  if (kind === 'unknown') entries['run.js'] = [strToU8('alert(1)'), { level: 0 }]
  if (kind === 'token') {
    manifest.tokens = { '--bg': 'url(https://example.com/a.png)' }
    entries['theme.json'] = [strToU8(JSON.stringify(manifest)), { level: 0 }]
  }
  if (kind === 'no-font') {
    manifest.fonts = [{ path: 'fonts/missing.woff2', family: 'Missing' }]
    entries['theme.json'] = [strToU8(JSON.stringify(manifest)), { level: 0 }]
  }

  return {
    name: `${kind}.tooltheme`,
    mimeType: 'application/zip',
    buffer: Buffer.from(zipSync(entries))
  }
}
