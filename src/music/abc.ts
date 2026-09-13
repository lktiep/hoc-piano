/**
 * Doc ky phap ABC (.abc) — dinh dang chu thuan tuy, mot bai chi vai dong.
 *
 * Vi sao can: ca kho dan ca / dong dao mien phi tren mang (thesession.org,
 * abcnotation.com) deu la ABC, chep vao la co bai ngay, khong can tai tep.
 *
 * Ho tro: dau hoa theo giong (K:), dau hoa tam thoi trong o nhip, truong do
 * (`A2`, `A/2`, `A3/2`), nhip lech (`A>B`), chum ba `(3abc`, hop am `[CEG]`,
 * dau noi `-`, o nhip lay da, dau nhac lai `|:` `:|` va khung 1 / khung 2,
 * nhieu be `V:1` `V:2` (be 1 = tay phai, be 2 = tay trai).
 * Bo qua: loi bai hat (w:), dau luyen lay `{}`, dau luyen `()`, ky hieu hop am "...".
 */

import { buildSongFromParts, slugify, type MusicXmlOptions, type ParseResult, type ParseWarning, type PMeasure, type RawNote } from './musicxml'

const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const SHARP_ORDER = ['F', 'C', 'G', 'D', 'A', 'E', 'B']
const FLAT_ORDER = ['B', 'E', 'A', 'D', 'G', 'C', 'F']

/** So dau hoa (duong) / dau giang (am) cua cac giong truong. */
const MAJOR_FIFTHS: Record<string, number> = {
  C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, 'C#': 7,
  F: -1, BB: -2, EB: -3, AB: -4, DB: -5, GB: -6, CB: -7,
}

/** Dich cua tung dieu thuc so voi giong truong, tinh bang quang nam. */
const MODE_SHIFT: Record<string, number> = {
  maj: 0, ion: 0, dor: -2, phr: -4, lyd: 1, mix: -1, min: -3, m: -3, aeo: -3, loc: -5,
}

/** Chum mac dinh: (2 = 3 not vao cho 2, (3 = 3 vao 2, ... theo chuan ABC. */
const TUPLET_DEFAULT: Record<number, number> = { 2: 3, 3: 2, 4: 3, 5: 2, 6: 2, 7: 2, 8: 3, 9: 2 }

interface VoiceState {
  measures: PMeasure[]
  cur: PMeasure
  /** dau hoa tam thoi trong o nhip dang viet: "C4" -> +1 */
  accidentals: Map<string, number>
  cursor: number
  /** cac not dang cho noi tie, theo cao do */
  pendingTies: Set<number>
  /** chi so o nhip dang mo khung 1 / khung 2 */
  openEnding: number | null
  /** not vua viet, de xu ly nhip lech `>` va tie `-` */
  lastNotes: RawNote[]
  lastDur: number
  tupletLeft: number
  tupletRatio: number
  sharps: number
  timeSig: [number, number]
}

