import { useEffect, useState, type CSSProperties } from 'react'
import { SiteFoot, SiteNav } from './SiteNav'
import { levelGroup, type LevelGroup } from '../catalog'
import type { Route } from '../routes'
import type { Song, SongIndexEntry } from '../types'

const KEY_NAMES = ['Đô', 'Rê', 'Mi', 'Fa', 'Sol', 'La', 'Si', 'Đô']
/** Vi tri phim den trong mot quang tam (theo % be ngang), giong ban thiet ke. */
const BLACK_KEYS = [9, 21.5, 46.5, 59, 71.5]
/** Do dai tung not trong hinh minh hoa — dai ngan khac nhau cho ra dang mot cau nhac. */
const NOTE_HEIGHTS = [40, 40, 62, 40, 40, 78, 40, 96]

const LEVELS: { num: string; name: string; meta: string; key: LevelGroup }[] = [
  { num: '01', name: 'Cơ bản', meta: 'Một tay, năm ngón', key: 1 },
  { num: '02', name: 'Trung cấp', meta: 'Hai tay, nốt móc đơn', key: 2 },
  { num: '03', name: 'Nâng cao', meta: 'Chuyển ngón & sắc thái', key: 3 },
]

/** `--i` cho phep CSS tinh do tre cua tung phim / tung not roi. */
function lane(i: number): CSSProperties {
  return { ['--i' as string]: i } as CSSProperties
}

function Keyboard({ className = '' }: { className?: string }) {
  return (
    <div className={`hm-keys ${className}`.trim()}>
      {KEY_NAMES.map((name, i) => (
        <div key={i} className={`hm-key-w${i === KEY_NAMES.length - 1 ? ' is-last' : ''}`} style={lane(i)}>
          <span className="hm-key-name">{name}</span>
        </div>
      ))}
      {BLACK_KEYS.map((left) => (
        <div key={left} className="hm-key-b" style={{ left: `${left}%` }} />
      ))}
    </div>
  )
}

interface HomeProps {
  index: SongIndexEntry[]
  localSongs: Song[]
  go: (route: Route) => void
  onOpenImport: () => void
  onOpenSong: (id: string) => void
  onOpenPhoto: () => void
}

