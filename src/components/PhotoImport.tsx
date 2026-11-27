import type { GlyphName } from '../music/notationSymbols'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { fullVietnameseName, MAX_MIDI, MIN_MIDI } from '../music/notes'
import type { PhotoLayout, PhotoScoreOptions } from '../music/photoScore'
import { downloadSongJson } from '../songLibrary'
import { Timeline } from '../engine/timeline'
import { PhotoScoreSheet, type EditableScoreNote } from './Sheet'
import type { Hand, ScoreRest, Song, SongNote, StageView } from '../types'

const KEYS = ['Đô♭ / La♭ thứ', 'Sol♭ / Mi♭ thứ', 'Rê♭ / Si♭ thứ', 'La♭ / Fa thứ', 'Mi♭ / Đô thứ', 'Si♭ / Sol thứ',
  'Fa / Rê thứ', 'Đô / La thứ', 'Sol / Mi thứ', 'Rê / Si thứ', 'La / Fa♯ thứ', 'Mi / Đô♯ thứ', 'Si / Sol♯ thứ',
  'Fa♯ / Rê♯ thứ', 'Đô♯ / La♯ thứ']
const METERS = ['2/4', '3/4', '4/4', '6/8']
const PITCH_OPTIONS = Array.from({ length: MAX_MIDI - MIN_MIDI + 1 }, (_, i) => {
  const midi = i + MIN_MIDI
  return <option key={midi} value={midi}>{fullVietnameseName(midi)}</option>
})

const MARK_LABELS = {
  articAccentAbove:'Nhấn mạnh',articStaccatoAbove:'Staccato',articTenutoAbove:'Tenuto',
  articMarcatoAbove:'Marcato',articStaccatissimoAbove:'Staccatissimo',fermataAbove:'Dấu ngân',
  ornamentTrill:'Trill',ornamentTurn:'Turn',ornamentMordent:'Mordent',
  dynamicPP:'pp',dynamicPiano:'p',dynamicMP:'mp',dynamicMF:'mf',dynamicForte:'f',dynamicFF:'ff',
  keyboardPedalPed:'Đạp pedal',keyboardPedalUp:'Nhả pedal',segno:'Segno',coda:'Coda',
} satisfies Partial<Record<GlyphName,string>>
const DURATIONS = [
  [1/256,'Nốt 1/1024'], [1/128,'Nốt 1/512'], [1/64,'Nốt 1/256'], [1/32,'Nốt 1/128'],
  [1/16,'Móc tư'], [0.09375,'Móc tư chấm dôi'], [0.125,'Móc ba'], [0.1875,'Móc ba chấm dôi'],
  [0.25, 'Móc kép'], [0.375, 'Móc kép chấm dôi'], [0.5, 'Móc đơn'], [0.75, 'Móc đơn chấm dôi'],
  [1, 'Nốt đen'], [1.5, 'Nốt đen chấm dôi'], [2, 'Nốt trắng'], [3, 'Nốt trắng chấm dôi'],
  [4, 'Nốt tròn'], [6, 'Nốt tròn chấm dôi'],
] as const
type Result = { notes: SongNote[]; rests: ScoreRest[]; keyFifths: number; systemStarts: number[]; measureCount: number; detectedMeter?: [number,number] } | { error: string }

