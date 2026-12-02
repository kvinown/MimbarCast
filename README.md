# 🕊️ MimbarCast

**MimbarCast** adalah aplikasi presentasi mimbar nirkabel lokal yang dirancang khusus untuk mempermudah pengkhotbah saat melayani di mimbar gereja. Aplikasi ini memungkinkan pengkhotbah memilih dan menampilkan ayat Alkitab secara instan, mencoret/menyorot ayat, serta menggambar ilustrasi cerita atau perumpamaan di papan tulis digital (whiteboard) langsung dari tablet/smartphone tanpa repot membuat slide PowerPoint terlebih dahulu.

Aplikasi ini dioptimalkan khusus agar berjalan sangat ringan, responsif, dan hemat daya di **laptop spesifikasi standar / low-spec** (seperti laptop RedmiBook Intel Core i3 Generasi ke-10 tanpa discrete GPU) dan dapat berjalan **100% offline tanpa koneksi internet**.

---

## ✨ Fitur Utama

### 1. 📖 Alkitab Digital Cepat & Sinkron
- **Akses Instan PL & PB**: Seluruh 66 Kitab Perjanjian Lama dan Perjanjian Baru (Terjemahan Baru) disimpan secara lokal di memori server.
- **Pencarian Cepat Firman**: Cari ayat berdasarkan kata kunci (misal: "kasih", "gembala", "iman") dalam hitungan milidetik.
- **Sorot Ayat (Highlight)**: Sentuh salah satu ayat di tablet, maka ayat tersebut di layar proyektor akan otomatis membesar, diberi latar emas, dan digulir ke tengah layar.
- **Auto-Scroll Mulus**: Menggulir layar di tablet akan menyinkronkan posisi teks di layar proyektor.

### 2. ✏️ Anotasi Langsung di Atas Teks Alkitab (Overlay Mode)
- Coret atau sorot kata-kata penting langsung di atas ayat yang sedang diproyeksikan.
- Dilengkapi alat **Pen** dan **Stabilo (Highlighter)** semi-transparan dengan pilihan warna kontras (Kuning, Merah, Hijau).
- Tombol **Bersihkan Coretan** untuk menghapus coretan dalam 1 klik tanpa merusak teks Alkitab.

### 3. 🎨 Whiteboard Khotbah Multi-Slide
- **Sistem Multi-Slide (Lembar Bertingkat)**:
  - Tekan `➕ Lembar Baru` untuk membuka halaman gambar berikutnya (Lembar 1, 2, 3, dst.).
  - Coretan atau ilustrasi cerita sebelumnya tersimpan aman dan bisa dibuka kembali dengan tombol navigasi `◀` dan `▶`.
- **Tema Papan Tulis**:
  - Pilihan **Papan Hitam (Blackboard)** dan **Papan Putih (Whiteboard)**. Papan hitam sangat dianjurkan untuk proyektor gereja agar tampilan teks/garis cerah (putih, kuning, neon) terlihat elegan dan tidak menyilaukan mata jemaat.
- **Tulis Poin Khotbah (Teks)**:
  - Tambahkan teks judul atau poin khotbah sederhana langsung ke kanvas tanpa perlu aplikasi presentasi lain.

### 4. 🛠️ Alat Gambar & Visual Interaktif
- **🔴 Laser Pointer Instan**: Menunjuk bagian tertentu di proyektor dengan titik laser terang yang otomatis hilang begitu jari diangkat (tanpa mengotori kanvas).
- **🖍️ Stabilo Transparan**: Menyorot bagan atau sketsa dengan warna semi-transparan.
- **🔷 Bentuk Cepat (Shapes)**: Buat panah (➡️), garis lurus (➖), kotak (⬜), dan lingkaran (⭕) secara rapi untuk membuat bagan khotbah.
- **🎨 Palet Warna Cepat**: Tombol bulat warna siap pakai berukuran besar (Putih, Kuning, Merah, Biru, Hijau, Hitam) yang sangat mudah ditekan di layar sentuh tablet.
- **Ketebalan Garis Cepat**: Pilihan ukuran garis Tipis (3px), Sedang (7px), dan Tebal (16px).
- **Undo / Redo Lengkap**: Mencegah kesalahan gambar dengan riwayat langkah hingga 50 kali.

### 5. 📋 Fitur Pendukung Khotbah (Sermon Assistant)
- **⭐ Daftar Ayat Khotbah (Playlist / Bookmark)**:
  - Sebelum ibadah dimulai, siapkan dan simpan ayat-ayat yang akan dikhotbahkan dengan menekan tombol `⭐ Simpan`.
  - Saat khotbah di mimbar, buka menu `⭐ Khotbah` dan cukup tap nama ayat untuk langsung memproyeksikannya tanpa perlu mencari ulang kitab dan pasalnya.
- **⬛ Tombol Blackout (Layar Hitam)**:
  - 1 sentuhan untuk memadamkan/menghitamkan layar proyektor seketika saat pengkhotbah ingin seluruh perhatian jemaat tertuju ke mimbar. Tekan kembali untuk menyalakan layar seperti semula.

---

## 🖥️ Kebutuhan Sistem

