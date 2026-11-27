import { memo, useEffect, useMemo, useRef, useState } from 'react'
import type { Player } from '../engine/player'
import type { Hand, LabelStyle, SongNote } from '../types'
import { fullVietnameseName, noteName, pitchClass } from '../music/notes'

const STAFF_SPACE = 10
const STAFF_HEIGHT = 4 * STAFF_SPACE
const STAFF_LEFT = 16
const BAR_LEFT = 80
const RIGHT_MARGIN = 16
const NOTE_INSET = 27
const LABEL_WIDTH = 46
const LABEL_HEIGHT = 21
const LABEL_ROW = 25
const DEFAULT_WIDTH = 1180
const TARGET_BAR_WIDTH = NOTE_INSET * 2 + (LABEL_WIDTH + 4) * 4
const STEP_OF_PC = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6]
const SHARP_PC = new Set([1, 3, 6, 8, 10])

function diatonic(midi: number) {
  return (Math.floor(midi / 12) - 1) * 7 + STEP_OF_PC[pitchClass(midi)]
}

const BOTTOM = { R: diatonic(64), L: diatonic(43) }

type Bar = { measure: number; x: number; width: number; start: number; end: number }
type Placed = {
  note: SongNote
  x: number
  y: number
  ledger: number[]
  stemUp: boolean
  labelRow: number
}
type System = { bars: Bar[]; hands: Record<Hand, Placed[]> }

function noteX(bar: Bar, beat: number) {
  return bar.x + NOTE_INSET + ((beat - bar.start) / (bar.end - bar.start || 1)) * (bar.width - 2 * NOTE_INSET)
}

function buildLayout(player: Player, width: number): System[] {
  const timeline = player.timeline
  if (!timeline || !player.song) return []

  const count = timeline.measureCount
  // Fit fewer bars as the screen gets narrower, keeping type and notation at the same size.
  const measuresPerSystem = Math.max(1, Math.min(4, Math.floor((width - BAR_LEFT - RIGHT_MARGIN) / TARGET_BAR_WIDTH)))
  const systems: System[] = []
  for (let from = 1; from <= count; from += measuresPerSystem) {
    const size = Math.min(measuresPerSystem, count - from + 1)
    const barWidth = (width - BAR_LEFT - RIGHT_MARGIN) / size
    const bars = Array.from({ length: size }, (_, i) => ({
      measure: from + i,
      x: BAR_LEFT + barWidth * i,
      width: barWidth,
      start: timeline.measureStart(from + i),
      end: timeline.measureEnd(from + i),
    }))
    systems.push({ bars, hands: { R: [], L: [] } })
  }

  for (const note of player.notes) {
    const index = timeline.measureAt(note.t) - 1
    const system = systems[Math.floor(index / measuresPerSystem)]
    const bar = system?.bars[index % measuresPerSystem]
    if (!bar) continue
    const base = BOTTOM[note.h]
    const step = diatonic(note.m)
    const y = STAFF_HEIGHT - (step - base) * STAFF_SPACE / 2
    const ledger: number[] = []
    for (let k = base - 2; k >= step; k -= 2) ledger.push(STAFF_HEIGHT - (k - base) * STAFF_SPACE / 2)
    for (let k = base + 10; k <= step; k += 2) ledger.push(STAFF_HEIGHT - (k - base) * STAFF_SPACE / 2)
    system.hands[note.h].push({ note, x: noteX(bar, note.t), y, ledger, stemUp: y > STAFF_HEIGHT / 2, labelRow: 0 })
  }

  for (const { hands } of systems) {
    for (const notes of [hands.R, hands.L]) {
      notes.sort((a, b) => a.x - b.x || a.note.m - b.note.m)
      const rowEnds: number[] = []
      for (const item of notes) {
        // Chord tones keep the same horizontal position and go on separate rows.
        const row = rowEnds.findIndex((end) => end + LABEL_WIDTH + 4 <= item.x)
        item.labelRow = row < 0 ? rowEnds.length : row
        rowEnds[item.labelRow] = item.x
      }
    }
  }
  return systems
}

