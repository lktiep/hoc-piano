#!/usr/bin/env tsx
/**
 * Tu kiem tra toan bo phan "loi" cua app ma khong can trinh duyet:
 * ban phim, dong ho nhip, bo choi (3 che do), doc MusicXML, doc MIDI, kho bai.
 *
 *   npm test
 */

import { gunzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DOMParser } from '@xmldom/xmldom'

import { buildLayout, keyAt } from '../src/music/layout'
import { countWhiteKeys, isBlackKey, keyLabel, padToOctaves } from '../src/music/notes'
import { Timeline } from '../src/engine/timeline'
import { Player } from '../src/engine/player'
import { parseMusicXml, slugify } from '../src/music/musicxml'
import { midiToSong, parseMidiFile } from '../src/music/midiFile'
import { parseAbc } from '../src/music/abc'
import { recognizePhotoScore, readPhotoNotation } from '../src/music/photoScore'
import { parseMscx } from '../src/music/mscz'
import { extractZipScore, looksLikeAbc, validateSong } from '../src/music/importSong'
import { nameFromUrl, normalizeScoreUrl } from '../src/music/fetchScore'
import { strToU8, zipSync } from 'fflate'
import type { PianoSynth } from '../src/audio/piano'
import type { Metronome } from '../src/audio/metronome'
import type { Settings, Song, SongIndexEntry } from '../src/types'
import type { XEl } from '../src/music/xmlutil'

// ------------------------------------------------------------------ khung test

let passed = 0
const failures: string[] = []
let group = ''

function suite(name: string) {
  group = name
  console.log(`\n${name}`)
}
function ok(cond: boolean, what: string, detail = '') {
  if (cond) {
    passed++
    console.log(`  ✓ ${what}`)
  } else {
    failures.push(`[${group}] ${what}${detail ? ` — ${detail}` : ''}`)
    console.log(`  ✗ ${what}${detail ? ` — ${detail}` : ''}`)
  }
}
function eq(actual: unknown, expected: unknown, what: string) {
  const a = JSON.stringify(actual)
  const b = JSON.stringify(expected)
  ok(a === b, what, a === b ? '' : `nhan ${a}, mong doi ${b}`)
}
function near(actual: number, expected: number, what: string, tol = 1e-6) {
  ok(Math.abs(actual - expected) <= tol, what, `nhan ${actual}, mong doi ${expected}`)
}

// ------------------------------------------------------- gia lap am thanh

class FakeSynth {
  ons: number[] = []
  offs: number[] = []
  active = new Set<number>()
  ensure() {
    return null
  }
  get currentTime() {
    return 0
  }
  setVolume() {}
  noteOn(midi: number) {
    this.ons.push(midi)
    this.active.add(midi)
  }
  noteOff(midi: number) {
    this.offs.push(midi)
    this.active.delete(midi)
  }
  allNotesOff() {
    this.active.clear()
  }
}
class FakeMetro {
  clicks: boolean[] = []
  click(accent: boolean) {
    this.clicks.push(accent)
  }
}

function makePlayer(song: Song, patch: Partial<Settings> = {}) {
  const synth = new FakeSynth()
  const metro = new FakeMetro()
  const settings: Settings = {
    mode: 'listen',
    rate: 1,
    hands: 'both',
    guideSound: true,
    metronome: false,
    countIn: false,
    labels: 'solfege',
    showFingers: true,
    lookaheadBeats: 8,
    loop: null,
    transpose: 0,
    view: 'fall',
    ...patch,
  }
  const p = new Player(synth as unknown as PianoSynth, metro as unknown as Metronome, settings)
  p.load(song)
  return { p, synth, metro, settings }
}

/** Chay bo choi bang dong ho gia; `onTick` mo phong be bam phim. */
function run(p: Player, onTick?: (p: Player) => void, maxFrames = 200000) {
  let t = 0
  p.play()
  p.tick(t)
  for (let i = 0; i < maxFrames && !p.finished; i++) {
    t += 16
    p.tick(t)
    onTick?.(p)
    if (!p.playing && !p.finished) break
  }
  return t
}

// ---------------------------------------------------------------- ban phim

suite('Ban phim (hinh hoc phim dan)')
{
  const layout = buildLayout(21, 108, 1200)
  eq(layout.keys.length, 88, '88 phim tu La0 den Do8')
  eq(countWhiteKeys(21, 108), 52, '52 phim trang')
  eq(layout.keys.filter((k) => !k.black).length, 52, 'layout dung so phim trang')

  const whites = layout.keys.filter((k) => !k.black)
  let monotone = true
  for (let i = 1; i < whites.length; i++) if (whites[i].x <= whites[i - 1].x) monotone = false
  ok(monotone, 'phim trang xep tang dan theo truc x')
  near(whites[0].x, 0, 'phim trang dau tien sat le trai')
  near(whites[whites.length - 1].x + whites[0].w, 1200, 'phim trang cuoi sat le phai', 1e-6)

  // Bam vao giua tung phim phai ra dung phim do
  const H = 200
  let hitAll = true
  const missed: number[] = []
  for (const k of layout.keys) {
    const y = k.black ? H * 0.3 : H * 0.85
    const got = keyAt(layout, k.x + k.w / 2, y, H)
    if (got !== k.midi) {
      hitAll = false
      missed.push(k.midi)
    }
  }
  ok(hitAll, 'bam giua moi phim tra ve dung not', missed.slice(0, 5).join(','))

  ok(keyAt(layout, -5, 100, H) === null, 'bam ngoai ban phim tra ve null')
  eq(isBlackKey(61), true, 'Do# la phim den')
  eq(isBlackKey(60), false, 'Do la phim trang')
  eq(keyLabel(60, 'solfege'), 'Đô', 'nhan phim solfege')
  eq(keyLabel(60, 'letters'), 'C', 'nhan phim chu cai')
  eq(padToOctaves(62, 71), [60, 71], 'mo rong pham vi ra tron quang tam (Do -> Si)')
}

