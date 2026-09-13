# Học Piano 🎹

Trang tập đàn piano **đơn giản cho bé**, chỉ tập trung vào một việc: đánh đàn.

Nốt nhạc rơi từ trên xuống đúng cột của phím đàn, phím **to rõ** có ghi tên nốt
tiếng Việt (Đô Rê Mi), và ở chế độ mặc định bài nhạc **đứng chờ tới khi bé bấm
đúng phím** rồi mới chạy tiếp — nên bé tập được một mình mà không bị bỏ lại phía sau.

Không cần cài gì, không cần đăng nhập, chạy được cả khi mất mạng.

---

## Bắt đầu

```bash
npm install
npm run dev        # mở http://localhost:5173
```

Các lệnh khác:

| Lệnh | Việc |
| --- | --- |
| `npm run dev` | chạy thử ở máy |
| `npm run build` | dựng bản chạy thật vào `dist/` |
| `npm run preview` | xem thử bản đã dựng |
| `npm test` | chạy toàn bộ 274 bài kiểm thử |
| `npm run typecheck` | kiểm tra kiểu TypeScript |
| `npm run songs` | sinh lại các bài có sẵn trong `public/songs/` |
| `npm run import -- <tệp>` | nạp một bản nhạc mới vào kho bài |

---

## Bốn trang

| Địa chỉ | Trang |
| --- | --- |
| `#/` | **Trang chủ** — giới thiệu, ba mức lộ trình, các lối vào nhanh |
| `#/thu-vien` | **Thư viện** — cả kho bài dạng bảng, có ô tìm và lọc theo mức |
| `#/lo-trinh` | **Lộ trình** — ba chặng, bài nào đã chơi xong thì tô màu |
| `#/luyen-tap` | **Phòng luyện** — nốt rơi (hoặc khuông nhạc), bàn phím to, thanh điều khiển |

Định tuyến bằng dấu `#` nên chạy được trên mọi máy chủ tĩnh (kể cả mở thẳng
`dist/index.html` bằng trình duyệt), không cần cấu hình rewrite. Thanh điều
hướng ở đầu cả bốn trang là như nhau; rời phòng luyện thì nhạc tự dừng và nhả
hết phím.

Cả bốn trang dựng theo bộ thiết kế `Trang Chu.dc.html`, `Thu Vien.dc.html`,
`Lo Trinh.dc.html`, `Piano Player.dc.html` (hệ **Modernist**: nền `#131211`,
chữ Archivo đậm, góc vuông tuyệt đối, một màu nhấn `#ec3013`). Mọi con số trên
trang đều lấy từ dữ liệu thật — số bài và độ dài đếm từ `public/songs/index.json`
cộng các bài bé tự thêm, ba mức lộ trình đếm theo `level` của từng bài, phần
trăm hoàn thành đếm theo những bài bé **thực sự chơi hết** — nên thêm bài là
trang tự đổi theo, không có con số nào viết cứng. Bản thiết kế có vài thẻ bài
"khoá" và một mục mời mua bản Pro; những phần đó bị bỏ đi vì trang này không
khoá bài nào và không bán gì.

Tiến độ lưu ngay trong trình duyệt (`src/progress.ts`), chỉ ghi khi `Player`
báo `onFinish` — tức là bé chơi hết bài thật. Muốn xoá thì bấm **ĐẶT LẠI TIẾN ĐỘ**
ở cuối trang Lộ trình.

Phông **Archivo** để sẵn trong `src/fonts/` (ba tệp `.woff2` cắt theo bảng chữ:
Việt / Latin mở rộng / Latin, giấy phép SIL OFL 1.1) chứ không gọi ra Google
Fonts, để trang vẫn đúng kiểu chữ khi mất mạng. Để trong `src/` chứ không phải
`public/` để Vite sinh đường dẫn tương đối, chạy được ở thư mục con của GitHub Pages.

---

## Cách chơi

### Ba chế độ

| Chế độ | Nghĩa là |
| --- | --- |
| **Chờ bé bấm** *(mặc định)* | Nhạc dừng ở mỗi nốt và chờ. Bấm đúng thì đi tiếp. Không bao giờ bị "trượt". |
| **Nghe mẫu** | Máy tự đánh cả bài để bé nghe trước. |
| **Theo nhịp** | Nhạc chạy đều, bé bấm theo. Có chấm điểm đúng/sai. |

Chọn **Tay phải / Tay trái / Hai tay** — tay còn lại máy sẽ tự đánh đệm.

