import { useRef, useState } from 'react'
import { Modal } from './Modal'
import { PhotoImport } from './PhotoImport'
import { ACCEPTED_EXTENSIONS, importSongBytes, importSongFile, importSongText } from '../music/importSong'
import { fetchScore } from '../music/fetchScore'
import { downloadSongJson } from '../songLibrary'
import type { Song, StageView } from '../types'

export interface ImportDialogProps {
  onClose: () => void
  onImported: (song: Song, photoView?: StageView) => void
  startWithPhoto?: boolean
}

type Source = 'photo' | 'file' | 'link' | 'text'

const TABS: { key: Source; label: string }[] = [
  { key: 'photo', label: 'TỪ ẢNH' },
  { key: 'file', label: 'TỪ TỆP' },
  { key: 'link', label: 'TỪ LINK' },
  { key: 'text', label: 'DÁN NỘI DUNG' },
]

/** Vi du de phu huynh thay ky phap ABC trong ra sao — chinh la bai "Kìa con bướm vàng". */
const ABC_SAMPLE = `X:1
T:Kìa con bướm vàng
M:4/4
L:1/4
Q:1/4=96
K:C
C D E C | C D E C | E F G2 | E F G2 |`

export function ImportDialog({ onClose, onImported, startWithPhoto }: ImportDialogProps) {
  const [tab, setTab] = useState<Source>(startWithPhoto ? 'photo' : 'file')
  const [dragOver, setDragOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [preview, setPreview] = useState<Song | null>(null)
  const [sourceUrl, setSourceUrl] = useState('')
  const [linkUrl, setLinkUrl] = useState('')
  const [pasted, setPasted] = useState('')
  const [expandRepeats, setExpandRepeats] = useState(true)
  const fileRef = useRef<HTMLInputElement>(null)

  /** Moi lan doc mot nguon moi deu xoa ket qua cu di cho khoi nham. */
  const run = async (read: () => Promise<{ song: Song; warnings: { message: string }[] }>) => {
    setBusy(true)
    setError(null)
    setWarnings([])
    setPreview(null)
    try {
      const res = await read()
      setPreview(res.song)
      setWarnings(res.warnings.map((w) => w.message))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const opts = () => ({ source: sourceUrl.trim() || undefined, expandRepeats })

  const handleFile = (file: File) => run(() => importSongFile(file, opts()))

  const handleLink = () =>
    run(async () => {
      const got = await fetchScore(linkUrl)
      return importSongBytes(got.bytes, got.name, { ...opts(), source: sourceUrl.trim() || got.url })
    })

  const handlePaste = () => run(async () => importSongText(pasted, opts()))

  const stats = preview
    ? {
        notes: preview.notes.length,
        right: preview.notes.filter((n) => n.h === 'R').length,
        left: preview.notes.filter((n) => n.h === 'L').length,
        beats: preview.notes.reduce((mx, n) => Math.max(mx, n.t + n.d), 0),
      }
    : null

  return (
    <Modal title="Thêm bài mới" onClose={onClose} wide={tab === 'photo' ? 'score' : true}>
      <div className="seg imp-tabs">
        {TABS.map((t) => (
          <button key={t.key} className={`seg-btn ${tab === t.key ? 'is-on' : ''}`} aria-pressed={tab === t.key} onClick={() => setTab(t.key)}>
            {t.label}
          </button>
        ))}
      </div>

      <div hidden={tab !== 'photo'}>
        <PhotoImport onImported={onImported} />
      </div>

      {tab === 'file' && (
        <>
          <ol className="steps">
            <li>
              Tệp của <b>MuseScore Studio</b> (.mscz) kéo thẳng vào được. Bản tải từ musescore.com thì chọn <b>MusicXML</b> (.mxl) hoặc{' '}
              <b>MIDI</b> (.mid).
            </li>
            <li>Kéo thả tệp vào ô bên dưới (hoặc bấm để chọn tệp).</li>
            <li>
              Bấm <b>Thêm vào danh sách</b> — bài lưu trong trình duyệt này và chơi được ngay.
            </li>
          </ol>

          <div
            className={`dropzone ${dragOver ? 'is-over' : ''}`}
            onDragOver={(e) => {
              e.preventDefault()
              setDragOver(true)
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragOver(false)
              const f = e.dataTransfer.files[0]
              if (f) void handleFile(f)
            }}
            onClick={() => fileRef.current?.click()}
          >
            <b>Kéo thả tệp vào đây</b>
            <span>.mscz · .mxl · .musicxml · .abc · .mid · .json</span>
            <input
              ref={fileRef}
              type="file"
              accept={ACCEPTED_EXTENSIONS}
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void handleFile(f)
                e.target.value = ''
              }}
            />
          </div>
        </>
      )}

      {tab === 'link' && (
        <>
          <ol className="steps">
            <li>
              Dán link trỏ <b>thẳng tới tệp</b> bản nhạc (.mscz, .mxl, .musicxml, .abc, .mid) — ví dụ tệp trên GitHub, Dropbox, hay máy chủ
              của bạn. Link trang GitHub và Dropbox thường tự đổi sang link tải được.
            </li>
            <li>
              <b>MuseScore.com không tải được</b> từ đây — trang đó chặn. Hãy tải tệp về rồi dùng mục “Từ tệp”.
            </li>
          </ol>

          <label className="field">
            <span>Link tệp bản nhạc</span>
            <input
              className="imp-url"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://.../ban-nhac.mxl"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && linkUrl.trim()) void handleLink()
              }}
            />
          </label>
          <div className="preview-actions imp-actions">
            <button className="btn btn-primary" disabled={busy || !linkUrl.trim()} onClick={() => void handleLink()}>
              {busy ? 'Đang tải…' : 'Tải về và xem thử'}
            </button>
          </div>
        </>
      )}

      {tab === 'text' && (
        <>
          <ol className="steps">
            <li>
              Dán <b>ký pháp ABC</b> (kho dân ca miễn phí trên thesession.org, abcnotation.com), hoặc dán thẳng nội dung <b>MusicXML</b> /{' '}
              <b>.mscx</b> / JSON của trang này.
            </li>
            <li>Trang tự nhận ra là loại nào, không cần chọn.</li>
          </ol>

          <label className="field">
            <span>Nội dung bản nhạc</span>
            <textarea
              className="imp-paste"
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              rows={9}
              placeholder={ABC_SAMPLE}
              spellCheck={false}
            />
          </label>
          <div className="preview-actions imp-actions">
            <button className="btn btn-primary" disabled={busy || !pasted.trim()} onClick={() => void handlePaste()}>
              {busy ? 'Đang đọc…' : 'Đọc và xem thử'}
            </button>
            <button className="btn" onClick={() => setPasted(ABC_SAMPLE)}>
              Điền ví dụ ABC
            </button>
          </div>
        </>
      )}

      {tab !== 'photo' && (
        <>
          <label className="field imp-source">
            <span>Link nguồn (không bắt buộc, chỉ để ghi nhớ lấy bài ở đâu)</span>
            <input value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://musescore.com/..." />
          </label>

          <label className="checkline">
            <input type="checkbox" checked={expandRepeats} onChange={(e) => setExpandRepeats(e.target.checked)} /> Trải dấu nhắc lại thành đầy
            đủ ô nhịp
          </label>

          {error && <div className="banner banner-error">{error}</div>}
          {warnings.length > 0 && (
            <div className="banner banner-warn">
              {warnings.map((w, i) => (
                <div key={i}>{w}</div>
              ))}
            </div>
          )}

          {preview && stats && (
            <div className="preview">
              <label className="field">
                <span>Tên bài</span>
                <input value={preview.title} onChange={(e) => setPreview({ ...preview, title: e.target.value })} />
              </label>
              <div className="preview-stats">
                <span>
                  <b>{stats.notes}</b> nốt
                </span>
                <span>
                  tay phải <b>{stats.right}</b>
                </span>
                <span>
                  tay trái <b>{stats.left}</b>
                </span>
                <span>
                  nhịp <b>{preview.timeSignature[0]}/{preview.timeSignature[1]}</b>
                </span>
                <span>
                  <b>{Math.round(preview.bpm)}</b> bpm
                </span>
                <span>
                  <b>{Math.round(stats.beats / (((preview.timeSignature[0] * 4) / preview.timeSignature[1]) || 4))}</b> ô nhịp
                </span>
              </div>
              <div className="preview-actions">
                <button className="btn btn-primary" onClick={() => onImported(preview)}>
                  Thêm vào danh sách và chơi
                </button>
                <button className="btn" onClick={() => downloadSongJson(preview)} title="Lưu file JSON để đưa vào thư mục public/songs">
                  ⭳ Tải JSON
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </Modal>
  )
}
