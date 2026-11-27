import type { Hand, SongNote } from '../types'

export type PhotoLayout = 'treble' | 'bass' | 'grand'
export interface PhotoScoreOptions {
  layout: PhotoLayout
  beatsPerMeasure: number
  keyFifths: number
}

type Raster = { width: number; height: number; ink: Uint8Array }
type Staff = { top: number; space: number; left: number; right: number }
type Head = { x: number; m: number; d: number }
type Stem = { x: number; a: number; b: number }
type BlobBounds = { x0: number; x1: number; a: number; b: number; count: number }

const NATURAL = [0, 2, 4, 5, 7, 9, 11]
const SHARPS = [3, 0, 4, 1, 5, 2, 6]
const FLATS = [6, 2, 5, 1, 4, 0, 3]

/** Local threshold keeps the staff visible even if lighting varies across the paper. */
function threshold(gray: Uint8Array, width: number, height: number): Raster {
  const stride = width + 1
  const sums = new Uint32Array(stride * (height + 1))
  for (let y = 0; y < height; y++) {
    let row = 0
    for (let x = 0; x < width; x++) {
      row += gray[y * width + x]
      sums[(y + 1) * stride + x + 1] = row + sums[y * stride + x + 1]
    }
  }
  const radius = Math.max(10, Math.round(width / 38))
  const ink = new Uint8Array(gray.length)
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - radius)
    const y1 = Math.min(height, y + radius + 1)
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - radius)
      const x1 = Math.min(width, x + radius + 1)
      const sum = sums[y1 * stride + x1] - sums[y0 * stride + x1] - sums[y1 * stride + x0] + sums[y0 * stride + x0]
      const mean = sum / ((y1 - y0) * (x1 - x0))
      ink[y * width + x] = Number(gray[y * width + x] < Math.min(220, mean - 17))
    }
  }
  return { width, height, ink }
}

function straighten(gray: Uint8Array, width: number, height: number): Raster {
  const image = threshold(gray, width, height)
  const points: number[] = []
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x += 4) {
      if (image.ink[y * width + x]) points.push(x - width / 2, y)
    }
  }

  const rows = new Uint16Array(height)
  let best = 0
  let bestScore = 0
  const compareSlope = (slope: number) => {
    rows.fill(0)
    for (let i = 0; i < points.length; i += 2) {
      const row = Math.round(points[i + 1] - points[i] * slope)
      if (row >= 0 && row < height) rows[row]++
    }
    let score = 0
    for (const count of rows) score += count ** 3
    if (score > bestScore || (score === bestScore && Math.abs(slope) < Math.abs(best))) {
      bestScore = score
      best = slope
    }
  }
  for (let step = -24; step <= 24; step++) compareSlope(step * 0.004)
  const coarse = best
  for (let step = -8; step <= 8; step++) compareSlope(coarse + step * 0.0005)
  if (Math.abs(best) < 0.001) return image

  // Rotate both axes so the stems become vertical at the same time as the staff becomes horizontal.
  const angle = Math.atan(best)
  const sin = Math.sin(angle)
  const cos = Math.cos(angle)
  const result = new Uint8Array(gray.length).fill(255)
  for (let y = 0; y < height; y++) {
    const dy = y - height / 2
    for (let x = 0; x < width; x++) {
      const dx = x - width / 2
      const sx = dx * cos - dy * sin + width / 2
      const sy = dx * sin + dy * cos + height / 2
      if (sx < 0 || sy < 0 || sx >= width - 1 || sy >= height - 1) continue
      const x0 = Math.floor(sx)
      const y0 = Math.floor(sy)
      const fx = sx - x0
      const fy = sy - y0
      const i = y0 * width + x0
      const above = gray[i] * (1 - fx) + gray[i + 1] * fx
      const below = gray[i + width] * (1 - fx) + gray[i + width + 1] * fx
      result[y * width + x] = Math.round(above * (1 - fy) + below * fy)
    }
  }
  return threshold(result, width, height)
}

