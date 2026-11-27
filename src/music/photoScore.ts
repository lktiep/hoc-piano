import { ALTERATIONS, REST_BEATS, isAccidental, isRest, countPrintedFlags, readCurves, readPrintedSymbols, shapes } from './notationSymbols'
import { circledNumber, readFingerDigits } from './photoFingering'
import type { Hand, SongNote, ScoreRest } from '../types'

export type PhotoLayout = 'treble' | 'bass' | 'grand' | 'auto'
export interface PhotoScoreOptions {
  layout: PhotoLayout
  autoMeter?: boolean
  beatsPerMeasure: number
  keyFifths: number | null
  fingerMask?: Uint8Array
}

type Raster = { width: number; height: number; ink: Uint8Array; gray: Uint8Array; angle?: number }
type Staff = { top: number; space: number; left: number; right: number }
type Head = Pick<SongNote, 'tupletCount' | 'writtenDuration' | 'curve' | 'marks' | 'accidental' | 'writtenPitch'> & { x: number; m: number; d: number; y?: number; f?: number; circled?: number; stem?: Stem; up?: boolean; beam?: boolean }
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
  return { width, height, ink, gray }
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
  return { ...threshold(result, width, height), angle }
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

function connectedBars(image: Raster, upper: Staff, lower: Staff) {
  const first = Math.round(upper.top)
  const last = Math.round(lower.top + 4 * lower.space)
  const bars: number[] = []
  const left = Math.max(upper.left, lower.left)
  const right = Math.min(upper.right, lower.right)
  for (let x = left + 1; x < right; x++) {
    let count = 0
    for (let y = first; y <= last; y++) {
      const i = y * image.width + x
      if (image.ink[i - 1] || image.ink[i] || image.ink[i + 1]) count++
    }
    if (count >= (last - first + 1) * 0.90 && (!bars.length || x - bars[bars.length - 1] > upper.space * 0.7)) bars.push(x)
  }
  return bars
}

function pitchAt(hand: Hand, step: number, fifths: number) {
  const diatonic = (hand === 'R' ? 30 : 18) + step  // E4 and G2 at the bottom lines.
  const pitch = ((diatonic % 7) + 7) % 7
  const alter = fifths > 0 ? Number(SHARPS.indexOf(pitch) < fifths) : -Number(FLATS.indexOf(pitch) < -fifths)
  return (Math.floor(diatonic / 7) + 1) * 12 + NATURAL[pitch] + alter
}