### Bé bấm bằng gì cũng được

1. **Đàn piano điện / keyboard MIDI** — cắm cáp USB vào máy tính rồi bấm
   "Kết nối đàn" (dùng Chrome hoặc Edge). Đây là cách tốt nhất: bé tập trên
   phím đàn thật, màn hình chỉ để nhìn theo.
2. **Chuột / màn hình cảm ứng** — bấm thẳng lên phím trên màn hình (bấm được nhiều phím cùng lúc).
3. **Bàn phím máy tính** — hàng `z x c v b n m` là quãng tám dưới,
   hàng `q w e r t y u i` là quãng tám trên, phím đen ở hàng `s d g h j` và `2 3 5 6 7`.

### Phím tắt

- `Space` — chơi / dừng
- `Esc` — đóng hộp thoại

### Hai cách nhìn cùng một bài

- **Nốt rơi** *(mặc định)* — nốt rơi thẳng xuống đúng cột phím, dễ cho bé mới học.
- **Bản nhạc** — khuông nhạc như trong sách, có vạch đàn chạy theo và tự cuộn;
  bàn phím vẫn nằm dưới nhưng thu gọn lại.

Đổi qua lại bằng nút **BẢN NHẠC / NỐT RƠI** trên thanh điều khiển — bài đang chạy
không bị dừng lại.

### Dịch giọng

Nút **DỊCH GIỌNG** nâng hoặc hạ cả bài theo từng nửa cung (±12), khi bài quá cao
hoặc quá thấp so với tầm tay bé. Bài được dịch **trước khi** nạp vào bộ chơi nên
nốt rơi, khuông nhạc, phím sáng, tiếng đàn và cả phím máy tính đều đổi theo một
lượt; đang chơi tới đâu thì giữ nguyên chỗ đó.

### Màu sắc

- 🔴 cam đỏ `#ec3013` = **tay phải**, ⚪ trắng = **tay trái**
- phím **đang chờ bé bấm** sáng cam đỏ và có viền đậm
- bấm nhầm thì phím tối lại một nhịp

### Trong ⚙ Cài đặt

Nhịp chậm lại (25%–150%), tên nốt (Đô Rê Mi / C D E / ẩn), số ngón tay,
gõ nhịp, đếm vào, độ "nhìn trước", **lặp một đoạn** (chọn từ ô nhịp mấy đến ô nhịp mấy)
để tập đi tập lại chỗ khó, và bàn phím rộng 5 quãng tám.

---

## Thêm bài mới

⚙ **Cài đặt → ＋ Thêm bài** (hoặc nút **＋ THÊM BÀI** ở trang Thư viện) mở hộp thoại
có **ba cách** đưa bài vào. Bài thêm ở đây được lưu trong trình duyệt của máy đó.

### Cách 1 — Từ tệp

Kéo thả tệp vào ô, hoặc bấm để chọn. Trang đọc được:

| Đuôi tệp | Là gì | Lấy ở đâu |
| --- | --- | --- |
| `.mscz` | tệp MuseScore gốc | bấm **Lưu** trong MuseScore Studio là ra — khỏi phải xuất thêm bước nào |
| `.mscx` | cũng là tệp MuseScore, chỉ khác là chưa nén | |
| `.mxl` `.musicxml` `.xml` | MusicXML | musescore.com → **Download → MusicXML**, hoặc **Tệp → Xuất → MusicXML** |
| `.abc` | ký pháp ABC | thesession.org, abcnotation.com — cả kho dân ca miễn phí |
| `.mid` `.midi` | MIDI chuẩn | hầu hết phần mềm soạn nhạc |
| `.json` | bài đã đọc sẵn của chính trang này | nút **⭳ Tải JSON** trong hộp thoại |

Nên ưu tiên `.mscz` hoặc MusicXML: tệp MIDI không ghi **tay nào chơi nốt nào**, cũng
không ghi số ngón tay, nên trang phải tự đoán.

### Cách 2 — Từ link

Dán link trỏ **thẳng tới tệp** bản nhạc. Link trang GitHub, Gist, Dropbox và Google
Drive được tự đổi sang link tải thật.

> **musescore.com thì không tải được** — máy chủ của họ trả lỗi 403 cho mọi truy cập
> không phải trình duyệt của chính họ. Nhiều trang khác cũng không cho trang lạ đọc
> tệp của mình (CORS). Gặp trường hợp đó thì tải tệp về máy rồi dùng **Cách 1** —
> hộp thoại nói rõ khi nào là lỗi loại này.

