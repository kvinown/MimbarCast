# MimbarCast V1 — Dokumen Konteks Teknis & Audit Arsitektur

Dokumen ini disusun berdasarkan audit langsung (*read-only*) terhadap seluruh kode sumber aktual di repository **MimbarCast V1**. Dokumen ini ditujukan sebagai referensi teknis yang akurat bagi perancangan **MimbarCast V2**.

---

## 1. Ringkasan Teknis & Tech Stack Aktual

### 1.1 Runtime & Dependensi (`package.json`)
- **Nama Paket**: `mimbarcast` (`v1.0.0`, lisensi `ISC`)
- **Entry Point**: `server.js` (`main` dan `bin`)
- **Runtime Lingkungan Saat Audit**: Node.js `v24.22.0`, npm `11.19.1` *(catatan: `README.md` mencantumkan syarat minimum Node.js v16+)*
- **Paradigma**: Monolith Node.js + Express + Socket.IO dengan frontend Vanilla HTML/CSS/JS tanpa bundler frontend (tanpa React/Vue/Vite/Webpack).

#### Dependencies (`package.json`)
| Paket | Versi (`package.json`) | Fungsi Aktual di Kode |
| :--- | :--- | :--- |
| `express` | `^5.2.1` | HTTP server statis untuk folder `public/` dan endpoint `GET /api/alkitab`. |
| `socket.io` | `^4.8.3` | Server WebSocket real-time antara Display dan Remote, sekaligus menyajikan `/socket.io/socket.io.js`. |
| `csv-parser` | `^3.2.1` | Hanya dipakai oleh script utilitas offline `scripts/convertCsv.js` untuk mengonversi `data/tb.csv` menjadi `data/alkitab-tb.json`. Tidak dipakai oleh `server.js` saat runtime. |

#### DevDependencies (`package.json`)
| Paket | Versi (`package.json`) | Fungsi Aktual di Kode |
| :--- | :--- | :--- |
| `nodemon` | `^3.1.14` | Auto-reload server saat development (`npm run dev`). |
| `socket.io-client` | `^4.8.4` | Digunakan oleh script pengujian E2E `scripts/test-e2e.js`. |

### 1.2 NPM Scripts, Launcher, & Packaging
- **NPM Scripts (`package.json`)**:
  - `"start"`: `node server.js`
  - `"dev"`: `nodemon server.js`
  - `"test"`: `"echo \"Error: no test specified\" && exit 1"` *(placeholder; pengujian E2E aktual ada di `scripts/test-e2e.js` dan dijalankan manual via `node scripts/test-e2e.js`)*
- **File Launcher (`start-mimbarcast.bat`)**:
  - Menampilkan banner CLI, menjadwalkan pembukaan browser ke `http://localhost:3000` setelah 2 detik (`timeout /t 2 /nobreak >nul && start http://localhost:3000`), lalu mengeksekusi `node server.js` dengan `pause` di akhir.
  - Tidak menyertakan `cd /d "%~dp0"`, sehingga harus dieksekusi dengan *working directory* di root project.
- **Konfigurasi Build/Packaging (`package.json`)**:
  - Terdapat blok `"pkg": { "assets": ["public/**/*", "data/**/*"] }` serta entri `*.exe` di `.gitignore`, yang menunjukkan rencana packaging ke executable Windows menggunakan `pkg`. Namun, paket `pkg` **tidak tercantum** di `dependencies`/`devDependencies` dan tidak ada script build `.exe` di `package.json`.
- **Aset Frontend Offline (`public/js/`)**:
  - **Fabric.js `5.3.0`** (`public/js/fabric.min.js`, 311.096 bytes) — library kanvas interaktif di Display dan Remote.
  - **QRCodeJS** (`public/js/qrcode.min.js`, 19.927 bytes) — generator QR Code client-side di layar proyektor (`main.js`).
  - **Socket.IO Client** (`/socket.io/socket.io.js`) — disajikan otomatis oleh server Socket.IO.
  - **Tanpa CDN eksternal**: seluruh aset berjalan 100% lokal offline.

### 1.3 Konfigurasi Server (`server.js`)
- **Port**: Hardcoded `const PORT = 3000;` (tidak membaca `process.env.PORT`).
- **Binding Host**: `server.listen(PORT, ...)` tanpa argumen hostname (mendengarkan di semua interface jaringan yang tersedia pada OS).
- **Deteksi IP LAN (`getLocalIpAddress()`)**: Melakukan iterasi `os.networkInterfaces()`, lalu mengembalikan alamat pertama yang memenuhi `alias.family === "IPv4" && alias.address !== "127.0.0.1" && !alias.internal`. Fallback ke `"localhost"` jika tidak ditemukan.
- **URL Remote (`REMOTE_URL`)**: `http://${LOCAL_IP}:${PORT}/remote.html` — dihitung **satu kali saat server start** dan dikirim ke client melalui event `server-info` untuk dirender menjadi QR Code di Display (`index.html`).

---

## 2. Struktur Folder & Peta File

### 2.1 Pohon Direktori Project (tanpa `node_modules` dan `.git`)
```text
MimbarCast/
├── .gitattributes
├── .gitignore
├── package.json
├── package-lock.json
├── README.md
├── server.js
├── start-mimbarcast.bat
├── data/
│   ├── alkitab-tb.json
│   └── tb.csv
├── public/
│   ├── index.html
│   ├── remote.html
│   ├── css/
│   │   └── style.css
│   └── js/
│       ├── fabric.min.js
│       ├── main.js
│       ├── qrcode.min.js
│       └── remote.js
└── scripts/
    ├── convertCsv.js
    └── test-e2e.js
```

### 2.2 Peta File & Tanggung Jawab