function findStaves({ width, height, ink }: Raster): Staff[] {
  const lines: { y: number; left: number; right: number }[] = []
  for (let y = 0; y < height; y++) {
    let count = 0
    let left = width
    let right = 0
    for (let x = 0; x < width; x++) {
      if (!ink[y * width + x]) continue
      count++
      left = Math.min(left, x)
      right = x
    }
    if (count < width * 0.30) continue
    const prev = lines.at(-1)
    if (prev && y - prev.y <= 2.6) {
      prev.y = (prev.y + y) / 2
      prev.left = Math.max(prev.left, left)
      prev.right = Math.min(prev.right, right)
    } else lines.push({ y, left, right })
  }
  const staves: Staff[] = []
  for (let i = 0; i + 4 < lines.length; i++) {
    const five = lines.slice(i, i + 5)
    const space = (five[4].y - five[0].y) / 4
    if (space < 5 || space > 90 || five.some((line, n) => Math.abs(line.y - five[0].y - space * n) > space * 0.19)) continue
    const left = Math.max(...five.map((line) => line.left))
    const right = Math.min(...five.map((line) => line.right))
    staves.push({ top: five[0].y, space, left, right })
    i += 4
  }
  return staves
}

function removeLines({ width, height, ink }: Raster, staff: Staff, y0: number, y1: number) {
  const clean = new Uint8Array(width * (y1 - y0))
  for (let y = y0; y < y1; y++) {
    const onStaff = Math.abs((y - staff.top) / staff.space - Math.round((y - staff.top) / staff.space)) < 0.16
    let x = staff.left
    while (x <= staff.right) {
      if (!ink[y * width + x]) {
        x++
        continue
      }
      const start = x
      while (x <= staff.right && ink[y * width + x]) x++
      const long = x - start > staff.space * (onStaff ? 1.3 : 1.65)
      for (let col = start; col < x; col++) {
        const dy = Math.max(1, Math.round(staff.space * 0.12))
        const above = (y - dy) * width + col
        const below = (y + dy) * width + col
        const thick = y - dy >= 0 && y + dy < height && (
          (ink[above] && ink[below]) ||
          (col > start && col + 1 < x && ((ink[above - 1] && ink[below + 1]) || (ink[above + 1] && ink[below - 1])))
        )
        if (!long || thick) clean[(y - y0) * width + col] = 1
      }
    }
  }
  return clean
}

