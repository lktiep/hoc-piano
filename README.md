# Học Piano 🎹

Trang tập đàn piano **đơn giản cho bé**, chỉ tập trung vào một việc: đánh đàn.

Nốt nhạc rơi từ trên xuống đúng cột của phím đàn, phím **to rõ** có ghi tên nốt
tiếng Việt (Đô Rê Mi), và ở chế độ mặc định bài nhạc **đứng chờ tới khi bé bấm
đúng phím** rồi mới chạy tiếp — nên bé tập được một mình mà không bị bỏ lại phía sau.

Ứng dụng chạy trong trình duyệt, không cần đăng nhập. Bản dựng chạy được ngoại tuyến sau khi đã mở lần đầu qua HTTPS hoặc localhost.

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
| `npm test` | chạy kiểm thử phần lõi và giao diện |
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

Định tuyến bằng dấu `#` nên chạy được trên máy chủ tĩnh, kể cả trong thư mục con trên GitHub Pages, mà không cần cấu hình rewrite. Thanh điều
hướng ở đầu cả bốn trang là như nhau; rời phòng luyện thì nhạc tự dừng và nhả
hết phím.

Trang chủ giới thiệu nốt rơi và mở nhanh luồng chụp bản nhạc. Cả bốn trang dùng
chung bảng màu xanh lá và kem. Số bài, trình độ và tiến độ vẫn lấy từ kho bài,
bài tự thêm và các lượt chơi đã hoàn thành.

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
- **Bản nhạc** — khuông nhạc có vạch theo dõi và tự cuộn. Tên và quãng tám như Đô4, Rê4 hiện dưới khuông của từng tay; các nốt đánh cùng lúc được xếp theo cột. Bàn phím thu gọn nằm phía dưới.

Đổi qua lại bằng nút **BẢN NHẠC / NỐT RƠI** trên thanh điều khiển — bài đang chạy
không bị dừng lại.

### Dịch giọng

Nút **DỊCH GIỌNG** nâng hoặc hạ cả bài theo từng nửa cung (±12), khi bài quá cao
hoặc quá thấp so với tầm tay bé. Bài được dịch **trước khi** nạp vào bộ chơi nên
nốt rơi, khuông nhạc, phím sáng, tiếng đàn và cả phím máy tính đều đổi theo một
lượt; đang chơi tới đâu thì giữ nguyên chỗ đó.

### Màu sắc

- Xanh bạc hà cho **tay phải**, vàng cho **tay trái**.
- Phím **đang chờ bé bấm** sáng xanh bạc hà và có viền.
- Bấm nhầm thì phím nháy màu đỏ.

### Trong ⚙ Cài đặt

Nhịp chậm lại (25%–150%), tên nốt (Đô Rê Mi / C D E / ẩn), số ngón tay,
gõ nhịp, đếm vào, độ "nhìn trước", **lặp một đoạn** (chọn từ ô nhịp mấy đến ô nhịp mấy)
để tập đi tập lại chỗ khó, và bàn phím rộng 5 quãng tám.

---

## Thêm bài mới

⚙ **Cài đặt → ＋ Thêm bài** (hoặc nút **＋ THÊM BÀI** ở trang Thư viện) mở hộp thoại
có **bốn cách** đưa bài vào. Bài thêm ở đây được lưu trong trình duyệt của máy đó.

### Cách 1 — Chụp ảnh hoặc chọn ảnh

1. Mở **Chụp bản nhạc** ở Trang chủ hoặc **Thêm bài → Từ ảnh**.
2. Chụp bằng camera hoặc chọn một ảnh JPEG/PNG. Chụp một trang nhạc in rõ, đặt
   camera song song với mặt giấy, để đủ khoá nhạc và năm dòng mỗi khuông.
3. Để ứng dụng tìm khuông đơn hoặc đôi, hoặc chọn khoá Fa cho khuông đơn tay trái. Chọn giọng và số chỉ
   nhịp. Bấm **Đọc nốt từ ảnh**.
4. Đối chiếu ảnh và sửa cao độ, tay chơi, phách bắt đầu hoặc độ dài từng nốt. Các
   nốt có cùng phách bắt đầu sẽ rơi đồng thời. Đặt tên và BPM rồi chọn **Lưu và mở bản nhạc** hoặc **Lưu và luyện nốt rơi**. Dùng **Tải JSON** để giữ thêm một bản sao trong Tệp.