| File | Baris (Kira-kira) | Ukuran | Tanggung Jawab Utama |
| :--- | :--- | :--- | :--- |
| `server.js` | 100 | 3,6 KB | HTTP server Express, static file server `public/`, loader `data/alkitab-tb.json` ke RAM, endpoint `/api/alkitab`, deteksi IP LAN, serta relay & state holder Socket.IO. |
| `public/index.html` | 83 | 2,6 KB | Markup layar proyektor (Display): tombol QR & tema, `#idle-screen`, `#alkitab-screen` (+ `#projector-bible-canvas`), `#canvas-screen` (`#projector-canvas`), `#laser-pointer`, `#blackout-overlay`, `#qr-modal`. |
| `public/js/main.js` | 217 | 6,6 KB | Logika sisi Display/Proyektor: tema gelap/terang proyektor, render QR Code, listener event Socket.IO, sinkronisasi Fabric.js kanvas proyektor, live-draw ke `contextTop`, laser pointer, blackout, dan overlay Alkitab. |
| `public/remote.html` | 476 | 11,5 KB | Markup antarmuka pengendali (Remote) di tablet/HP: header navigasi, tab Alkitab (sidebar PL/PB + daftar pasal + ayat + floating toolbar anotasi), tab Whiteboard (toolbar kiri + bar multi-slide + action bar + kanvas), modal Bookmark, modal Pencarian, popup Shapes. |
| `public/js/remote.js` | 1.300 | 36,9 KB | Seluruh logika sisi Remote (monolitik): tab switcher, blackout toggle, bookmark manager, Bible viewer + pencarian + highlight + scroll sync, Bible 2D canvas overlay, Whiteboard multi-slide Fabric.js, pen/stabilo/laser/shapes/text/eraser, gestur 2 jari, dan Undo/Redo stack. |
| `public/css/style.css` | 929 | 17,6 KB | Styling gabungan untuk Display (`#app`, `.proj-verse-row`, `.blackout-screen`, `.laser-dot`, `#qr-modal`) dan Remote (`#remote-app`, `.sidebar-tools`, `.multi-slide-bar`, `#tab-alkitab`, modal, media query `< 768px`). |
| `public/js/fabric.min.js` | 1 (minified) | 311,1 KB | Library Fabric.js v5.3.0 (bundel lokal offline). |
| `public/js/qrcode.min.js` | 1 (minified) | 19,9 KB | Library QRCodeJS (bundel lokal offline). |
| `data/tb.csv` | 31.103 | 5,25 MB | Data mentah Alkitab Terjemahan Baru format CSV (`id,kitab,pasal,ayat,firman`). |
| `data/alkitab-tb.json` | ~90.000+ | 7,33 MB | Database Alkitab TB terstruktur JSON (66 kitab, 1.189 pasal, 31.102 ayat) hasil konversi `convertCsv.js`. |
| `scripts/convertCsv.js` | 170 | 4,3 KB | Utilitas CLI untuk mengonversi `data/tb.csv` menjadi `data/alkitab-tb.json` dengan mapping singkatan ke nama kitab lengkap PL (39) dan PB (27). |
| `scripts/test-e2e.js` | 199 | 8,0 KB | Script uji End-to-End (HTTP endpoints + Socket.IO handshake, blackout, bookmarks, laser, bible overlay, canvas sync). Membutuhkan server sudah berjalan di port 3000. |
| `start-mimbarcast.bat` | 17 | 457 B | Launcher Windows 1-klik untuk membuka `http://localhost:3000` dan menjalankan `node server.js`. |
| `package.json` | 29 | 545 B | Manifest proyek, dependencies, npm scripts, dan konfigurasi `pkg` aset. |
| `README.md` | 134 | 8,0 KB | Dokumentasi pengguna akhir (fitur, hotspot offline, cara pakai, troubleshooting). |

---

## 3. Arsitektur Sistem & Alur Sinkronisasi Real-Time

### 3.1 Topologi Komunikasi
```text
[Remote: /remote.html] <---(Socket.IO WebSocket)---> [Server: server.js :3000] <---(Socket.IO WebSocket)---> [Display: /index.html]
        |                                                       ^
        +---(HTTP GET /api/alkitab sekali saat startup)---------+
```
- **Server (`server.js`)** berperan sebagai static server, penyedia API Alkitab (`alkitabData` di RAM), serta *message broker* Socket.IO.
- **Display (`index.html` + `main.js`)** bersifat *passive receiver* (tidak memancarkan event kontrol ke server, hanya menerima dan merender state).
- **Remote (`remote.html` + `remote.js`)** bersifat *active controller* yang menginisiasi perubahan state dan mengirimkannya ke server.

### 3.2 HTTP Routes & Static Files (`server.js`)
| Method & Path | Sumber / Handler | Keterangan |
| :--- | :--- | :--- |
| `GET /` (dan `/*`) | `express.static(path.join(__dirname, "public"))` | Menyajikan `public/index.html`, `remote.html`, `css/style.css`, `js/*.js`. |
| `GET /socket.io/socket.io.js` | Middleware internal `socket.io` | Menyajikan library Socket.IO client ke browser Display dan Remote. |
| `GET /api/alkitab` | `res.json(alkitabData)` | Mengembalikan seluruh isi `data/alkitab-tb.json` (~7,33 MB) dari memori server. |

### 3.3 Inventaris Lengkap Event Socket.IO

