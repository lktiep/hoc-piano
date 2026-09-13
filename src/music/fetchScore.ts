/**
 * Tai ban nhac tu mot duong link.
 *
 * Chi tai duoc link tro THANG toi tep (.mxl, .musicxml, .mscz, .mid, .abc...)
 * va may chu do phai cho phep trang khac doc (CORS). GitHub, Dropbox, hoac may
 * chu rieng thi duoc; MuseScore.com thi khong — trang do chan moi truy cap
 * khong phai trinh duyet cua chinh no, nen van phai tai tep ve roi keo tha.
 */

export interface FetchedScore {
  bytes: Uint8Array
  /** ten tep doan tu link, dung de dat ten bai */
  name: string
  url: string
}

/** Link xem tren web -> link tai thang tep. */
export function normalizeScoreUrl(raw: string): string {
  const input = raw.trim()
  let u: URL
  try {
    u = new URL(input)
  } catch {
    throw new Error('Link không hợp lệ. Link phải bắt đầu bằng https://')
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    throw new Error('Link phải bắt đầu bằng https://')
  }

  // github.com/<chu>/<kho>/blob/<nhanh>/<duong-dan>  ->  raw.githubusercontent.com
  if (u.hostname === 'github.com') {
    const m = u.pathname.match(/^\/([^/]+)\/([^/]+)\/blob\/(.+)$/)
    if (m) return `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}`
  }

  // gist.github.com/<chu>/<ma>  ->  ban tho
  if (u.hostname === 'gist.github.com' && !u.pathname.includes('/raw')) {
    return `https://gist.githubusercontent.com${u.pathname.replace(/\/$/, '')}/raw`
  }

  // Dropbox: ?dl=0 la trang xem, phai doi sang may chu tai tep
  if (u.hostname.endsWith('dropbox.com')) {
    u.hostname = 'dl.dropboxusercontent.com'
    u.searchParams.delete('dl')
    u.searchParams.set('dl', '1')
    return u.toString()
  }

  // drive.google.com/file/d/<ma>/view  ->  link tai
  if (u.hostname === 'drive.google.com') {
    const m = u.pathname.match(/\/file\/d\/([^/]+)/)
    if (m) return `https://drive.google.com/uc?export=download&id=${m[1]}`
  }

  return u.toString()
}

/** Ten tep doan tu link, de dat ten bai khi ban nhac khong ghi ten. */
export function nameFromUrl(url: string): string {
  try {
    const path = new URL(url).pathname
    const last = decodeURIComponent(path.split('/').filter(Boolean).pop() ?? '')
    return last || 'ban-nhac'
  } catch {
    return 'ban-nhac'
  }
}

export async function fetchScore(rawUrl: string): Promise<FetchedScore> {
  const url = normalizeScoreUrl(rawUrl)
  const host = new URL(url).hostname

  if (/(^|\.)musescore\.com$/.test(host)) {
    throw new Error(
      'MuseScore.com không cho tải bản nhạc từ nơi khác. Hãy bấm Download trên trang đó (hoặc mở bằng MuseScore Studio) rồi kéo tệp vào ô bên trên.',
    )
  }

  let res: Response
  try {
    res = await fetch(url, { cache: 'no-cache', redirect: 'follow' })
  } catch {
    throw new Error(
      `Không tải được từ ${host}. Máy chủ đó không cho trang khác đọc tệp (CORS). Hãy tải tệp về máy rồi kéo thả vào ô bên trên.`,
    )
  }
  if (!res.ok) {
    throw new Error(`Không tải được (lỗi ${res.status}). Kiểm tra lại link, hoặc tải tệp về rồi kéo thả vào ô bên trên.`)
  }

  const bytes = new Uint8Array(await res.arrayBuffer())
  if (bytes.length === 0) throw new Error('Link trả về tệp rỗng.')

  // Nhieu trang tra ve trang HTML thay vi tep — bao cho ro thay vi de bo doc XML bao loi kho hieu
  const head = new TextDecoder().decode(bytes.slice(0, 400)).trim().toLowerCase()
  if (head.startsWith('<!doctype html') || head.startsWith('<html')) {
    throw new Error('Link này trả về một trang web chứ không phải tệp bản nhạc. Hãy dùng link tải thẳng tệp.')
  }

  return { bytes, name: nameFromUrl(url), url }
}
