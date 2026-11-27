import { shapes } from '../music/notationSymbols'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import type { Player } from '../engine/player'
import type { Timeline } from '../engine/timeline'
import type { Hand, LabelStyle, ScoreRest, SongNote } from '../types'
import { fullVietnameseName, MAX_MIDI, MIN_MIDI, noteName, pitchClass } from '../music/notes'

const STAFF_SPACE = 9.5
const STAFF_HEIGHT = 4 * STAFF_SPACE
const STAFF_LEFT = 16
const BAR_LEFT = 80
const RIGHT_MARGIN = 16
const NOTE_INSET = 12
const STEM_OFFSET = STAFF_SPACE * 0.53
const LABEL_WIDTH = 46
const LABEL_HEIGHT = 21
const LABEL_ROW = 25
const DEFAULT_WIDTH = 1180
const TARGET_BAR_WIDTH = 254
const STEP_OF_PC = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6]
const SHARP_PC = new Set([1, 3, 6, 8, 10])

function diatonic(midi: number) {
  return (Math.floor(midi / 12) - 1) * 7 + STEP_OF_PC[pitchClass(midi)]
}

const BOTTOM = { R: diatonic(64), L: diatonic(43) }

type Bar = { measure: number; x: number; width: number; start: number; end: number; columns: {beat:number; position:number}[] }
export type EditableScoreNote = SongNote & { id: number }
type NotationNote = SongNote & { id?: number }
type SheetEditor = {
  selectedId: number | null
  select: (id: number) => void
  place?: (at: Pick<SongNote, 't' | 'm' | 'h'>) => void
}

const HANDS = ['R', 'L'] as const
const NATURAL = [0, 2, 4, 5, 7, 9, 11]
const DOTTED = new Map([[0.046875,0.03125],[0.09375,0.0625],[0.1875,0.125],[0.375, 0.25], [0.75, 0.5], [1.5, 1], [3, 2], [6, 4]])

function flagCount(duration:number) {
  return Math.min(8, Math.max(0,Math.round(-Math.log2(DOTTED.get(duration) ?? duration))))
}

type Placed = {
  note: NotationNote
  x: number
  y: number
  ledger: number[]
  stemUp: boolean
  accidental?: string
  beamEnd?: number
  beamTo?: Placed
  labelRow: number
}
type System = { bars: Bar[]; hands: Record<Hand, Placed[]> }

function noteX(bar: Bar, beat: number) {
  const next = bar.columns.findIndex(column => column.beat >= beat)
  const segment = next < 0 ? bar.columns.length-1 : Math.max(1,next)
  const right = bar.columns[segment], left = bar.columns[segment-1]
  const u = (beat-left.beat)/(right.beat-left.beat)
  return bar.x + NOTE_INSET + (left.position + u*(right.position-left.position))*(bar.width-2*NOTE_INSET)

}

