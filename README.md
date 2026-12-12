# 🕊️ MimbarCast V2

**MimbarCast V2** adalah aplikasi presentasi mimbar nirkabel lokal (*100% offline*) yang dirancang khusus untuk membantu pengkhotbah dan pelayan firman di gereja. Pengkhotbah dapat menampilkan ayat Alkitab secara instan, menyorot atau mencoret tepat di atas teks ayat dengan akurasi 1:1, menggambar ilustrasi khotbah di papan tulis digital (Whiteboard multi-slide), hingga membaca **Catatan Khotbah pribadi** di tablet tanpa tampil ke layar jemaat.

Aplikasi ini dioptimalkan agar sangat ringan, hemat RAM, dan stabil di **laptop spesifikasi standar / low-spec** (seperti Intel Core i3 Generasi ke-10 tanpa GPU diskrit), tanpa bundler berat atau ketergantungan internet.

---

## ✨ Fitur Utama (V2)

### 1. 📖 Alkitab Digital Cepat, Ringan, & Smart Quick Jump
- **66 Kitab Terjemahan Baru (TB) Offline**: Disajikan ringan per-kitab/pasal (`GET /api/alkitab/books`, `/api/alkitab/chapter`) sehingga pembukaan di tablet sangat cepat dan hemat bandwidth lokal.
- **Lompat Cepat Referensi Ayat (Smart Quick Jump)**: Ketik langsung referensi di kolom pencarian (contoh: `Yoh 3:16`, `Mazmur 23:1-3`, `1 Kor 13:4`, `1Kor 13:4-7`, `Kej 1`, `Fil 4:13`) lalu tekan `Enter` untuk langsung melompat, menyorot, dan memproyeksikan ayat tanpa membuka modal.
- **Pencarian Kata Server-Side**: Jika input bukan referensi ayat (misalnya `kasih`, `gembala`), sistem otomatis mencari seluruh ayat di RAM server dalam hitungan milidetik.
- **Kontrol Ukuran Font Proyektor (`A-` / `A+`) & Mode Fokus 1 Ayat**: Atur ukuran teks proyektor (`28px`–`76px`) langsung dari Display maupun Remote, serta aktifkan **Mode Fokus 1 Ayat** (`🎯`) untuk menampilkan 1 ayat tersorot dalam kartu besar yang mudah dibaca jemaat.

### 2. ✏️ Layar Coret Alkitab 1:1 (Virtual Stage & Vektor Live)
- **Sinkronisasi Presisi 1:1**: Tampilan pratinjau di tablet dan layar proyektor menggunakan panggung virtual logis yang sama (`1280px` lebar logis + tinggi proporsional), sehingga coretan **Pen** atau **Stabilo** di atas kata tertentu mendarat tepat di posisi yang sama di proyektor.
- **Vektor Mengikuti Scroll**: Coretan vektor tetap menempel pada ayat masing-masing ketika halaman ayat digulir, dilengkapi tombol **Undo** dan **Bersihkan** dengan dialog konfirmasi aman.

### 3. 📝 Catatan Khotbah Pribadi Tablet (Remote-Only)
- **Eksklusif di Tablet**: Tersedia tab `📝 Catatan` yang **tidak pernah** dikirim atau ditampilkan ke layar proyektor jemaat.
- **Multi-Catatan & Auto-Save**: Buat, ubah judul, atau hapus beberapa catatan khotbah; tersinkron otomatis ke server dan tersimpan di `data/session-state.json`.
- **Mode Baca Mimbar (`📖 Mode Baca Mimbar`)**: Mengubah teks catatan menjadi tampilan baca yang nyaman dengan deteksi referensi ayat otomatis menjadi chip interaktif (misal `Yoh 3:16`). Ketuk chip untuk memproyeksikan ayat seketika—bisa tetap berada di tab Catatan dengan banner pratinjau ayat aktif atau langsung berpindah ke tab Alkitab.

### 4. 🎨 Whiteboard Khotbah Multi-Slide
- **Multi-Slide Ringan & Undo/Redo Per-Slide**: Tambah lembar baru (`➕`), berpindah antar lembar (`◀` / `▶`), dengan riwayat Undo/Redo masing-masing per slide.
- **Alat Lengkap**: Pilihan Pen, Stabilo semi-transparan, Laser Pointer instan, Bentuk Cepat (Panah grup terpadu, Garis, Kotak, Lingkaran), Teks poin khotbah, Penghapus, serta Pinch-Zoom & Pan 2 jari pada layar sentuh tablet.
- **Tema Papan**: Papan Hitam (*Blackboard*) atau Papan Putih (*Whiteboard*).

