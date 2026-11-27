import { memo, useEffect, useRef, useState } from 'react'
import { fullVietnameseName, MAX_MIDI, MIN_MIDI } from '../music/notes'
import type { PhotoLayout, PhotoScoreOptions } from '../music/photoScore'
import { downloadSongJson } from '../songLibrary'
import type { Song, SongNote, StageView } from '../types'

const KEYS = ['Đô♭ / La♭ thứ', 'Sol♭ / Mi♭ thứ', 'Rê♭ / Si♭ thứ', 'La♭ / Fa thứ', 'Mi♭ / Đô thứ', 'Si♭ / Sol thứ',
  'Fa / Rê thứ', 'Đô / La thứ', 'Sol / Mi thứ', 'Rê / Si thứ', 'La / Fa♯ thứ', 'Mi / Đô♯ thứ', 'Si / Sol♯ thứ',
  'Fa♯ / Rê♯ thứ', 'Đô♯ / La♯ thứ']
const METERS = ['2/4', '3/4', '4/4', '6/8']
const PITCH_OPTIONS = Array.from({ length: MAX_MIDI - MIN_MIDI + 1 }, (_, i) => {
  const midi = i + MIN_MIDI
  return <option key={midi} value={midi}>{fullVietnameseName(midi)}</option>
})

type DraftNote = SongNote & { id: number }
type Result = { notes: SongNote[] } | { error: string }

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
  const gray = new Uint8Array(width * height)
  for (let i = 0; i < gray.length; i++) {
    gray[i] = (rgba[i * 4] * 77 + rgba[i * 4 + 1] * 150 + rgba[i * 4 + 2] * 29) >> 8
  }
  return { width, height, gray }
}