// ----------------------------------------------------------------- kho bai

suite('Kho bai co san (public/songs)')
const songsDir = join(process.cwd(), 'public', 'songs')
const index: SongIndexEntry[] = JSON.parse(readFileSync(join(songsDir, 'index.json'), 'utf8'))
ok(index.length >= 8, `index.json co ${index.length} bai`)
const library: Song[] = []
for (const entry of index) {
  const raw = JSON.parse(readFileSync(join(songsDir, entry.file), 'utf8'))
  let song: Song | null = null
  try {
    song = validateSong(raw)
  } catch (e) {
    ok(false, `${entry.file} hop le`, (e as Error).message)
  }
  if (!song) continue
  library.push(song)
  const bad = song.notes.filter((n) => n.m < 21 || n.m > 108 || n.d <= 0 || n.t < 0)
  const sorted = song.notes.every((n, i) => i === 0 || n.t >= song!.notes[i - 1].t)
  const last = song.notes.reduce((mx, n) => Math.max(mx, n.t + n.d), 0)
  const end = song.measures ? song.measures[song.measures.length - 1] : last
  ok(bad.length === 0 && sorted && last <= end + 1e-6, `${entry.file} (${song.notes.length} not) hop le`, bad.length ? `${bad.length} not sai` : !sorted ? 'not chua sap xep' : `not vuot vach nhip cuoi (${last} > ${end})`)
}

// -------------------------------------------------------------- dong ho nhip

suite('Dong ho nhip (Timeline)')
{
  const song = library.find((s) => s.id === 'ngoi-sao-lap-lanh')!
  const tl = new Timeline(song)
  eq(tl.measureCount, 12, 'Ngoi sao lap lanh co 12 o nhip')
  near(tl.beatsPerMeasure, 4, 'nhip 4/4 = 4 phach')
  near(tl.totalBeats, 48, 'tong 48 phach')
  eq(tl.measureAt(0), 1, 'phach 0 thuoc o nhip 1')
  eq(tl.measureAt(3.99), 1, 'phach 3.99 van o nhip 1')
  eq(tl.measureAt(4), 2, 'phach 4 sang o nhip 2')
  eq(tl.measureAt(48), 12, 'phach cuoi khong vuot qua o nhip cuoi')
  near(tl.measureStart(1), 0, 'o nhip 1 bat dau tu 0')
  near(tl.measureStart(12), 44, 'o nhip 12 bat dau tu 44')
  near(tl.measureEnd(12), 48, 'o nhip 12 ket thuc o 48')
  // 96 bpm -> 1 phach = 0.625 s
  near(tl.beatToSec(4), (4 * 60) / 96, 'doi phach sang giay')
  near(tl.secToBeat(tl.beatToSec(17.3)), 17.3, 'doi giay ve phach khop nguoc lai', 1e-9)
  eq(tl.beatGrid(0, 48).length, 48, 'luoi co du 48 phach')
  eq(tl.beatGrid(0, 48).filter((g) => g.strong).length, 12, 'co 12 phach manh = 12 vach nhip')

  // Bai co ban do tempo
  const two: Song = {
    id: 't',
    title: 't',
    bpm: 60,
    timeSignature: [4, 4],
    tempos: [
      { t: 0, bpm: 60 },
      { t: 4, bpm: 120 },
    ],
    measures: [0, 4, 8],
    notes: [{ t: 0, d: 1, m: 60, h: 'R' }],
  }
  const tl2 = new Timeline(two)
  near(tl2.beatToSec(4), 4, '4 phach dau o 60bpm = 4s')
  near(tl2.beatToSec(8), 6, '4 phach sau o 120bpm = them 2s')
  near(tl2.secToBeat(6), 8, 'doi nguoc qua diem doi tempo')
  eq(tl2.bpmAt(5), 120, 'bpmAt sau diem doi')
}

// ------------------------------------------------------------- che do nghe

suite('Bo choi — che do "Nghe mau"')
{
  const song = library.find((s) => s.id === 'mary-co-con-cuu-nho')!
  const { p, synth } = makePlayer(song, { mode: 'listen' })
  eq(p.gates.length, 0, 'che do nghe khong co cong nao')
  eq(p.hintMidis(), [], 'khong to sang phim nao')
  run(p)
  ok(p.finished, 'chay het bai')
  near(p.posBeat, 32, 'dung dung o cuoi bai')
  eq(synth.ons.length, song.notes.length, `phat du ${song.notes.length} not`)
  ok(synth.active.size === 0, 'tat het tieng khi ket thuc')
  eq(p.currentMeasure(), 8, 'o nhip cuoi la 8')
  near(p.progress(), 1, 'tien do = 100%')
}

// -------------------------------------------------------------- che do cho