| Nama Event | Arah Komunikasi | Mekanisme Server | Struktur Payload JSON Aktual | Fungsi |
| :--- | :--- | :--- | :--- | :--- |
| `server-info` | `Server -> Client` | `socket.emit` saat `connection` | `"http://192.168.1.13:3000/remote.html"` (string) | Mengirim URL remote berbasis IP LAN ke proyektor untuk pembuatan QR Code. |
| `sync-state` | `Server -> Client` / `All` | `socket.emit` saat connect & `io.emit` saat `change-screen` | `{ "mode": "idle" \| "alkitab" \| "canvas", "data": null \| { "title": "Kejadian 1", "versesHtml": "<div class=\"proj-verse-row\"...>" } }` | Mengganti layar aktif di proyektor (`#idle-screen`, `#alkitab-screen`, atau `#canvas-screen`) beserta konten HTML ayat. |
| `change-screen` | `Remote -> Server` | Menyimpan `currentScreenState = newState`, lalu `io.emit("sync-state", ...)` | `{ "mode": "alkitab", "data": { "title": "...", "versesHtml": "..." } }` atau `{ "mode": "canvas" }` | Dipanggil dari Remote saat berpindah tab (`switchTab`), memilih pasal (`sendAlkitabToProjector`), atau menekan `btn-show-canvas`. |
| `blackout-toggle` | `Remote -> Server` | Mengubah `isBlackout`, lalu `io.emit("blackout-state", isBlackout)` | `true` \| `false` (boolean; jika bukan boolean, di-toggle `!isBlackout`) | Mengaktifkan/menonaktifkan mode layar hitam penuh di proyektor. |
| `blackout-state` | `Server -> All` | `socket.emit` saat connect & `io.emit` saat `blackout-toggle` | `true` \| `false` | Memerintahkan Display menampilkan/menyembunyikan `#blackout-overlay` dan memperbarui label tombol di Remote. |
| `bookmarks-update` | `Remote -> Server` | Menyimpan `sermonBookmarks = list \|\| []`, lalu `io.emit("bookmarks-sync", ...)` | `[{ "title": "Kejadian 1:1", "preview": "Pada mulanya...", "kitab": "Kejadian", "pasal": 1, "ayat": 1, "isPL": true }]` | Mengirim pembaruan daftar ayat khotbah (tambah/hapus) ke server. |
| `bookmarks-sync` | `Server -> All` | `socket.emit` saat connect & `io.emit` saat `bookmarks-update` | Array objek bookmark (lihat atas) | Menyinkronkan daftar bookmark ke seluruh Remote yang terhubung. |
| `canvas-sync` | `Remote -> Server -> Broadcast` | `socket.broadcast.emit` | `{ "json": { /* Fabric.js toJSON() */ }, "width": 800, "height": 600, "zoom": 1, "vpt": [1,0,0,1,0,0], "bgTheme": "blackboard" \| "whiteboard" }` | Mengirim seluruh state objek kanvas whiteboard, dimensi, zoom, viewportTransform, dan tema papan ke proyektor. |
| `canvas-clear` | `Remote -> Server -> Broadcast` | `socket.broadcast.emit` | *(tanpa payload)* | Menghapus seluruh objek di `#projector-canvas` (`canvas.clear()`). |
| `live-draw` | `Remote -> Server -> Broadcast` | `socket.broadcast.emit` | `{ "x": 120.5, "y": 240.2, "color": "#e74c3c", "width": 7, "isStart": true \| false }` | Mengirim titik koordinat goresan pena/stabilo secara real-time saat jari/mouse digeser (digambar langsung ke `canvas.contextTop` proyektor). |
| `live-draw-end` | `Remote -> Server -> Broadcast` | `socket.broadcast.emit` | *(tanpa payload)* | Mengakhiri goresan live dan membersihkan `canvas.contextTop` proyektor (`canvas.clearContext(liveCtx)`). |
| `laser-point` | `Remote -> Server -> Broadcast` | `socket.broadcast.emit` | `{ "x": 0.42, "y": 0.85 }` *(koordinat ternormalisasi)* | Memunculkan & memindahkan titik `#laser-pointer` pada proyektor. |
| `laser-end` | `Remote -> Server -> Broadcast` | `socket.broadcast.emit` | *(tanpa payload)* | Menyembunyikan `#laser-pointer` di proyektor saat sentuhan dilepas. |
| `bible-overlay-sync` | `Remote -> Server -> Broadcast` | `socket.broadcast.emit` | `{ "image": "data:image/png;base64,..." }` | Mengirim gambar PNG transparan hasil coretan di atas Alkitab untuk dirender di `#projector-bible-canvas`. |
| `bible-overlay-clear` | `Remote -> Server -> Broadcast` | `socket.broadcast.emit` | *(tanpa payload)* | Menghapus `#projector-bible-canvas` di proyektor. |
| `alkitab-scroll` | `Remote -> Server -> Broadcast` | `socket.broadcast.emit` | `0.35` *(number `0..1`, rasio `scrollTop / scrollMax`)* | Menyinkronkan posisi scroll daftar ayat secara proporsional di proyektor. |
| `alkitab-highlight` | `Remote -> Server -> Broadcast` | `socket.broadcast.emit` | `16` \| `null` *(nomor ayat atau null)* | Memberi sorotan `.highlighted` pada baris ayat `#proj-verse-${verseNum}` dan memanggil `scrollIntoView` di proyektor. |

### 3.4 Mekanisme Sinkronisasi Awal Saat Connect / Reconnect
Saat client baru terhubung (`io.on("connection")`), `server.js` **hanya** mengirim 4 event berikut secara langsung ke socket tersebut:
1. `server-info` (`REMOTE_URL`)
2. `sync-state` (`currentScreenState`: `{ mode, data }`)
3. `blackout-state` (`isBlackout`)
4. `bookmarks-sync` (`sermonBookmarks`)

**State yang TIDAK disinkronkan ulang oleh server saat reconnect/refresh Display:**
- State kanvas whiteboard terakhir (`canvas-sync`)
- Highlight ayat aktif (`alkitab-highlight`) dan posisi scroll (`alkitab-scroll`)
- Coretan overlay di atas Alkitab (`bible-overlay-sync`)

Jika layar proyektor di-refresh saat sedang menampilkan Whiteboard atau Alkitab dengan coretan, proyektor akan mendapatkan `mode` terakhir, tetapi kanvas whiteboard, highlight ayat, dan coretan overlay akan tampil **kosong** sampai Remote memicu update baru (misalnya klik `🚀 Tampilkan ke Layar` atau berpindah tab/pasal).

---

## 4. Inventaris Fitur V1 (Implementasi Aktual vs README)

### 4.1 Alkitab Digital
- **Skema `data/alkitab-tb.json`**:
  - Ukuran file: **7.334.518 bytes (~7,33 MB)**
  - Total isi aktual: **39 kitab Perjanjian Lama**, **27 kitab Perjanjian Baru** (66 kitab), **1.189 pasal**, **31.102 ayat**.
  - Contoh struktur 1 entri:
    ```json
    {
      "versi": "Terjemahan Baru (TB)",
      "perjanjian_lama": [
        {
          "nama": "Kejadian",
          "singkatan": "Kej",
          "pasal": [
            {
              "nomor": 1,
              "ayat": [
                {
                  "nomor": 1,
                  "firman": "Pada mulanya Allah menciptakan langit dan bumi."
                }
              ]
            }
          ]
        }
      ],
      "perjanjian_baru": [ /* 27 kitab dengan struktur identik */ ]
    }
    ```
- **Loading ke RAM**:
  - Di server (`server.js` baris 17–23): `fs.readFileSync(alkitabPath, "utf-8")` + `JSON.parse()` dieksekusi sinkron sekali saat startup ke variabel global `alkitabData`.
  - Di client (`remote.js` `fetchAlkitab()`): memanggil `fetch("/api/alkitab")`, menyimpan `data.perjanjian_lama` ke `dbPL` dan `data.perjanjian_baru` ke `dbPB`, lalu otomatis memilih `dbPL[0]` (Kejadian Pasal 1) dan memancarkan `change-screen` ke proyektor.
