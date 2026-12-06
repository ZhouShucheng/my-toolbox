import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { config } from '../config.ts'
import { AppError } from '../errors.ts'

const KEY_BYTES = 32
const IV_BYTES = 12

function key(): Buffer {
  const raw = config.syncEncryptionKey
  if (!raw) {
    throw new AppError('AUTH_DISABLED', '未配置同步加密密钥', 503)
  }
  const bytes = Buffer.from(raw, 'base64')
  if (bytes.length !== KEY_BYTES) {
    throw new AppError('INTERNAL', '同步加密密钥长度不合法', 500)
  }
  return bytes
}

/** 输出格式：v1.<iv>.<tag>.<ciphertext>，全部 base64url。 */
export function encryptJson(value: unknown): string {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', key(), iv)
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return [
    'v1',
    iv.toString('base64url'),
    tag.toString('base64url'),
    ciphertext.toString('base64url')
  ].join('.')
}

export function decryptJson<T>(payload: string): T {
  const parts = payload.split('.')
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new AppError('INTERNAL', '同步数据格式不合法', 500)
  }
  const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(parts[1] ?? '', 'base64url'))
  decipher.setAuthTag(Buffer.from(parts[2] ?? '', 'base64url'))
  const plain = Buffer.concat([
    decipher.update(Buffer.from(parts[3] ?? '', 'base64url')),
    decipher.final()
  ])
  return JSON.parse(plain.toString('utf8')) as T
}