### 5. 📂 Upload & Presentasi Materi Khotbah (100% Offline)
- **Format Lengkap Tanpa MS Office**: Mendukung **PDF** (`.pdf` via `pdf.js` lokal tanpa CDN), **Gambar** (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`), **Word** (`.docx`), **Excel** (`.xlsx`, `.xls`, `.csv`, maks 500 baris × 40 kolom per sheet), dan **PowerPoint** (`.pptx` via parser OOXML lokal + deteksi LibreOffice opsional).
- **Upload dari Dua Jalur**: Bisa di-upload melalui tab `📂 Materi` di tablet (dengan progress bar persentase), melalui tombol `📂 Materi` (drag-and-drop) di pojok kanan atas proyektor, atau salin-tempel langsung ke folder `data/uploads/` (terdeteksi otomatis). File duplikat otomatis diberi akhiran angka (mis. `Khotbah (2).pdf`) dan batas aman 50 MB/file.
- **Alur Aman Anti-Bocor**: Membuka file dari daftar selalu masuk mode **`🔒 Pratinjau Pribadi`** terlebih dahulu dan baru tampil ke jemaat ketika tombol **`📺 Tampilkan ke Proyektor`** ditekan. Mengintip file lain saat presentasi sedang tayang tidak membocori layar jemaat.
- **Kendali Presentasi & Laser Pointer**: Navigasi halaman/slide `◀` / `▶`, ganti *Sheet* Excel, sinkron scroll, ukuran teks (`A-`/`A+`), dan **`🔴 Laser`** yang terpetakan akurat di atas konten materi.

### 6. 🛡️ Keandalan Ibadah & UX Mimbar
- **Persistensi & Auto-Resync Penuh**: Seluruh sesi (ayat aktif, blackout, bookmark, ukuran font proyektor, fokus ayat, coretan vektor, slide whiteboard, dan catatan khotbah) disimpan secara atomik di `data/session-state.json` dan dipulihkan otomatis saat laptop restart atau tablet terputus/refresh (tanpa menimpa layar aktif).
- **Dark Mode Remote**: Tombol `🌙 Gelap` / `☀️ Terang` di header tablet untuk kenyamanan mata pengkhotbah di ruang ibadah redup.
- **Modal & Toast In-App**: Seluruh input teks dan konfirmasi penghapusan memakai modal/toast in-app non-blocking (tanpa `alert`/`prompt`/`confirm` bawaan browser).
- **Deteksi IP LAN/Hotspot Cerdas & Auto-Hide Kontrol**: Memprioritaskan IP Wi-Fi/Hotspot asli (mengabaikan adapter virtual) untuk QR Code, serta kontrol kanan atas proyektor otomatis bersembunyi setelah 4 detik idle.

---

## 🏗️ Arsitektur Ringkas

- **Backend**: Node.js + Express 5 + Socket.IO (`server.js`) & pengelola materi lokal `lib/materials.js` (folder penyimpanan `data/uploads/`, jalur biner via HTTP lokal).
- **Frontend Proyektor (Display)**: `public/index.html` + `public/js/main.js` + `public/vendor/pdfjs/` lokal (DOM aman tanpa HTML injection, antrean latest-wins `canvas-sync`, render PDF 1 halaman per waktu).
- **Frontend Remote (Tablet)**: `public/remote.html` menggunakan native **ES Modules** tanpa bundler di `public/js/remote/`:
  - `app.js` — Inisialisasi & koordinasi antar modul
  - `state.js` — Shared state & konstanta UI
  - `socket.js` — Koneksi Socket.IO & indikator status koneksi
  - `ui.js` — Navigasi 4 tab, Dark Mode, Blackout, toast & modal in-app
  - `bibleMirror.js` — Overlay Layar Coret Alkitab 1:1 & vektor live
  - `alkitab.js` — API Alkitab per-pasal, Smart Quick Jump, pencarian, bookmark, fokus & font proyektor
  - `whiteboard.js` — Fabric.js canvas, multi-slide, per-slide history, laser, pinch-zoom
  - `notes.js` — Panel Catatan Khotbah pribadi, Mode Baca Mimbar, & deteksi chip ayat
  - `materials.js` — Upload, pratinjau pribadi, kendali tayang materi, & laser pointer presisi

---

## 🖥️ Kebutuhan Sistem & Instalasi

- **Laptop Display**: Windows 10/11 (atau macOS/Linux), Node.js v18+ (disarankan LTS/v20+), browser modern (Chrome/Edge/Firefox).
- **Tablet Remote**: Tablet Android/iPad atau smartphone dengan browser modern.

```powershell
npm install
```

---

## 🎮 Cara Menjalankan & Menguji

- **1-Klik Launcher (Windows)**: Double-click **`start-mimbarcast.bat`** di folder root project. Script akan otomatis membersihkan cache port macet jika ada, memeriksa `npm install`, menyalakan server, dan membuka browser ke `http://localhost:3000` (atau sesuai `PORT`).
- **Via Terminal**:
  ```powershell
  npm start
  ```
- **Pengujian End-to-End (E2E)**:
  ```powershell
  npm test
  ```
  Menjalankan `scripts/test-e2e.js` pada port uji terisolasi (`PORT=3099`) untuk memverifikasi seluruh API Alkitab, Quick Jump, Socket.IO real-time sync, persistensi disk, restart recovery, isolasi Catatan Khotbah, sintaks ES Modules, dan kontrak UI.

---

## 📱 Menghubungkan Tablet (100% Offline)

1. Nyalakan **Mobile Hotspot** di laptop Windows (atau hubungkan laptop & tablet ke router/Wi-Fi gereja yang sama).
2. Di layar proyektor laptop, arahkan mouse ke kanan atas dan klik **📱 QR Remote**.
3. Pindai QR Code dari tablet/HP (atau buka alamat IP LAN yang tercetak di terminal, misal `http://192.168.137.1:3000/remote.html`).