- **Pencarian Kata Kunci (`executeSearch(keyword)`)**:
  - Linear scan case-insensitive (`ayat.firman.toLowerCase().includes(keyword.toLowerCase())`) di seluruh `dbPL` dan `dbPB` pada browser Remote.
  - Hasil dibatasi maksimal 100 entri (`results.slice(0, 100)`).
  - Menyorot kata cocok dengan `new RegExp(\`(${keyword})\`, "gi")` dan tag `<mark class="search-highlight">`.
  - Mengklik hasil pencarian menutup modal, memicu klik tab `PL`/`PB`, memilih kitab & pasal, lalu `setTimeout(..., 100)` memicu klik pada `#verse-${ayat}` dan mengatur `versesDisplay.scrollTop`.
- **Highlight & Auto-Scroll**:
  - Klik `.verse-row` di Remote men-toggle `currentHighlightedVerse` dan mengirim `alkitab-highlight`. Proyektor menambahkan class `.highlighted` pada `#proj-verse-${verseNum}` dan memanggil `target.scrollIntoView({ behavior: "smooth", block: "center" })`.
  - Event `scroll` pada `#verses-display` menghitung `versesDisplay.scrollTop / scrollMax` dan memancarkan `alkitab-scroll`. Proyektor menghitung `(container.scrollHeight - container.clientHeight) * percent` dan memanggil `container.scrollTo({ top: scrollAmount, behavior: "smooth" })`.
  - **Catatan penting**: Pada `remote.js` fungsi `sendAlkitabToProjector()` merakit string HTML `<div class="proj-verse-row"...>` di sisi Remote dan mengirimkannya lewat payload `change-screen` untuk disuntik ke `innerHTML` proyektor.

### 4.2 Anotasi Overlay di Atas Teks Alkitab
- **Implementasi Teknis**:
  - Menggunakan **HTML5 `<canvas>` 2D native** (bukan Fabric.js) pada kedua sisi: `#remote-bible-canvas` di Remote dan `#projector-bible-canvas` di Display.
  - Keduanya diposisikan `position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: 50; pointer-events: none;`.
  - Saat `setBibleAnnotMode(true)` aktif di Remote, `#remote-bible-canvas` diberi class `.drawing-active` (`pointer-events: auto`) dan menampilkan floating toolbar `#bible-annot-toolbar`.
- **Alat & Pemetaan Koordinat**:
  - Alat: `Pen` (`lineWidth: 4`, `lineCap: "round"`) dan `Stabilo` (`hexToRgba(color, 0.35)`, `lineWidth: 22`, `lineCap: "square"`). Warna tersedia: Kuning (`#f1c40f`), Merah (`#e74c3c`), Hijau (`#2ecc71`).
  - Koordinat digambar secara lokal pada `#remote-bible-canvas` menggunakan `clientX - rect.left`, `clientY - rect.top`.
  - **Sinkronisasi ke Proyektor**: **Tidak** mengirim koordinat vektor per stroke. Saat `mouseup`/`touchend` (`endBibleDraw`), Remote mengekspor seluruh kanvas menjadi PNG Data URL (`remoteBibleCanvas.toDataURL("image/png")`) dan mengirimnya via `bible-overlay-sync`. Proyektor memuat gambar tersebut dan menggambarnya via `bibleCtx.drawImage(img, 0, 0, bibleCanvas.width, bibleCanvas.height)`.
  - **Keterbatasan Pemetaan**: Karena gambar di-stretch dari ukuran kontainer `#verses-display` di tablet ke ukuran `#projector-verses-container` di proyektor, perbedaan rasio aspek layar akan mendistorsi proporsi coretan; selain itu coretan menempel pada viewport kontainer sehingga **tidak ikut bergulir** saat ayat di-scroll.
- **Clear**: Klik `btn-annot-clear` (atau otomatis saat `selectChapter()` dipanggil) membersihkan kanvas lokal dan mengirim `bible-overlay-clear`.

### 4.3 Whiteboard Multi-Slide
- **Struktur Data Slide (`remote.js`)**:
  - `let slides = [{ json: null }];` dan `let currentSlideIndex = 0;` — seluruhnya hidup hanya di memori JS halaman Remote.
  - Saat klik `➕ Lembar Baru` (`btn-add-slide`), `◀` (`btn-prev-slide`), atau `▶` (`btn-next-slide`), state slide aktif disimpan dengan `slides[currentSlideIndex].json = canvas.toJSON()`, lalu indeks digeser dan slide tujuan dimuat via `loadSlide(index)`.
  - Saat klik `🗑️ Hapus Lembar` (`btn-del-slide`): jika `slides.length > 1`, memunculkan `window.confirm()` sebelum menghapus elemen array; jika tinggal 1 slide, hanya memanggil `canvas.clear()` dan mengosongkan `slides[0].json = null`.
- **Tema Kanvas (`canvasTheme`)**:
  - Toggle antara `"blackboard"` (`#121212`) dan `"whiteboard"` (`#ffffff`) melalui `btn-theme-canvas`. Nilai `bgTheme` dikirim dalam setiap payload `canvas-sync`, lalu diterapkan di proyektor pada `#canvas-screen` dan `canvas.backgroundColor`.
- **Teks Poin Khotbah**:
  - Memilih alat `🔤 Teks` (`tool-text`) lalu mengetuk area kosong pada kanvas memicu `window.prompt("Ketik teks poin khotbah:")`. Jika diisi, dibuat objek `new fabric.IText(userText, { left: ptr.x, top: ptr.y, fill: selectedColor, fontSize: 36 / currentZoomCanvas, fontWeight: "bold" })`, lalu otomatis beralih ke mode `select` (`tools.select.click()`).
- **Mekanisme Undo / Redo**:
  - `let canvasHistory = []; let historyStep = -1;`
  - `saveHistory()` melakukan `JSON.stringify(canvas.toJSON())`, memotong history di atas `historyStep` bila ada, lalu mendorong ke `canvasHistory`. Jika `canvasHistory.length > 50`, entri paling lama dihapus (`shift()`).
  - Undo/Redo memuat ulang JSON lewat `canvas.loadFromJSON(...)` dengan flag `isHistoryAction = true` lalu memanggil `syncCanvas()`.

