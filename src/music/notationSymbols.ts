import shapes from './notationShapes.json'

/** Bravura silhouettes sampled on a 16 × 16 grid; dimensions are staff spaces. */
export { shapes }
export type GlyphName = keyof typeof shapes
export const REST_BEATS = {
  restWhole: 4,
  restHalf: 2,
  restQuarter: 1,
  rest8th: 0.5,
  rest16th: 0.25,
  rest32nd: 0.125,
  rest64th: 1 / 16,
  rest128th: 1 / 32,
  rest256th: 1 / 64,
  rest512th: 1 / 128,
  rest1024th: 1 / 256,
} as const
export type RestName = keyof typeof REST_BEATS
export function isRest(name: string): name is RestName {
  return Object.hasOwn(REST_BEATS, name)
}

export const ALTERATIONS = {
  accidentalSharp: 1,
  accidentalFlat: -1,
  accidentalNatural: 0,
  accidentalDoubleSharp: 2,
  accidentalDoubleFlat: -2,
} as const
export type Alteration = keyof typeof ALTERATIONS
export function isAccidental(name: string): name is Alteration {
  return Object.hasOwn(ALTERATIONS, name)
}

interface Box {
  left: number
  top: number
  right: number
  bottom: number
}
export interface PrintedSymbol {
  name: GlyphName
  x: number
  y: number
  score: number
}
const glyphs = (Object.keys(shapes) as GlyphName[]).filter(
  (name) => !name.startsWith('timeSig') && !name.startsWith('flag'),
)

function components(mask: Uint8Array, width: number): Box[] {
  const boxes: Box[] = []
  const seen = mask.slice()
  const height = mask.length / width
  for (let i = 0; i < seen.length; i++) {
    if (!seen[i]) continue
    seen[i] = 0
    const queue = [i]
    const box = { left: width, top: height, right: 0, bottom: 0 }
    for (let k = 0; k < queue.length; k++) {
      const x = queue[k] % width,
        y = Math.floor(queue[k] / width)
      box.left = Math.min(box.left, x)
      box.right = Math.max(box.right, x)
      box.top = Math.min(box.top, y)
      box.bottom = Math.max(box.bottom, y)
      for (let row = Math.max(0, y - 1); row <= Math.min(height - 1, y + 1); row++)
        for (let col = Math.max(0, x - 1); col <= Math.min(width - 1, x + 1); col++) {
          const n = row * width + col
          if (seen[n]) {
            seen[n] = 0
            queue.push(n)
          }
        }
    }
    if (queue.length >= 3) boxes.push(box)
  }
  return boxes
}

