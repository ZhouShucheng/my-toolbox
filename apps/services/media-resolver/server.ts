import { setDefaultResultOrder } from 'node:dns'
import { adapters } from './src/adapters.ts'
import { buildServer } from './src/app.ts'
import { config, ensureDirs, loadOrCreateToken } from './src/config.ts'
import { migrate } from './src/db.ts'
import { cleanupTmpOnStartup, shutdownJobs, startSweeper } from './src/jobs.ts'
import { log } from './src/logger.ts'

setDefaultResultOrder('ipv4first')

ensureDirs()
const token = loadOrCreateToken()
if (config.authEnabled) await migrate()
await cleanupTmpOnStartup()
startSweeper()

const app = buildServer({ token, adapters })
await app.listen({ host: config.host, port: config.port })

log.info(`media-resolver v${config.version} 已启动：http://${config.host}:${config.port}`)
log.info(`数据目录：${config.dataDir}`)
if (!process.env.RESOLVER_TOKEN?.trim()) console.log(`Token: ${token}`)

let closing = false

async function shutdown(signal: string) {
  if (closing) return
  closing = true
  log.info(`收到 ${signal}，正在关闭…`)
  shutdownJobs()
  await app.close().catch(() => undefined)
  process.exit(0)
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