### 4.4 Alat Gambar & Visual
- **Pen (`tool-pen`)**: `canvas.isDrawingMode = true`, `freeDrawingBrush.color = selectedColor`, `freeDrawingBrush.width = selectedStrokeWidth`.
- **Stabilo (`tool-stabilo`)**: `canvas.isDrawingMode = true`, `freeDrawingBrush.color = hexToRgba(selectedColor, 0.35)`, `freeDrawingBrush.width = 24`.
- **Laser Pointer (`tool-laser`)**: `canvas.isDrawingMode = false`. Pada `mouse:down` dan `mouse:move` (dengan throttle `> 30ms`), memanggil `emitLaserPoint(ptr)` yang mengirim `{ x: ptr.x / canvas.width, y: ptr.y / canvas.height }` via `laser-point`, dan `laser-end` saat `mouse:up`. Di proyektor (`main.js`), posisi dihitung `data.x * window.innerWidth` dan `data.y * window.innerHeight` pada elemen CSS `<div id="laser-pointer" class="laser-dot">`.
- **Shapes (`tool-shapes`)**: Popup `#shape-picker-menu` memilih `arrow`, `line`, `rectangle`, atau `circle`.
  - Saat `mouse:down` + `mouse:move`, ukuran `fabric.Line`, `fabric.Rect`, atau `fabric.Ellipse` diubah secara interaktif.
  - Khusus `arrow`, saat `mouse:up` ditambahkan objek `fabric.Triangle` terpisah di titik ujung `(ptr.x, ptr.y)` dengan rotasi `Math.atan2(dy, dx)`. Kedua objek (`Line` dan `Triangle`) **tidak digabung** dalam `fabric.Group`.
- **Select (`tool-select`) & Eraser (`tool-eraser`)**:
  - `tool-select` mengaktifkan `selectable = true` dan `evented = true` pada seluruh objek Fabric agar bisa dipindah/di-scale/di-edit.
  - `tool-eraser` mengatur `selectable = false, evented = true`, lalu menghapus target yang disentuh pada `mouse:down` dan `mouse:move` (`canvas.remove(target)`), dan menyimpan 1 langkah `saveHistory()` saat `mouse:up`.
- **Palet Warna & Ketebalan Garis**:
  - 6 tombol swatch cepat (`#ffffff`, `#f1c40f`, `#e74c3c`, `#3498db`, `#2ecc71`, `#111111`) plus `<input type="color" id="color-picker">`. Mengklik swatch juga mengubah warna `fill` (untuk `i-text`) atau `stroke` dari objek aktif yang sedang dipilih.
  - 3 tombol preset ketebalan: Tipis (`3`), Sedang (`7`), Tebal (`16`). Elemen `<input type="range" id="brush-size">` ada di `remote.html` tetapi diset `style="display: none"` dan tidak memiliki event listener.

### 4.5 Sermon Assistant
- **Playlist / Bookmark Ayat Khotbah (`⭐ Simpan` & `⭐ Khotbah`)**:
  - Menyimpan objek `{ title, preview, kitab, pasal, ayat, isPL }` ke array `sermonBookmarks` di Remote dan mengirimnya ke server via `bookmarks-update`.
  - **Lokasi Penyimpanan**: Hanya di **memori RAM server** (`let sermonBookmarks = []` di `server.js`) dan **variabel JS** di client (`remote.js`). **Tidak menggunakan** `localStorage`, `sessionStorage`, ataupun file JSON di disk.
  - Notifikasi sukses/duplikat menggunakan `window.alert(...)`.
  - Mengklik `🚀 Tampilkan` di modal bookmark akan memanggil `switchTab("alkitab")`, mengklik `btnPL`/`btnPB`, memilih kitab/pasal, dan jika `bm.ayat` ada, men-trigger klik pada `#verse-${bm.ayat}` setelah delay `120ms`.
- **Tombol Blackout (`⬛ Layar Hitam`)**:
  - Remote mengirim `blackout-toggle` dengan nilai boolean `!isBlackoutActive`.
  - Server menyimpannya di `isBlackout` dan melakukan `io.emit("blackout-state", isBlackout)`.
  - Proyektor menampilkan/menyembunyikan `<div id="blackout-overlay" class="blackout-screen">` (`position: fixed; inset: 0; width: 100vw; height: 100vh; background-color: #000; z-index: 99999`).

### 4.6 Perbedaan Implementasi Aktual vs `README.md`
| Aspek | Keterangan di `README.md` | Realitas Implementasi di Kode |
| :--- | :--- | :--- |
| **Sorot Ayat (Highlight)** | *"ayat tersebut di layar proyektor akan otomatis membesar, diberi latar emas, dan digulir ke tengah layar"* | Proyektor memberi latar emas transparan + garis tepi kiri `#ffd700` dan `scrollIntoView({ block: "center" })`, **tetapi ukuran font TIDAK membesar** (`.proj-verse-row.highlighted` tidak mengubah `font-size`). |
| **Persiapan Bookmark Sebelum Ibadah** | *"Sebelum ibadah dimulai, siapkan dan simpan ayat-ayat..."* | Tersimpan **hanya di RAM server**. Jika server dimatikan atau laptop di-restart sebelum ibadah, seluruh bookmark hilang. |
| **Anotasi Overlay Alkitab** | *"Coret atau sorot kata-kata penting langsung di atas ayat yang sedang diproyeksikan"* | Sinkronisasi terjadi setelah sentuhan dilepas (via PNG snapshot), bukan live per tarikan jari; tidak mengikuti scroll ayat dan dapat terdistorsi jika rasio layar tablet vs proyektor berbeda. |
| **Kontrol Tampilan di Layar Proyektor** | Hanya menyebut tombol `📱 QR Remote` | Di `index.html` juga ada tombol `💡 Tema` (`btn-theme`) untuk mengubah tema Alkitab/Idle proyektor antara latar hitam (`#000`) dan latar putih (`#fff`). |
| **Kontrol Tambahan yang Tidak Dijelaskan di README** | Tidak dirinci di README | Di kode Remote terdapat tombol `A-` / `A+` (ukuran font teks Alkitab di layar tablet saja), `🔍+` / `🔍-` (zoom kanvas whiteboard), gestur pinch-zoom & pan 2 jari di whiteboard, serta mode `🖱️ Geser` (`tool-select`) dan `🧽 Hapus` (`tool-eraser`). |
| **Multi-Slide Storage** | *"Coretan atau ilustrasi cerita sebelumnya tersimpan aman"* | Hanya tersimpan di array JS `slides[]` di memori browser Remote. Jika halaman tablet di-refresh atau tab ditutup, seluruh slide hilang. |

