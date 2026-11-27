import { ALTERATIONS, isRest, shapes } from './notationSymbols'
/**
 * Nhan ban nhac nguoi dung dua vao (tep, link, hoac chu dan thang) -> tra ve Song.
 *
 * Ho tro: .musicxml .xml .mxl (MusicXML), .mscz .mscx (MuseScore goc),
 * .abc (ky phap ABC), .mid .midi, va .json cua chinh trang nay.
 * Khong ro duoi tep thi doan theo noi dung, nen dan chu vao o "Dan noi dung"
 * cung chay duoc.
 */

import { unzipSync, strFromU8 } from 'fflate'
import type { Song } from '../types'
import { parseMusicXml, slugify } from './musicxml'
import { parseMscx } from './mscz'
import { parseAbc } from './abc'
import { midiToSong, parseMidiFile } from './midiFile'
import type { XEl } from './xmlutil'

export interface ImportResult {
  song: Song
  warnings: { message: string }[]
}

export interface ImportOptions {
  id?: string
  title?: string
  source?: string
  expandRepeats?: boolean
}

function parseXmlString(xml: string): XEl {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  const err = doc.getElementsByTagName('parsererror')
  if (err.length > 0) throw new Error('Tep XML bi loi dinh dang, khong doc duoc.')
  return doc as unknown as XEl
}

/**
 * Rut phan XML ra khoi goi zip. Ca .mxl (MusicXML) lan .mscz (MuseScore) deu la
 * zip va deu co META-INF/container.xml, nen phai mo ra xem ben trong la gi.
 */
export function extractZipScore(data: Uint8Array): string {
  const files = unzipSync(data)
  const container = files['META-INF/container.xml']
  if (container) {
    const xml = strFromU8(container)
    const m = xml.match(/full-path\s*=\s*"([^"]+)"/)
    if (m && files[m[1]]) return strFromU8(files[m[1]])
  }
  const name = Object.keys(files).find((n) => !n.startsWith('META-INF/') && /\.(musicxml|xml|mscx)$/i.test(n))
  if (!name) throw new Error('Goi nen khong chua ban nhac nao (.musicxml hoac .mscx).')
  return strFromU8(files[name])
}

/** Ten cu, giu lai cho ma da dung o noi khac. */
export const extractMxl = extractZipScore

/** MuseScore hay MusicXML? Nhin the goc la biet. */
function parseScoreXml(xml: string, opts: ImportOptions, title: string): ImportResult {
  const doc = parseXmlString(xml)
  if (/<\s*museScore/i.test(xml.slice(0, 4000))) return parseMscx(doc, { ...opts, title })
  return parseMusicXml(doc, { ...opts, title })
}

/** Chu dan vao la ABC hay XML? */
export function looksLikeAbc(text: string): boolean {
  return /^[ \t]*X[ \t]*:/m.test(text) && /^[ \t]*K[ \t]*:/m.test(text)
}

export function validateSong(raw: unknown): Song {
  const s = raw as Partial<Song>
  if (!s || typeof s !== 'object') throw new Error('Tep JSON khong hop le.')
  if (!Array.isArray(s.notes) || s.notes.length === 0) throw new Error('Tep JSON khong co danh sach not (notes).')
  for (const n of s.notes) {
    if (typeof n.t !== 'number' || typeof n.d !== 'number' || typeof n.m !== 'number') {
      throw new Error('Co not sai dinh dang: can co t (phach), d (truong do), m (cao do MIDI).')
    }
    if (n.marks !== undefined) n.marks = Array.isArray(n.marks)
      ? n.marks.filter(mark=>mark && Object.hasOwn(shapes,mark.glyph) && typeof mark.above==='boolean') : undefined
    if (n.accidental && !Object.hasOwn(ALTERATIONS,n.accidental)) delete n.accidental
    if (!Number.isInteger(n.writtenPitch)) delete n.writtenPitch
    if (n.writtenDuration !== undefined && !(Number.isFinite(n.writtenDuration) && n.writtenDuration>0)) delete n.writtenDuration
    if (n.curve && (!['tie','slur','crescendo','diminuendo'].includes(n.curve.kind) ||
      !(Number.isFinite(n.curve.beats) && n.curve.beats>0) || !Number.isFinite(n.curve.interval))) delete n.curve
    if (n.h !== 'L' && n.h !== 'R') n.h = n.m >= 60 ? 'R' : 'L'
  }
  const title = typeof s.title === 'string' && s.title ? s.title : 'Bai khong ten'
  return {
    id: typeof s.id === 'string' && s.id ? s.id : slugify(title),
    title,
    artist: s.artist,
    source: s.source,
    bpm: typeof s.bpm === 'number' && s.bpm > 0 ? s.bpm : 100,
    timeSignature: Array.isArray(s.timeSignature) && s.timeSignature.length === 2 ? s.timeSignature : [4, 4],
    tempos: s.tempos,
    measures: s.measures,
    keyFifths: Number.isInteger(s.keyFifths) && Math.abs(s.keyFifths!) <= 7 ? s.keyFifths : undefined,
    rests: s.rests?.filter(r => r && Number.isFinite(r.t) && r.t >= 0 && r.d > 0 && (r.h === 'L' || r.h === 'R') && (r.kind === 'measure' || r.kind === 'quarter' || isRest(r.kind))),
    notes: s.notes,
    level: s.level,
    tags: s.tags,
    note: s.note,
  }
}