suite('Bo choi — che do "Cho be bam" (tay phai)')
{
  const song = library.find((s) => s.id === 'mary-co-con-cuu-nho')!
  const { p, synth } = makePlayer(song, { mode: 'wait', hands: 'right' })
  const rightNotes = song.notes.filter((n) => n.h === 'R')
  ok(p.gates.length > 0, `tao duoc ${p.gates.length} cong`)
  eq(
    p.gates.length,
    new Set(rightNotes.map((n) => Math.round(n.t * 48))).size,
    'so cong = so thoi diem tay phai phai bam',
  )
  eq(p.notes.filter((n) => n.required).length, rightNotes.length, 'chi tay phai la bat buoc')
  eq(p.hintMidis(), [song.notes.find((n) => n.h === 'R')!.m], 'to sang not dau tien')

  // Khong bam gi -> phai dung lai o cong dau
  let t = 0
  p.play()
  for (let i = 0; i < 400; i++) {
    p.tick(t)
    t += 16
  }
  ok(p.waiting, 'khong bam thi dung cho (waiting)')
  near(p.posBeat, p.gates[0].t, 'dung dung tai cong dau tien')
  ok(!p.finished, 'chua ket thuc bai')

  // Bam sai -> dem loi, khong di tiep
  const wrongKey = p.gates[0].midis[0] + 1
  p.pressKey(wrongKey)
  p.releaseKey(wrongKey)
  eq(p.stats.wrong, 1, 'bam sai bi dem la sai')
  ok(p.waiting, 'bam sai van phai cho')

  // Bam dung -> chay tiep den het bai
  p.pause()
  p.reset()
  run(p, (pl) => {
    if (pl.waiting) {
      for (const m of pl.gates[pl.gateIdx].midis) {
        pl.pressKey(m)
        pl.releaseKey(m)
      }
    }
  })
  ok(p.finished, 'bam dung het thi chay het bai')
  eq(p.stats.hit, p.gates.length, `an dung ca ${p.gates.length} cong`)
  eq(p.stats.wrong, 0, 'khong co not sai')
  eq(p.accuracy(), 1, 'do chinh xac 100%')
  const leftCount = song.notes.filter((n) => n.h === 'L').length
  eq(synth.ons.filter((_, i) => i >= 0).length >= leftCount, true, 'app tu danh tay trai')
}

suite('Bo choi — bam som truoc cong')
{
  const song = library.find((s) => s.id === 'thang-am-do-truong')!
  const { p } = makePlayer(song, { mode: 'wait', hands: 'right' })
  p.play()
  p.tick(0)
  // Bam ngay not dau tien khi con chua toi cong -> van duoc tinh
  const first = p.gates[0].midis[0]
  p.pressKey(first)
  eq(p.stats.hit, 1, 'bam som trong 1 phach van duoc tinh')
  eq(p.gateIdx, 1, 'cong dau da qua')
  p.releaseKey(first)
}

suite('Bo choi — che do "Theo nhip"')
{
  const song = library.find((s) => s.id === 'thang-am-do-truong')!
  const { p } = makePlayer(song, { mode: 'follow', hands: 'right' })
  const gates = p.gates.length
  run(p) // khong bam gi ca
  ok(p.finished, 'che do theo nhip khong dung cho')
  eq(p.stats.miss, gates, `bo lo ca ${gates} cong khi khong bam`)
  eq(p.accuracy(), 0, 'do chinh xac 0%')
}

suite('Bo choi — lap doan & tua')
{
  const song = library.find((s) => s.id === 'ngoi-sao-lap-lanh')!
  const { p } = makePlayer(song, { mode: 'listen', loop: [3, 4] })
  const tl = new Timeline(song)
  p.reset()
  near(p.posBeat, tl.measureStart(3), 'reset ve dau doan lap')
  let t = 0
  p.play()
  for (let i = 0; i < 2000; i++) {
    p.tick(t)
    t += 16
    if (p.posBeat > tl.measureEnd(4) + 1e-6) break
  }
  ok(!p.finished, 'lap doan thi khong bao ket thuc')
  ok(p.posBeat >= tl.measureStart(3) - 1e-6 && p.posBeat <= tl.measureEnd(4) + 1e-6, 'luon nam trong doan lap')

  const { p: p2 } = makePlayer(song, { mode: 'wait', hands: 'right' })
  p2.seekMeasure(5)
  near(p2.posBeat, 16, 'tua den o nhip 5 = phach 16')
  eq(p2.currentMeasure(), 5, 'dang o o nhip 5')
  ok(p2.gates[p2.gateIdx].t >= 16 - 1e-6, 'cong ke tiep nam sau vi tri tua')
  p2.seekBeat(0)
  eq(p2.gateIdx, 0, 'tua ve dau thi cong ve 0')
}

suite('Bo choi — go nhip & dem vao')
{
  const song = library.find((s) => s.id === 'mary-co-con-cuu-nho')!
  const { p, metro } = makePlayer(song, { mode: 'listen', metronome: true, countIn: true })
  run(p)
  const total = metro.clicks.length
  ok(total >= 4 + 32, `go nhip du (${total} tieng, gom 4 tieng dem vao)`)
  eq(metro.clicks[0], true, 'tieng dem vao dau tien la nhan')
  eq(metro.clicks.filter((a) => a).length, 8 + 1, 'moi o nhip co 1 tieng nhan')
}

suite('Bo choi — doi toc do')
{
  const song = library.find((s) => s.id === 'mary-co-con-cuu-nho')!
  const fast = makePlayer(song, { mode: 'listen', rate: 1 })
  const slow = makePlayer(song, { mode: 'listen', rate: 0.5 })
  const tFast = run(fast.p)
  const tSlow = run(slow.p)
  ok(tSlow > tFast * 1.8, `rate 0.5 cham gap doi (${tFast}ms -> ${tSlow}ms)`)
  eq(fast.synth.ons.length, slow.synth.ons.length, 'so not phat ra khong doi')
}

// --------------------------------------------------------------- MusicXML