export function readPrintedSymbols(
  mask: Uint8Array,
  width: number,
  space: number,
  y0: number,
  staffTop: number,
): PrintedSymbol[] {
  const result: PrintedSymbol[] = []
  const boxes = components(mask, width)
  const candidates = boxes.map((box) => ({ box, parts: 1 }))
  // Fermatas, double flats and some dynamics consist of separate ink islands.
  for (let i = 0; i < boxes.length; i++) {
    const a = boxes[i]
    if (a.right - a.left > 5 * space || a.bottom - a.top > 5 * space) continue
    let cluster = a,
      count = 1
    for (let j = i + 1; j < boxes.length; j++) {
      const b = boxes[j]
      if (b.top > cluster.bottom + space * 0.8) break
      if (Math.max(cluster.left - b.right, b.left - cluster.right) > space * 0.8) continue
      if (
        Math.max(cluster.right, b.right) - Math.min(cluster.left, b.left) > space * 7 ||
        Math.max(cluster.bottom, b.bottom) - Math.min(cluster.top, b.top) > space * 7
      )
        continue
      cluster = {
        left: Math.min(cluster.left, b.left),
        right: Math.max(cluster.right, b.right),
        top: Math.min(cluster.top, b.top),
        bottom: Math.max(cluster.bottom, b.bottom),
      }
      if (++count > 2) candidates.push({ box: cluster, parts: count })
      candidates.push({
        box: {
          left: Math.min(a.left, b.left),
          right: Math.max(a.right, b.right),
          top: Math.min(a.top, b.top),
          bottom: Math.max(a.bottom, b.bottom),
        },
        parts: 2,
      })
    }
  }
  for (const { box, parts } of candidates) {
    const w = box.right - box.left + 1,
      h = box.bottom - box.top + 1
    if (w > 7 * space || h > 9 * space) continue
    const x = (box.left + box.right) / 2,
      y = y0 + (box.top + box.bottom) / 2
    const line = (y - staffTop) / space
    let best: PrintedSymbol | undefined
    for (const name of glyphs) {
      const shape = shapes[name]
      if (
        parts > 1 &&
        !(
          name.startsWith('ornament') ||
          name.startsWith('keyboard') ||
          name === 'coda' ||
          name.startsWith('fermata') ||
          name.startsWith('dynamic') ||
          name === 'accidentalDoubleFlat' ||
          name === 'caesura' ||
          name === 'segno'
        )
      )
        continue
      if (name === 'restWhole' && line > 1.51) continue
      if (name === 'restHalf' && (line < 1.52 || line > 1.96)) continue
      if (name === 'articTenutoAbove' && line >= 0 && line <= 4 && Math.abs(line - Math.round(line)) < 0.16)
        continue
      if (isRest(name) && Math.abs(line - (name === 'restWhole' ? 1 : 2) - shape.centerY) > 0.55) continue
      if (
        (name.startsWith('dynamic') || name.startsWith('keyboard') || name.startsWith('ornament')) &&
        line > -0.7 &&
        line < 4.7
      )
        continue
      const sizeError =
        Math.abs(Math.log(w / space / shape.width)) + Math.abs(Math.log(h / space / shape.height))
      if (sizeError > 0.65) continue
      let overlap = 0,
        union = 0
      for (let row = 0; row < 16; row++) {
        const offset = (box.top + Math.floor(((row + 0.5) * h) / 16)) * width + box.left
        const bits = shape.rows[row]
        for (let col = 0; col < 16; col++) {
          const observed = mask[offset + Math.floor(((col + 0.5) * w) / 16)] !== 0
          const expected = (bits & (1 << col)) !== 0
          if (observed && expected) overlap++
          if (observed || expected) union++
        }
      }
      const score = overlap / (union || 1) - sizeError * 0.12
      if (score > 0.76 && (!best || score > best.score)) best = { name, x, y, score }
    }
    if (best) result.push(best)
  }
  const accepted: PrintedSymbol[] = []
  // Prefer the complete glyph (e.g. fermata) over the dot or letter inside it.
  for (const item of result.sort((a, b) => b.score - a.score)) {
    const encloses = (a: PrintedSymbol, b: PrintedSymbol) => {
      const outer = shapes[a.name],
        inner = shapes[b.name]
      return (
        outer.width * outer.height > inner.width * inner.height * 1.8 &&
        Math.abs(a.x - b.x) < outer.width * space * 0.56 &&
        Math.abs(a.y - b.y) < outer.height * space * 0.56
      )
    }
    if (result.some((other) => other !== item && encloses(other, item) && other.score > 0.78)) continue
    if (
      !accepted.some(
        (other) => Math.abs(item.x - other.x) < space * 0.5 && Math.abs(item.y - other.y) < space * 0.45,
      )
    )
      accepted.push(item)
  }
  return accepted
}

export interface PrintedCurve {
  wedge?: 'crescendo' | 'diminuendo'
  x1: number
  x2: number
  y1: number
  y2: number
  above: boolean
}

/** Check the centre line at seven points. Slurs bow away from their endpoints;
 * beams, ledger lines and hairpins fail the curvature or thickness tests. */