function buildLayout(timeline: Timeline | null, notes: readonly NotationNote[], width: number, keyFifths: number, systemStarts?: number[]): System[] {
  if (!timeline) return []

  const count = timeline.measureCount
  // Fit fewer bars as the screen gets narrower, keeping type and notation at the same size.
  const measuresPerSystem = Math.max(1, Math.min(4, Math.floor((width - BAR_LEFT - RIGHT_MARGIN) / TARGET_BAR_WIDTH)))
  const left = BAR_LEFT + Math.abs(keyFifths)*10
  const systems: System[] = []
  const measureLayout: {bar: Bar; system: System}[] = []
  const attacks = Array.from({length:count}, () => new Set<number>())
  for (const note of notes) attacks[timeline.measureAt(note.t)-1]?.add(note.t)
  for (let from = 1; from <= count;) {
    const next = systemStarts?.find(m => m > from)
    const size = systemStarts?.length ? (next ?? count+1)-from : Math.min(measuresPerSystem, count - from + 1)
    const bars = Array.from({length:size}, (_,i) => {
      const measure = from+i, start = timeline.measureStart(measure), end = timeline.measureEnd(measure)
      const beats = [...new Set([start,...attacks[measure-1],end])].sort((a,b)=>a-b)
      let weight = 0
      const columns = beats.map((beat,j) => {
        if (j) weight += Math.sqrt(beat-beats[j-1])
        return {beat, position:weight}
      })
      for (const column of columns) column.position /= weight || 1
      return {measure,start,end,x:0,width:weight,columns}
    })
    const totalWeight = bars.reduce((sum,b) => sum+b.width,0)
    let x = left
    for (const bar of bars) {
      bar.x = x
      bar.width = 2*NOTE_INSET + bar.width/totalWeight*(width-left-RIGHT_MARGIN-size*2*NOTE_INSET)
      x += bar.width
    }
    const system: System = { bars, hands: { R: [], L: [] } }
    systems.push(system)
    for (const bar of bars) measureLayout.push({bar,system})
    from += size
  }

  for (const note of notes) {
    const index = timeline.measureAt(note.t) - 1
    const entry = measureLayout[index]
    if (!entry) continue
    const {system,bar} = entry
    const base = BOTTOM[note.h]
    let step = diatonic(note.m)
    let accidental: string | undefined = SHARP_PC.has(pitchClass(note.m)) ? '♯' : undefined
    if (keyFifths) {
      const altered = (keyFifths > 0 ? [3,0,4,1,5,2,6] : [6,2,5,1,4,0,3]).slice(0,Math.abs(keyFifths))
      const spelling = altered.find(letter => pitchClass(NATURAL[letter]+Math.sign(keyFifths)) === pitchClass(note.m))
      if (spelling !== undefined) {
        step = (Math.floor((note.m-Math.sign(keyFifths))/12)-1)*7+spelling
        accidental = undefined
      } else if (!accidental && altered.includes(step%7)) accidental = '♮'
    }
    if (note.writtenPitch != null) {
      step = diatonic(note.writtenPitch)
      accidental = note.accidental ? String.fromCodePoint(shapes[note.accidental].code) : undefined
    }
    const y = STAFF_HEIGHT - (step - base) * STAFF_SPACE / 2
    const ledger: number[] = []
    for (let k = base - 2; k >= step; k -= 2) ledger.push(STAFF_HEIGHT - (k - base) * STAFF_SPACE / 2)
    for (let k = base + 10; k <= step; k += 2) ledger.push(STAFF_HEIGHT - (k - base) * STAFF_SPACE / 2)
    system.hands[note.h].push({ note, accidental, x: noteX(bar, note.t), y, ledger, stemUp: note.stemUp ?? y > STAFF_HEIGHT / 2, labelRow: 0 })
  }

  for (const { hands } of systems) {
    for (const notes of [hands.R, hands.L]) {
      notes.sort((a, b) => a.x - b.x || a.note.m - b.note.m)
      for (let start = 0; start < notes.length; start++) {
        let end = start
        while (end+1 < notes.length && notes[end].note.beam && notes[end].note.d < 1 &&
          notes[end+1].note.d < 1 && Math.abs(notes[end].note.t+notes[end].note.d-notes[end+1].note.t) < 0.001 &&
          timeline.measureAt(notes[end].note.t) === timeline.measureAt(notes[end+1].note.t)) end++
        if (end === start) continue
        const first = notes[start], last = notes[end], direction = first.stemUp ? -1 : 1
        const slope = Math.max(-0.24, Math.min(0.24, (last.y-first.y)/(last.x-first.x)))
        let intercept = first.y + direction*30
        for (const p of notes.slice(start,end+1)) {
          const tip = p.y + direction*27 - slope*(p.x-first.x)
          intercept = direction < 0 ? Math.min(intercept,tip) : Math.max(intercept,tip)
        }
        for (let j = start; j <= end; j++) {
          notes[j].stemUp = first.stemUp
          notes[j].beamEnd = intercept+slope*(notes[j].x-first.x)
          if (j < end) notes[j].beamTo = notes[j+1]
        }
        start = end
      }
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
    if (p.note.marks?.length) {
      const margin=STAFF_SPACE*(2+p.note.marks.length*2)
      if (p.note.marks.some(m=>m.above)) min=Math.min(min,p.y-(p.stemUp ? 32 : 0)-margin)
      if (p.note.marks.some(m=>!m.above)) max=Math.max(max,p.y+(p.stemUp ? 0 : 32)+margin)
    }
    const extent = showFingers && p.note.circled ? 62 : showFingers && p.note.f ? 49 : 35
    if (showFingers && (p.note.f || p.note.circled)) { min=Math.min(min,p.y-25); max=Math.max(max,p.y+25) }
    if (p.beamEnd != null) { min = Math.min(min,p.beamEnd-26); max = Math.max(max,p.beamEnd+26) }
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
  system, index, width, labels, showFingers, signature, beat, hands = HANDS, editor, rests, keyFifths,
}: {
  system: System
  index: number
  width: number
  labels: LabelStyle
  showFingers: boolean
  signature: [number, number]
  beat: number | null
  hands?: readonly Hand[]
  keyFifths?: number
  rests?: readonly ScoreRest[]
  editor?: SheetEditor
}) {
  const showLabels = labels !== 'off'
  const treble = staffBounds(system.hands.R, 14, showLabels, showFingers)
  const bass = staffBounds(system.hands.L, hands.includes('R') ? treble.bottom + 6 : 14, showLabels, showFingers)
  const firstStaff = hands[0] === 'L' ? bass : treble
  const lastStaff = hands.includes('L') ? bass : treble
  const right = width - RIGHT_MARGIN
  const first = system.bars[0]
  const last = system.bars[system.bars.length - 1]
  const current = beat == null ? undefined : system.bars.find((bar) => beat >= bar.start - 1e-9 && beat < bar.end - 1e-9)
  const cursor = current && beat != null ? noteX(current, Math.max(beat, current.start)) : null

  return (
    <svg
      className="sheet-system"
      data-sys={index}
      viewBox={`0 0 ${width} ${lastStaff.bottom + 12}`}
      role="group"
      aria-label={first === last ? `Ô nhịp ${first.measure}` : `Ô nhịp ${first.measure} đến ${last.measure}`}
    >
      {current && (
        <rect className="sheet-current-bar" x={current.x + 1} y={13} width={current.width - 2} height={lastStaff.bottom - 11} rx="7" />
      )}

      {system.bars.map((bar) => (
        <text key={bar.measure} className="sheet-measure" x={bar.x + 7} y={firstStaff.top - 12}>{bar.measure}</text>
      ))}

      {hands.length === 2 && (
        <g aria-hidden="true" className="sheet-brace">
          {[STAFF_LEFT,...system.bars.slice(1).map(bar=>bar.x),right].map(x =>
            <line key={x} x1={x} x2={x} y1={treble.top+STAFF_HEIGHT} y2={bass.top} stroke="currentColor" strokeWidth="1"/>)}
          <path transform={`translate(${STAFF_LEFT-3} ${treble.top}) scale(1 ${(bass.top+STAFF_HEIGHT-treble.top)/100})`}
            d="M0 0C-15 14 2 39 -8 50C2 61 -15 86 0 100C-9 86 5 63 -5 50C5 37 -9 14 0 0Z" fill="currentColor"/>
        </g>
      )}
      {hands.map((hand) => {
        const { top, labelsTop } = hand === 'R' ? treble : bass
        const notes = system.hands[hand]
        return (
          <g key={hand} className={hand === 'R' ? 'sheet-right-hand' : 'sheet-left-hand'} role="group"
            aria-label={hand === 'R' ? 'Tay phải, khóa Sol' : 'Tay trái, khóa Fa'}>
            <g className="sheet-staff-lines" aria-hidden="true">
              {[0, 1, 2, 3, 4].map((line) => (
                <line key={line} x1={STAFF_LEFT} x2={right} y1={top + line * STAFF_SPACE} y2={top + line * STAFF_SPACE} />
              ))}
              {[STAFF_LEFT, ...system.bars.slice(1).map((bar) => bar.x), right].map((x) => (
                <line key={x} x1={x} x2={x} y1={top} y2={top + STAFF_HEIGHT} />
              ))}
            </g>
            <text className="music-glyph" aria-hidden="true" x={STAFF_LEFT + 4} y={top + STAFF_SPACE * (hand === 'R' ? 3 : 1)}>
              {hand === 'R' ? '\uE050' : '\uE062'}
            </text>
            {Array.from({length: Math.abs(keyFifths ?? 0)}, (_,i) => {
              const sharp = (keyFifths ?? 0)>0
              const position = (sharp ? [0,1.5,-.5,1,2.5,.5,2] : [2,.5,2.5,1,3,1.5,3.5])[i]
              return <text key={i} className="music-glyph" x={BAR_LEFT-24+i*10} y={top+(position+(hand==='L' ? 1 : 0))*STAFF_SPACE}
                textAnchor="middle">{sharp ? '\uE262' : '\uE260'}</text>
            })}
            {index === 0 && (
              <text className="sheet-meter" x={first.x - 15} textAnchor="middle" aria-label={`Nhịp ${signature[0]}/${signature[1]}`}>
                <tspan x={first.x - 15} y={top + STAFF_HEIGHT / 2 - 3}>{signature[0]}</tspan>
                <tspan x={first.x - 15} y={top + STAFF_HEIGHT - 3}>{signature[1]}</tspan>
              </text>
            )}

            {cursor != null && (
              <line className="sheet-cursor" aria-hidden="true" x1={cursor} x2={cursor} y1={top - 7} y2={top + STAFF_HEIGHT + 7} />
            )}

            {editor?.place && system.bars.map((bar) => (
              <rect key={bar.measure} className="sheet-place-area" role="button" tabIndex={0}
                aria-label={`Đặt nốt vào ô nhịp ${bar.measure}, tay ${hand === 'R' ? 'phải' : 'trái'}`}
                x={bar.x} y={top - 13} width={bar.width} height={STAFF_HEIGHT + 26}
                onClick={(event) => {
                  const svg = event.currentTarget.ownerSVGElement
                  const matrix = svg?.getScreenCTM()
                  if (!svg || !matrix) return
                  const point = svg.createSVGPoint()
                  point.x = event.clientX
                  point.y = event.clientY
                  const at = point.matrixTransform(matrix.inverse())
                  const relative = Math.min(1,Math.max(0,(at.x-bar.x-NOTE_INSET)/(bar.width-2*NOTE_INSET)))
                  const i = Math.max(1,bar.columns.findIndex(c=>c.position >= relative))
                  const a = bar.columns[i-1], b = bar.columns[i]
                  const atBeat = a.beat + (relative-a.position)/(b.position-a.position)*(b.beat-a.beat)
                  const steps = Math.ceil((bar.end - bar.start) * 4) - 1
                  const beat = Math.round((atBeat-bar.start)*4)
                  const step = BOTTOM[hand] + Math.round((top + STAFF_HEIGHT - at.y) * 2 / STAFF_SPACE)
                  const midi = (Math.floor(step / 7) + 1) * 12 + NATURAL[((step % 7) + 7) % 7]
                  editor.place?.({ t: bar.start + Math.max(0, Math.min(steps, beat)) / 4, m: Math.max(MIN_MIDI, Math.min(MAX_MIDI, midi)), h: hand })
                }}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return
                  event.preventDefault()
                  editor.place?.({ t: bar.start, m: hand === 'R' ? 60 : 48, h: hand })
                }}
              />
            ))}

            {rests?.filter(r => r.h === hand && r.t >= first.start && r.t < last.end).map(r => {
              const bar = system.bars.find(b => r.t >= b.start && r.t < b.end)!
              const x = r.kind === 'measure' ? bar.x + bar.width/2 : noteX(bar,r.t)
              const glyph = r.kind==='measure' ? 'restWhole' : r.kind==='quarter' ? 'restQuarter' : r.kind
              return <text key={r.t} role="img" className="music-glyph" aria-label={r.kind==='measure' ? 'Lặng cả ô nhịp' : r.kind==='quarter' ? 'Lặng đen' : 'Dấu lặng'}
                x={x} y={top+(glyph==='restWhole' ? 1 : 2)*STAFF_SPACE} textAnchor="middle">{String.fromCodePoint(shapes[glyph].code)}</text>
            })}
            {notes.map((p, i) => {
              const y = top + p.y
              const active = beat != null && beat >= p.note.t - 1e-9 && beat < p.note.t + p.note.d - 1e-9
              const label = labels === 'letters' ? noteName(p.note.m) : fullVietnameseName(p.note.m)
              const labelY = labelsTop + p.labelRow * LABEL_ROW
              const written = p.note.writtenDuration ?? p.note.d
              const dotted = DOTTED.get(written)
              const duration = dotted ?? written
              const hollow = duration >= 2
              const stemX = p.x + (p.stemUp ? STEM_OFFSET : -STEM_OFFSET)
              const direction = p.stemUp ? -1 : 1
              const stemEnd = p.beamEnd == null ? y + direction * 32 : top + p.beamEnd
              const flags = flagCount(duration)
              const curve = p.note.curve
              const endNote = curve && notes.find(n => Math.abs(n.note.t-p.note.t-curve.beats)<.001 && n.note.m===p.note.m+curve.interval)
              const id = p.note.id
              const select = editor && id != null && !editor.place ? () => editor.select(id) : undefined
              const selected = editor != null && id === editor.selectedId
              const bar = system.bars.find((b) => p.note.t >= b.start && p.note.t < b.end)
              return (
                <g key={id ?? i} className={`sheet-note${active ? ' is-active' : ''}${selected ? ' is-selected' : ''}${select ? ' is-editable' : ''}`}
                  role={select ? 'button' : undefined} tabIndex={select ? 0 : undefined}
                  aria-label={select ? `Sửa ${label}, tay ${hand === 'R' ? 'phải' : 'trái'}, ô nhịp ${bar?.measure}` : undefined}
                  aria-pressed={select ? selected : undefined} onClick={select} onKeyDown={select ? (event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return
                    event.preventDefault()
                    select()
                  } : undefined}>
                  <g aria-hidden="true">
                    {select && <ellipse className="sheet-note-hit" cx={p.x} cy={y} rx="9" ry="7.5" />}
                    {selected && <ellipse className="sheet-selection" cx={p.x} cy={y} rx="12" ry="9" />}
                    {p.ledger.map((line) => (
                      <line key={line} className="sheet-ledger" x1={p.x - 11} x2={p.x + 11} y1={top + line} y2={top + line} />
                    ))}
                    {p.accidental && (
                      <text className={p.note.accidental ? "music-glyph" : "sheet-accidental"} x={p.x - 12} y={p.note.accidental ? y : y + 5} textAnchor="end">{p.accidental}</text>
                    )}
                    {duration < 4 && <line className="sheet-stem" x1={stemX} x2={stemX} y1={y} y2={stemEnd} />}
                    {flags > 0 && p.beamEnd == null && <text className="music-glyph" x={stemX} y={stemEnd}
                      >{String.fromCodePoint(0xe240+(flags-1)*2+(p.stemUp ? 0 : 1))}</text>}
                    {Array.from({length:p.beamEnd == null ? 0 : flags}, (_,level) => {
                      const next = p.beamTo, prev = notes[i-1]
                      const joinsNext = next && flagCount(next.note.writtenDuration ?? next.note.d)>level
                      const joinsPrev = prev?.beamTo===p && flagCount(prev.note.writtenDuration ?? prev.note.d)>level
                      if (!joinsNext && joinsPrev) return null
                      const neighbor = joinsNext ? next : next ?? prev
                      if (!neighbor || neighbor.beamEnd == null || p.beamEnd == null) return null
                      const fraction = joinsNext ? 1 : Math.min(0.4,STAFF_SPACE/Math.abs(neighbor.x-p.x))
                      const tip = stemEnd-direction*level*0.75*STAFF_SPACE
                      return <line key={level} className="sheet-beam" x1={stemX} y1={tip}
                        x2={stemX+(neighbor.x-p.x)*fraction} y2={tip+(neighbor.beamEnd-p.beamEnd)*fraction}/>
                    })}
                    {dotted && <circle className="sheet-dot" cx={p.x + 12} cy={y - (p.y % STAFF_SPACE === 0 ? 4 : 0)} r="1.8" />}
                    <text className="music-glyph sheet-head" x={p.x} y={y} textAnchor="middle"
                      >{duration>=4 ? '\uE0A2' : hollow ? '\uE0A3' : '\uE0A4'}</text>
                    {curve && endNote && <path className="sheet-curve" d={(() => {
                      const dy=curve.above ? -7 : 7, x1=p.x+3, x2=endNote.x-3
                      if (curve.kind==='crescendo' || curve.kind==='diminuendo') {
                        const mid=curve.above ? top-14 : top+STAFF_HEIGHT+14
                        const tip=curve.kind==='crescendo' ? x1 : x2, open=tip===x1 ? x2 : x1
                        return `M ${open} ${mid-4} L ${tip} ${mid} L ${open} ${mid+4}`
                      }
                      const y1=y+dy, y2=top+endNote.y+dy
                      return `M ${x1} ${y1} Q ${(x1+x2)/2} ${(y1+y2)/2+dy*2.2} ${x2} ${y2}`
                    })()} fill="none" stroke="currentColor" strokeWidth={1.4}/>}
                    {p.note.tupletCount && <text className="sheet-tuplet" textAnchor="middle"
                      x={(p.x+(notes[i+p.note.tupletCount-1]?.x ?? p.x))/2}
                      y={p.stemUp ? Math.min(stemEnd,y)-7 : Math.max(stemEnd,y)+14}>{p.note.tupletCount}</text>}
                    {p.note.marks?.map(({glyph,above},j) => shapes[glyph] && <text key={j} className="music-glyph"
                      x={p.x} textAnchor="middle" y={above ? Math.min(y,stemEnd)-STAFF_SPACE*(1+j*2) : Math.max(y,stemEnd)+STAFF_SPACE*(2+j*2)}
                      >{String.fromCodePoint(shapes[glyph].code)}</text>)}
                    {showFingers && p.note.circled && <g className="sheet-circle-digit" transform={`translate(${p.x},${hand === 'R' ? Math.min(y,stemEnd)-14 : Math.max(y,stemEnd)+14})`}>
                      <circle r="9" fill="#fffef8" stroke="currentColor"/><text textAnchor="middle" y="4" fontSize="12">{p.note.circled}</text>
                    </g>}
                    {showFingers && p.note.f && (
                      <text className="sheet-finger" x={p.x} y={hand === 'R' ? Math.min(y,stemEnd)-8 : Math.max(y,stemEnd)+13} textAnchor="middle">{p.note.f}</text>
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
  return <ScoreSheet timeline={player.timeline} notes={player.song?.notes ?? []} signature={player.song?.timeSignature}
    keyFifths={player.song?.keyFifths} rests={player.song?.rests} labels={labels} showFingers={showFingers} posBeat={posBeat} />
}

export function PhotoScoreSheet({ timeline, notes, signature, hands, editor, rests, keyFifths, systemStarts }: {
  timeline: Timeline
  notes: readonly EditableScoreNote[]
  signature: [number, number]
  hands: readonly Hand[]
  systemStarts?: number[]
  keyFifths?: number
  rests?: readonly ScoreRest[]
  editor: SheetEditor
}) {
  return <ScoreSheet timeline={timeline} notes={notes} signature={signature}
    systemStarts={systemStarts} keyFifths={keyFifths} rests={rests} labels="off" showFingers={true} posBeat={null} hands={hands} editor={editor} />
}

function ScoreSheet({ timeline, notes, signature, labels, showFingers, posBeat, hands, editor, rests, keyFifths, systemStarts }: {
  timeline: Timeline | null
  notes: readonly NotationNote[]
  signature?: [number, number]
  labels: LabelStyle
  showFingers: boolean
  posBeat: number | null
  hands?: readonly Hand[]
  systemStarts?: number[]
  keyFifths?: number
  rests?: readonly ScoreRest[]
  editor?: SheetEditor
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  const pageRef = useRef<HTMLDivElement>(null)
  const [twoSystems,setTwoSystems] = useState(false)
  useEffect(() => {
    if (editor) return
    const query = window.matchMedia?.('(min-width: 600px) and (max-width: 1440px) and (any-pointer: coarse)')
    if (!query) return
    const update = () => setTwoSystems(query.matches)
    update()
    query.addEventListener('change',update)
    return () => query.removeEventListener('change',update)
  }, [Boolean(editor)])
  const [width, setWidth] = useState(DEFAULT_WIDTH)
  const layoutWidth = systemStarts?.length ? Math.max(1010,width) : width
  const layout = useMemo(() => buildLayout(timeline, notes, layoutWidth, keyFifths ?? 0, systemStarts), [timeline,notes,layoutWidth,keyFifths,systemStarts])
  const currentIndex = posBeat == null ? -1 : layout.findIndex((system) => posBeat < system.bars[system.bars.length - 1].end - 1e-9)
  const currentSystem = currentIndex < 0 ? layout.length - 1 : currentIndex
  const pageStart = twoSystems ? Math.floor(currentSystem/2)*2 : 0
  const playing = posBeat != null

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
    if (!playing || !box || !el) return
    const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop
    const focusHeight = Math.min(el.getBoundingClientRect().height, box.clientHeight - 20)
    if (top < box.scrollTop || top + focusHeight > box.scrollTop + box.clientHeight) {
      const behavior = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
      box.scrollTo?.({ top: Math.max(0, top - 8), behavior })
    }
  }, [currentSystem, playing, timeline, width])

  return (
    <div className={editor ? `sheet sheet-editor${editor.place ? ' is-placing' : ''}` : 'sheet'} ref={boxRef} role="region" aria-label={editor ? "Khuông nhạc nhận dạng" : "Bản nhạc"} tabIndex={0}>
      <div className="sheet-page" ref={pageRef}>
        {signature && layout.length > 0 ? layout.slice(pageStart,twoSystems ? pageStart+2 : undefined).map((system, offset) => {
          const i = pageStart+offset
          return (
          <SheetSystem
            key={i} system={system} index={i} width={layoutWidth} keyFifths={keyFifths} labels={labels}
            showFingers={showFingers} signature={signature} beat={i === currentSystem ? posBeat : null} hands={hands} editor={editor} rests={rests}
          />
        )}) : <div className="sheet-empty">Chưa có bản nhạc nào để hiện.</div>}
      </div>
    </div>
  )
}