suite('Doc MusicXML')
{
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <work><work-title>Bài thử nghiệm</work-title></work>
  <identification><creator type="composer">Người soạn</creator></identification>
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>2</divisions><key><fifths>0</fifths></key>
        <time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves>
      </attributes>
      <direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>90</per-minute></metronome></direction-type><sound tempo="90"/></direction>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice><type>quarter</type><staff>1</staff>
        <notations><technical><fingering>1</fingering></technical></notations></note>
      <note><pitch><step>E</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice><type>quarter</type><staff>1</staff></note>
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>half</type><staff>1</staff></note>
      <backup><duration>8</duration></backup>
      <note><pitch><step>C</step><octave>3</octave></pitch><duration>8</duration><voice>5</voice><type>whole</type><staff>2</staff></note>
    </measure>
    <measure number="2">
      <barline location="left"><bar-style>heavy-light</bar-style><repeat direction="forward"/></barline>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>half</type><staff>1</staff></note>
      <note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>half</type><staff>1</staff></note>
      <note><chord/><pitch><step>G</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>half</type><staff>1</staff></note>
      <note><pitch><step>D</step><octave>4</octave></pitch><duration>2</duration><tie type="start"/><voice>1</voice><type>quarter</type><staff>1</staff>
        <notations><tied type="start"/></notations></note>
      <note><pitch><step>D</step><octave>4</octave></pitch><duration>2</duration><tie type="stop"/><voice>1</voice><type>quarter</type><staff>1</staff>
        <notations><tied type="stop"/></notations></note>
      <backup><duration>8</duration></backup>
      <note><pitch><step>G</step><octave>2</octave></pitch><duration>8</duration><voice>5</voice><type>whole</type><staff>2</staff></note>
    </measure>
    <measure number="3">
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>8</duration><voice>1</voice><type>whole</type><staff>1</staff></note>
      <backup><duration>8</duration></backup>
      <note><rest/><duration>4</duration><voice>5</voice><type>half</type><staff>2</staff></note>
      <note><pitch><step>C</step><octave>3</octave></pitch><duration>4</duration><voice>5</voice><type>half</type><staff>2</staff></note>
      <barline location="right"><bar-style>light-heavy</bar-style><repeat direction="backward"/></barline>
    </measure>
  </part>
</score-partwise>`

  const doc = new DOMParser().parseFromString(xml, 'text/xml') as unknown as XEl
  const { song, warnings } = parseMusicXml(doc, { source: 'https://vi.du/ban-nhac' })
  eq(song.title, 'Bài thử nghiệm', 'lay dung ten bai')
  eq(song.artist, 'Người soạn', 'lay dung tac gia')
  eq(song.id, 'bai-thu-nghiem', 'sinh ma bai bo dau tieng Viet')
  eq(song.bpm, 90, 'lay dung tempo')
  eq(song.timeSignature, [4, 4], 'lay dung so chi nhip')
  eq(song.source, 'https://vi.du/ban-nhac', 'giu lai link goc')
  ok(warnings.length === 0, 'khong co canh bao', warnings.map((w) => w.message).join('; '))

  // Trai dau nhac lai: 1, 2, 3, 2, 3
  eq(song.measures, [0, 4, 8, 12, 16, 20], 'trai dau nhac lai thanh 5 o nhip')
  eq(song.notes.length, 18, 'du 18 not sau khi trai')

  const m1 = song.notes.filter((n) => n.t < 4)
  eq(
    m1.map((n) => [n.t, n.d, n.m, n.h]),
    [
      [0, 4, 48, 'L'],
      [0, 1, 60, 'R'],
      [1, 1, 64, 'R'],
      [2, 2, 67, 'R'],
    ],
    'o nhip 1 dung cao do / truong do / tay',
  )
  eq(m1.find((n) => n.m === 60)!.f, 1, 'giu so ngon tay')
  eq(m1.find((n) => n.m === 48)!.d, 4, 'not tron o be trai dai 4 phach')

  const chord = song.notes.filter((n) => Math.abs(n.t - 4) < 1e-9 && n.h === 'R')
  eq(chord.map((n) => n.m), [60, 64, 67], 'doc dung hop am 3 not chong nhau')
  eq(chord.every((n) => n.d === 2), true, 'hop am dai 2 phach')

  const tied = song.notes.find((n) => Math.abs(n.t - 6) < 1e-9 && n.m === 62)!
  eq(tied.d, 2, 'noi hai not luyen thanh mot not 2 phach')

  const bass2 = song.notes.filter((n) => n.h === 'L' && Math.abs(n.t - 4) < 1e-9)
  eq(bass2.map((n) => [n.m, n.d]), [[43, 4]], 'be trai o nhip 2 la Sol2 tron')

  const m3 = song.notes.filter((n) => n.t >= 8 && n.t < 12)
  eq(m3.map((n) => [n.t, n.m, n.h]), [[8, 60, 'R'], [10, 48, 'L']], 'dau lang o be trai duoc bo qua')

  // Doan lap thu hai phai giong het doan dau
  const pass1 = song.notes.filter((n) => n.t >= 4 && n.t < 12).map((n) => [n.t - 4, n.d, n.m, n.h])
  const pass2 = song.notes.filter((n) => n.t >= 12).map((n) => [n.t - 12, n.d, n.m, n.h])
  eq(pass2, pass1, 'lan lap thu hai giong het lan dau')

  // Khong trai dau nhac lai
  const flat = parseMusicXml(doc, { expandRepeats: false }).song
  eq(flat.measures, [0, 4, 8, 12], 'khong trai thi con 3 o nhip')
  eq(flat.notes.length, 11, 'khong trai thi con 11 not')

  ok(validateSong(JSON.parse(JSON.stringify(song))) !== null, 'bai doc ra qua duoc kiem tra hop le')

  eq(slugify('Ngôi sao lấp lánh'), 'ngoi-sao-lap-lanh', 'slugify bo dau tieng Viet')
  eq(slugify('Für Elise (đoạn mở đầu)'), 'fur-elise-doan-mo-dau', 'slugify xu ly chu Đ va dau ngoac')
  eq(slugify('!!!'), 'bai-hat', 'slugify co ten du phong')
}

// -------------------------------------------------------------------- MIDI

suite('Doc tep MIDI')
{
  const PPQ = 480
  const bytes: number[] = []
  const push = (...b: number[]) => bytes.push(...b)
  const str = (s: string) => {
    for (const c of s) bytes.push(c.charCodeAt(0))
  }
  const u32 = (v: number) => push((v >> 24) & 255, (v >> 16) & 255, (v >> 8) & 255, v & 255)
  const u16 = (v: number) => push((v >> 8) & 255, v & 255)
  const vlq = (v: number) => {
    const out = [v & 0x7f]
    let x = v >> 7
    while (x > 0) {
      out.unshift((x & 0x7f) | 0x80)
      x >>= 7
    }
    push(...out)
  }
  const metaText = (type: number, s: string) => {
    vlq(0)
    push(0xff, type)
    const data = Array.from(new TextEncoder().encode(s))
    vlq(data.length)
    push(...data)
  }
  const track = (events: () => void) => {
    str('MTrk')
    const at = bytes.length
    u32(0)
    const start = bytes.length
    events()
    const len = bytes.length - start
    bytes[at] = (len >> 24) & 255
    bytes[at + 1] = (len >> 16) & 255
    bytes[at + 2] = (len >> 8) & 255
    bytes[at + 3] = len & 255
  }

  str('MThd')
  u32(6)
  u16(1)
  u16(3)
  u16(PPQ)

  // Track 0: ten bai + tempo + so chi nhip
  track(() => {
    metaText(0x03, 'Bài MIDI thử')
    vlq(0)
    push(0xff, 0x51, 0x03)
    const us = Math.round(60000000 / 120)
    push((us >> 16) & 255, (us >> 8) & 255, us & 255)
    vlq(0)
    push(0xff, 0x58, 0x04, 3, 2, 24, 8) // 3/4
    vlq(0)
    push(0xff, 0x2f, 0x00)
  })
  // Track 1: tay phai — 3 not den, dung running status
  track(() => {
    metaText(0x03, 'Right Hand')
    vlq(0)
    push(0x90, 60, 100)
    vlq(PPQ)
    push(60, 0) // running status = note off
    vlq(0)
    push(64, 100)
    vlq(PPQ)
    push(64, 0)
    vlq(0)
    push(67, 100)
    vlq(PPQ)
    push(67, 0)
    vlq(0)
    push(0xff, 0x2f, 0x00)
  })
  // Track 2: tay trai — 1 not tron 3 phach
  track(() => {
    metaText(0x03, 'Left Hand')
    vlq(0)
    push(0x90, 48, 80)
    vlq(PPQ * 3)
    push(0x80, 48, 0)
    vlq(0)
    push(0xff, 0x2f, 0x00)
  })

  const buf = new Uint8Array(bytes)
  const parsed = parseMidiFile(buf.buffer.slice(0) as ArrayBuffer)
  eq(parsed.ppq, PPQ, 'doc dung do phan giai PPQ')
  eq(parsed.tracks.length, 2, 'bo qua track khong co not, giu 2 track co not')
  eq(parsed.tempos.length, 1, 'doc duoc tempo')
  near(parsed.tempos[0].bpm, 120, 'tempo 120')

  const { song, warnings } = midiToSong(parsed, { source: 'test' })
  eq(song.title, 'Bài MIDI thử', 'lay ten bai tu meta track')
  eq(song.bpm, 120, 'bpm 120')
  eq(song.timeSignature, [3, 4], 'so chi nhip 3/4')
  eq(warnings.length, 0, 'khong co canh bao')
  eq(song.notes.length, 4, 'du 4 not')
  eq(
    song.notes.map((n) => [n.t, n.d, n.m, n.h]),
    [
      [0, 3, 48, 'L'],
      [0, 1, 60, 'R'],
      [1, 1, 64, 'R'],
      [2, 1, 67, 'R'],
    ],
    'doc dung thoi diem / truong do / tay (theo ten track)',
  )
  eq(song.measures, [0, 3], 'chia 1 o nhip 3 phach')
  ok(validateSong(JSON.parse(JSON.stringify(song))) !== null, 'bai MIDI qua duoc kiem tra hop le')

  // Bai MIDI nay choi duoc
  const { p, synth } = makePlayer(song, { mode: 'listen' })
  run(p)
  ok(p.finished, 'choi het bai MIDI')
  eq(synth.ons.length, 4, 'phat du 4 not')
}

// ------------------------------------------------------------------ ky phap ABC

suite('Doc ky phap ABC')
{
  const basic = parseAbc(`X:1
T:Bai thu ABC
C:Nguoi soan
M:4/4
L:1/4
Q:1/4=96
K:G
G A B c | F =F ^C C |`)

  eq(basic.song.title, 'Bai thu ABC', 'lay ten bai tu T:')
  eq(basic.song.artist, 'Nguoi soan', 'lay nguoi soan tu C:')
  eq(basic.song.bpm, 96, 'doc tempo Q:1/4=96')
  eq(basic.song.timeSignature, [4, 4], 'so chi nhip 4/4 tu M:')
  eq(basic.song.measures, [0, 4, 8], 'chia 2 o nhip 4 phach')
  eq(basic.warnings.length, 0, 'khong co canh bao')
  eq(
    basic.song.notes.map((n) => [n.t, n.d, n.m]),
    [
      [0, 1, 67],
      [1, 1, 69],
      [2, 1, 71],
      [3, 1, 72],
      [4, 1, 66],
      [5, 1, 65],
      [6, 1, 61],
      [7, 1, 61],
    ],
    'cao do: chu thuong len mot quang tam, F# theo giong Sol, =F huy dau hoa, ^C giu den het o nhip',
  )

  // Truong do: nhip lech, chum ba, hop am, dau noi
  const rhythm = parseAbc(`X:1
T:Nhip
M:4/4
L:1/8
K:C
C>D E2 (3FGA [CEG]2 | C4- | C4 |`)
  const rn = rhythm.song.notes
  eq([rn[0].t, rn[0].d, rn[0].m], [0, 0.75, 60], 'nhip lech: not truoc dai gap ruoi')
  eq([rn[1].t, rn[1].d, rn[1].m], [0.75, 0.25, 62], 'nhip lech: not sau ngan mot nua')
  eq([rn[2].t, rn[2].d, rn[2].m], [1, 1, 64], 'E2 = 2 don vi = 1 phach den')
  near(rn[3].d, 1 / 3, 'chum ba: moi not 1/3 phach')
  eq(
    rn.slice(6, 9).map((n) => [n.t, n.d, n.m]),
    [
      [3, 1, 60],
      [3, 1, 64],
      [3, 1, 67],
    ],
    'hop am [CEG] cung bat mot luc',
  )
  eq(rn.length, 10, 'dau noi gop 2 not thanh 1')
  eq([rn[9].t, rn[9].d, rn[9].m], [4, 4, 60], 'not noi dai qua vach nhip thanh 4 phach')

  // Nhac lai + khung 1 / khung 2
  const rep = parseAbc(`X:1
T:Nhac lai
M:2/4
L:1/4
K:C
|: C D |1 E F :|2 G A |]`)
  eq(
    rep.song.notes.map((n) => n.m),
    [60, 62, 64, 65, 60, 62, 67, 69],
    'trai dau nhac lai: lan 1 vao khung 1, lan 2 vao khung 2',
  )
  eq(rep.song.timeSignature, [2, 4], 'so chi nhip 2/4')
  eq(
    parseAbc(`X:1
M:2/4
L:1/4
K:C
|: C D |1 E F :|2 G A |]`, { expandRepeats: false }).song.notes.map((n) => n.m),
    [60, 62, 64, 65, 67, 69],
    'tat che do trai thi giu nguyen o nhip',
  )

  // Hai be: be 1 = tay phai, be 2 = tay trai
  const duo = parseAbc(`X:1