function readStaff(image: Raster, staff: Staff, hand: Hand, fifths: number, above: number, below: number) {
  const { width, height } = image
  const { top, space, left, right } = staff
  // A note head can sit on ledger lines up to three spaces outside the staff.
  const y0 = Math.max(0, above, Math.floor(top - 5 * space))
  const y1 = Math.min(height, below, Math.ceil(top + 9 * space))
  const clean = removeLines(image, staff, y0, y1)
  const symbols = readPrintedSymbols(clean,width,space,y0,top).filter(s=>s.x>left+space*2.5)
  const headMask = clean.slice()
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
      for (let row = a; row <= b; row++) headMask[(row - y0) * width + x] = 0
    }
  }

  const blobs: BlobBounds[] = []
  const cut = Math.round(space * 0.5)
  const queue: number[] = []
  // Flood each remaining blob, then check its size, density, staff position and stem.
  for (let i = 0; i < headMask.length; i++) {
    if (!headMask[i]) continue
    headMask[i] = 0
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
          if (x + dx >= 0 && x + dx < width && headMask[k]) {
            headMask[k] = 0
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

  const flagAreas: {x:number;y1:number;y2:number;headY:number}[]=[]
  const flagsAt = (stem: Stem, upward: boolean, headY:number) => {
    const tip = upward ? stem.a : stem.b
    const printed = countPrintedFlags(clean,width,y0,space,stem.x,tip,upward)
    if (printed) {
      const length=(3.4+Math.max(0,printed-2)*.75)*space
      flagAreas.push({x:stem.x,y1:upward?tip-space*.5:tip-length,y2:upward?tip+length:tip+space*.5,headY})
      return printed
    }
    const inward = upward ? 1 : -1
    const depth = Math.max(space*1.25,stem.b-stem.a-space*1.4)
    let flags = 0
    for (const side of [-1, 1]) {
      let bands = 0
      let bandLength = 0
      const minThickness = Math.max(2, Math.round(space * 0.15))
      for (let d = -Math.round(space * 0.34); d <= depth; d++) {
        if (d>space*1.25 && bands<2) break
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
    return Math.min(flags, 8)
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
    if (w < space * 0.62 || w > space * 2.65 || h < space * 0.49 || h > space * 1.46) continue
    const x = (x0 + x1) / 2
    if (x < left + space * 2.25) continue // Clef and connecting bracket.
    const y = (a + b) / 2
    const pos = (top + 4 * space - y) * 2 / space
    const step = Math.round(pos)
    if (Math.abs(pos - step) > 0.48 || step < -6 || step > 14) continue
    const stem = stems.find((s) => {
      const upright = Math.abs(s.x - x1) <= cut * 0.72 && s.a < y - space * 1.5 && s.b >= y - space * 0.62 && s.b <= y + space * 2
      const downward = Math.abs(s.x - x0) <= cut * 0.72 && s.b > y + space * 1.5 && s.a <= y + space * 0.62 && s.a >= y - space * 2
      return upright || downward
    })
    const density = count / (w * h)
    const radius = Math.max(1, Math.floor(space * 0.23))
    let clear = 0
    for (let row = Math.round(y) - radius; row <= Math.round(y) + radius; row++) {
      for (let col = Math.round(x) - radius; col <= Math.round(x) + radius; col++) {
        if (!at(col, row) || image.gray[row * width + col] >= 155) clear++
      }
    }
    const hollow = clear >= Math.max(2, (2 * radius + 1) ** 2 * 0.2)
    if (density < 0.32 || (stem ? w > space * 1.73 : !hollow || w < space * 1.43)) continue
    if (!stem && (step > 11 || step < -3)) continue
    const m = pitchAt(hand, step, fifths)
    if (m < 21 || m > 108) continue
    const half = hollow && density < 0.84
    const d = !stem ? 4 : half ? 2 : 1 / (2 ** flagsAt(stem, Math.abs(stem.x - x1) < Math.abs(stem.x - x0), y))
    heads.push({ x, m, d, y, stem, up: stem && Math.abs(stem.x - x1) < Math.abs(stem.x - x0) })
  }

  // Stacked half-note heads can share a connected component. Look for two
  // closed outlines on staff positions next to their common stem.
  const outline = (x: number, y: number) => {
    let inside = 0, cleared = 0, ring = 0, dark = 0
    const rx = space * 0.72
    const ry = space * 0.40
    for (let row = Math.floor(y - 1.25 * ry); row <= y + 1.25 * ry; row++) {
      for (let col = Math.floor(x - 1.25 * rx); col <= x + 1.25 * rx; col++) {
        const r = ((col - x) / rx) ** 2 + ((row - y) / ry) ** 2
        const gray = image.gray[row * width + col] ?? 255
        if (r < 0.34) {
          inside++
          if (gray >= 155) cleared++
        } else if (r > 0.49 && r < 1.55) {
          ring++
          if (gray < 155) dark++
        }
      }
    }
    return inside && ring && cleared / inside >= 0.34 && dark / ring >= 0.48
      ? cleared / inside + dark / ring : 0
  }
  for (const blob of blobs) {
    if (blob.b - blob.a + 1 < space * 1.48 || blob.b - blob.a + 1 > space * 2.8) continue
    if (blob.x1 - blob.x0 + 1 > space * 1.85 || blob.x0 < left + space * 3) continue
    const middle = (blob.a + blob.b) / 2
    const bottom = top + 4 * space
    let best: { x: number; steps: number[]; score: number } | undefined
    for (const stem of stems) {
      const up = Math.abs(stem.x - blob.x1) <= space * 0.85 && stem.a < middle - space * 1.7 && stem.b >= middle
      const down = Math.abs(stem.x - blob.x0) <= space * 0.85 && stem.b > middle + space * 1.7 && stem.a <= middle
      if (!up && !down) continue
      for (const dx of [0.50, 0.62, 0.74]) {
        const x = stem.x + (up ? -1 : 1) * space * dx
        const candidates: { step: number; score: number }[] = []
        for (let step = -6; step <= 14; step++) {
          const y = bottom - step * space / 2
          if (y < blob.a + space * 0.22 || y > blob.b - space * 0.22) continue
          const score = outline(x, y)
          if (score) candidates.push({ step, score })
        }
        candidates.sort((a, b) => b.score - a.score)
        const peaks = candidates.filter((a, i) => !candidates.slice(0, i).some((b) => Math.abs(a.step - b.step) < 2))
        if (peaks.length < 2) continue
        const score = peaks.reduce((sum, peak) => sum + peak.score, 0)
        if (!best || score > best.score) best = { x, steps: peaks.map(({ step }) => step), score }
      }
    }
    if (!best) continue
    for (const step of best.steps) {
      const m = pitchAt(hand, step, fifths)
      if (m >= 21 && m <= 108 && !heads.some((head) => head.m === m && Math.abs(head.x - best.x) < space * 0.8)) {
        heads.push({ m, x: best.x, y:bottom-step*space/2, d: 2 })
      }
    }
  }

  const curveMask = image.ink.slice(y0*width,y1*width)
  for(let row=y0;row<y1;row++) {
    const line=(row-top)/space
    if(line>=-.16 && line<=4.16 && Math.abs(line-Math.round(line))<.16) {
      const offset=(row-y0)*width
      curveMask.set(clean.subarray(offset,offset+width),offset)
    }
  }
  const curves=readCurves(curveMask,width,space,y0)
  return {
    symbols:symbols.filter(s=>!curves.some(c=>c.wedge && s.x>=c.x1 && s.x<=c.x2 && Math.abs(s.y-c.y1)<space)),
    curves,
    heads: heads.filter(n => !flagAreas.some(f=>n.y!=null && n.x>f.x-space*.15 && n.x<f.x+space*1.6 &&
      n.y>=f.y1 && n.y<=f.y2 && Math.abs(n.y-f.headY)>space*.6)).filter(n => !symbols.some(s => n.y!=null &&
      Math.abs(n.x-s.x)<shapes[s.name].width*space*.53 &&
      Math.abs(n.y-s.y)<shapes[s.name].height*space*.55 &&
      (!n.stem || isRest(s.name) || isAccidental(s.name)))).sort((a,b)=>a.x-b.x),
    bars: bars.filter((bar) => !heads.some((head) => Math.abs(head.x - bar) <= space * 1.05)),
  }
}

function beamTip(image: Raster, stem: Stem, up: boolean, space: number) {
  const initial = up ? stem.a : stem.b
  const direction = up ? -1 : 1
  let tip = initial
  for (let step = 1; step <= space*4; step++) {
    const y = initial+direction*step
    const i = y*image.width+stem.x
    if (Math.min(image.gray[i-1],image.gray[i],image.gray[i+1]) < 150) tip = y
    else if (Math.abs(y-tip) > 1) break
  }
  return tip
}

const SHARP_GLYPH = ["00000100", "00100100", "00100100", "00100100", "00100110", "00111111", "11111110", "11111100", "11100100", "00100100", "01100100", "00100110", "00111111", "01111110", "11111100", "11100100", "01100100", "01100101", "00100101", "00100001"]
function countLeadingSharps(image: Raster, staff: Staff, hand: Hand) {
  const scale = staff.space/7
  const positions = hand === 'R' ? [0,1.5,-0.5,1,2.5,0.5,2] : [1,2.5,0.5,2,3.5,1.5,3]
  let x0 = staff.left+2.9*staff.space, x1 = staff.left+6.5*staff.space
  let count = 0
  for (const pos of positions) {
    let best = 0.72, found: number | undefined
    for (let x=Math.round(x0);x<=x1;x++) for(const dy of [-1,0,1]) {
      let hit=0,target=0,ink=0
      for(let row=0;row<SHARP_GLYPH.length;row++) for(let col=0;col<8;col++) {
        const px=x+Math.round((col-3.5)*scale), py=Math.round(staff.top+pos*staff.space+(row-10+dy)*scale)
        const dark=image.gray[py*image.width+px]<135,want=SHARP_GLYPH[row][col]==='1'
        hit+=Number(dark&&want); ink+=Number(dark); target+=Number(want)
      }
      const score=2*hit/(ink+target)
      if(score>best){best=score;found=x}
    }
    if(found===undefined) break
    count++
    x0=found+staff.space*.7
    x1=found+staff.space*1.9
  }
  return count
}

function readMeter(image:Raster,staff:Staff):[number,number]|undefined {
  const digits=[2,3,4,6,8,9] as const
  const match = (glyph:keyof typeof shapes,cx:number,cy:number,scale:number) => {
    const shape=shapes[glyph], w=shape.width*scale, h=shape.height*scale
    let hit=0,ink=0,target=0
    for(let row=0;row<16;row++) {
      const y=cy+((row+.5)/16-.5)*h, line=(y-staff.top)/staff.space
      if(Math.abs(line-Math.round(line))<.09) continue
      for(let col=0;col<16;col++) {
        const x=cx+((col+.5)/16-.5)*w
        const dark=image.gray[Math.round(y)*image.width+Math.round(x)]<150
        const want=(shape.rows[row]&(1<<col))!==0
        hit+=Number(dark&&want);ink+=Number(dark);target+=Number(want)
      }
    }
    return 2*hit/(ink+target || 1)
  }
  let best=.80, result:[number,number]|undefined
  for(let x=Math.ceil(staff.left+3*staff.space); x<Math.min(staff.right,staff.left+16*staff.space);x++) {
    for(const factor of [.90,1,1.10]) {
      const scale=staff.space*factor
      for(const [glyph,signature] of [['timeSigCommon',[4,4]],['timeSigCutCommon',[2,2]]] as const) {
        const score=match(glyph,x,staff.top+2*staff.space,scale)
        if(score>Math.max(.87,best)){best=score;result=[...signature]}
      }
      const top=digits.map(d=>match(`timeSig${d}`,x,staff.top+staff.space,scale))
      const upper=Math.max(...top)
      if(upper<.77) continue
      const denominators=[2,4,8] as const
      const bottom=denominators.map(d=>match(`timeSig${d}`,x,staff.top+3*staff.space,scale))
      const lower=Math.max(...bottom),score=(upper+lower)/2
      if(lower>.77 && score>best) {
        best=score;result=[digits[top.indexOf(upper)],denominators[bottom.indexOf(lower)]]
      }
    }
  }
  return result
}

function readKeySignature(image:Raster,staff:Staff,hand:Hand) {
  const sharps=countLeadingSharps(image,staff,hand)
  if (sharps) return sharps
  const y0=Math.max(0,Math.floor(staff.top-3*staff.space))
  const y1=Math.min(image.height,Math.ceil(staff.top+8*staff.space))
  const left=staff.left, width=Math.min(staff.right-left+1,Math.ceil(staff.space*16))
  const band=removeLines(image,{...staff,right:left+width-1},y0,y1)
  const header=new Uint8Array(width*(y1-y0))
  for(let row=0;row<y1-y0;row++) header.set(band.subarray(row*image.width+left,row*image.width+left+width),row*width)
  const flats=readPrintedSymbols(header,width,staff.space,y0,staff.top).filter(s=>s.name==='accidentalFlat').sort((a,b)=>a.x-b.x)
  const positions=hand==='R' ? [2,.5,2.5,1,3,1.5,3.5] : [3,1.5,3.5,2,4,2.5,4.5]
  let previous=0, count=0
  for(const s of flats) {
    const pitchLine=(s.y-staff.top)/staff.space-shapes.accidentalFlat.centerY
    if (s.x<(count ? previous+.55*staff.space : 2.5*staff.space)) continue
    if (s.x>(count ? previous+2.1*staff.space : 6.5*staff.space) || Math.abs(pitchLine-positions[count])>.42) break
    previous=s.x; count++
    if(count===7) break
  }
  return -count
}

// Glyphs sampled on a seven-pixel staff space, including the quiet margins.
const REST_PATTERNS = {
  measure: {offset: 4, rows: ["0000000000000000", "0000000000000000", "0000000000000000", "0001111111111100", "0001111111111000", "0001111111111000", "0001111111111000", "0000000000000000", "0000000000000000", "0000000000000000"]},
  quarter: {offset: 2, rows: ["0000000000000000", "0000000000000000", "0000000100000000", "0000000010000000", "0000000010000000", "0000000011100000", "0000000011100000", "0000000111100000", "0000000111100000", "0000011111000000", "0000011110000000", "0000011110000000", "0000001110000000", "0000000110000000", "0000000010000000", "0000011111000000", "0000111111100000", "0000011000100000", "0000011000000000", "0000011000000000", "0000001000000000", "0000000000000000", "0000000000000000"]},
}
function findRest(image: Raster, staff: Staff, left: number, right: number, kind: 'measure' | 'quarter') {
  const {rows, offset} = REST_PATTERNS[kind]
  const scale = staff.space/7
  let best = 0.77, found: number | undefined
  for (let x = Math.ceil(left); x < right-rows[0].length*scale; x++) {
    for (const dy of [-1,0,1]) {
      let hit = 0, ink = 0, target = 0
      for (let row = 0; row < rows.length; row++) {
        if ((offset + row) % 7 === 0) continue
        const iy = Math.round(staff.top + (row+offset+dy)*scale)
        for (let col = 0; col < rows[row].length; col++) {
          const dark = image.gray[iy*image.width+x+Math.round(col*scale)] < 125
          const want = rows[row][col] === '1'
          ink += Number(dark)
          target += Number(want)
          hit += Number(dark && want)
        }
      }
      const score = 2*hit/(ink+target)
      if (score > best) { best = score; found = x+rows[0].length*scale/2 }
    }
  }
  return found
}

/**
 * Read straight or slightly tilted printed notation into editable quarter-beat positions.
 * Unrecognized symbols are handled by the review editor before the song is saved.
 */
export function readPhotoNotation(gray: Uint8Array, width: number, height: number, options: PhotoScoreOptions) {
  const image = straighten(gray, width, height)
  const staves = findStaves(image)
  const grand = options.layout === 'grand' || (options.layout === 'auto' && staves.length >= 2 &&
    staves.length % 2 === 0 && staves.every((staff, i) =>
      i % 2 === 1 || connectedBars(image, staff, staves[i + 1]).length > 0))
  if (!staves.length || (grand && staves.length % 2 !== 0)) {
    throw new Error('Không tìm đủ khuông nhạc. Hãy chụp thẳng, cắt bớt lề và kiểm tra loại khuông đã chọn.')
  }

  const detectedMeter = options.autoMeter ? readMeter(image,staves[0]) : undefined
  const beatsPerMeasure = detectedMeter ? detectedMeter[0]*4/detectedMeter[1] : options.beatsPerMeasure
  let keyFifths = options.keyFifths
  if (keyFifths == null) {
    const counts = staves.map((staff,i) => readKeySignature(image,staff,options.layout === 'bass' || (grand && i%2 === 1) ? 'L' : 'R'))
    const common = [...counts].sort((a,b) => counts.filter(v=>v===b).length - counts.filter(v=>v===a).length)[0]
    keyFifths = counts.filter(n=>n===common).length >= Math.ceil(counts.length*.6) ? common : 0
  }
  const rests: ScoreRest[] = []
  const angle = image.angle ?? 0
  const digits = (options.fingerMask ? readFingerDigits(options.fingerMask, width, height) : []).map(d => {
    const x = d.x - width / 2, y = d.y - height / 2
    return {...d, x: width/2 + x*Math.cos(angle) + y*Math.sin(angle), y: height/2 - x*Math.sin(angle) + y*Math.cos(angle)}
  })
  const notes: SongNote[] = []
  const systemStarts: number[] = []
  let systemBeat = 0
  for (let i = 0; i < staves.length; i += grand ? 2 : 1) {
    systemStarts.push(1+Math.round(systemBeat/beatsPerMeasure))
    const staffs = staves.slice(i, i + (grand ? 2 : 1)).map((staff, offset) => {
      const j = i + offset
      const hand: Hand = offset > 0 || options.layout === 'bass' ? 'L' : 'R'
      const previous = staves[j - 1]
      const next = staves[j + 1]
      const above = previous ? Math.round((staff.top + previous.top + 4 * previous.space) / 2) : 0
      const below = next ? Math.round((staff.top + 4 * staff.space + next.top) / 2) : image.height
      const { heads, bars, symbols, curves } = readStaff(image, staff, hand, keyFifths!, above, below)
      for (const digit of digits) {
        if (digit.y < above || digit.y >= below || digit.size > 2.1*staff.space || digit.size < 0.55*staff.space) continue
        const nearby = heads.filter(n => Math.abs(n.x-digit.x) < staff.space && n.y != null &&
          Math.abs(n.y-digit.y) <= staff.space*7)
        nearby.sort((a,b) => Math.abs(a.x-digit.x)-Math.abs(b.x-digit.x))
        if (nearby[0]) nearby[0].f = digit.f
      }
      for (const n of heads) if (n.y != null)
        n.circled = circledNumber(image.gray,width,staff.space,n.x,n.y,hand,above,below)
      return { hand, staff, heads, symbols, curves, bars: bars.filter((x) => x > staff.left + staff.space * 2 && x < staff.right - staff.space * 0.75) }
    })
    const [upper, lower] = staffs
    // A piano bar line is shared by both staves. Isolated stems and clef marks are not bar lines.
    const linked = lower ? connectedBars(image, upper.staff, lower.staff) : []
    const shared = lower
      ? upper.bars.filter((bar) => lower.bars.some((x) => Math.abs(bar - x) <= upper.staff.space * 0.6))
      : upper.bars
    const barLines = [...shared, ...linked.filter((x) =>
      x > upper.staff.left + 3 * upper.staff.space && x < upper.staff.right - upper.staff.space &&
      !shared.some((bar) => Math.abs(bar - x) < upper.staff.space))].sort((a, b) => a - b)
    const systemBars = [-Infinity, ...barLines, Infinity]
    let end = systemBeat
    for (let bar = 0; bar < systemBars.length - 1; bar++) {
      const start = systemBeat + bar * beatsPerMeasure
      const events = staffs.map(({ staff, heads, hand, symbols, curves }) => {
        const visible = heads.filter(n => n.x>systemBars[bar] && n.x<=systemBars[bar+1])
        const local = symbols.filter(s => s.x>systemBars[bar] && s.x<=systemBars[bar+1])
        const accidentals = new Map<number,number>()
        for (const head of visible) {
          if (head.y == null) continue
          const step = Math.round((staff.top+4*staff.space-head.y)*2/staff.space)
          const natural = pitchAt(hand,step,0)
          const sign = local.find(s => isAccidental(s.name) && head.x-s.x>staff.space*.6 &&
            head.x-s.x<staff.space*2.4 && Math.abs(s.y-shapes[s.name].centerY*staff.space-head.y!)<staff.space*.38)
          if (sign && isAccidental(sign.name)) {
            head.accidental=sign.name
            accidentals.set(natural,ALTERATIONS[sign.name])
          }
          if (accidentals.has(natural)) {
            head.writtenPitch=natural
            head.m=natural+accidentals.get(natural)!
          }
        }
        for (const symbol of local) {
          if (isRest(symbol.name) || isAccidental(symbol.name) || symbol.name.startsWith('tuplet')) continue
          if (symbol.name==='articTenutoAbove' && visible.some(n=>n.y!=null &&
            Math.abs(n.x-symbol.x)<staff.space*1.2 && Math.abs(n.y!-symbol.y)<staff.space*1.15)) continue
          const dot = symbol.name==='augmentationDot' || symbol.name==='articStaccatoAbove'
          const dotted = dot && visible.find(n=>n.y!=null && symbol.x-n.x>staff.space*.75 &&
            symbol.x-n.x<staff.space*1.8 && Math.abs(n.y-symbol.y)<staff.space*.62)
          if (dotted) { dotted.d *= 1.5; continue }
          const target = visible.filter(n => n.y!=null && Math.abs(n.x-symbol.x)<staff.space*1.1 &&
            Math.abs(n.y-symbol.y)>staff.space*.7 && Math.abs(n.y-symbol.y)<staff.space*7)
            .sort((a,b)=>Math.abs(a.x-symbol.x)-Math.abs(b.x-symbol.x))[0]
          if (!target || (dot && Math.abs(target.y!-symbol.y)>staff.space*2.2)) continue
          const glyph=dot ? 'articStaccatoAbove' : symbol.name
          target.marks ??= []
          if (!target.marks.some(m=>m.glyph===glyph)) target.marks.push({glyph,above:symbol.y<target.y!})
        }
        const printedRests = local.filter(s=>isRest(s.name) && s.name!=='restWhole' &&
          !visible.some(n=>Math.abs(n.x-s.x)<staff.space*.75 && (n.y==null || Math.abs(n.y-s.y)<staff.space)))
          .sort((a,b)=>a.x-b.x)
        const barRests:ScoreRest[] = []
        const groups: { x: number; heads: Head[]; duration: number; beat: number }[] = []
        let beat = 0
        for (const head of heads) {
          if (head.x <= systemBars[bar] || head.x > systemBars[bar + 1]) continue
          const prev = groups.at(-1)
          if (prev && head.x - prev.x <= staff.space * 0.72) {
            prev.heads.push(head)
            prev.duration = Math.max(prev.duration, head.d)
            beat = prev.beat + prev.duration
          } else {
            groups.push({ x: head.x, heads: [head], duration: head.d, beat })
            beat += head.d
          }
        }
        let restOffset = 0
        for (const symbol of printedRests) {
          if (!isRest(symbol.name)) continue
          const duration = REST_BEATS[symbol.name]
          if (beat+restOffset+duration > beatsPerMeasure+0.001) continue
          const following = groups.find(g=>g.x>symbol.x)
          const onset = following ? following.beat : beat+restOffset
          barRests.push({t:start+onset,d:duration,h:hand,kind:symbol.name==='restQuarter'?'quarter':symbol.name})
          for (const group of groups) if(group.x>symbol.x) group.beat+=duration
          restOffset+=duration
        }
        beat+=restOffset
        // A thin beam can disappear at one stem. Confirm the subdivision from
        // the other attacks, their horizontal spacing and the meter.
        const subdivision = beatsPerMeasure / groups.length
        if (!barRests.length && (subdivision === 0.5 || subdivision === 0.25) && groups.length >= 6 &&
            groups.filter(group => group.duration === subdivision).length === groups.length - 1) {
          const gaps = groups.slice(1).map((group, j) => group.x - groups[j].x)
          const average = (groups[groups.length - 1].x - groups[0].x) / gaps.length
          if (gaps.every(gap => gap >= average * 0.62 && gap <= average * 1.45) &&
              groups.every(group => group.heads.length === 1 && group.duration <= subdivision * 2)) {
            groups.forEach((group, j) => {
              group.beat = j * subdivision
              group.duration = subdivision
              group.heads[0].d = subdivision
            })
            beat = beatsPerMeasure
          }
        }
        // Test ink between adjacent stem tips before joining the two notes.
        for (let j = 1; j < groups.length; j++) {
          const a = groups[j-1].heads[0], b = groups[j].heads[0]
          if (!a.stem || !b.stem || a.up !== b.up || a.d >= 1 || b.d >= 1) continue
          const tipA = beamTip(image,a.stem,Boolean(a.up),staff.space)
          const tipB = beamTip(image,b.stem,Boolean(b.up),staff.space)
          let hits = 0
          for (let sample = 1; sample < 10; sample++) {
            const u = sample/10, x = Math.round(a.stem.x*(1-u)+b.stem.x*u)
            const y = Math.round(tipA*(1-u)+tipB*u)
            const radius = Math.max(1, Math.round(staff.space*0.22))
            for (let dy = -radius; dy <= radius; dy++) {
              if (image.gray[(y+dy)*width+x] < 115) { hits++; break }
            }
          }
          if (hits >= 8) a.beam = true
        }
        for (const symbol of local.filter(s=>s.name.startsWith('tuplet'))) {
          const count=Number(symbol.name.slice(6))
          for(let j=0;j+count<=groups.length;j++) {
            const run=groups.slice(j,j+count),first=run[0],last=run[count-1]
            if (Math.abs(symbol.x-(first.x+last.x)/2)>staff.space ||
                run.some(g=>g.duration!==first.duration || g.heads.some(n=>n.writtenDuration)) ||
                !run.slice(0,-1).every(g=>g.heads.some(n=>n.beam))) continue
            const ratio=(count===3 ? 2 : count===9 ? 8 : 4)/count
            const oldEnd=last.beat+last.duration
            first.heads[0].tupletCount=count
            let t=first.beat
            for(const g of run) {
              g.beat=t
              g.duration*=ratio
              t+=g.duration
              for (const n of g.heads) {n.writtenDuration=n.d; n.d*=ratio}
            }
            const shift=t-oldEnd
            for(const g of groups.slice(j+count)) g.beat+=shift
            for(const r of barRests) if(r.t>=start+oldEnd) r.t+=shift
            beat+=shift
            break
          }
        }
        return { hand, staff, groups, beat, barRests, curves, tolerance: staff.space * 0.7 }
      })
      const [reference, partner] = [...events].sort((a, b) => {
        const error = Math.abs(a.beat - beatsPerMeasure) - Math.abs(b.beat - beatsPerMeasure)
        return error || b.groups.length - a.groups.length
      })
      if (partner) {
        let offset = 0
        for (const group of partner.groups) {
          const match = reference.groups.find((other) => Math.abs(other.x - group.x) <= partner.tolerance)
          if (match) offset = match.beat - group.beat
          group.beat += offset
        }
      }
      for (const { hand, staff, groups, beat, barRests, curves } of events) {
        const left = Math.max(systemBars[bar]+staff.space, staff.left+staff.space*3)
        const right = Math.min(systemBars[bar+1]-staff.space, staff.right)
        if (!groups.length && findRest(image, staff, left, right, 'measure')) {
          rests.push({h:hand,t:start,d:beatsPerMeasure,kind:'measure'})
        } else if (barRests.length) rests.push(...barRests)
        else if (beat + 1 <= beatsPerMeasure && groups.length) {
          const x = findRest(image, staff, left, right, 'quarter')
          if (x !== undefined) {
            const after = groups.findIndex(group => group.x > x)
            const preceding = groups[after < 0 ? groups.length-1 : after-1]
            const at = preceding ? preceding.beat+preceding.duration : 0
            rests.push({h:hand,t:start+at,d:1,kind:'quarter'})
            if (after >= 0) {
              let next = at + 1
              for (const group of groups.slice(after)) { group.beat = Math.max(group.beat,next); next = group.beat+group.duration }
            }
          }
        }
        for (const curve of curves) {
          const closest = (x:number,y:number) => groups.flatMap(group=>group.heads.map(head=>({group,head})))
            .filter(({head})=>head.y!=null && Math.abs(head.x-x)<1.25*staff.space && Math.abs(head.y-y)<(curve.wedge ? 9 : 4.5)*staff.space)
            .sort((a,b)=>Math.abs(a.head.x-x)+.25*Math.abs(a.head.y!-y)-Math.abs(b.head.x-x)-.25*Math.abs(b.head.y!-y))[0]
          const a=closest(curve.x1,curve.y1), b=closest(curve.x2,curve.y2)
          if (!a || !b || b.group.beat <= a.group.beat) continue
          const beats=b.group.beat-a.group.beat, interval=b.head.m-a.head.m
          a.head.curve={kind:curve.wedge ?? (interval===0 && Math.abs(beats-a.head.d)<.001 ? 'tie':'slur'),beats,interval,above:curve.wedge ? curve.y1<a.head.y! : curve.above}
        }
        for (const group of groups) {
          const t = start + Math.max(0, group.beat)
          for (const head of group.heads) notes.push({ t, d: head.d, m: head.m, h: hand, ...(head.writtenDuration && {writtenDuration:head.writtenDuration}), ...(head.tupletCount && {tupletCount:head.tupletCount}), ...(head.curve && {curve:head.curve}), ...(head.writtenPitch != null && {writtenPitch:head.writtenPitch}), ...(head.accidental && {accidental:head.accidental}), ...(head.marks?.length && {marks:head.marks}), ...(head.circled && {circled:head.circled}), ...(head.f && { f:head.f }), ...(head.beam && { beam:true }), ...(head.up !== undefined && { stemUp:head.up }) })
          end = Math.max(end, t + group.duration)
        }
      }
    }
    systemBeat = Math.max(end, systemBeat + (systemBars.length - 1) * beatsPerMeasure)
  }

  if (!notes.length) throw new Error('Đã thấy khuông nhạc nhưng chưa đọc được đầu nốt. Hãy thử ảnh rõ hơn, đủ sáng và ít bóng đổ.')
  return {keyFifths,detectedMeter,systemStarts,measureCount: Math.ceil(systemBeat / beatsPerMeasure),notes: notes.sort((a, b) => a.t - b.t || a.m - b.m), rests}
}

export function recognizePhotoScore(gray: Uint8Array, width: number, height: number, options: PhotoScoreOptions) {
  return readPhotoNotation(gray,width,height,options).notes.map(({t,d,m,h}) => ({t,d,m,h}))
}