async function readPixels(url: string) {
  const image = new Image()
  image.src = url
  await image.decode()
  const scale = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight))
  const width = Math.max(1, Math.round(image.naturalWidth * scale))
  const height = Math.max(1, Math.round(image.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Trình duyệt không mở được ảnh.')
  context.fillStyle = '#fff'
  context.fillRect(0, 0, width, height)
  context.drawImage(image, 0, 0, width, height)
  const rgba = context.getImageData(0, 0, width, height).data
  const fingerMask = new Uint8Array(width * height)
  const gray = new Uint8Array(width * height)
  for (let i = 0; i < gray.length; i++) {
    fingerMask[i] = Number(rgba[i*4+2] - Math.max(rgba[i*4],rgba[i*4+1]) > 45)
    gray[i] = (rgba[i * 4] * 77 + rgba[i * 4 + 1] * 150 + rgba[i * 4 + 2] * 29) >> 8
  }
  return { width, height, gray, fingerMask }
}

export const PhotoImport = memo(function PhotoImport({ onImported }: { onImported: (song: Song, view: StageView) => void }) {
  const [rests,setRests] = useState<ScoreRest[]>([])
  const [photo, setPhoto] = useState('')
  const [layout, setLayout] = useState<PhotoLayout>('auto')
  const [meter, setMeter] = useState('auto')
  const [detectedMeter,setDetectedMeter] = useState<string>()
  const [keyFifths, setKeyFifths] = useState<number | null>(null)
  const [systemStarts,setSystemStarts] = useState<number[]>([])
  const [readKey,setReadKey] = useState(0)
  const [title, setTitle] = useState('')
  const [bpm, setBpm] = useState<number | ''>(90)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [reviewedOptions, setReviewedOptions] = useState('')
  const [draft, setDraft] = useState<EditableScoreNote[] | null>(null)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [placement, setPlacement] = useState<'add' | 'move' | null>(null)
  const [zoom, setZoom] = useState(false)
  const [minimumMeasures, setMinimumMeasures] = useState(1)
  const reviewRef = useRef<HTMLElement>(null)
  const workerRef = useRef<Worker | null>(null)
  const nextId = useRef(0)
  const songId = useRef('')

  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo)
    workerRef.current?.terminate()
    workerRef.current = null
  }, [photo])

  const choosePhoto = (file: File) => {
    workerRef.current?.terminate()
    workerRef.current = null
    setBusy(false)
    setError('')
    setSystemStarts([])
    setRests([])
    setDraft(null)
    setSelectedId(null)
    setPlacement(null)
    setZoom(false)
    setMinimumMeasures(1)
    setPhoto(URL.createObjectURL(file))
    songId.current = `anh-${crypto.getRandomValues(new Uint32Array(4)).join('-')}`
    const fileTitle = file.name.replace(/\.[^.]+$/, '').trim()
    setTitle(fileTitle && !/^(image|img)[_ -]?\d*$/i.test(fileTitle) ? fileTitle : 'Bản nhạc đã quét')
  }

  const [numerator, denominator] = (meter==='auto' ? detectedMeter ?? '4/4' : meter).split('/').map(Number)
  const optionKey = [layout, meter, keyFifths].join(':')
  const scanChanged = Boolean(draft && reviewedOptions !== optionKey)
  const scan = async () => {
    setError('')
    setSystemStarts([])
    setRests([])
    setDraft(null)
    setSelectedId(null)
    setPlacement(null)
    setMinimumMeasures(1)
    setBusy(true)
    setReviewedOptions(optionKey)
    let worker: Worker | undefined
    const finish = (result: Result) => {
      if (!worker || workerRef.current !== worker) return
      worker.terminate()
      workerRef.current = null
      setBusy(false)
      if ('error' in result) {
        setError(result.error)
        setDraft([])
      } else {
        setDetectedMeter(result.detectedMeter?.join('/'))
        setSystemStarts(result.systemStarts)
        setMinimumMeasures(result.measureCount)
        setReadKey(result.keyFifths)
        setRests(result.rests)
        setDraft(result.notes.map((note) => ({ ...note, id: nextId.current++ })))
      }
    }
    try {
      worker = new Worker(new URL('../music/photoScore.worker.ts', import.meta.url), { type: 'module' })
      workerRef.current = worker
      worker.onmessage = (event: MessageEvent<Result>) => finish(event.data)
      worker.onerror = () => finish({ error: 'Không khởi động được bộ đọc ảnh. Hãy tải lại ứng dụng.' })
      const pixels = await readPixels(photo)
      if (workerRef.current !== worker) return
      const options: PhotoScoreOptions = { layout, keyFifths, fingerMask:pixels.fingerMask, autoMeter:meter==='auto', beatsPerMeasure: meter==='auto' ? 4 : numerator * 4 / denominator }
      worker.postMessage({ ...pixels, options }, [pixels.gray.buffer,pixels.fingerMask.buffer])
    } catch {
      const message = 'Không mở được ảnh. Hãy thử chụp lại hoặc chọn ảnh JPEG/PNG.'
      if (worker) {
        finish({ error: message })
      } else {
        setError(message)
        setBusy(false)
        setDraft([])
      }
    }
  }

  const update = (id: number, change: Partial<SongNote>) => {
    setDraft((notes) => notes?.map((note) => note.id === id ? {
      ...note, ...(change.d != null && change.d !== note.d && {writtenDuration:undefined,tupletCount:undefined,curve:undefined}), ...(change.m != null && change.m !== note.m && {writtenPitch:undefined,accidental:undefined}), ...change,
    } : note) ?? null)
  }
  const selected = draft?.find((note) => note.id === selectedId)
  const draftVisible = draft != null
  const signature = useMemo<[number, number]>(() => [numerator, denominator], [numerator, denominator])
  const beatsPerMeasure = numerator * 4 / denominator
  const timeline = useMemo(() => new Timeline({
    id: 'draft', title: '', bpm: 90, timeSignature: signature, notes: draft ?? [],
    measures: minimumMeasures > 1
      ? Array.from({ length: minimumMeasures + 1 }, (_, i) => i * beatsPerMeasure) : undefined,
  }), [draft, signature, minimumMeasures, beatsPerMeasure])
  const hands: Hand[] = []
  if (layout !== 'bass' || draft?.some((note) => note.h === 'R')) hands.push('R')
  if ((layout === 'grand' || layout === 'bass') || draft?.some((note) => note.h === 'L')) hands.push('L')

  useEffect(() => {
    if (draftVisible) reviewRef.current?.scrollIntoView?.({ block: 'nearest' })
  }, [draftVisible])

  const select = (id: number) => setSelectedId(id)
  const place = ({ t, m, h }: Pick<SongNote, 't' | 'm' | 'h'>) => {
    if (placement === 'move' && selected) {
      update(selected.id, { t, h, m })
    } else {
      const id = nextId.current++
      setDraft((notes) => [...(notes ?? []), { id, t, d: 1, m, h }])
      setSelectedId(id)
    }
    setPlacement(null)
  }

  const remove = (id: number) => {
    setDraft((notes) => notes?.filter((note) => note.id !== id) ?? null)
    setSelectedId(null)
    setPlacement(null)
  }

  const visibleRests = rests.filter(r => !draft?.some(n => n.h === r.h && n.t < r.t+r.d && n.t+n.d > r.t))
  const valid = Boolean(!scanChanged && draft?.length && title.trim() && typeof bpm === 'number' && bpm >= 30 && bpm <= 300 &&
    draft.every(({ t, d }) => Number.isFinite(t) && t >= 0 && t <= 10000 && Number.isFinite(d) && d > 0 && d <= 128))

  const song = (): Song => ({
    id: songId.current,
    title: title.trim(),
    bpm: Number(bpm),
    timeSignature: signature,
    measures: minimumMeasures > 1 ? timeline.measures : undefined,
    keyFifths: readKey,
    rests: visibleRests,
    notes: (draft ?? []).map(({ id: _id, ...note }) => note).sort((a, b) => a.t - b.t || a.m - b.m),
  })

  const save = (view: StageView) => {
    try {
      onImported(song(), view)
    } catch {
      setError('Không lưu được vào thư viện trên thiết bị. Bạn có thể tải tệp JSON để giữ bản nhạc.')
    }
  }

  return (
    <div className="photo-import">
      <p>Chụp một trang nhạc in, đặt máy song song với mặt giấy và để đủ năm dòng của mỗi khuông. Ảnh được đọc ngay trên thiết bị.</p>
      <div className="photo-actions">
        <label className="btn btn-primary photo-file">
          Chụp bản nhạc
          <input type="file" accept="image/*" capture="environment" aria-label="Chụp bản nhạc" onChange={(e) => {
            if (e.target.files?.[0]) choosePhoto(e.target.files[0])
            e.target.value = ''
          }} />
        </label>
        <label className="btn photo-file">
          Chọn ảnh
          <input type="file" accept="image/*" aria-label="Chọn ảnh bản nhạc" onChange={(e) => {
            if (e.target.files?.[0]) choosePhoto(e.target.files[0])
            e.target.value = ''
          }} />
        </label>
      </div>
      {photo && (
        <>
          {!draft && <img className="photo-intake-preview" src={photo} alt="Trang nhạc đã chọn" />}
          <details key={draftVisible ? 'review' : 'read'} className="photo-scan-options" open={!draftVisible}>
            <summary>Cài đặt đọc ảnh</summary>
            <div className="photo-options">
              <label className="field">Loại khuông
                <select value={layout} disabled={busy} onChange={(e) => setLayout(e.target.value as PhotoLayout)}>
                  <option value="auto">Tự nhận khuông đơn hoặc khuông đôi</option>
                  <option value="treble">Một khuông · khóa Sol</option>
                  <option value="bass">Một khuông · khóa Fa</option>
                  <option value="grand">Hai khuông · khóa Sol và Fa</option>
                </select>
              </label>
              <label className="field">Giọng
                <select value={keyFifths ?? 'auto'} disabled={busy} onChange={(e) => setKeyFifths(e.target.value === 'auto' ? null : Number(e.target.value))}>
                  <option value="auto">Tự nhận hóa biểu (thăng hoặc giáng)</option>
                  {KEYS.map((key, i) => <option key={key} value={i - 7}>{key}</option>)}
                </select>
              </label>
              <label className="field">Số chỉ nhịp
                <select value={meter} disabled={busy} onChange={(e) => setMeter(e.target.value)}>
                  <option value="auto">Tự đọc số chỉ nhịp</option>
                  {METERS.map((value) => <option key={value}>{value}</option>)}
                </select>
              </label>
            </div>
            <button className="btn btn-primary" disabled={busy} onClick={() => void scan()}>{busy ? 'Đang đọc ảnh…' : draft ? 'Đọc lại ảnh' : 'Đọc nốt từ ảnh'}</button>
          </details>
          {busy && <p role="status">Đang tìm khuông và đầu nốt…</p>}
          {scanChanged && <p role="status">Đọc lại ảnh để áp dụng loại khuông, giọng hoặc số chỉ nhịp mới.</p>}
        </>
      )}
      {error && <div className="banner banner-error" role="alert">{error}</div>}
      {draft && (
        <section className="photo-review" ref={reviewRef} aria-label="Duyệt bản nhạc từ ảnh">
          <h3>Đối chiếu bản nhạc</h3>
          <div className="photo-options photo-song-details">
            <label className="field">Tên bản nhạc
              <input value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label className="field">Tốc độ (BPM)
              <input type="number" min="30" max="300" value={bpm} onChange={(e) => setBpm(e.target.value === '' ? '' : e.target.valueAsNumber)} />
            </label>
          </div>
          <div className="photo-actions">
            <button className="btn" disabled={!valid} onClick={() => downloadSongJson(song())}>Tải JSON</button>
            <button className="btn" disabled={!valid} onClick={() => save('fall')}>Lưu và luyện nốt rơi</button>
            <button className="btn btn-primary" disabled={!valid} onClick={() => save('sheet')}>Lưu và mở bản nhạc</button>
          </div>
          <p>Bấm trực tiếp vào nốt trên khuông để sửa. Dùng ảnh gốc để kiểm tra nốt, trường độ và những chỗ còn thiếu.</p>
          <div className="photo-compare">
            <section className="photo-pane" aria-label="Ảnh gốc">
              <header className="photo-pane-head">
                <h4>Ảnh gốc</h4>
                <button className="btn btn-sm" type="button" aria-pressed={zoom} onClick={() => setZoom(!zoom)}>
                  {zoom ? 'Thu ảnh' : 'Phóng ảnh'}
                </button>
              </header>
              <div className={`photo-original${zoom ? ' is-zoomed' : ''}`} tabIndex={0} role="region" aria-label="Ảnh để đối chiếu">
                <img src={photo} alt="Bản nhạc gốc đã chụp hoặc chọn" />
              </div>
            </section>
            <section className="photo-pane" aria-label="Khuông nhạc vừa đọc">
              <header className="photo-pane-head">
                <div>
                  <h4>Khuông nhạc vừa đọc</h4>
                  <small>{draft.filter(n=>n.h==='R').length} nốt tay phải · {draft.filter(n=>n.h==='L').length} nốt tay trái · {visibleRests.length} dấu lặng · {KEYS[readKey+7]} · {numerator}/{denominator}{meter==='auto' && !detectedMeter ? ' (tạm dùng)' : ''}</small>
                </div>
                <button className="btn btn-sm" type="button" aria-pressed={placement === 'add'}
                  onClick={() => setPlacement(placement === 'add' ? null : 'add')}>＋ Thêm nốt</button>
              </header>
              {placement && <p className="photo-placement" role="status">
                {placement === 'move' ? 'Bấm vị trí mới trên khuông để dời nốt.' : 'Bấm vị trí trên khuông để đặt nốt mới.'}
                <button className="btn btn-sm" onClick={() => setPlacement(null)}>Hủy</button>
              </p>}
              <PhotoScoreSheet timeline={timeline} notes={draft} keyFifths={readKey} systemStarts={systemStarts} rests={visibleRests} signature={signature} hands={hands}
                editor={{ selectedId, select, place: placement ? place : undefined }} />
              {selected && (
                <div className="photo-note-editor" aria-label="Chỉnh nốt đã chọn">
                  <div className="photo-note-title">
                    <strong>{fullVietnameseName(selected.m)}</strong>
                    <span>Ô nhịp {timeline.measureAt(selected.t)}</span>
                  </div>
                  <div className="photo-options">
                    <label className="field">Cao độ
                      <select value={selected.m} onChange={(e) => update(selected.id, { m: Number(e.target.value) })}>
                        {PITCH_OPTIONS}
                      </select>
                    </label>
                    <label className="field">Trường độ
                      <select value={selected.d} onChange={(e) => update(selected.id, { d: Number(e.target.value) })}>
                        {!DURATIONS.some(([d]) => d === selected.d) && <option value={selected.d}>Giá trị đã đọc</option>}
                        {DURATIONS.map(([d, name]) => <option key={d} value={d}>{name}</option>)}
                      </select>
                    </label>
                    <label className="field">Thêm ký hiệu
                      <select value="" onChange={e=>{
                        const glyph=e.target.value as keyof typeof MARK_LABELS
                        if (glyph && !selected.marks?.some(m=>m.glyph===glyph)) update(selected.id,{
                          marks:[...(selected.marks ?? []),{glyph,above:!glyph.startsWith('dynamic') && !glyph.startsWith('keyboard')}],
                        })
                      }}>
                        <option value="">Chọn ký hiệu…</option>
                        {Object.entries(MARK_LABELS).map(([glyph,label])=><option key={glyph} value={glyph}>{label}</option>)}
                      </select>
                    </label>
                    <label className="field">Ngón tay
                      <select value={selected.f ?? ''} onChange={e => update(selected.id,{f:Number(e.target.value) || undefined})}>
                        <option value="">Không ghi</option>
                        {[1,2,3,4,5].map(f => <option key={f}>{f}</option>)}
                      </select>
                    </label>
                    <label className="field">Tay chơi
                      <select value={selected.h} onChange={(e) => update(selected.id, { h: e.target.value === 'L' ? 'L' : 'R' })}>
                        <option value="R">Tay phải</option><option value="L">Tay trái</option>
                      </select>
                    </label>
                  </div>
                  <div className="photo-actions">
                    {selected.marks?.length ? <button className="btn btn-sm" onClick={()=>update(selected.id,{marks:undefined})}>Xóa ký hiệu biểu cảm</button> : null}
                    {selected.curve && <button className="btn btn-sm" onClick={()=>update(selected.id,{curve:undefined})}>Xóa nét nối</button>}
                    <button className="btn btn-sm" aria-pressed={placement === 'move'}
                      onClick={() => setPlacement(placement === 'move' ? null : 'move')}>Dời nốt</button>
                    <button className="btn btn-sm btn-danger" onClick={() => remove(selected.id)}>Xóa nốt</button>
                  </div>
                </div>
              )}
              <button className="btn btn-sm photo-add-bar" onClick={() => setMinimumMeasures(timeline.measureCount + 1)}>＋ Thêm ô nhịp</button>
            </section>
          </div>
        </section>
      )}
    </div>
  )
})