T:Hai be
M:4/4
L:1/4
K:C
V:1
C D E F |
V:2
C,4 |`)
  eq(
    duo.song.notes.map((n) => [n.m, n.h]),
    [
      [48, 'L'],
      [60, 'R'],
      [62, 'R'],
      [64, 'R'],
      [65, 'R'],
    ],
    'be 1 sang tay phai, be 2 sang tay trai',
  )

  // Giong va dieu thuc
  eq(parseAbc('X:1\nL:1/4\nK:F\nB |').song.notes[0].m, 70, 'giong Fa: B thanh Si giang')
  eq(parseAbc('X:1\nL:1/4\nK:Am\nC F |').song.notes.map((n) => n.m), [60, 65], 'giong La thu khong co dau hoa')
  eq(parseAbc('X:1\nL:1/4\nK:Dmix\nF c |').song.notes.map((n) => n.m), [66, 72], 'dieu Mixolydian tren Re: chi mot dau thang')

  // Lang va o nhip lay da
  const pickup = parseAbc(`X:1
M:4/4
L:1/4
K:C
G | C z E z |`)
  eq(pickup.song.measures, [0, 1, 5], 'o nhip lay da 1 phach')
  eq(pickup.song.notes.map((n) => [n.t, n.m]), [[0, 67], [1, 60], [3, 64]], 'dau lang day cho khong sinh not')

  eq(parseAbc('X:1\nL:1/4\nK:C\nC |').song.bpm, 100, 'khong ghi Q: thi lay 100 bpm')

  let threw = ''
  try {
    parseAbc('X:1\nT:Rong\nK:C\n')
  } catch (e) {
    threw = (e as Error).message
  }
  ok(threw.length > 0, 'tep ABC khong co not thi bao loi ro rang', threw)

  ok(looksLikeAbc('X:1\nT:A\nK:C\nC D |'), 'nhan ra tep ABC')
  ok(!looksLikeAbc('<?xml version="1.0"?><score-partwise/>'), 'khong nham XML la ABC')
  ok(!looksLikeAbc('{"id":"a"}'), 'khong nham JSON la ABC')
}

// ------------------------------------------------------------ tep MuseScore

suite('Doc tep MuseScore (.mscx / .mscz)')
{
  const MSCX = `<?xml version="1.0" encoding="UTF-8"?>