export function Home({ index, localSongs, go, onOpenImport, onOpenSong, onOpenPhoto }: HomeProps) {
  const [offlineReady, setOfflineReady] = useState(false)
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const worker = navigator.serviceWorker
    const sync = () => setOfflineReady(Boolean(worker.controller))
    sync()
    worker.addEventListener('controllerchange', sync)
    return () => worker.removeEventListener('controllerchange', sync)
  }, [])
  const ids = new Set<string>()
  const levels: number[] = []
  for (const s of [...index, ...localSongs]) {
    if (ids.has(s.id)) continue
    ids.add(s.id)
    levels.push(s.level ?? 1)
  }
  const songCount = levels.length

  return (
    <div className="site home">
      <SiteNav current="home" go={go} onOpenImport={onOpenImport} />

      {/* ----------------------------------------------------------------- hero */}
      <section className="hm-hero">
        <div className="hm-rise">
          <div className="hm-kicker">PHÒNG TẬP PIANO CHO BÉ</div>
          <h1>Chơi piano<br /> <em>từng nốt một.</em></h1>
          <p className="hm-lead">
            Nhìn nốt rơi, bấm phím sáng. Bài nhạc chờ bé bấm đúng rồi mới đi tiếp, để bé tự tập theo nhịp của mình.
          </p>
          <div className="hm-hero-actions">
            <button className="hm-btn-lg" onClick={() => go('player')}>
              VÀO PHÒNG LUYỆN
              <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12h14" />
                <path d="M13 5l7 7-7 7" />
              </svg>
            </button>
            <button className="hm-btn-ghost" onClick={onOpenPhoto}>
              Chụp bản nhạc
            </button>
          </div>
        </div>

        <div className="hm-rise-2">
          <div className="hm-demo" aria-hidden="true">
            <div className="hm-demo-head"><span>Âm giai Đô trưởng</span><span>Đô · Rê · Mi</span></div>
            <div className="hm-demo-lanes">
              {KEY_NAMES.map((_, i) => (
                <div key={i} className="hm-demo-lane" style={lane(i)}>
                  <i style={{ height: NOTE_HEIGHTS[i] * 0.63 }} />
                </div>
              ))}
            </div>
            <Keyboard />
          </div>
          <div className="hm-demo-foot">
            <span>Nốt rơi · phím sáng</span>
            <button className="hm-more" onClick={() => onOpenSong('thang-am-do-truong')}>
              THỬ NGAY →
            </button>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------- so lieu */}
      <section className="hm-stats">
        <div className="hm-stat">
          <div className="hm-stat-num">88</div>
          <div className="hm-stat-label">PHÍM ĐÀN ĐẦY ĐỦ</div>
        </div>
        <div className="hm-stat">
          <div className="hm-stat-num">
            {songCount || '—'}
            <i>+</i>
          </div>
          <div className="hm-stat-label">BẢN NHẠC CÓ SẴN, THÊM ĐƯỢC NỮA</div>
        </div>
        <div className="hm-stat">
          <div className="hm-stat-num">3</div>
          <div className="hm-stat-label">CHẾ ĐỘ: CHỜ · NGHE MẪU · THEO NHỊP</div>
        </div>
        <div className="hm-stat">
          <div className="hm-stat-num">
            25–150<i>%</i>
          </div>
          <div className="hm-stat-label">TỐC ĐỘ CHẬM LẠI TUỲ Ý</div>
        </div>
      </section>

      {/* ------------------------------------------------------ cach hoat dong */}
      <section className="hm-how">
        <div className="hm-kicker">CÁCH HOẠT ĐỘNG</div>
        <div className="hm-how-grid">
          <div className="hm-step">
            <div className="hm-step-num">01</div>
            <h3>Chọn bản nhạc</h3>
            <p>
              Chọn bài trong thư viện hoặc chụp bản nhạc in để tạo bài tập của riêng bé.
            </p>
            <button className="hm-more" onClick={() => go('library')}>
              MỞ THƯ VIỆN →
            </button>
          </div>
          <div className="hm-step">
            <div className="hm-step-num">02</div>
            <h3>Chơi theo phím sáng</h3>
            <p>
              Nốt rơi đúng cột phím, phím cần bấm sáng lên và bài nhạc đứng chờ. Đàn piano điện, chuột hay bàn phím máy
              tính đều chơi được.
            </p>
            <button className="hm-more" onClick={() => go('player')}>
              VÀO PHÒNG LUYỆN →
            </button>
          </div>
          <div className="hm-step">
            <div className="hm-step-num">03</div>
            <h3>Tăng tốc dần</h3>
            <p>
              Bắt đầu ở một nửa tốc độ, lặp riêng đoạn khó cho tới khi thuộc tay, rồi nhanh dần lên đúng nhịp của bài.
            </p>
            <button className="hm-more" onClick={() => go('roadmap')}>
              XEM LỘ TRÌNH →
            </button>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ lo trinh */}
      <section className="hm-path" id="lo-trinh">
        <div className="hm-fall" aria-hidden="true">
          <div className="hm-fall-area">
            {KEY_NAMES.map((_, i) => (
              <div key={`l${i}`} className="hm-fall-lane" style={lane(i)} />
            ))}
            {KEY_NAMES.map((_, i) => (
              <div
                key={`n${i}`}
                className={`hm-fall-note${i % 3 === 2 ? ' is-left' : ''}`}
                style={{ ...lane(i), height: NOTE_HEIGHTS[i] }}
              />
            ))}
          </div>
          <div className="hm-fall-line" />
          <Keyboard className="hm-fall-keys" />
        </div>
        <div>
          <div className="hm-kicker">LỘ TRÌNH RÕ RÀNG</div>
          <h2>Từ nốt đầu tiên đến bản nhạc đầu tay.</h2>
          <p>
            {songCount > 0 ? `${songCount} bản nhạc` : 'Cả kho bài'} xếp theo ba mức. Mỗi mức kết thúc bằng một bài thật
            để bé chơi trọn vẹn — lúc nào cũng biết mình đang ở đâu và bước tiếp theo là gì.
          </p>
          <div className="hm-levels">
            {LEVELS.map((lv) => {
              const n = levels.filter((l) => levelGroup(l) === lv.key).length
              return (
                <button key={lv.num} className="hm-level" onClick={() => go('roadmap')}>
                  <span className="hm-level-num">{lv.num}</span>
                  <span className="hm-level-name">{lv.name}</span>
                  <span className="hm-level-meta">
                    {lv.meta} · {n} bài
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      </section>

      {/* --------------------------------------------------------- keu goi cuoi */}
      <section className="hm-cta-band">
        <div className="hm-cta-inner">
          <h2>Ngồi vào đàn hôm nay.</h2>
          <p>Thêm vào màn hình chính trên iPad và mở ứng dụng một lần khi có mạng để chuẩn bị luyện ngoại tuyến.</p>
          {offlineReady && <p className="hm-offline-ready" role="status">✓ Đã sẵn sàng luyện ngoại tuyến</p>}
          <div className="hm-cta-actions">
            <button className="hm-btn-white" onClick={() => go('player')}>
              BẮT ĐẦU TẬP NGAY
            </button>
            <button className="hm-btn-outline" onClick={onOpenImport}>
              THÊM BÀI CỦA BÉ
            </button>
          </div>
        </div>
      </section>

      <SiteFoot go={go} />
    </div>
  )
}
