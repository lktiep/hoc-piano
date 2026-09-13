/**
 * Doc tep MuseScore goc: .mscz (goi zip) va .mscx (XML tran).
 *
 * Vi sao can: khi bam "Luu" trong MuseScore Studio thi duoc .mscz chu khong phai
 * MusicXML — phu huynh khong phai nho vao Tep > Xuat nua, ke thang vao la chay.
 *
 * Ho tro: nhieu khuong (tay trai / tay phai), nhieu be, hop am, dau cham doi,
 * chum ba (tuplet), dau noi (tie), so ngon tay, doi tempo, doi so chi nhip,
 * o nhip lay da, dau nhac lai + khung 1 / khung 2.
 * Bo qua: not luyen lay (grace), D.C. / D.S. / Coda.
 */

import type { Song } from '../types'
import { buildSongFromParts, slugify, type MusicXmlOptions, type ParseResult, type ParseWarning, type PMeasure, type RawNote } from './musicxml'
import { child, childNum, childText, children, elements, findFirst, text, type XEl } from './xmlutil'

/** durationType cua MuseScore -> so phach den. */
const DURATION_TYPE: Record<string, number> = {
  long: 16,
  breve: 8,
  whole: 4,
  half: 2,
  quarter: 1,
  eighth: 0.5,
  '16th': 0.25,
  '32nd': 0.125,
  '64th': 0.0625,
  '128th': 0.03125,
  '256th': 0.015625,
  '512th': 0.0078125,
  '1024th': 0.00390625,
  zero: 0,
}

/** "3/8" -> 1.5 phach den. */
function fractionToBeats(frac: string): number | undefined {
  const m = frac.match(/^\s*(\d+)\s*\/\s*(\d+)\s*$/)
  if (!m) return undefined
  const den = parseInt(m[2], 10)
  if (!den) return undefined
  return (parseInt(m[1], 10) * 4) / den
}

function dotFactor(dots: number): number {
  return 2 - Math.pow(0.5, dots)
}

/** Not luyen lay: MuseScore danh dau bang mot the rieng trong <Chord>. */
function isGrace(chord: XEl): boolean {
  for (const el of elements(chord)) {
    if (el.nodeName === 'acciaccatura' || el.nodeName === 'appoggiatura') return true
    if (/^grace\d/.test(el.nodeName)) return true
  }
  return false
}