function staffBounds(notes: Placed[], start: number, showLabels: boolean, showFingers: boolean) {
  let min = -20
  let max = STAFF_HEIGHT + 5
  let labelRows = 0
  for (const p of notes) {
    const extent = showFingers && p.note.f ? 48 : 35
    min = Math.min(min, p.y - (p.stemUp ? extent : 8))
    max = Math.max(max, p.y + (p.stemUp ? 8 : extent))
    labelRows = Math.max(labelRows, p.labelRow + 1)
  }
  const top = start - min
  const labelsTop = top + max + 6
  const bottom = showLabels && labelRows ? labelsTop + labelRows * LABEL_ROW : top + max + 4
  return { top, labelsTop, bottom }
}

const SheetSystem = memo(function SheetSystem({
  system, index, width, labels, showFingers, signature, beat,
}: {
  system: System
  index: number
  width: number
  labels: LabelStyle
  showFingers: boolean
  signature: [number, number]
  beat: number | null
}) {
  const showLabels = labels !== 'off'
  const treble = staffBounds(system.hands.R, 14, showLabels, showFingers)
  const bass = staffBounds(system.hands.L, treble.bottom + 11, showLabels, showFingers)
  const right = width - RIGHT_MARGIN
  const first = system.bars[0]
  const last = system.bars[system.bars.length - 1]
  const current = beat == null ? undefined : system.bars.find((bar) => beat >= bar.start - 1e-9 && beat < bar.end - 1e-9)
  const cursor = current && beat != null ? noteX(current, Math.max(beat, current.start)) : null

  return (
    <svg
      className="sheet-system"
      data-sys={index}
      viewBox={`0 0 ${width} ${bass.bottom + 12}`}
      role="group"
      aria-label={first === last ? `Ô nhịp ${first.measure}` : `Ô nhịp ${first.measure} đến ${last.measure}`}
    >
      {current && (
        <rect className="sheet-current-bar" x={current.x + 1} y={13} width={current.width - 2} height={bass.bottom - 11} rx="7" />
      )}

      {system.bars.map((bar) => (
        <text key={bar.measure} className="sheet-measure" x={bar.x + 7} y={treble.top - 12}>{bar.measure}</text>
      ))}

      {(['R', 'L'] as const).map((hand) => {
        const { top, labelsTop } = hand === 'R' ? treble : bass
        const notes = system.hands[hand]
        return (
          <g key={hand} className={hand === 'R' ? 'sheet-right-hand' : 'sheet-left-hand'} role="group"
            aria-label={hand === 'R' ? 'Tay phải, khóa Sol' : 'Tay trái, khóa Fa'}>
            <g className="sheet-staff-lines" aria-hidden="true">
              {[0, 1, 2, 3, 4].map((line) => (
                <line key={line} x1={STAFF_LEFT} x2={right} y1={top + line * STAFF_SPACE} y2={top + line * STAFF_SPACE} />
              ))}
              {[STAFF_LEFT, ...system.bars.map((bar) => bar.x), right].map((x) => (
                <line key={x} x1={x} x2={x} y1={top} y2={top + STAFF_HEIGHT} />
              ))}
            </g>
            <text className="sheet-clef" aria-hidden="true" x={STAFF_LEFT + 4} y={top + (hand === 'R' ? 34 : 23)}
              fontSize={hand === 'R' ? 55 : 43}>
              {hand === 'R' ? '𝄞' : '𝄢'}
            </text>
            {index === 0 && (
              <text className="sheet-meter" x={BAR_LEFT - 15} textAnchor="middle" aria-label={`Nhịp ${signature[0]}/${signature[1]}`}>
                <tspan x={BAR_LEFT - 15} y={top + 17}>{signature[0]}</tspan>
                <tspan x={BAR_LEFT - 15} y={top + 37}>{signature[1]}</tspan>
              </text>
            )}

            {cursor != null && (
              <line className="sheet-cursor" aria-hidden="true" x1={cursor} x2={cursor} y1={top - 7} y2={top + STAFF_HEIGHT + 7} />
            )}

            {notes.map((p, i) => {
              const y = top + p.y
              const active = beat != null && beat >= p.note.t - 1e-9 && beat < p.note.t + p.note.d - 1e-9
              const label = labels === 'letters' ? noteName(p.note.m) : fullVietnameseName(p.note.m)
              const labelY = labelsTop + p.labelRow * LABEL_ROW
              const hollow = p.note.d >= 2
              const stemX = p.x + (p.stemUp ? 6 : -6)
              return (
                <g key={i} className={active ? 'sheet-note is-active' : 'sheet-note'}>
                  <g aria-hidden="true">
                    {p.ledger.map((line) => (
                      <line key={line} className="sheet-ledger" x1={p.x - 11} x2={p.x + 11} y1={top + line} y2={top + line} />
                    ))}
                    {SHARP_PC.has(pitchClass(p.note.m)) && (
                      <text className="sheet-accidental" x={p.x - 12} y={y + 5} textAnchor="end">♯</text>
                    )}
                    <line className="sheet-stem" x1={stemX} x2={stemX} y1={y} y2={y + (p.stemUp ? -32 : 32)} />
                    <ellipse className={hollow ? 'sheet-head is-open' : 'sheet-head'}
                      cx={p.x} cy={y} rx="7" ry="4.9" transform={`rotate(-20 ${p.x} ${y})`} />
                    {showFingers && p.note.f && (
                      <text className="sheet-finger" x={p.x} y={y + (p.stemUp ? -37 : 43)} textAnchor="middle">{p.note.f}</text>
                    )}
                  </g>
                  {showLabels && (
                    <g className="sheet-note-label">
                      <rect x={p.x - LABEL_WIDTH / 2} y={labelY} width={LABEL_WIDTH} height={LABEL_HEIGHT} rx="5" />
                      <text x={p.x} y={labelY + 15} textAnchor="middle">{label}</text>
                    </g>
                  )}
                </g>
              )
            })}
          </g>
        )
      })}
    </svg>
  )
})