---

## 5. Manajemen State & Persistensi Data

### 5.1 Lokasi Penyimpanan State
| State | Server RAM (`server.js`) | Display RAM (`main.js`) | Remote RAM (`remote.js`) | Persistent (`localStorage`/File) |
| :--- | :--- | :--- | :--- | :--- |
| Database Alkitab | Ya (`alkitabData`) | Tidak | Ya (`dbPL`, `dbPB`) | Ya (`data/alkitab-tb.json`) |
| Mode Layar & Konten Terakhir | Ya (`currentScreenState`) | DOM `#app` | Ya (`currentTab`, `currentKitabObj`, `currentPasalObj`) | Tidak |
| Status Blackout | Ya (`isBlackout`) | Class `.hidden` di `#blackout-overlay` | Ya (`isBlackoutActive`) | Tidak |
| Daftar Bookmark Khotbah | Ya (`sermonBookmarks`) | Tidak | Ya (`sermonBookmarks`) | Tidak |
| Highlight Ayat & Scroll | Tidak | DOM `.highlighted` & `scrollTop` | Ya (`currentHighlightedVerse`) | Tidak |
| Coretan Overlay Alkitab | Tidak | Piksel 2D `#projector-bible-canvas` | Piksel 2D `#remote-bible-canvas` | Tidak |
| Isi Whiteboard & Multi-Slide | Tidak | State Fabric `#projector-canvas` | Ya (`slides[]`, `currentSlideIndex`, `canvasTheme`, `canvasHistory[]`) | Tidak |
| Tema Proyektor (Gelap/Terang) | Tidak | Ya (`isDarkTheme`) | Tidak | Tidak |

### 5.2 Perilaku Aplikasi Pada Skenario Gangguan
1. **Halaman Proyektor (`index.html`) di-refresh**:
   - Proyektor terhubung ulang ke server, menerima `sync-state`, `blackout-state`, dan `bookmarks-sync`.
   - Jika sedang di mode `alkitab`, ayat pasal tampil kembali, **tetapi** highlight ayat, posisi scroll, dan coretan overlay hilang.
   - Jika sedang di mode `canvas`, `#canvas-screen` tampil dengan kanvas **kosong** karena `canvas-sync` tidak di-cache di server.
   - Tema proyektor (`isDarkTheme`) reset kembali ke `true` (gelap).
2. **Tablet Remote (`remote.html`) di-refresh / Reconnect**:
   - Remote mengambil ulang `GET /api/alkitab` dan menerima `bookmarks-sync` serta `blackout-state` dari server.
   - `fetchAlkitab()` selesai -> otomatis memanggil `selectBook(dbPL[0])` -> jika tab Alkitab aktif (default), ia langsung menimpa layar proyektor kembali ke **Kejadian 1**!
   - Seluruh slide whiteboard (`slides[]`), history Undo/Redo, dan coretan overlay Alkitab di Remote **hilang total**.
3. **Wi-Fi Sempat Putus lalu Tersambung Lagi**:
   - Socket.IO client secara default akan melakukan auto-reconnect. Saat reconnect di server, `connection` handler berjalan kembali dan mengirim `sync-state`, `blackout-state`, `bookmarks-sync`.
   - Tidak ada notifikasi UI "Terputus / Terhubung kembali" di Display maupun Remote, sehingga pengguna tidak tahu jika aksi gambar/ganti ayat dilakukan saat koneksi sedang putus.
4. **Server (`node server.js`) Di-restart**:
   - Seluruh state di RAM server (`currentScreenState`, `isBlackout`, `sermonBookmarks`) reset ke nilai awal (`idle`, `false`, `[]`).
   - Client yang tetap terbuka akan otomatis reconnect setelah server hidup kembali dan menerima state kosong tersebut (`sermonBookmarks` di Remote akan tertimpa menjadi `[]` oleh event `bookmarks-sync`!).

---

## 6. Detail Frontend, Input Handling, & Optimasi Performa

### 6.1 Teknologi UI, Font, & Aset
- **CSS & Layout**: Vanilla CSS (`public/css/style.css`) menggunakan Flexbox (`split-screen`, `tabs`, `sidebar-tools`). Responsive breakpoint hanya satu: `@media (max-width: 768px)` yang mengubah `#tab-alkitab.split-screen` menjadi vertikal (`flex-direction: column`) dan menyusun `.bible-content-header` secara vertikal.
- **Font & Ikon**: Menggunakan system font stack (`"Segoe UI", Tahoma, Geneva, Verdana, sans-serif`) dan emoji Unicode (`📖`, `✏️`, `⭐`, `⬛`, `🔴`, `🖍️`, `🔷`, `🔤`, `🧽`, dll.) sehingga tidak ada font atau icon pack eksternal.

### 6.2 Input Handling (Touch, Mouse, & Zoom/Scroll Prevention)
- **Viewport Remote (`remote.html`)**: `content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no"` untuk mencegah browser zooming tak sengaja pada layar sentuh.
- **Whiteboard Fabric.js (`remote.js`)**:
  - Memakai event internal Fabric (`canvas.on("mouse:down" | "mouse:move" | "mouse:up" | "path:created" | "object:modified" | "object:moving" | "object:scaling")`) yang otomatis memetakan mouse maupun single-touch.
  - Gestur 2 jari (pinch-zoom & pan) ditangani manual pada elemen `.upper-canvas` milik Fabric melalui `touchstart`, `touchmove` (`{ passive: false }` + `e.preventDefault()`), dan `touchend`. Listener ini dipasang di dalam `setTimeout(..., 1000)` agar menunggu `.upper-canvas` selesai dibuat Fabric.
  - Saat 2 jari terdeteksi (`e.touches.length === 2`), `canvas.isDrawingMode` dimatikan sementara (`isGesturing = true`), lalu saat selesai dipasang `gestureJustEnded = true` selama 300ms untuk menghapus path liar yang sempat terbuat oleh sentuhan awal.
- **Anotasi Alkitab (`#remote-bible-canvas`)**:
  - Menggunakan listener terpisah untuk mouse (`mousedown`, `mousemove`, `window.mouseup`) dan touch (`touchstart`, `touchmove` dengan `{ passive: false }` + `e.preventDefault()`, `window.touchend`).
