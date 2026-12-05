import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join, resolve, sep } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { config } from './config.ts'
import { DEFAULT_FILE_NAME_TEMPLATES } from './filename.ts'

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
}

function mimeOf(file: string) {
  return MIME[extname(file).toLowerCase()] ?? 'application/octet-stream'
}

function bootstrapPage(token: string) {
  const safeToken = token.replace(/[^A-Za-z0-9_-]/g, '')
  const payload = {
    baseUrl: `http://127.0.0.1:${config.port}`,
    token: safeToken,
    maxHeight: 0,
    fileNameTemplate: { ...DEFAULT_FILE_NAME_TEMPLATES },
    mode: 'full'
  }
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>工具箱</title></head><body>
<script>
try {
  localStorage.setItem('toolbox:resolver', ${JSON.stringify(JSON.stringify(payload))});
} catch (error) {}
location.replace('/');
</script>
</body></html>`
}

/** App 内置模式：由同一个 Node 服务托管 PWA 静态文件，保持同源。 */
export function registerStatic(app: FastifyInstance) {
  if (!config.webDir) return
  const root = resolve(config.webDir)

  app.get('/bootstrap', async (request, reply) => {
    const token = String((request.query as { token?: string })?.token ?? '')
    reply.header('cache-control', 'no-store')
    reply.type('text/html; charset=utf-8')
    return bootstrapPage(token)
  })

  app.get('/*', async (request, reply) => {
    const raw = String((request.params as { '*': string })['*'] ?? '')
    let decoded = raw
    try {
      decoded = decodeURIComponent(raw)
    } catch {
      reply.code(400)
      return 'Bad path'
    }

    const relative = decoded.replace(/^\/+/, '')
    let file = resolve(root, relative || 'index.html')
    if (file !== root && !file.startsWith(root + sep)) {
      reply.code(403)
      return 'Forbidden'
    }
    try {
      if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html')
    } catch {
      /* 继续按文件处理 */
    }
    if (!existsSync(file)) {
      if (extname(file)) {
        reply.code(404)
        return 'Not found'
      }
      file = join(root, 'index.html')
    }
    if (!existsSync(file)) {
      reply.code(404)
      return 'Not found'
    }

    const stat = statSync(file)
    reply.header('content-type', mimeOf(file))
    reply.header('content-length', String(stat.size))
    reply.header(
      'cache-control',
      /(?:^|\/)(?:index\.html|sw\.js|manifest\.webmanifest)$/.test(file)
        ? 'no-cache'
        : 'public, max-age=31536000, immutable'
    )
    return reply.send(createReadStream(file))
  })
}