interface SheetProps {
  player: Player
  labels: LabelStyle
  showFingers: boolean
  posBeat: number
}

export function Sheet({ player, labels, showFingers, posBeat }: SheetProps) {
  const boxRef = useRef<HTMLDivElement>(null)
  const pageRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(DEFAULT_WIDTH)
  const layout = useMemo(() => buildLayout(player, width), [player, player.song, player.notes, width])
  const currentIndex = layout.findIndex((system) => posBeat < system.bars[system.bars.length - 1].end - 1e-9)
  const currentSystem = currentIndex < 0 ? layout.length - 1 : currentIndex
  const signature = player.song?.timeSignature

  useEffect(() => {
    const page = pageRef.current
    if (!page) return
    const resize = () => setWidth(Math.max(200, Math.floor(page.getBoundingClientRect().width)))
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(page)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const box = boxRef.current
    const el = pageRef.current?.querySelector<SVGSVGElement>(`[data-sys="${currentSystem}"]`)
    if (!box || !el) return
    const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop
    const focusHeight = Math.min(el.getBoundingClientRect().height, box.clientHeight - 20)
    if (top < box.scrollTop || top + focusHeight > box.scrollTop + box.clientHeight) {
      const behavior = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
      box.scrollTo?.({ top: Math.max(0, top - 8), behavior })
    }
  }, [currentSystem, player.song, width])

  return (
    <div className="sheet" ref={boxRef} role="region" aria-label="Bản nhạc" tabIndex={0}>
      <div className="sheet-page" ref={pageRef}>
        {signature && layout.length > 0 ? layout.map((system, i) => (
          <SheetSystem
            key={i} system={system} index={i} width={width} labels={labels}
            showFingers={showFingers} signature={signature} beat={i === currentSystem ? posBeat : null}
          />
        )) : <div className="sheet-empty">Chưa có bản nhạc nào để hiện.</div>}
      </div>
    </div>
  )
}