export const PhotoImport = memo(function PhotoImport({ onImported }: { onImported: (song: Song, view: StageView) => void }) {
  const [photo, setPhoto] = useState('')
  const [layout, setLayout] = useState<PhotoLayout>('treble')
  const [meter, setMeter] = useState('4/4')
  const [keyFifths, setKeyFifths] = useState(0)
  const [title, setTitle] = useState('')
  const [bpm, setBpm] = useState<number | ''>(90)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [reviewedOptions, setReviewedOptions] = useState('')
  const [draft, setDraft] = useState<DraftNote[] | null>(null)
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
    setDraft(null)
    setPhoto(URL.createObjectURL(file))
    songId.current = `anh-${crypto.getRandomValues(new Uint32Array(4)).join('-')}`
    if (!title.trim() && !/^(image|img)[_ -]?\d*\.[^.]+$/i.test(file.name)) {
      setTitle(file.name.replace(/\.[^.]+$/, ''))
    }
  }

  const [numerator, denominator] = meter.split('/').map(Number)
  const optionKey = [layout, meter, keyFifths].join(':')
  const scanChanged = Boolean(draft && reviewedOptions !== optionKey)
  const scan = async () => {
    setError('')
    setDraft(null)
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
      const options: PhotoScoreOptions = { layout, keyFifths, beatsPerMeasure: numerator * 4 / denominator }
      worker.postMessage({ ...pixels, options }, [pixels.gray.buffer])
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
    setDraft((notes) => notes?.map((note) => note.id === id ? { ...note, ...change } : note) ?? null)
  }
  const add = () => {
    const last = draft?.at(-1)
    const id = nextId.current++
    setDraft((notes) => [...(notes ?? []), { id, t: last ? last.t + last.d : 0, d: 1, m: last?.m ?? 60, h: last?.h ?? 'R' }])
  }

  const valid = Boolean(!scanChanged && draft?.length && title.trim() && typeof bpm === 'number' && bpm >= 30 && bpm <= 300 &&
    draft.every(({ t, d }) => Number.isFinite(t) && t >= 0 && t <= 10000 && Number.isFinite(d) && d > 0 && d <= 128))

  const song = (): Song => ({
    id: songId.current,
    title: title.trim(),
    bpm: Number(bpm),
    timeSignature: [numerator, denominator],
    notes: (draft ?? []).map(({ t, d, m, h }) => ({ t, d, m, h })).sort((a, b) => a.t - b.t || a.m - b.m),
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
          <details className="photo-preview" open={!draft}>
            <summary>Ảnh gốc</summary>
            <img src={photo} alt="Trang nhạc đã chọn để đối chiếu nốt" />
          </details>
          <div className="photo-options">
            <label className="field">Loại khuông
              <select value={layout} disabled={busy} onChange={(e) => setLayout(e.target.value as PhotoLayout)}>
                <option value="treble">Một khuông · khóa Sol</option>
                <option value="bass">Một khuông · khóa Fa</option>
                <option value="grand">Hai khuông · khóa Sol và Fa</option>
              </select>
            </label>
            <label className="field">Giọng
              <select value={keyFifths} disabled={busy} onChange={(e) => setKeyFifths(Number(e.target.value))}>
                {KEYS.map((key, i) => <option key={key} value={i - 7}>{key}</option>)}
              </select>
            </label>
            <label className="field">Số chỉ nhịp
              <select value={meter} disabled={busy} onChange={(e) => setMeter(e.target.value)}>
                {METERS.map((value) => <option key={value}>{value}</option>)}
              </select>
            </label>
          </div>
          <button className="btn btn-primary" disabled={busy} onClick={() => void scan()}>{busy ? 'Đang đọc ảnh…' : draft ? 'Đọc lại ảnh' : 'Đọc nốt từ ảnh'}</button>
          {busy && <p role="status">Đang tìm khuông và đầu nốt…</p>}
          {scanChanged && <p role="status">Đọc lại ảnh để áp dụng loại khuông, giọng hoặc số chỉ nhịp mới.</p>}
        </>
      )}
      {error && <div className="banner banner-error" role="alert">{error}</div>}
      {draft && (
        <section className="photo-review" aria-label="Duyệt nốt nhận dạng">
          <h3>Kiểm tra {draft.length} nốt</h3>
          <p>Đối chiếu ảnh gốc trước khi lưu. Hãy kiểm tra trường độ, dấu lặng, dấu hóa tạm thời và dấu nối bằng bảng dưới đây. Nốt có cùng phách bắt đầu sẽ rơi cùng lúc.</p>
          <div className="photo-options">
            <label className="field">Tên bản nhạc
              <input value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label className="field">Tốc độ (BPM)
              <input type="number" min="30" max="300" value={bpm} onChange={(e) => setBpm(e.target.value === '' ? '' : e.target.valueAsNumber)} />
            </label>
          </div>
          <div className="photo-notes" role="region" aria-label="Danh sách nốt" tabIndex={0}>
            <table>
              <thead><tr><th>Nốt</th><th>Phách từ 0</th><th>Dài (phách đen)</th><th>Tay</th><th>Xóa</th></tr></thead>
              <tbody>
                {draft.map((note, i) => (
                  <tr key={note.id}>
                    <td><select aria-label={`Cao độ nốt ${i + 1}`} value={note.m} onChange={(e) => update(note.id, { m: Number(e.target.value) })}>
                      {PITCH_OPTIONS}
                    </select></td>
                    <td><input type="number" min="0" max="10000" step="any" aria-label={`Phách nốt ${i + 1}`} value={Number.isFinite(note.t) ? note.t : ''} onChange={(e) => update(note.id, { t: e.target.valueAsNumber })} /></td>
                    <td><input type="number" min="0" max="128" step="any" aria-label={`Độ dài nốt ${i + 1}`} value={Number.isFinite(note.d) ? note.d : ''} onChange={(e) => update(note.id, { d: e.target.valueAsNumber })} /></td>
                    <td><select aria-label={`Tay chơi nốt ${i + 1}`} value={note.h} onChange={(e) => update(note.id, { h: e.target.value === 'L' ? 'L' : 'R' })}>
                      <option value="R">Phải</option><option value="L">Trái</option>
                    </select></td>
                    <td><button className="btn btn-round" aria-label={`Xóa nốt ${i + 1}`} onClick={() => setDraft(draft.filter((item) => item.id !== note.id))}>×</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="photo-actions">
            <button className="btn" onClick={add}>＋ Thêm nốt</button>
            <button className="btn" disabled={!valid} onClick={() => downloadSongJson(song())}>Tải JSON</button>
            <button className="btn" disabled={!valid} onClick={() => save('fall')}>Lưu và luyện nốt rơi</button>
            <button className="btn btn-primary" disabled={!valid} onClick={() => save('sheet')}>Lưu và mở bản nhạc</button>
          </div>
        </section>
      )}
    </div>
  )
})