<museScore version="4.20">
  <Score>
    <metaTag name="workTitle">Bài MuseScore thử</metaTag>
    <metaTag name="composer">Người soạn</metaTag>
    <Part><Staff id="1"/><Staff id="2"/></Part>
    <Staff id="1">
      <Measure len="1/4">
        <voice>
          <TimeSig><sigN>4</sigN><sigD>4</sigD></TimeSig>
          <Tempo><tempo>1.5</tempo></Tempo>
          <Chord><durationType>quarter</durationType>
            <Note><pitch>67</pitch><Fingering><text>5</text></Fingering></Note></Chord>
        </voice>
      </Measure>
      <Measure>
        <voice>
          <Chord><durationType>quarter</durationType>
            <Note><pitch>60</pitch><Fingering><text>1</text></Fingering></Note></Chord>
          <Chord><durationType>quarter</durationType><Note><pitch>64</pitch></Note></Chord>
          <Chord><durationType>half</durationType><Note><pitch>67</pitch></Note></Chord>
        </voice>
      </Measure>
      <Measure>
        <voice>
          <Chord><dots>1</dots><durationType>quarter</durationType><Note><pitch>72</pitch></Note></Chord>
          <Chord><durationType>eighth</durationType><Note><pitch>71</pitch></Note></Chord>
          <Tuplet><normalNotes>2</normalNotes><actualNotes>3</actualNotes></Tuplet>
          <Chord><durationType>eighth</durationType><Note><pitch>69</pitch></Note></Chord>
          <Chord><durationType>eighth</durationType><Note><pitch>67</pitch></Note></Chord>
          <Chord><durationType>eighth</durationType><Note><pitch>65</pitch></Note></Chord>
          <endTuplet/>
          <Rest><durationType>quarter</durationType></Rest>
        </voice>
      </Measure>
    </Staff>
    <Staff id="2">
      <Measure len="1/4"><voice><Rest><durationType>quarter</durationType></Rest></voice></Measure>
      <Measure><voice><Chord><durationType>whole</durationType><Note><pitch>48</pitch></Note></Chord></voice></Measure>
      <Measure>
        <voice>
          <Chord><durationType>half</durationType>
            <Note><pitch>50</pitch><Spanner type="Tie"><next><location><fractions>1/2</fractions></location></next></Spanner></Note></Chord>
          <Chord><durationType>half</durationType>
            <Note><pitch>50</pitch><Spanner type="Tie"><prev><location><fractions>-1/2</fractions></location></prev></Spanner></Note></Chord>
        </voice>
      </Measure>
    </Staff>
  </Score>