Bộ đọc ảnh dùng các quy tắc xử lý ảnh trong Web Worker: chỉnh nghiêng nhẹ, tìm
khuông, tìm đầu nốt và quy đổi vị trí sang cao độ. Ảnh chỉ tồn tại trong phiên
nhập bài và được xử lý trên máy, không cần AI, model hay máy chủ. Bản đầu phù
hợp với bản in đơn giản, rõ nét. Hãy kiểm tra kỹ nốt móc, hợp âm, dấu lặng, dấu
hoá tạm thời, dấu nối và đoạn nhắc lại. Có thể chỉnh bản nháp bằng cách thêm,
sửa hoặc xoá nốt trực tiếp trên khuông cạnh ảnh gốc. Với bản phức tạp, MusicXML giữ được nhiều
thông tin ký âm hơn ảnh chụp.

Bản dựng dùng phông Bravura đi kèm ứng dụng cho đầu nốt, móc và dấu lặng.
Bộ đọc so khớp hình in theo đơn vị khe khuông, kiểm tra dấu hóa trong từng ô,
đầu nét luyến/nối, chấm dôi, nhóm móc và số liên. Phần duyệt cho sửa cao độ,
trường độ, ngón tay và các ký hiệu biểu cảm. Dấu pedal và sắc thái được ghi
trên khuông. Với nhiều bè đan nhau, dấu chuyển đoạn, hoặc nét nối qua dòng,
hãy đối chiếu ảnh trước khi lưu bài.

#### Dùng trên iPad khi không có mạng

Mở bản dựng qua HTTPS trong Safari, chọn **Chia sẻ → Thêm vào màn hình chính**,
rồi mở ứng dụng từ biểu tượng mới trong lúc có mạng. Khi Trang chủ báo
**Đã sẵn sàng luyện ngoại tuyến**, ứng dụng đã tải phông chữ, bộ nhận dạng và kho
bài mẫu. Bài tự thêm lưu trên thiết bị trong ứng dụng, kể cả sau khi đóng và mở
lại. Xoá dữ liệu trang có thể xoá thư viện, nên dùng **Tải JSON** cho bài cần giữ
và nhập lại qua thẻ **Từ tệp** khi cần.

### Cách 2 — Từ tệp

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

### Cách 3 — Từ link

Dán link trỏ **thẳng tới tệp** bản nhạc. Link trang GitHub, Gist, Dropbox và Google
Drive được tự đổi sang link tải thật.

> **musescore.com thì không tải được** — máy chủ của họ trả lỗi 403 cho mọi truy cập
> không phải trình duyệt của chính họ. Nhiều trang khác cũng không cho trang lạ đọc
> tệp của mình (CORS). Gặp trường hợp đó thì tải tệp về máy rồi dùng **Từ tệp** —
> hộp thoại nói rõ khi nào là lỗi loại này.

### Cách 4 — Dán nội dung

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

- `scripts/selftest.ts` — 176 phép thử phần lõi: hình học phím đàn, đổi phách↔giây,
  cả ba chế độ chơi, lặp đoạn, gõ nhịp, đổi tốc độ, đọc MusicXML / MuseScore / ABC /
  MIDI (kể cả dấu nhắc lại, khung 1-2, dấu nối, chùm ba, nhịp lấy đà), giải nén
  `.mscz`, đổi link xem thành link tải, nhận dạng ảnh ngoại tuyến, và kiểm tra mọi bài trong `public/songs/`.
- `scripts/uitest.ts` — Kiểm thử **cả giao diện thật** trong DOM giả (jsdom):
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

Vì `vite.config.ts` đặt `base: './'` nên bản dựng chạy ở thư mục con của máy chủ tĩnh.
Để kiểm tra ngoại tuyến tại máy, chạy `npm run build` rồi `npm run preview`.
Lệnh `npm run build` sinh service worker theo đúng nội dung của từng bản dựng.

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
    photoScore.ts      nhận dạng khuông và nốt từ ảnh, chạy trong photoScore.worker.ts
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
    ImportDialog.tsx   thêm bài từ ảnh, tệp, link hoặc nội dung dán
    PhotoImport.tsx   chụp hoặc chọn ảnh, sửa nốt, xuất JSON
    HelpDialog.tsx     hướng dẫn
public/songs/          kho bài (JSON) + index.json
scripts/               sinh bài mẫu, chuẩn bị bản dựng ngoại tuyến, nạp bài, kiểm thử
```

Các bài có sẵn đều là dân ca / nhạc cổ điển thuộc phạm vi công cộng.