export function readCurves(mask: Uint8Array, width: number, space: number, y0: number): PrintedCurve[] {
  const curves: PrintedCurve[] = []
  for (const b of components(mask, width)) {
    const w = b.right - b.left,
      h = b.bottom - b.top
    if (w < 2 * space || w > 24 * space || h < 0.28 * space || h > w * 0.5) continue
    // A hairpin has two thin strokes whose separation grows (or shrinks)
    // steadily from a common tip. Inspect its interior, away from the tip.
    const gaps: number[] = [],
      midpoints: number[] = []
    for (let j = 1; j <= 5; j++) {
      const x = Math.round(b.left + (w * j) / 6)
      const runs: { top: number; bottom: number }[] = []
      for (let y = b.top; y <= b.bottom; y++) {
        if (!mask[y * width + x]) continue
        const previous = runs.at(-1)
        if (previous && previous.bottom === y - 1) previous.bottom = y
        else runs.push({ top: y, bottom: y })
      }
      if (runs.length === 1 && (j === 1 || j === 5) && runs[0].bottom - runs[0].top < space * 0.45) {
        gaps.push(0)
        midpoints.push((runs[0].top + runs[0].bottom) / 2)
      } else if (runs.length === 2 && runs.every((r) => r.bottom - r.top <= space * 0.25)) {
        gaps.push(runs[1].top - runs[0].bottom)
        midpoints.push((runs[0].top + runs[1].bottom) / 2)
      } else break
    }
    if (gaps.length === 5) {
      const spread = gaps[4] - gaps[0]
      if (
        Math.abs(spread) > 0.35 * space &&
        Math.min(gaps[0], gaps[4]) < 0.45 * space &&
        Math.max(...midpoints) - Math.min(...midpoints) < space * 0.3 &&
        gaps.every((g, j) => Math.abs(g - gaps[0] - (spread * j) / 4) < space * 0.2)
      ) {
        curves.push({
          x1: b.left,
          x2: b.right,
          y1: y0 + midpoints[0],
          y2: y0 + midpoints[4],
          above: false,
          wedge: spread > 0 ? 'crescendo' : 'diminuendo',
        })
        continue
      }
    }
    const centers: number[] = []
    for (let j = 0; j < 7; j++) {
      const x = Math.round(b.left + w * (0.04 + (0.92 * j) / 6))
      const ys: number[] = []
      for (let y = b.top; y <= b.bottom; y++) if (mask[y * width + x]) ys.push(y)
      if (!ys.length || ys.at(-1)! - ys[0] > space * 0.36) break
      centers.push((ys[0] + ys.at(-1)!) / 2)
    }
    if (centers.length !== 7) continue
    const residual = centers.map((y, j) => y - centers[0] - ((centers[6] - centers[0]) * j) / 6)
    const sag = residual[3]
    if (Math.abs(sag) < 0.26 * space || Math.abs(sag) > 2.8 * space) continue
    if (
      ![1, 2, 4, 5].every(
        (j) =>
          Math.sign(sag) * residual[j] > 0.08 * space &&
          Math.abs(residual[j] - sag * 4 * (j / 6) * (1 - j / 6)) < 0.25 * space,
      )
    )
      continue
    curves.push({ x1: b.left, x2: b.right, y1: y0 + centers[0], y2: y0 + centers[6], above: sag < 0 })
  }
  return curves
}

const FLAG_NAMES = ['8th', '16th', '32nd', '64th', '128th', '256th', '512th', '1024th'] as const

export function countPrintedFlags(
  mask: Uint8Array,
  width: number,
  y0: number,
  space: number,
  x: number,
  tip: number,
  up: boolean,
) {
  let count = 0,
    best = 0.81
  for (let j = 0; j < FLAG_NAMES.length; j++) {
    const name = `flag${FLAG_NAMES[j]}${up ? 'Up' : 'Down'}` as const
    const shape = shapes[name],
      w = shape.width * space,
      h = shape.height * space
    for (const dy of [-0.12, 0, 0.12]) {
      const top = tip + (up ? 0 : -h) + dy * space
      let hits = 0,
        ink = 0,
        expected = 0
      for (let row = 0; row < 16; row++) {
        const y = Math.round(top + ((row + 0.5) * h) / 16)
        for (let col = 3; col < 16; col++) {
          const px = Math.round(x + ((col + 0.5) * w) / 16)
          const dark = mask[(y - y0) * width + px] === 1
          const want = (shape.rows[row] & (1 << col)) !== 0
          hits += Number(dark && want)
          ink += Number(dark)
          expected += Number(want)
        }
      }
      const score = (2 * hits) / (ink + expected || 1)
      if (score > best) {
        count = j + 1
        best = score
      }
    }
  }
  return count
}