/** Doc mot <Staff> (mot khuong nhac) thanh danh sach o nhip. */
function parseStaff(staff: XEl, staffNo: number, warnings: ParseWarning[]): PMeasure[] {
  const out: PMeasure[] = []
  let curTimeSig: [number, number] | undefined
  let measureIndex = 0

  for (const measure of children(staff, 'Measure')) {
    const pm: PMeasure = { lengthBeats: 0, notes: [], tempos: [] }
    let maxCursor = 0

    // O nhip lay da (hoac o nhip thieu phach) duoc ghi bang thuoc tinh len="3/8"
    const lenAttr = measure.getAttribute('len')
    const forcedLength = lenAttr ? fractionToBeats(lenAttr) : undefined

    // MuseScore 3 dat <startRepeat/> ngay duoi <Measure>, ban 4 co the long trong <voice> —
    // tim ca trong long cho chac.
    if (findFirst(measure, 'startRepeat')) pm.repeatStart = true
    const endRepeat = findFirst(measure, 'endRepeat')
    if (endRepeat) {
      pm.repeatEnd = true
      pm.repeatTimes = Math.max(2, parseInt(text(endRepeat), 10) || 2)
    }

    // Moi <voice> bat dau lai tu dau o nhip
    const voices = children(measure, 'voice')
    const voiceList = voices.length ? voices : [measure]

    for (let vi = 0; vi < voiceList.length; vi++) {
      const voiceEl = voiceList[vi]
      const voice = String(vi + 1)
      let cursor = 0
      /** ti le chum (vi du chum ba = 2/3) — MuseScore long <Tuplet> ... <endTuplet/> */
      const tupletStack: number[] = []

      for (const el of elements(voiceEl)) {
        switch (el.nodeName) {
          case 'TimeSig': {
            const n = childNum(el, 'sigN', 4)
            const d = childNum(el, 'sigD', 4)
            curTimeSig = [n, d]
            pm.timeSig = curTimeSig
            break
          }

          case 'Tempo': {
            // <tempo> cua MuseScore la so phach den moi GIAY
            const perSec = childNum(el, 'tempo', 0)
            if (perSec > 0) pm.tempos.push({ off: cursor, bpm: perSec * 60 })
            break
          }

          case 'Tuplet': {
            const normal = childNum(el, 'normalNotes', 0)
            const actual = childNum(el, 'actualNotes', 0)
            tupletStack.push(normal > 0 && actual > 0 ? normal / actual : 1)
            break
          }

          case 'endTuplet':
            tupletStack.pop()
            break

          case 'Rest': {
            const type = childText(el, 'durationType')
            let dur: number
            if (type === 'measure') {
              const frac = fractionToBeats(childText(el, 'duration'))
              dur = frac ?? forcedLength ?? (curTimeSig ? (curTimeSig[0] * 4) / curTimeSig[1] : 4)
            } else {
              dur = (DURATION_TYPE[type] ?? 1) * dotFactor(childNum(el, 'dots', 0))
              for (const r of tupletStack) dur *= r
            }
            cursor += dur
            maxCursor = Math.max(maxCursor, cursor)
            break
          }

          case 'Chord': {
            if (isGrace(el)) break
            const type = childText(el, 'durationType')
            let dur = (DURATION_TYPE[type] ?? 1) * dotFactor(childNum(el, 'dots', 0))
            for (const r of tupletStack) dur *= r
            const start = cursor

            for (const noteEl of children(el, 'Note')) {
              const midi = childNum(noteEl, 'pitch', NaN)
              if (!Number.isFinite(midi)) {
                warnings.push({ message: `O nhip ${measureIndex + 1}: co not khong ghi cao do, da bo qua.` })
                continue
              }

              const fingerText = text(findFirst(noteEl, 'Fingering') ? child(findFirst(noteEl, 'Fingering'), 'text') : null)
              const finger = /^[1-5]$/.test(fingerText) ? parseInt(fingerText, 10) : undefined

              // MuseScore ghi dau noi bang <Spanner type="Tie">: co <next> la dau noi,
              // co <prev> la duoi noi.
              let tieStart = false
              let tieStop = false
              for (const sp of children(noteEl, 'Spanner')) {
                if (sp.getAttribute('type') !== 'Tie') continue
                if (child(sp, 'next')) tieStart = true
                if (child(sp, 'prev')) tieStop = true
              }

              const rn: RawNote = {
                off: start,
                dur,
                midi: Math.round(midi),
                staff: staffNo,
                voice,
                finger,
                tieKey: `${voice}:${staffNo}:${Math.round(midi)}`,
                tieStart,
                tieStop,
              }
              pm.notes.push(rn)
            }

            cursor += dur
            maxCursor = Math.max(maxCursor, cursor)
            break
          }

          default:
            break
        }
      }
    }

    pm.lengthBeats = forcedLength ?? (maxCursor > 0 ? maxCursor : curTimeSig ? (curTimeSig[0] * 4) / curTimeSig[1] : 4)
    out.push(pm)
    measureIndex++
  }

  return out
}