### Cách 3 — Dán nội dung

Dán thẳng **ký pháp ABC**, MusicXML, `.mscx` hay JSON vào ô; trang tự nhận ra là loại
nào. Tiện nhất là ABC, vì cả bài chỉ vài dòng chữ:

```
X:1
T:Kìa con bướm vàng
M:4/4
L:1/4
Q:1/4=96
K:C
C D E C | C D E C | E F G2 | E F G2 |
```

Bấm **Điền ví dụ ABC** trong hộp thoại để thấy ngay ví dụ này.

### Nạp thẳng vào kho bài của trang

Dùng cách này khi muốn bài hiện sẵn cho mọi người vào trang, chứ không chỉ nằm trong
một máy:

```bash
npm run import -- ~/Downloads/ban-nhac.mscz \
  --title "Tên bài" \
  --level 2 \
  --source "https://musescore.com/user/71271952/scores/13820440"
```

Lệnh này ghi `public/songs/<mã-bài>.json` và cập nhật `public/songs/index.json`.
Nó nhận cùng những đuôi tệp kể trên. Các tuỳ chọn khác:

| Tuỳ chọn | Việc |
| --- | --- |
| `--title` / `--artist` | đặt tên bài / tác giả |
| `--id` | tự đặt mã bài (mặc định sinh từ tên) |
| `--source` | lưu link gốc để bấm "Xem bản gốc" |
| `--level 1..5` | độ khó hiện trong danh sách |
| `--no-repeats` | **không** trải dấu nhắc lại |
| `--dry` | chỉ in kết quả, không ghi tệp |

Bộ đọc nào cũng đi qua cùng một đoạn ghép bài, nên đều xử lý: nhịp lấy đà, hợp âm,
dấu nối (kể cả nối qua vạch nhịp), dấu nhắc lại + khung 1/khung 2, chùm ba, đổi tempo
giữa bài, số ngón tay, và tách tay trái/tay phải theo khuông nhạc. Riêng ABC còn đọc
dấu hoá theo giọng và điệu thức, dấu hoá tạm thời trong ô nhịp, nhịp lệch `A>B`, và
hai bè `V:1` / `V:2` (bè 1 tay phải, bè 2 tay trái).

---

## Tự viết bài bằng ký pháp gọn

Các bài có sẵn được viết trong `scripts/make-starter-songs.mjs` bằng một ký pháp rất ngắn:

```js
{
  id: 'mary-co-con-cuu-nho',
  title: 'Mary có con cừu nhỏ',
  bpm: 96,
  timeSignature: [4, 4],
  rh: `E4 D4 C4 D4  E4 E4 E4:2  D4 D4 D4:2  E4 G4 G4:2`,
  lh: `C3:4  C3:4  G2:4  C3:4`,
}
```

`C4` = nốt đen Đô quãng tám 4 · `:2` = dài 2 phách · `r` = lặng ·
`[C4 E4 G4]` = hợp âm · `@3` = ngón 3. Sửa xong chạy `npm run songs`.
Bộ sinh sẽ **báo lỗi nếu một ô nhịp thiếu hoặc thừa phách**, nên không sợ viết sai.

---

## Kiểm thử

```bash
npm test
```

- `scripts/selftest.ts` — 174 phép thử phần lõi: hình học phím đàn, đổi phách↔giây,
  cả ba chế độ chơi, lặp đoạn, gõ nhịp, đổi tốc độ, đọc MusicXML / MuseScore / ABC /
  MIDI (kể cả dấu nhắc lại, khung 1-2, dấu nối, chùm ba, nhịp lấy đà), giải nén
  `.mscz`, đổi link xem thành link tải, và kiểm tra mọi bài trong `public/songs/`.
- `scripts/uitest.ts` — 100 phép thử **cả giao diện thật** trong DOM giả (jsdom):
  mount app, kiểm tra cả bốn trang (số liệu phải khớp kho bài thật), tìm và lọc
  ở Thư viện, đếm bài từng chặng ở Lộ trình, đi qua lại giữa các trang, đổi
  khuông nhạc ↔ nốt rơi, dịch giọng, vẽ canvas, bấm nút, gõ phím, bấm chuột lên
  phím đàn, mở/đóng hộp thoại, thêm hẳn một bài mới bằng cách dán ký pháp ABC, chạy
  600 khung hình liên tục và bắt mọi lỗi lúc chạy.