- **Area Ayat (`#verses-display`)**:
  - Memiliki CSS `touch-action: pan-y pinch-zoom;`. *(Catatan: logika JS pinch-zoom dua jari untuk `verseFontSize` yang ada pada commit awal tidak lagi ada di `remote.js` saat ini).*

### 6.3 Optimasi Performa Laptop Low-Spec (Intel i3 10th Gen Tanpa GPU)
1. **Throttling Event WebSocket**:
   - `live-draw` pada `mouse:move` di-throttle minimal interval `> 25ms` (~40 FPS maks) di `remote.js` baris 1071.
   - `laser-point` di-throttle minimal interval `> 30ms` (~33 FPS maks) di `remote.js` baris 927.
2. **Rendering Fabric.js Ringan di Proyektor (`main.js`)**:
   - `#projector-canvas` diinisialisasi dengan `selection: false, interactive: false, renderOnAddRemove: false` (baris 90–96).
   - Selama pengguna menggambar bebas, proyektor tidak membuat objek vektor Fabric baru tiap frame; proyektor menggambar langsung garis sementara ke layer atas `canvas.contextTop` (`liveCtx`), lalu membersihkannya saat `live-draw-end` sebelum menerima snapshot penuh `canvas-sync`.
3. **Batas Memori & DOM**:
   - Stack Undo/Redo `canvasHistory` dibatasi maksimal 50 snapshot.
   - Pencarian ayat Alkitab membatasi render DOM maksimal 100 hasil (`results.slice(0, 100)`).
   - Server memuat `alkitab-tb.json` satu kali ke memori sehingga tidak ada pembacaan disk berulang saat khotbah berlangsung.

---

## 7. Multi-Client, Error Handling, & Edge Cases

### 7.1 Skenario Multi-Client
- **Lebih dari 1 Remote terhubung bersamaan**:
  - Tidak ada konsep *authentication*, *session lock*, ataupun *room*. Semua client yang membuka `/remote.html` memiliki hak kendali penuh (*last-write-wins*).
  - Perubahan `change-screen`, `blackout-toggle`, dan `bookmarks-update` disinkronkan ke seluruh client (`io.emit`), **tetapi** `canvas-sync`, `live-draw`, `bible-overlay-sync`, `alkitab-scroll`, dan `alkitab-highlight` menggunakan `socket.broadcast.emit`.
  - Karena `main.js` dan `remote.js` berbagi server Socket.IO yang sama tanpa membedakan tipe client (`display` vs `remote`), Remote ke-2 akan ikut menerima `canvas-sync` dll (yang sebagian besar diabaikan karena listener-nya tidak ada di `remote.js`, kecuali state layar). Sementara itu `slides[]` lokal tiap Remote terpisah sehingga Remote A dan Remote B dapat menimpa layar proyektor dengan slide yang berbeda.
- **Lebih dari 1 Display (Proyektor) dibuka bersamaan**:
  - Didukung secara implisit karena event dikirim via `io.emit` atau `socket.broadcast.emit`. Semua Display yang sudah terbuka sejak awal akan tersinkronisasi sama persis, kecuali Display yang baru dibuka belakangan (lihat Bagian 3.4).

### 7.2 Error Handling & Edge Cases
- **Port 3000 Bentrok**: Tidak ada `server.on("error", ...)` di `server.js`. Jika port 3000 sudah dipakai aplikasi lain, Node.js melempar `EADDRINUSE` (*uncaught exception*) dan proses server langsung berhenti.
- **File `data/alkitab-tb.json` Hilang / Rusak**: `server.js` menangkap error dengan `try/catch`, mencetak pesan `❌ Gagal memuat database Alkitab...`, namun **tetap melanjutkan** menjalankan server dengan `alkitabData = {}`. Akibatnya `GET /api/alkitab` mengembalikan `{}`, sehingga di `remote.js` variabel `dbPL` bernilai `undefined` dan `selectBook(dbPL[0])` melempar TypeError di console browser.
- **Koneksi Terputus / Offline**: Tidak ada handler `socket.on("disconnect")` atau `connect_error` di `main.js` maupun `remote.js`. UI tidak memberikan indikasi visual saat koneksi terputus.

---

## 8. Analisis Technical Debt, Bug Potensial, & Keterbatasan V1

Berikut adalah temuan konkret langsung dari pembacaan kode V1 yang penting diketahui sebelum merancang V2:

1. **Bug: Posisi Laser Pointer Tidak Akurat (`remote.js` & `main.js`)**
   - Di `remote.js` baris 929–930: `normX = ptr.x / canvas.width; normY = ptr.y / canvas.height;`. Padahal `ptr` dari `canvas.getPointer(options.e)` adalah koordinat *world/scene* kanvas (terpengaruh zoom & pan), bukan koordinat relatif viewport. Selain itu di `main.js` baris 60–61 proyektor mengalikannya dengan `window.innerWidth` dan `window.innerHeight` (full screen), bukan bounding box hasil scaling kanvas proyektor. Akibatnya titik laser di proyektor bergeser jika kanvas di-zoom/pan atau rasio layar berbeda.
2. **Bug: Stack Undo/Redo Global Menimpa Antar-Slide (`remote.js`)**
   - `canvasHistory` dan `historyStep` bersifat global, tidak dipisahkan per elemen dalam `slides[]`. Jika pengguna menggambar di Lembar 1, pindah ke Lembar 2, lalu menekan Undo, `canvas.loadFromJSON(canvasHistory[historyStep])` akan menimpa Lembar 2 dengan isi Lembar 1.
3. **Bug: Center Point Pinch-Zoom Bergeser (`remote.js`)**
   - Pada baris 1152–1181, `lastTouchCenter` dan `currentCenter` dihitung menggunakan `e.touches[i].clientX/clientY` (koordinat seluruh layar browser) lalu langsung dimasukkan ke `canvas.zoomToPoint(new fabric.Point(currentCenter.x, currentCenter.y), newZoom)` tanpa dikurangi `upperCanvas.getBoundingClientRect().left/top`. Karena ada `.sidebar-tools` di kiri dan `.tabs`/`.multi-slide-bar` di atas, pusat zoom melenceng ke kanan-bawah.