/** Khung 1 / khung 2 duoc ghi bang <Spanner type="Volta"> nam trong o nhip. */
function applyVoltas(staffEl: XEl, measures: PMeasure[]) {
  const ms = children(staffEl, 'Measure')
  for (let i = 0; i < ms.length && i < measures.length; i++) {
    const spanners = ms[i].getElementsByTagName('Spanner')
    for (let k = 0; k < spanners.length; k++) {
      const sp = spanners[k]
      if (sp.getAttribute('type') !== 'Volta') continue
      const volta = child(sp, 'Volta')
      if (!volta) continue // <prev> — la duoi khung, se tu tinh theo do dai ben duoi
      const nums = childText(volta, 'endings')
        .split(/[,\s]+/)
        .map((s) => parseInt(s, 10))
        .filter((n) => Number.isFinite(n))
      measures[i].endingStart = nums.length ? nums : [1]

      // <next><location><measures>N</measures> = khung dai N o nhip
      const span = Math.max(1, Math.round(childNum(child(child(sp, 'next'), 'location'), 'measures', 1)))
      const stop = Math.min(measures.length - 1, i + span - 1)
      measures[stop].endingStop = true
    }
  }
}

function metaTag(score: XEl, name: string): string {
  for (const t of children(score, 'metaTag')) {
    if (t.getAttribute('name') === name) return text(t)
  }
  return ''
}

/** Chu trong khung tieu de (VBox) — dung khi tep khong co metaTag. */
function vboxText(staffEl: XEl, style: string): string {
  for (const vbox of children(staffEl, 'VBox')) {
    for (const t of children(vbox, 'Text')) {
      if (childText(t, 'style').toLowerCase() === style) return childText(t, 'text')
    }
  }
  return ''
}

/** Diem vao chinh: nhan Document cua tep .mscx da parse san. */
export function parseMscx(doc: XEl, opts: MusicXmlOptions = {}): ParseResult {
  const warnings: ParseWarning[] = []
  const root = findFirst(doc, 'museScore')
  if (!root) throw new Error('Khong phai tep MuseScore (.mscz / .mscx).')
  const score = findFirst(root, 'Score')
  if (!score) throw new Error('Tep MuseScore khong co phan <Score>.')

  // Khuong nao thuoc be nao: <Part> liet ke id cac <Staff> cua no
  const staffMeasures = new Map<string, { measures: PMeasure[]; el: XEl }>()
  for (const st of children(score, 'Staff')) {
    const id = st.getAttribute('id') ?? String(staffMeasures.size + 1)
    if (children(st, 'Measure').length === 0) continue
    staffMeasures.set(id, { measures: [], el: st })
  }

  const partGroups: string[][] = []
  for (const part of children(score, 'Part')) {
    const ids = children(part, 'Staff')
      .map((s) => s.getAttribute('id'))
      .filter((v): v is string => !!v && staffMeasures.has(v))
    if (ids.length) partGroups.push(ids)
  }
  // Tep khong khai bao <Part> ro rang: coi moi khuong la mot be
  if (partGroups.length === 0) for (const id of staffMeasures.keys()) partGroups.push([id])
  if (partGroups.length === 0) throw new Error('Tep MuseScore khong co khuong nhac nao.')

  const parts: { measures: PMeasure[]; staffCount: number }[] = []
  for (const ids of partGroups) {
    const merged: PMeasure[] = []
    for (let si = 0; si < ids.length; si++) {
      const entry = staffMeasures.get(ids[si])!
      const parsed = parseStaff(entry.el, si + 1, warnings)
      applyVoltas(entry.el, parsed)
      for (let mi = 0; mi < parsed.length; mi++) {
        const pm = parsed[mi]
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
    parts.push({ measures: merged, staffCount: ids.length })
  }

  const firstStaff = staffMeasures.values().next().value
  const title = opts.title || metaTag(score, 'workTitle') || (firstStaff ? vboxText(firstStaff.el, 'title') : '') || 'Bai khong ten'
  const artist = metaTag(score, 'composer') || (firstStaff ? vboxText(firstStaff.el, 'composer') : '') || undefined
  const id = opts.id || slugify(title)

  const song: Song = buildSongFromParts(parts, { id, title, artist, source: opts.source }, opts, warnings)
  return { song, warnings }
}