Cả hai chạy tự động trên GitHub Actions ở mỗi lần push.

---

## Xuất bản

Trang đang chạy ở hai nơi:

| Nơi | Link | Cách cập nhật |
| --- | --- | --- |
| **Cloudflare Pages** | https://hoc-piano.pages.dev | `npm run deploy` |
| **GitHub Pages** | https://lktiep.github.io/hoc-piano/ | tự động mỗi lần `git push` |

**Cloudflare Pages** — cấu hình trong `wrangler.toml`, tiêu đề cache trong `public/_headers`.
Lần đầu trên máy mới cần `npx wrangler login` một lần, sau đó chỉ cần:

```bash
npm run deploy     # dựng lại rồi đẩy lên
```

**GitHub Pages** — `.github/workflows/deploy.yml` tự chạy typecheck → test → build →
xuất bản mỗi lần push lên `main`. Trong repo cần đặt **Settings → Pages → Source:
GitHub Actions** một lần duy nhất (đã đặt rồi).

Vì `vite.config.ts` đặt `base: './'` nên bản dựng chạy được ở bất kỳ thư mục con nào —
kể cả mở thẳng `dist/index.html` bằng trình duyệt, hoặc đặt lên bất kỳ máy chủ tĩnh nào.

---

## Cấu trúc mã nguồn

```
src/
  App.tsx              gắn mọi thứ lại với nhau, định tuyến #/, phím tắt, lưu cài đặt
  routes.ts            bốn trang và địa chỉ `#` của chúng
  types.ts             mô hình dữ liệu bài hát (thời gian tính bằng PHÁCH, không phải giây)
  catalog.ts           gộp kho bài có sẵn với bài tự thêm thành một danh sách chung
  progress.ts          tiến độ thật của bé, lưu trong trình duyệt
  site.css             nền chung của các trang giới thiệu (thanh điều hướng, chân trang)
  styles.css           giao diện phòng luyện
  home.css             trang chủ (lớp `hm-`)
  library.css          thư viện (lớp `lb-`)
  roadmap.css          lộ trình (lớp `rm-`)
  fonts/               phông Archivo cắt sẵn, dùng ngoại tuyến
  engine/
    timeline.ts        đổi phách ↔ giây, có bản đồ tempo và vạch nhịp
    player.ts          bộ chơi: cổng nốt, chờ bấm đúng, chấm điểm, lặp đoạn
  audio/
    piano.ts           tiếng piano tổng hợp bằng Web Audio (không cần tệp mẫu)
    metronome.ts       tiếng gõ nhịp
  music/
    notes.ts           tên nốt, phím đen/trắng
    layout.ts          hình học bàn phím — dùng chung cho vẽ và cho việc bấm
    musicxml.ts        đọc MusicXML (và phần ghép bài dùng chung cho mọi bộ đọc)
    mscz.ts            đọc tệp MuseScore gốc (.mscz / .mscx)
    abc.ts             đọc ký pháp ABC
    midiFile.ts        đọc tệp MIDI chuẩn
    importSong.ts      đoán định dạng, giải nén .mxl/.mscz, kiểm tra hợp lệ
    fetchScore.ts      tải bản nhạc từ link, đổi link xem thành link tải
  input/
    webmidi.ts         đàn piano điện qua Web MIDI
    keymap.ts          bàn phím máy tính
  components/
    SiteNav.tsx        thanh điều hướng + chân trang dùng chung cho cả bốn trang
    Home.tsx           trang chủ — số liệu và lộ trình lấy từ kho bài thật
    Library.tsx        thư viện — bảng cả kho bài, có tìm và lọc theo mức
    Roadmap.tsx        lộ trình ba chặng, tô màu theo bài đã chơi xong
    Stage.tsx          MỘT canvas vẽ cả nốt rơi lẫn bàn phím (khớp cột tuyệt đối, 60fps)
    Sheet.tsx          khuông nhạc (SVG) cho cách nhìn "Bản nhạc"
    Controls.tsx       thanh điều khiển + bảng cài đặt
    SongPicker.tsx     chọn bài
    ImportDialog.tsx   thêm bài: từ tệp, từ link, hoặc dán nội dung
    HelpDialog.tsx     hướng dẫn
public/songs/          kho bài (JSON) + index.json
scripts/               sinh bài mẫu, nạp bản nhạc, kiểm thử
```

Các bài có sẵn đều là dân ca / nhạc cổ điển thuộc phạm vi công cộng.