function keyToSharps(spec: string): number {
  const s = spec.trim()
  if (!s || /^none$/i.test(s)) return 0
  const m = s.match(/^([A-Ga-g])\s*([#b]?)\s*([A-Za-z]*)/)
  if (!m) return 0
  const tonic = (m[1].toUpperCase() + m[2].toUpperCase()) as keyof typeof MAJOR_FIFTHS
  const base = MAJOR_FIFTHS[tonic] ?? MAJOR_FIFTHS[m[1].toUpperCase() as keyof typeof MAJOR_FIFTHS] ?? 0
  const modeKey = m[3].slice(0, 3).toLowerCase()
  const shift = modeKey ? (MODE_SHIFT[modeKey] ?? MODE_SHIFT[modeKey.slice(0, 1)] ?? 0) : 0
  return Math.max(-7, Math.min(7, base + shift))
}

/** Dau hoa cua giong: tra ve +1 / -1 cho tung ten not. Nho lai vi moi not deu tra cuu. */
const KEY_CACHE = new Map<number, Map<string, number>>()
function keyAccidentals(sharps: number): Map<string, number> {
  const hit = KEY_CACHE.get(sharps)
  if (hit) return hit
  const map = new Map<string, number>()
  if (sharps > 0) for (let i = 0; i < sharps; i++) map.set(SHARP_ORDER[i], 1)
  else for (let i = 0; i < -sharps; i++) map.set(FLAT_ORDER[i], -1)
  KEY_CACHE.set(sharps, map)
  return map
}

function parseMeter(v: string): [number, number] {
  const t = v.trim()
  if (/^C\|$/i.test(t)) return [2, 2]
  if (/^C$/i.test(t)) return [4, 4]
  const m = t.match(/(\d+)\s*\/\s*(\d+)/)
  if (!m) return [4, 4]
  return [parseInt(m[1], 10) || 4, parseInt(m[2], 10) || 4]
}

/** Q:1/4=120 · Q:120 · Q:"Allegro" 1/4=120 -> so phach den mot phut. */
function parseTempo(v: string): number | undefined {
  const t = v.replace(/"[^"]*"/g, ' ').trim()
  const withUnit = t.match(/(\d+)\s*\/\s*(\d+)\s*=\s*(\d+(?:\.\d+)?)/)
  if (withUnit) {
    const unitBeats = (parseInt(withUnit[1], 10) * 4) / (parseInt(withUnit[2], 10) || 4)
    const perMin = parseFloat(withUnit[3])
    return perMin > 0 ? perMin * unitBeats : undefined
  }
  const plain = t.match(/^(\d+(?:\.\d+)?)$/)
  if (plain) {
    const v2 = parseFloat(plain[1])
    return v2 > 0 ? v2 : undefined
  }
  return undefined
}

function newMeasure(): PMeasure {
  return { lengthBeats: 0, notes: [], tempos: [] }
}

function newVoice(sharps: number, timeSig: [number, number]): VoiceState {
  return {
    measures: [],
    cur: newMeasure(),
    accidentals: new Map(),
    cursor: 0,
    pendingTies: new Set(),
    openEnding: null,
    lastNotes: [],
    lastDur: 0,
    tupletLeft: 0,
    tupletRatio: 1,
    sharps,
    timeSig,
  }
}

export function parseAbc(src: string, opts: MusicXmlOptions = {}): ParseResult {
  const warnings: ParseWarning[] = []
  const lines = src.replace(/\r\n?/g, '\n').split('\n')

  let title = ''
  let artist = ''
  let meter: [number, number] = [4, 4]
  let unitLen: number | undefined
  let bpm: number | undefined
  let sharps = 0
  let inBody = false

  /** He so truong do cho not ngay sau dau `>` hoac `<` (nhip lech). */
  let brokenNext: number | null = null

  const voices = new Map<string, VoiceState>()
  const voiceOrder: string[] = []
  let curVoiceId = '1'

  const voice = (): VoiceState => {
    let v = voices.get(curVoiceId)
    if (!v) {
      v = newVoice(sharps, meter)
      voices.set(curVoiceId, v)
      voiceOrder.push(curVoiceId)
    }
    return v
  }

  /** Do dai mot don vi `L:` tinh bang phach den. Mac dinh suy tu so chi nhip. */
  const unit = (): number => {
    if (unitLen) return unitLen
    return meter[0] / meter[1] < 0.75 ? 0.25 : 0.5
  }

  // ------------------------------------------------------------ khep o nhip

  const closeMeasure = (v: VoiceState, opts2: { repeatEnd?: boolean; times?: number } = {}) => {
    if (v.cursor <= 0 && v.cur.notes.length === 0 && !opts2.repeatEnd) return
    v.cur.lengthBeats = v.cursor
    v.cur.timeSig = v.cur.timeSig ?? (v.measures.length === 0 ? v.timeSig : undefined)
    if (opts2.repeatEnd) {
      v.cur.repeatEnd = true
      v.cur.repeatTimes = opts2.times ?? 2
      if (v.openEnding !== null) {
        v.cur.endingStop = true
        v.openEnding = null
      }
    }
    v.measures.push(v.cur)
    v.cur = newMeasure()
    v.cursor = 0
    v.accidentals.clear()
    v.lastNotes = []
  }

  // ------------------------------------------------------------ doc mot dong nhac

  const parseBody = (line: string, v0: VoiceState) => {
    let v = v0
    let i = 0
    const n = line.length

    const emit = (pitches: number[], dur: number, tie: boolean) => {
      const notes: RawNote[] = []
      const staffNo = Math.max(1, voiceOrder.indexOf(curVoiceId) + 1)
      for (const midi of pitches) {
        const rn: RawNote = {
          off: v.cursor,
          dur,
          midi,
          staff: staffNo,
          voice: curVoiceId,
          tieKey: `${curVoiceId}:${staffNo}:${midi}`,
          tieStart: tie,
          tieStop: v.pendingTies.has(midi),
        }
        v.pendingTies.delete(midi)
        if (tie) v.pendingTies.add(midi)
        v.cur.notes.push(rn)
        notes.push(rn)
      }
      v.lastNotes = notes
      v.lastDur = dur
      v.cursor += dur
    }

    /** Doc phan truong do sau not: "", "2", "/2", "/", "3/2". */
    const readLength = (): number => {
      let num = ''
      while (i < n && /\d/.test(line[i])) num += line[i++]
      let den = ''
      let slashes = 0
      while (i < n && line[i] === '/') {
        slashes++
        i++
      }
      if (slashes > 0) {
        while (i < n && /\d/.test(line[i])) den += line[i++]
      }
      let mult = num ? parseInt(num, 10) : 1
      if (slashes > 0) mult /= den ? parseInt(den, 10) || 1 : Math.pow(2, slashes)
      return unit() * mult
    }

    const applyTuplet = (dur: number): number => {
      if (v.tupletLeft <= 0) return dur
      v.tupletLeft--
      return dur * v.tupletRatio
    }

    /** Doc mot not don: dau hoa + ten not + dau quang tam. */
    const readPitch = (): number | null => {
      let alter: number | null = null
      while (i < n && (line[i] === '^' || line[i] === '_' || line[i] === '=')) {
        if (line[i] === '^') alter = (alter ?? 0) + 1
        else if (line[i] === '_') alter = (alter ?? 0) - 1
        else alter = 0
        i++
      }
      const ch = line[i]
      if (!ch || !/[A-Ga-g]/.test(ch)) return null
      i++
      const letter = ch.toUpperCase()
      let octave = ch === ch.toLowerCase() ? 5 : 4
      while (i < n && (line[i] === ',' || line[i] === "'")) {
        octave += line[i] === "'" ? 1 : -1
        i++
      }
      const accKey = `${letter}${octave}`
      if (alter !== null) v.accidentals.set(accKey, alter)
      const acc = v.accidentals.has(accKey) ? v.accidentals.get(accKey)! : (keyAccidentals(v.sharps).get(letter) ?? 0)
      return (octave + 1) * 12 + STEP[letter] + acc
    }

    while (i < n) {
      const c = line[i]

      // ------------------------------------------------ bo qua
      if (c === '%') break
      if (c === ' ' || c === '\t' || c === '\\' || c === '$') {
        i++
        continue
      }
      if (c === '"') {
        i++
        while (i < n && line[i] !== '"') i++
        i++
        continue
      }
      if (c === '!' || c === '+') {
        const close = line.indexOf(c, i + 1)
        i = close === -1 ? i + 1 : close + 1
        continue
      }
      if (c === '{') {
        const close = line.indexOf('}', i)
        i = close === -1 ? n : close + 1
        continue
      }
      if (c === ')' || c === '.' || c === '~' || c === 'u' || c === 'v') {
        i++
        continue
      }

      // ------------------------------------------------ chum (3abc
      if (c === '(' && /\d/.test(line[i + 1] ?? '')) {
        i++
        let p = ''
        while (i < n && /\d/.test(line[i])) p += line[i++]
        const pn = parseInt(p, 10)
        let q = TUPLET_DEFAULT[pn] ?? 2
        let r = pn
        if (line[i] === ':') {
          i++
          let qs = ''
          while (i < n && /\d/.test(line[i])) qs += line[i++]
          if (qs) q = parseInt(qs, 10)
          if (line[i] === ':') {
            i++
            let rs = ''
            while (i < n && /\d/.test(line[i])) rs += line[i++]
            if (rs) r = parseInt(rs, 10)
          }
        }
        v.tupletRatio = pn > 0 ? q / pn : 1
        v.tupletLeft = r
        continue
      }
      if (c === '(') {
        i++
        continue
      }

      // ------------------------------------------------ truong ghi giua dong: [K:..] [M:..] [V:..]
      if (c === '[' && /^[A-Za-z]:/.test(line.slice(i + 1, i + 3))) {
        const close = line.indexOf(']', i)
        const field = line.slice(i + 1, close === -1 ? n : close)
        const tag = field[0].toUpperCase()
        const val = field.slice(2).trim()
        if (tag === 'K') v.sharps = keyToSharps(val)
        else if (tag === 'M') v.timeSig = parseMeter(val)
        else if (tag === 'V') {
          curVoiceId = val.split(/\s+/)[0] || '1'
          v = voice()
        }
        i = close === -1 ? n : close + 1
        continue
      }

      // ------------------------------------------------ vach nhip & nhac lai
      if (c === '|' || c === ':' || (c === '[' && /[|\d]/.test(line[i + 1] ?? ''))) {
        // Cac dang: |  ||  |]  [|  |:  :|  ::  :|:  |1  |2  [1  [2  :|2
        let repeatEndTimes = 0
        if (c === ':') {
          // `:|` = het doan nhac lai. `::` = vua het vua mo doan moi (= `:||:`)
          i++
          repeatEndTimes = 2
          if (line[i] === '|') i++
        } else {
          i++ // an dau '|' hoac '['
          if (line[i] === '|' || line[i] === ']') i++
        }

        let startRepeat = false
        if (line[i] === ':') {
          startRepeat = true
          while (i < n && line[i] === ':') i++
        }

        let endingNums: number[] | undefined
        if (/\d/.test(line[i] ?? '')) {
          const nums: number[] = []
          while (i < n && /[\d,]/.test(line[i])) {
            let d = ''
            while (i < n && /\d/.test(line[i])) d += line[i++]
            if (d) nums.push(parseInt(d, 10))
            if (line[i] === ',') i++
          }
          if (nums.length) endingNums = nums
        }

        closeMeasure(v, repeatEndTimes ? { repeatEnd: true, times: repeatEndTimes } : {})
        if (startRepeat) v.cur.repeatStart = true
        if (endingNums) {
          if (v.openEnding !== null && v.measures.length > 0) v.measures[v.measures.length - 1].endingStop = true
          v.cur.endingStart = endingNums
          v.openEnding = v.measures.length
        }
        continue
      }

      // ------------------------------------------------ nhip lech A>B
      if (c === '>' || c === '<') {
        // `a>b` = not truoc dai them mot nua, not sau ngan di mot nua (va nguoc lai voi `<`)
        let count = 0
        const dir = c
        while (i < n && line[i] === dir) {
          count++
          i++
        }
        const half = Math.pow(0.5, count)
        const firstFactor = dir === '>' ? 2 - half : half
        if (v.lastNotes.length) {
          const grown = v.lastDur * firstFactor
          for (const nt of v.lastNotes) nt.dur = grown
          v.cursor += grown - v.lastDur
          v.lastDur = grown
        }
        brokenNext = dir === '>' ? half : 2 - half
        continue
      }

      // ------------------------------------------------ lang
      if (c === 'z' || c === 'x' || c === 'Z') {
        i++
        let dur: number
        if (c === 'Z') {
          let cnt = ''
          while (i < n && /\d/.test(line[i])) cnt += line[i++]
          dur = ((v.timeSig[0] * 4) / v.timeSig[1]) * (cnt ? parseInt(cnt, 10) : 1)
        } else {
          dur = readLength()
        }
        dur = applyTuplet(dur)
        if (brokenNext !== null) {
          dur *= brokenNext
          brokenNext = null
        }
        v.cursor += dur
        v.lastNotes = []
        v.lastDur = dur
        continue
      }

      // ------------------------------------------------ hop am [CEG]
      if (c === '[') {
        i++
        const pitches: number[] = []
        while (i < n && line[i] !== ']') {
          const p = readPitch()
          if (p === null) {
            i++
            continue
          }
          readLength() // truong do rieng trong hop am: lay theo truong do chung
          pitches.push(p)
        }
        if (line[i] === ']') i++
        let dur = readLength()
        dur = applyTuplet(dur)
        if (brokenNext !== null) {
          dur *= brokenNext
          brokenNext = null
        }
        let tie = false
        if (line[i] === '-') {
          tie = true
          i++
        }
        if (pitches.length) emit(pitches, dur, tie)
        continue
      }

      // ------------------------------------------------ not don
      const before = i
      const pitch = readPitch()
      if (pitch === null) {
        if (i === before) i++
        continue
      }
      let dur = readLength()
      dur = applyTuplet(dur)
      if (brokenNext !== null) {
        dur *= brokenNext
        brokenNext = null
      }
      let tie = false
      if (line[i] === '-') {
        tie = true
        i++
      }
      emit([pitch], dur, tie)
    }
  }

  // ------------------------------------------------------------ doc tung dong

  for (const raw of lines) {
    const line = raw.trim()
    if (!line || line.startsWith('%')) continue

    const field = line.match(/^([A-Za-z]):\s*(.*)$/)
    if (field) {
      const tag = field[1].toUpperCase()
      const val = field[2].trim()
      switch (tag) {
        case 'X':
          if (inBody) {
            warnings.push({ message: 'Tep co nhieu bai, chi lay bai dau tien.' })
          }
          break
        case 'T':
          if (!title) title = val
          break
        case 'C':
          if (!artist) artist = val
          break
        case 'M':
          meter = parseMeter(val)
          for (const v of voices.values()) v.timeSig = meter
          break
        case 'L': {
          const m = val.match(/(\d+)\s*\/\s*(\d+)/)
          if (m) unitLen = (parseInt(m[1], 10) * 4) / (parseInt(m[2], 10) || 4)
          break
        }
        case 'Q': {
          const t = parseTempo(val)
          if (t) bpm = t
          break
        }
        case 'V': {
          curVoiceId = val.split(/\s+/)[0] || '1'
          voice()
          break
        }
        case 'K':
          sharps = keyToSharps(val)
          for (const v of voices.values()) v.sharps = sharps
          inBody = true
          break
        default:
          break // w:, N:, R:, Z:, ... khong dung toi
      }
      continue
    }

    if (!inBody) continue
    const v = voice()
    if (v.sharps === 0 && sharps !== 0) v.sharps = sharps
    parseBody(line, v)
  }

  // Khep not o nhip cuoi
  for (const v of voices.values()) {
    closeMeasure(v)
    if (v.openEnding !== null && v.measures.length) v.measures[v.measures.length - 1].endingStop = true
  }

  const used = voiceOrder.filter((id) => (voices.get(id)?.measures.length ?? 0) > 0)
  if (used.length === 0) throw new Error('Khong doc duoc not nao trong tep ABC.')

  // Gop cac be thanh MOT be nhieu khuong: be 1 = tay phai, be 2 = tay trai
  const merged: PMeasure[] = []
  for (const id of used) {
    const v = voices.get(id)!
    for (let mi = 0; mi < v.measures.length; mi++) {
      const pm = v.measures[mi]
      if (!merged[mi]) {
        merged[mi] = pm
        continue
      }
      const target = merged[mi]
      target.notes.push(...pm.notes)
      target.tempos.push(...pm.tempos)
      target.lengthBeats = Math.max(target.lengthBeats, pm.lengthBeats)
      target.timeSig = target.timeSig ?? pm.timeSig
      target.repeatStart = target.repeatStart || pm.repeatStart
      target.repeatEnd = target.repeatEnd || pm.repeatEnd
      target.repeatTimes = target.repeatTimes ?? pm.repeatTimes
      target.endingStart = target.endingStart ?? pm.endingStart
      target.endingStop = target.endingStop || pm.endingStop
    }
  }
  if (merged.length && bpm) merged[0].tempos.push({ off: 0, bpm })
  if (merged.length && !merged[0].timeSig) merged[0].timeSig = meter

  const songTitle = opts.title || title || 'Bai khong ten'
  const song = buildSongFromParts(
    [{ measures: merged, staffCount: used.length }],
    { id: opts.id || slugify(songTitle), title: songTitle, artist: artist || undefined, source: opts.source },
    opts,
    warnings,
  )
  if (!bpm) song.bpm = 100
  return { song, warnings }
}