/** Danh sach duoi tep nhan duoc — dung chung cho o keo tha va cho thong bao loi. */
export const ACCEPTED_EXTENSIONS = '.mxl,.musicxml,.xml,.mscz,.mscx,.abc,.mid,.midi,.json'

/** Nhan mang byte tho (tu tep hoac tu link) -> Song. */
export function importSongBytes(bytes: Uint8Array, name: string, opts: ImportOptions = {}): ImportResult {
  const lower = name.toLowerCase()
  const baseTitle = opts.title || name.replace(/\.[^.]+$/, '') || 'Bai khong ten'
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b
  const isMidi = bytes[0] === 0x4d && bytes[1] === 0x54 && bytes[2] === 0x68 && bytes[3] === 0x64

  if (isZip) return parseScoreXml(extractZipScore(bytes), opts, baseTitle)

  if (isMidi || lower.endsWith('.mid') || lower.endsWith('.midi')) {
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
    return midiToSong(parseMidiFile(ab), { id: opts.id, title: baseTitle, source: opts.source })
  }

  const text = new TextDecoder().decode(bytes)
  return importSongText(text, { ...opts, title: baseTitle })
}

/** Nhan chu (dan thang vao o nhap, hoac noi dung mot tep chu) -> Song. */
export function importSongText(raw: string, opts: ImportOptions = {}): ImportResult {
  const text = raw.trim()
  if (!text) throw new Error('Chua co noi dung nao de doc.')
  const title = opts.title || 'Bai khong ten'

  if (text.startsWith('{') || text.startsWith('[')) {
    const song = validateSong(JSON.parse(text))
    if (opts.source) song.source = opts.source
    return { song, warnings: [] }
  }

  if (looksLikeAbc(text)) return parseAbc(text, opts)

  if (text.startsWith('<') || text.includes('<?xml')) return parseScoreXml(text, opts, title)

  throw new Error('Khong nhan ra dinh dang. Hay dan MusicXML, MuseScore (.mscx) hoac ky phap ABC.')
}

export async function importSongFile(file: File, opts: ImportOptions = {}): Promise<ImportResult> {
  const name = file.name
  const lower = name.toLowerCase()
  const baseTitle = opts.title || name.replace(/\.[^.]+$/, '')

  if (lower.endsWith('.json')) {
    const song = validateSong(JSON.parse(await file.text()))
    if (opts.source) song.source = opts.source
    return { song, warnings: [] }
  }

  if (lower.endsWith('.abc')) {
    return parseAbc(await file.text(), { ...opts, title: opts.title })
  }

  if (lower.endsWith('.musicxml') || lower.endsWith('.xml') || lower.endsWith('.mscx')) {
    return parseScoreXml(await file.text(), opts, baseTitle)
  }

  const bytes = new Uint8Array(await file.arrayBuffer())
  try {
    return importSongBytes(bytes, name, opts)
  } catch (e) {
    const msg = (e as Error).message
    if (/Khong nhan ra dinh dang/.test(msg)) {
      throw new Error(`Chua doc duoc tep "${name}". Hay dung ${ACCEPTED_EXTENSIONS.replace(/,/g, ' ')}`)
    }
    throw e
  }
}
