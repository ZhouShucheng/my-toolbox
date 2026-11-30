import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const iconsDir = join(root, 'public', 'icons')
mkdirSync(iconsDir, { recursive: true })

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buffer) {
  let c = 0xffffffff
  for (let i = 0; i < buffer.length; i += 1) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii')
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0)
  return Buffer.concat([length, typeBuffer, data, crc])
}

function encodePng(size, pixels) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 6

  const stride = size * 4 + 1
  const raw = Buffer.alloc(stride * size)
  for (let y = 0; y < size; y += 1) {
    raw[y * stride] = 0
    pixels.copy(raw, y * stride + 1, y * size * 4, (y + 1) * size * 4)
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ])
}

const SS = 3
const BG_FROM = [99, 102, 241]
const BG_TO = [139, 92, 246]

function mix(a, b, t) {
  return a + (b - a) * t
}

function distanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1
  const dy = y2 - y1
  const lengthSq = dx * dx + dy * dy
  let t = lengthSq === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / lengthSq
  t = Math.max(0, Math.min(1, t))
  const cx = x1 + t * dx
  const cy = y1 + t * dy
  return Math.hypot(px - cx, py - cy)
}

function render(size, glyphScale) {
  const big = size * SS
  const buffer = Buffer.alloc(big * big * 4)

  for (let y = 0; y < big; y += 1) {
    const ty = y / big
    for (let x = 0; x < big; x += 1) {
      const t = (x / big + ty) / 2
      const i = (y * big + x) * 4
      buffer[i] = Math.round(mix(BG_FROM[0], BG_TO[0], t))
      buffer[i + 1] = Math.round(mix(BG_FROM[1], BG_TO[1], t))
      buffer[i + 2] = Math.round(mix(BG_FROM[2], BG_TO[2], t))
      buffer[i + 3] = 255
    }
  }

  const cx = big / 2
  const cy = big / 2
  const halfW = big * 0.12 * glyphScale
  const halfH = big * 0.25 * glyphScale
  const gap = big * 0.05 * glyphScale
  const stroke = big * 0.04 * glyphScale

  const left = [
    [cx - gap, cy - halfH],
    [cx - gap - halfW * 0.55, cy - halfH * 0.8],
    [cx - gap - halfW * 0.55, cy - halfH * 0.3],
    [cx - gap - halfW, cy],
    [cx - gap - halfW * 0.55, cy + halfH * 0.3],
    [cx - gap - halfW * 0.55, cy + halfH * 0.8],
    [cx - gap, cy + halfH]
  ]
  const right = left.map(([x, y]) => [2 * cx - x, y])
  const lines = [left, right]
  const halfStroke = stroke / 2

  const minX = Math.max(0, Math.floor(cx - gap - halfW - stroke))
  const maxX = Math.min(big, Math.ceil(cx + gap + halfW + stroke))
  const minY = Math.max(0, Math.floor(cy - halfH - stroke))
  const maxY = Math.min(big, Math.ceil(cy + halfH + stroke))

  for (let y = minY; y < maxY; y += 1) {
    for (let x = minX; x < maxX; x += 1) {
      let distance = Infinity
      for (const line of lines) {
        for (let i = 0; i < line.length - 1; i += 1) {
          const d = distanceToSegment(
            x + 0.5,
            y + 0.5,
            line[i][0],
            line[i][1],
            line[i + 1][0],
            line[i + 1][1]
          )
          if (d < distance) distance = d
        }
      }
      if (distance <= halfStroke) {
        const i = (y * big + x) * 4
        buffer[i] = 255
        buffer[i + 1] = 255
        buffer[i + 2] = 255
        buffer[i + 3] = 255
      }
    }
  }

  const out = Buffer.alloc(size * size * 4)
  const samples = SS * SS
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let sy = 0; sy < SS; sy += 1) {
        for (let sx = 0; sx < SS; sx += 1) {
          const i = ((y * SS + sy) * big + (x * SS + sx)) * 4
          r += buffer[i]
          g += buffer[i + 1]
          b += buffer[i + 2]
          a += buffer[i + 3]
        }
      }
      const i = (y * size + x) * 4
      out[i] = Math.round(r / samples)
      out[i + 1] = Math.round(g / samples)
      out[i + 2] = Math.round(b / samples)
      out[i + 3] = Math.round(a / samples)
    }
  }

  return out
}

const targets = [
  ['icon-192.png', 192, 1],
  ['icon-512.png', 512, 1],
  ['icon-maskable-512.png', 512, 0.78],
  ['apple-touch-icon.png', 180, 1]
]

for (const [name, size, scale] of targets) {
  const target =
    name === 'apple-touch-icon.png' ? join(root, 'public', name) : join(iconsDir, name)
  writeFileSync(target, encodePng(size, render(size, scale)))
  console.log(`generated ${target} (${size}x${size})`)
}