- **Laptop Display (Proyektor)**:
  - OS: Windows 10 / 11
  - Prosesor: Intel Core i3 Generasi ke-10 atau setara (sangat ringan, tidak memerlukan kartu grafis/GPU diskrit)
  - Browser: Google Chrome, Microsoft Edge, atau Mozilla Firefox
  - Runtime: [Node.js](https://nodejs.org/) (versi 16 atau yang lebih baru)
- **Perangkat Pengendali (Remote Mimbar)**:
  - Tablet (iPad, Android Tablet, atau tablet Windows) atau Smartphone dengan browser modern.

---

## 🚀 Panduan Instalasi Pertama Kali

1. Pastikan **Node.js** sudah terinstal di laptop. Jika belum, download dan install dari [nodejs.org](https://nodejs.org/).
2. Buka folder project ini di terminal (PowerShell / Command Prompt):
   ```powershell
   npm install
   ```

---

## 📶 Panduan Konfigurasi Jaringan (100% Offline)

Aplikasi ini **tidak membutuhkan kuota internet**. Laptop dan tablet hanya perlu berada dalam satu jaringan lokal yang sama. Ada 2 cara paling mudah:

### Opsi A: Menggunakan Mobile Hotspot dari Laptop Windows (Direkomendasikan)
1. Di laptop Windows, buka **Settings** > **Network & Internet** > **Mobile Hotspot**.
2. Nyalakan **Mobile Hotspot** *(dapat dinyalakan meskipun laptop tidak terhubung internet)*.
3. Hubungkan tablet/HP ke nama Wi-Fi hotspot laptop tersebut.

### Opsi B: Menggunakan Hotspot dari HP / Modem Mifi Pribadi
1. Nyalakan Hotspot Pribadi di smartphone Anda.
2. Hubungkan laptop dan tablet ke hotspot HP yang sama.

---

## 🎮 Cara Menjalankan MimbarCast

### Cara 1: Menggunakan File Peluncur Cepat (1-Klik)
Cukup double-click file **`start-mimbarcast.bat`** yang ada di folder utama project.
- Script ini akan otomatis menjalankan server dan membuka browser proyektor di [http://localhost:3000](http://localhost:3000).

### Cara 2: Melalui Terminal / Command Prompt
```powershell
npm start
```
*(Atau `npm run dev` jika ingin mode auto-reload saat mengembangkan kode).*

---

## 📱 Cara Menghubungkan Tablet Pengendali (Remote)

1. Pastikan tablet sudah terhubung ke Wi-Fi / Hotspot yang sama dengan laptop.
2. Di layar proyektor laptop ([http://localhost:3000](http://localhost:3000)), klik tombol biru **📱 QR Remote** di pojok kanan atas.
3. Arahkan kamera tablet ke QR Code yang muncul di layar, lalu buka link tersebut.
4. *(Alternatif manual)*: Anda juga bisa mengetikkan langsung alamat IP yang tertera di terminal, misalnya: `http://192.168.1.15:3000/remote.html`.
5. Tablet sekarang menjadi pengendali penuh mimbar!

---

## 💡 Tips & Trik Penggunaan Saat Ibadah

| Situasi | Solusi MimbarCast |
| :--- | :--- |
| **Ingin jemaat fokus mendengarkan cerita tanpa terdistraksi layar** | Tekan tombol `⬛ Layar Hitam` di header tablet. Layar proyektor akan padam seketika. |
| **Menjelaskan kata penting dalam ayat** | Klik `✏️ Coret Teks` di tab Alkitab, lalu gunakan stabilo kuning untuk menyorot kata tersebut. |
| **Menggambar analogi atau perumpamaan cerita** | Buka tab `✏️ Whiteboard`, pilih warna kuning/putih, dan buat sketsa ilustrasi dengan pen atau bentuk cepat. |
| **Ingin menggambar cerita baru tanpa menghapus sketsa lama** | Tekan `➕ Lembar Baru`. Anda sekarang memiliki kanvas bersih, dan bisa kembali ke lembar sebelumnya kapan saja. |
| **Menunjuk bagian tertentu di layar tanpa meninggalkan coretan** | Pilih alat `🔴 Laser`. Sentuh dan geser jari Anda di tablet untuk menunjuk di layar proyektor. |

---

## 🔧 Pemecahan Masalah (Troubleshooting)

1. **Tablet tidak bisa membuka halaman remote (Connection Timed Out):**
   - Pastikan laptop dan tablet berada di jaringan Wi-Fi/Hotspot yang sama.
   - Periksa Windows Firewall: buka *Windows Defender Firewall* > *Allow an app through Windows Firewall*, pastikan `Node.js JavaScript Runtime` diizinkan untuk jaringan *Private* dan *Public*.
2. **Tulisan di proyektor terpotong:**
   - Tekan tombol `F11` pada keyboard laptop untuk mengaktifkan mode Full Screen (Layar Penuh) browser.
3. **Database Alkitab tidak muncul:**
   - Pastikan file `data/alkitab-tb.json` berada di dalam folder `data/`.

---

## 📄 Lisensi
Dibuat dengan penuh dedikasi untuk mendukung pelayanan firman dan mimbar gereja. Bebas digunakan dan dikembangkan lebih lanjut.