function readStaff(image: Raster, staff: Staff, hand: Hand, fifths: number, above: number, below: number) {
  const { width, height } = image
  const { top, space, left, right } = staff
  // A note head can sit on ledger lines up to three spaces outside the staff.
  const y0 = Math.max(0, above, Math.floor(top - 5 * space))
  const y1 = Math.min(height, below, Math.ceil(top + 9 * space))
  const clean = removeLines(image, staff, y0, y1)
  const shapes = clean.slice()
  const stems: Stem[] = []
  const bars: number[] = []
  const at = (x: number, y: number) => x >= 0 && x < width && y >= y0 && y < y1 && clean[(y - y0) * width + x]

  for (let x = left; x <= right; x++) {
    for (let y = y0; y < y1;) {
      if (!at(x, y)) {
        y++
        continue
      }
      const a = y
      while (at(x, y)) y++
      const b = y - 1
      if (y - a < 2.1 * space) continue
      const bottom = top + 4 * space
      const bar = a <= top + space * 0.2 && b >= bottom - space * 0.2 &&
        (Math.abs(a - top) < space * 0.2 || Math.abs(b - bottom) < space * 0.2)
      if (bar && (!bars.length || x - bars[bars.length - 1] > space * 0.42)) bars.push(x)
      stems.push({ x, a, b })
      for (let row = a; row <= b; row++) shapes[(row - y0) * width + x] = 0
    }
  }

  const blobs: BlobBounds[] = []
  const cut = Math.round(space * 0.5)
  const queue: number[] = []
  // Flood each remaining blob, then check its size, density, staff position and stem.
  for (let i = 0; i < shapes.length; i++) {
    if (!shapes[i]) continue
    shapes[i] = 0
    queue.length = 0
    queue.push(i)
    let x0 = width
    let x1 = 0
    let a = y1
    let b = 0
    for (let p = 0; p < queue.length; p++) {
      const n = queue[p]
      const x = n % width
      const y = Math.floor(n / width) + y0
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x)
      a = Math.min(a, y)
      b = Math.max(b, y)
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const k = n + dx + dy * width
          if (x + dx >= 0 && x + dx < width && shapes[k]) {
            shapes[k] = 0
            queue.push(k)
          }
        }
      }
    }
    const w = x1 - x0 + 1
    if (w < space * 0.45 || w > space * 3.1 || b - a + 1 < space * 0.49 || b - a + 1 > space * 2.8) continue
    const rows = new Uint16Array(b - a + 1)
    for (const p of queue) rows[Math.floor(p / width) + y0 - a]++
    // A residual stem or ledger line may stick out of the head after deskewing.
    const minRow = Math.ceil(Math.min(w, space) * 0.28)
    const first = rows.findIndex((count) => count >= minRow)
    if (first < 0) continue
    let last = rows.length - 1
    while (rows[last] < minRow) last--
    const upper = a + first
    const lower = a + last
    const counts = rows.subarray(first, last + 1)
    blobs.push({ x0, x1, a: upper, b: lower, count: counts.reduce((sum, count) => sum + count, 0) })
  }

  const flagsAt = (stem: Stem, upward: boolean) => {
    const tip = upward ? stem.a : stem.b
    const inward = upward ? 1 : -1
    const depth = Math.round(space * 1.25)
    let flags = 0
    for (const side of [-1, 1]) {
      let bands = 0
      let bandLength = 0
      const minThickness = Math.max(2, Math.round(space * 0.15))
      for (let d = -Math.round(space * 0.34); d <= depth; d++) {
        const y = tip + d * inward
        let ink = 0
        for (const offset of [0.40, 0.56, 0.74]) {
          if (at(stem.x + side * Math.round(space * offset), y)) ink++
        }
        if (ink >= 2) {
          bandLength++
          if (bandLength === minThickness) bands++
        } else bandLength = 0
      }
      flags = Math.max(flags, bands)
    }
    return Math.min(flags, 2)
  }

  const heads: Head[] = []
  const used = new Set<number>()
  for (let i = 0; i < blobs.length; i++) {
    if (used.has(i)) continue
    let { x0, x1, a, b, count } = blobs[i]
    // A thin hollow head may split at its white center. Rejoin similarly sized halves.
    if (x1 - x0 + 1 < space * 1.1) {
      const partner = blobs.findIndex((other, j) => {
        if (j <= i || used.has(j) || other.x1 - other.x0 + 1 >= space * 1.1) return false
        const gap = Math.max(other.x0 - x1, x0 - other.x1)
        const span = Math.max(x1, other.x1) - Math.min(x0, other.x0) + 1
        return gap >= -space * 0.15 && gap < space * 0.33 && span >= space * 1.5 &&
          Math.abs(other.a - a) < space * 0.22 && Math.abs(other.b - b) < space * 0.22
      })
      if (partner >= 0) {
        const other = blobs[partner]
        x0 = Math.min(x0, other.x0)
        x1 = Math.max(x1, other.x1)
        a = Math.min(a, other.a)
        b = Math.max(b, other.b)
        count += other.count
        used.add(partner)
      }
    }

    const w = x1 - x0 + 1
    const h = b - a + 1
    if (w < space * 0.62 || w > space * 2.65 || h < space * 0.49 || h > space * 1.24) continue
    const x = (x0 + x1) / 2
    if (x < left + space * 2.25) continue // Clef and connecting bracket.
    const y = (a + b) / 2
    const pos = (top + 4 * space - y) * 2 / space
    const step = Math.round(pos)
    if (Math.abs(pos - step) > 0.42 || step < -6 || step > 14) continue
    const stem = stems.find((s) => {
      const upright = Math.abs(s.x - x1) <= cut * 0.72 && s.a < y - space * 1.5 && s.b >= y - space * 0.62 && s.b <= y + space * 2
      const downward = Math.abs(s.x - x0) <= cut * 0.72 && s.b > y + space * 1.5 && s.a <= y + space * 0.62 && s.a >= y - space * 2
      return upright || downward
    })
    const density = count / (w * h)
    const centerRows = [Math.round(y - space * 0.21), Math.round(y + space * 0.21)]
    const hollow = centerRows.some((row) => !at(Math.round(x), row))
    if (density < 0.32 || (stem ? w > space * 1.85 : !hollow || w < space * 1.43)) continue
    // E4 on the bottom line in treble, G2 in bass.
    const diatonic = (hand === 'R' ? 30 : 18) + step
    const pitch = ((diatonic % 7) + 7) % 7
    const alter = fifths > 0 ? Number(SHARPS.indexOf(pitch) < fifths) : -Number(FLATS.indexOf(pitch) < -fifths)
    const m = (Math.floor(diatonic / 7) + 1) * 12 + NATURAL[pitch] + alter
    if (m < 21 || m > 108) continue
    const half = density < 0.60 || (hollow && density < 0.69)
    const d = !stem ? 4 : half ? 2 : 1 / (2 ** flagsAt(stem, Math.abs(stem.x - x1) < Math.abs(stem.x - x0)))
    heads.push({ x, m, d })
  }

  return {
    heads: heads.sort((a, b) => a.x - b.x),
    bars: bars.filter((bar) => !heads.some((head) => Math.abs(head.x - bar) <= space * 1.05)),
  }
}