4. **Bug: Inisialisasi `touchstart` 2 Jari Mengandalkan `setTimeout(..., 1000)` (`remote.js`)**
   - Di baris 1139, listener gestur pada `.upper-canvas` dipasang setelah 1 detik. Pada perangkat sangat lambat atau jika tab kanvas belum siap, ada celah race condition. Selain itu `zoomFactor = currentDist / lastTouchDist` tidak memvalidasi `lastTouchDist > 0` (potensi `Infinity`/`NaN`).
5. **Bug: RegExp Search Crash & Risiko Injeksi HTML (`remote.js`)**
   - Baris 552: `new RegExp(\`(${keyword})\`, "gi")` tidak melakukan escaping karakter spesial regex (`(`, `[`, `*`, `?`, `+`, `\`). Mengetik tanda kurung atau tanda tanya di kolom pencarian akan memicu `SyntaxError` dan menghentikan proses pencarian.
   - `sendAlkitabToProjector()` mengirim raw HTML `versesHtml` dan proyektor memasukkannya langsung ke `innerHTML`.
6. **Bug: Panah (`arrow`) Terpecah Menjadi 2 Objek (`remote.js`)**
   - `fabric.Line` dan `fabric.Triangle` ditambahkan terpisah (`canvas.add(activeShapeObj)` dan `canvas.add(head)`), bukan `fabric.Group`. Menghapus panah memakai eraser membutuhkan 2 kali sentuh/hapus, dan memindahkannya dengan `Geser` hanya memindahkan garis atau kepalanya saja.
7. **Bug: Penjepitan Ketebalan Garis Stabilo & Pen pada `applyBrushSettings()` + Dead Input**
   - `<input type="range" id="brush-size">` di `remote.html` disembunyikan (`display: none`) dan tidak terhubung ke listener di `remote.js`.
8. **Bug/Gap: `canvas-sync` Tidak Di-Throttle saat `object:moving`, `object:scaling`, dan `touchmove`**
   - Di baris 1190, 1281, 1282, setiap frame pergerakan objek atau pinch-zoom langsung mengirim seluruh `canvas.toJSON()` via `canvas-sync`, dan proyektor di baris 173 `main.js` langsung mengeksekusi `canvas.loadFromJSON(...)` penuh berulang kali per frame — sangat membebani CPU Intel Core i3 saat menggeser objek atau zoom.
9. **Inkonsistensi State Sync & Hilangnya Data Saat Refresh**
   - Server hanya menyimpan `currentScreenState`, `isBlackout`, dan `sermonBookmarks` di RAM (hilang saat server restart). State `canvas-sync`, `alkitab-highlight`, `alkitab-scroll`, dan `bible-overlay-sync` tidak disimpan di server maupun `localStorage`.
   - Saat Remote di-refresh, `fetchAlkitab()` langsung mengirim `Kejadian 1` dan menimpa tampilan yang sedang aktif di proyektor.
10. **Deteksi IP LAN Rentan Memilih Virtual Adapter (`server.js`)**
    - `getLocalIpAddress()` memilih interface IPv4 non-internal pertama secara acak sesuai urutan OS. Pada laptop Windows yang terpasang VirtualBox, VMware, WSL, Hyper-V, atau VPN, IP virtual adapter (misal `172.x.x.x` atau `192.168.56.1`) dapat terpilih menggantikan IP Hotspot/Wi-Fi asli, sehingga QR Code gagal discan tablet.
11. **Monolitik `remote.js` (1.300 baris) & Layout Inkonsisten (`style.css`)**
    - Seluruh fitur Remote berada di satu file dan global scope.
    - Di `style.css`, `.tabs` tingginya `60px` (baris 175), sementara `#tab-canvas` (baris 258) dan `#tab-alkitab.split-screen` (baris 500) memakai `height: calc(100vh - 55px)` (selisih 5px).
    - Terdapat class CSS tak terpakai (`.blackboard-bg`, `.whiteboard-bg`) dan variabel tak terpakai (`currentTab` di `remote.js`).
    - Penulisan `style="display: none"` inline pada `#tab-canvas` di `remote.html` dan `flex` toggle manual via `element.style.display` di `switchTab()`, berbeda dengan pola class `.hidden` di `index.html`.
12. **Blocking Native Dialogs & Duplikasi Data**
    - `remote.js` memakai `window.prompt()` (input teks kanvas), `window.alert()` (simpan bookmark), dan `window.confirm()` (hapus lembar), yang memblokir thread UI browser dan terasa kurang mulus di perangkat sentuh tablet/iPad.
    - `server.js` melakukan `app.get("/api/alkitab")` yang mengirim 7,33 MB JSON penuh tiap kali Remote dibuka atau di-refresh.

---

## 9. Riwayat Git

Repository menggunakan Git dengan branch aktif `main`. Hingga waktu audit, terdapat **2 commit** yang sudah di-commit, sementara pengembangan fitur V1 lanjutan saat ini masih berada di *working tree* (**belum di-commit**).

### 9.1 Daftar Commit Tercatat (`git log`)
| Hash | Tanggal | Penulis | Pesan Commit | Ringkasan Perubahan |
| :--- | :--- | :--- | :--- | :--- |
| `eae5f45` | 2026-05-10 | Kevin Owen | `Update package.json` | Pembaruan konfigurasi `package.json` (`pkg.assets`, `bin`, scripts). |
| `99c1f98` | 2026-05-10 | Kevin Owen | `Initial commit` | Inisialisasi awal repo: `server.js`, `public/` (HTML/CSS/JS awal + `fabric.min.js` + `qrcode.min.js`), `data/tb.csv`, `data/alkitab-tb.json`, `scripts/convertCsv.js`, `README.md`, `.gitignore`, `.gitattributes`. |

### 9.2 Perubahan Belum Di-Commit di Working Tree (`git status --short`)
Perubahan berikut sudah ada di kode aktual saat dokumen ini dibuat namun belum masuk ke riwayat commit Git:
- **Modified (`M`)**: `README.md`, `data/alkitab-tb.json` (diperbaiki dari 32 PL / 15 PB menjadi lengkap 39 PL / 27 PB), `package-lock.json`, `package.json` (ditambah `socket.io-client`), `public/css/style.css`, `public/index.html`, `public/js/main.js`, `public/js/remote.js`, `public/remote.html`, `scripts/convertCsv.js` (perbaikan peta singkatan kitab `tb.csv`), `server.js` (penambahan state & event `blackout`, `bookmarks`, `laser`, `bible-overlay`).
- **Untracked (`??`)**: `scripts/test-e2e.js`, `start-mimbarcast.bat`.
