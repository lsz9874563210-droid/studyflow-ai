/**
 * 生成多端应用图标（无第三方依赖，Node 内置 zlib 直接编码 PNG）
 * 设计：靛蓝圆角底 + 白色双页书卷，与 public/logo.svg 保持同一视觉。
 * 产物：public/icon-512.png、public/icon-192.png、build/icon.png
 * 用法：node scripts/generate-icons.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DESIGN = 512
const ACCENT = [79, 70, 229, 255]
const WHITE = [255, 255, 255, 255]
const WHITE_SOFT = [255, 255, 255, 184]

function insideRoundedRect(x, y) {
  const r = 116
  if (x < 0 || y < 0 || x > DESIGN || y > DESIGN) return false
  const dx = Math.max(r - x, 0, x - (DESIGN - r))
  const dy = Math.max(r - y, 0, y - (DESIGN - r))
  return dx * dx + dy * dy <= r * r
}

function insidePolygon(x, y, points) {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const [xi, yi] = points[i]
    const [xj, yj] = points[j]
    const intersects = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi
    if (intersects) inside = !inside
  }
  return inside
}

const LEFT_PAGE = [
  [112, 164],
  [248, 197],
  [248, 372],
  [112, 339],
]
const RIGHT_PAGE = [
  [400, 164],
  [264, 197],
  [264, 372],
  [400, 339],
]

/** 采样单个设计坐标点的颜色，未命中任何形状返回透明 */
function sampleColor(x, y) {
  if (!insideRoundedRect(x, y)) return [0, 0, 0, 0]
  if (insidePolygon(x, y, LEFT_PAGE)) return WHITE
  if (insidePolygon(x, y, RIGHT_PAGE)) return WHITE_SOFT
  return ACCENT
}

function renderRgba(size) {
  const ss = 4
  const scale = DESIGN / size
  const out = Buffer.alloc(size * size * 4)
  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let sy = 0; sy < ss; sy += 1) {
        for (let sx = 0; sx < ss; sx += 1) {
          const x = (px + (sx + 0.5) / ss) * scale
          const y = (py + (sy + 0.5) / ss) * scale
          const [cr, cg, cb, ca] = sampleColor(x, y)
          const alpha = ca / 255
          r += cr * alpha
          g += cg * alpha
          b += cb * alpha
          a += alpha
        }
      }
      const samples = ss * ss
      const alpha = a / samples
      const idx = (py * size + px) * 4
      if (alpha > 0) {
        out[idx] = Math.round(r / a)
        out[idx + 1] = Math.round(g / a)
        out[idx + 2] = Math.round(b / a)
      }
      out[idx + 3] = Math.round(alpha * 255)
    }
  }
  return out
}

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
  let crc = 0xffffffff
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const typeBuffer = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0)
  return Buffer.concat([length, typeBuffer, data, crc])
}

function encodePng(rgba, size) {
  const raw = Buffer.alloc(size * (size * 4 + 1))
  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (size * 4 + 1)
    raw[rowStart] = 0
    rgba.copy(raw, rowStart + 1, y * size * 4, (y + 1) * size * 4)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const targets = [
  [512, join(ROOT, 'public', 'icon-512.png')],
  [192, join(ROOT, 'public', 'icon-192.png')],
  [512, join(ROOT, 'build', 'icon.png')],
]

for (const [size, target] of targets) {
  mkdirSync(dirname(target), { recursive: true })
  const png = encodePng(renderRgba(size), size)
  writeFileSync(target, png)
  console.log(`generated ${size}x${size} -> ${target} (${png.length} bytes)`)
}