/**
 * Read straight or slightly tilted printed notation into editable quarter-beat positions.
 * Unrecognized symbols are handled by the review editor before the song is saved.
 */
export function recognizePhotoScore(gray: Uint8Array, width: number, height: number, options: PhotoScoreOptions): SongNote[] {
  const image = straighten(gray, width, height)
  const staves = findStaves(image)
  const grand = options.layout === 'grand'
  if (!staves.length || (grand && staves.length % 2 !== 0)) {
    throw new Error('Không tìm đủ khuông nhạc. Hãy chụp thẳng, cắt bớt lề và kiểm tra loại khuông đã chọn.')
  }

  const notes: SongNote[] = []
  let systemBeat = 0
  for (let i = 0; i < staves.length; i += grand ? 2 : 1) {
    let nextBeat = systemBeat
    for (let j = i; j < i + (grand ? 2 : 1); j++) {
      const staff = staves[j]
      const hand: Hand = j > i || options.layout === 'bass' ? 'L' : 'R'
      const previous = staves[j - 1]
      const next = staves[j + 1]
      const above = previous ? Math.round((staff.top + previous.top + 4 * previous.space) / 2) : 0
      const below = next ? Math.round((staff.top + 4 * staff.space + next.top) / 2) : image.height
      const { heads, bars } = readStaff(image, staff, hand, options.keyFifths, above, below)
      const middleBars = bars.filter((x) => x > staff.left + staff.space * 2 && x < staff.right - staff.space * 0.75)
      let bar = 0
      let t = systemBeat
      let previousX = -Infinity
      let previousT = t
      for (const head of heads) {
        while (bar < middleBars.length && head.x > middleBars[bar]) {
          bar++
          t = systemBeat + bar * options.beatsPerMeasure
          previousX = -Infinity
        }
        if (head.x - previousX > staff.space * 0.60) {
          previousT = t
          t += head.d
          previousX = head.x
        }
        notes.push({ t: previousT, d: head.d, m: head.m, h: hand })
        t = Math.max(t, previousT + head.d)
      }
      nextBeat = Math.max(nextBeat, t, systemBeat + (middleBars.length + 1) * options.beatsPerMeasure)
    }
    systemBeat = nextBeat
  }

  if (!notes.length) throw new Error('Đã thấy khuông nhạc nhưng chưa đọc được đầu nốt. Hãy thử ảnh rõ hơn, đủ sáng và ít bóng đổ.')
  return notes.sort((a, b) => a.t - b.t || a.m - b.m)
}