</museScore>`

  const doc = new DOMParser().parseFromString(MSCX, 'text/xml') as unknown as XEl
  const { song, warnings } = parseMscx(doc, {})

  eq(song.title, 'Bài MuseScore thử', 'lay ten bai tu metaTag workTitle')
  eq(song.artist, 'Người soạn', 'lay nguoi soan tu metaTag composer')
  eq(song.id, 'bai-musescore-thu', 'ma bai bo dau tieng Viet')
  eq(song.bpm, 90, 'tempo cua MuseScore la phach/giay: 1.5 x 60 = 90 bpm')
  eq(song.timeSignature, [4, 4], 'so chi nhip 4/4')
  eq(song.measures, [0, 1, 5, 9], 'o nhip lay da len="1/4" dai 1 phach')
  eq(warnings.length, 0, 'khong co canh bao')
  eq(song.notes.length, 11, 'du 11 not sau khi gop dau noi')
  eq([song.notes[0].m, song.notes[0].f], [67, 5], 'doc duoc so ngon tay')
  eq(
    song.notes.filter((n) => n.h === 'L').map((n) => [n.t, n.d, n.m]),
    [
      [1, 4, 48],
      [5, 4, 50],
    ],
    'khuong 2 thanh tay trai, dau noi gop 2 not trang thanh 4 phach',
  )
  eq([song.notes[6].t, song.notes[6].d, song.notes[6].m], [5, 1.5, 72], 'not den co cham dai 1.5 phach')
  near(song.notes[8].d, 1 / 3, 'chum ba trong MuseScore: moi not 1/3 phach')
  ok(validateSong(JSON.parse(JSON.stringify(song))) !== null, 'bai MuseScore qua duoc kiem tra hop le')

  // Nhac lai + khung 1 / khung 2 cua MuseScore
  const m = (inner: string, attrs = '') => `<Measure ${attrs}><voice>${inner}</voice></Measure>`
  const whole = (pitch: number) => `<Chord><durationType>whole</durationType><Note><pitch>${pitch}</pitch></Note></Chord>`
  const volta = (num: number) =>
    `<Spanner type="Volta"><Volta><endings>${num}</endings></Volta><next><location><measures>1</measures></location></next></Spanner>`
  const REP = `<museScore version="4.20"><Score>
    <Part><Staff id="1"/></Part>
    <Staff id="1">
      ${m('<TimeSig><sigN>4</sigN><sigD>4</sigD></TimeSig><startRepeat/>' + whole(60))}
      ${m(volta(1) + whole(62) + '<endRepeat>2</endRepeat>')}
      ${m(volta(2) + whole(64))}
    </Staff>
  </Score></museScore>`
  const repDoc = new DOMParser().parseFromString(REP, 'text/xml') as unknown as XEl
  eq(
    parseMscx(repDoc, {}).song.notes.map((n) => [n.t, n.m]),
    [
      [0, 60],
      [4, 62],
      [8, 60],
      [12, 64],
    ],
    'trai dau nhac lai + khung 1 / khung 2',
  )
  eq(
    parseMscx(repDoc, { expandRepeats: false }).song.notes.map((n) => [n.t, n.m]),
    [
      [0, 60],
      [4, 62],
      [8, 64],
    ],
    'tat che do trai thi giu nguyen o nhip',
  )
  eq(parseMscx(repDoc, { title: 'Ten rieng' }).song.title, 'Ten rieng', 'ten do nguoi dung dat duoc uu tien')

  // .mscz chi la goi zip: lay dung tep .mscx trong do
  const mscz = zipSync({
    'META-INF/container.xml':
      strToU8('<?xml version="1.0"?><container><rootfiles><rootfile full-path="bai.mscx"/></rootfiles></container>'),
    'bai.mscx': strToU8(MSCX),
    'Thumbnails/thumbnail.png': strToU8('khong phai ban nhac'),
  })
  eq(extractZipScore(mscz), MSCX, 'mo goi .mscz lay dung tep .mscx theo container.xml')

  let threw = ''
  try {
    parseMscx(new DOMParser().parseFromString('<score-partwise/>', 'text/xml') as unknown as XEl, {})
  } catch (e) {
    threw = (e as Error).message
  }
  ok(/MuseScore/.test(threw), 'tep khong phai MuseScore thi bao loi ro rang', threw)
}

// ---------------------------------------------------------- doi link ban nhac

suite('Doi link ban nhac')
{
  eq(
    normalizeScoreUrl('https://github.com/ai-do/kho-nhac/blob/main/bai/luon.mxl'),
    'https://raw.githubusercontent.com/ai-do/kho-nhac/main/bai/luon.mxl',
    'link xem tren GitHub doi thanh link tai thang',
  )
  eq(
    normalizeScoreUrl('https://raw.githubusercontent.com/ai-do/kho-nhac/main/bai/luon.mxl'),
    'https://raw.githubusercontent.com/ai-do/kho-nhac/main/bai/luon.mxl',
    'link raw san roi thi giu nguyen',
  )
  eq(
    normalizeScoreUrl('https://gist.github.com/ai-do/0123456789abcdef'),
    'https://gist.githubusercontent.com/ai-do/0123456789abcdef/raw',
    'link gist doi thanh ban tho',
  )
  ok(
    normalizeScoreUrl('https://www.dropbox.com/s/abc/bai.mscz?dl=0').startsWith('https://dl.dropboxusercontent.com/s/abc/bai.mscz?dl=1'),
    'link Dropbox doi sang may chu tai tep',
  )
  eq(
    normalizeScoreUrl('https://drive.google.com/file/d/1AbC/view?usp=sharing'),
    'https://drive.google.com/uc?export=download&id=1AbC',
    'link Google Drive doi thanh link tai',
  )
  eq(normalizeScoreUrl('  https://vidu.vn/bai.abc  '), 'https://vidu.vn/bai.abc', 'cat khoang trang thua')

  for (const bad of ['bai.mxl', 'ftp://vidu.vn/bai.mxl', '']) {
    let threw = ''
    try {
      normalizeScoreUrl(bad)
    } catch (e) {
      threw = (e as Error).message
    }
    ok(threw.length > 0, `tu choi link khong hop le: "${bad}"`, threw)
  }

  eq(nameFromUrl('https://vidu.vn/kho/Bai%20hat.mxl'), 'Bai hat.mxl', 'doan ten tep tu link')
  eq(nameFromUrl('https://vidu.vn/'), 'ban-nhac', 'link khong co ten tep thi dat ten mac dinh')
}

suite('Doc anh ban nhac ngoai tuyen')
{
  const width = 410
  const height = 208
  const gray = new Uint8Array(width * height).fill(245)
  const ink = (x: number, y: number) => { gray[y * width + x] = 12 }
  const left = 24
  const right = 385
  const space = 14
  const top = 28
  const bass = 122
  const bar = 207
  for (const staff of [top, bass]) {
    for (let y = staff; y <= staff + 4 * space; y += space) {
      for (let x = left; x <= right; x++) ink(x, y)
    }
  }
  for (const x of [bar, right]) {
    for (let y = top; y <= bass + 4 * space; y++) ink(x, y)
  }

  const head = (x: number, y: number, kind: 'quarter' | 'half' | 'whole') => {
    const radius = kind === 'whole' ? 13 : 9
    for (let dy = -7; dy <= 7; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const ellipse = (dx / radius) ** 2 + (dy / 7) ** 2
        if (ellipse <= 1 && (kind === 'quarter' || ellipse >= 0.43)) ink(x + dx, y + dy)
      }
    }
    if (kind !== 'whole') {
      for (let sy = y - 47; sy <= y; sy++) ink(x + radius - 1, sy)
    }
  }
  head(94, 98, 'quarter') // C4, ledger line below treble
  for (let x = 82; x <= 106; x++) ink(x, 98)
  head(133, 84, 'half') // E4
  head(244, 70, 'quarter') // G4
  head(95, 157, 'whole') // C3
  head(244, 178, 'whole') // G2

  const options = { layout: 'grand' as const, beatsPerMeasure: 4, keyFifths: 2 }
  const notes = recognizePhotoScore(gray, width, height, options)
  eq(notes, [
    { t: 0, d: 4, m: 49, h: 'L' },
    { t: 0, d: 1, m: 61, h: 'R' },
    { t: 1, d: 2, m: 64, h: 'R' },
    { t: 4, d: 4, m: 43, h: 'L' },
    { t: 4, d: 1, m: 67, h: 'R' },
  ], 'doc cao do, giong, truong do, hai tay va vach nhip tu pixel')

  let rejected = false
  try {
    recognizePhotoScore(new Uint8Array(width * height).fill(245), width, height, options)
  } catch {
    rejected = true
  }
  ok(rejected, 'anh trang bao khong tim thay khuong nhac')
}

// Engraved two-bar raster with a tied F sharp, accent, forte and two rests.
{
  const raster = gunzipSync(readFileSync(new URL('./fixtures/printed-score-620x260.gray.gz',import.meta.url)))
  const result = readPhotoNotation(raster,620,260,{layout:'treble',keyFifths:0,beatsPerMeasure:4})
  eq(result.notes.map(n=>[n.t,n.m,n.d]),[[0,66,1],[1,66,1],[3,67,1],[4,65,1],[7,67,1]],
    'photo accidentals carry within a measure and reset at its bar line')
  eq(result.rests.map(r=>[r.t,r.d]),[[2,1],[5,2]],'quarter and half rests retain their positions')
  eq(result.notes.flatMap(n=>n.marks?.map(m=>m.glyph) ?? []),['articAccentAbove','dynamicForte'],'recognize accent and forte')
  eq(result.notes[0].curve,{kind:'tie',beats:1,interval:0,above:false},'recognize a printed tie')
}

{
  const raster = gunzipSync(readFileSync(new URL('./fixtures/tuplet-620x260.gray.gz',import.meta.url)))
  const {notes} = readPhotoNotation(raster,620,260,{layout:'treble',keyFifths:0,beatsPerMeasure:4})
  eq(notes.slice(0,3).map(n=>[n.t,n.d,n.writtenDuration]),[[0,1/3,.5],[1/3,1/3,.5],[2/3,1/3,.5]],
    'triplet eighths preserve written and sounding durations')
  eq([notes[0].tupletCount,notes[3].d,notes[4].curve?.kind],[3,1.5,'crescendo'],
    'read tuplet numeral, augmentation dot and dynamic hairpin')
}

{
  const raster = gunzipSync(readFileSync(new URL('./fixtures/flags-620x260.gray.gz',import.meta.url)))
  const {notes} = readPhotoNotation(raster,620,260,{layout:'treble',keyFifths:0,beatsPerMeasure:4})
  eq(notes.map(n=>n.d),[.5,.25,.125,.0625,.5,.25,.125,.0625],
    'isolated eighth through sixty-fourth flags produce one note per stem')
}

// ------------------------------------------------------------------- ket qua

console.log('')
if (failures.length) {
  console.log(`❌ ${failures.length} loi / ${passed + failures.length} phep thu\n`)
  for (const f of failures) console.log(`   - ${f}`)
  process.exit(1)
}
console.log(`✅ Tat ca ${passed} phep thu deu dat\n`)
