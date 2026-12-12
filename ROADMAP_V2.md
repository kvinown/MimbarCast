# MimbarCast V2 — Roadmap & Kompas Arsitektur

Dokumen ini menjadi kompas pengembangan bertahap **MimbarCast V2** dengan mengacu pada kondisi aktual V1 di [MIMBARCAST_V1_CONTEXT.md](MIMBARCAST_V1_CONTEXT.md).

## Prinsip Utama Arsitektur V2
1. **100% Offline**: Seluruh library, font, aset, dan database tetap lokal tanpa ketergantungan internet/CDN.
2. **Ringan untuk Laptop Low-Spec**: Dioptimalkan untuk Intel Core i3 Gen-10 tanpa GPU diskrit (hemat CPU/RAM/disk I/O).
3. **Tanpa Bundler Berat**: Tetap menggunakan arsitektur Node.js + Express + Socket.IO serta HTML/CSS/JS native.
4. **Stabil untuk Ibadah Gereja**: Tahan terhadap refresh browser, Wi-Fi putus-nyambung, maupun restart server mendadak.

---

## Fase 1 — Stabilitas Ibadah, Persistensi State & Re-Sync
- [x] Persistensi state sesi ibadah ke disk (`data/session-state.json`) dengan *debounced atomic write* (`.tmp` + `renameSync`) serta ditambahkan ke `.gitignore`.
- [x] Simpan & pulihkan seluruh state: `currentScreenState`, `isBlackout`, `sermonBookmarks`, `alkitabState` (`highlightVerse`, `scrollPercent`, `overlayImage`), dan `whiteboardState` (`slides`, `currentSlideIndex`, `canvasTheme`, `lastCanvasSync`).
- [x] Full state re-sync saat Display atau Remote connect/reconnect (`server-info`, `sync-state`, `blackout-state`, `bookmarks-sync`, `slides-sync`, `canvas-sync`, `alkitab-highlight`, `alkitab-scroll`, `bible-overlay-sync`).
- [x] Reset `alkitabState` saat ganti pasal atau clear overlay, dan perbarui `lastCanvasSync` saat `canvas-clear`.
- [x] Perbaikan bug anti-timpa layar proyektor saat Remote dibuka atau di-refresh.
- [x] Indikator status koneksi real-time pada Remote (terlihat di header) dan Display (tersembunyi saat normal, muncul hanya jika terputus/reconnecting).
- [x] Deteksi IP LAN/Hotspot cerdas (filter virtual/VPN adapter, prioritas Hotspot Windows `192.168.137.x`, Wi-Fi, Ethernet, serta log kandidat IP di terminal).
- [x] Dukungan `process.env.PORT`, error handling `EADDRINUSE`, handling database Alkitab hilang/korup (HTTP 500 JSON + UI aman di Remote), dan perbaikan `start-mimbarcast.bat` (`cd /d "%~dp0"`).
- [x] Verifikasi E2E menyeluruh pada `scripts/test-e2e.js`.

---

## Fase 2 — Optimasi Data, Kanvas & Perbaikan Akurasi Alat
- [x] Optimasi API Alkitab per kitab/pasal + pencarian server-side (dengan escaped `RegExp`).
- [x] Throttle event `canvas-sync` saat `object:moving`, `object:scaling`, dan pinch-zoom `touchmove`.
- [x] Per-slide Undo/Redo stack agar berpindah lembar tidak saling menimpa riwayat.
- [x] Perbaikan akurasi koordinat Laser Pointer dan pusat Pinch-Zoom pada Whiteboard.
- [x] Grouping objek Panah (`fabric.Group`) agar dapat digeser dan dihapus sebagai satu kesatuan.
- [x] Menghilangkan pengiriman HTML mentah (`versesHtml`) untuk mencegah risiko injeksi HTML.

---

## Fase 3 — Penyempurnaan UX Mimbar
- [x] Perapian sidebar kiri Whiteboard dan pengaman konfirmasi sebelum `Bersihkan Lembar`.
- [x] Dark Mode untuk tab Alkitab pada layar Remote tablet.
- [x] Penggantian dialog blocking (`alert`, `prompt`, `confirm`) menjadi toast/modal in-app ramah layar sentuh.
- [x] Auto-hide tombol kontrol di layar proyektor saat tidak digunakan.
- [x] Kontrol ukuran font proyektor (`A-` / `A+` langsung di proyektor & Remote) + mode fokus 1 ayat pada layar proyektor.
- [x] Perbaikan pemetaan overlay coretan Alkitab agar 100% presisi via Virtual Stage 1:1 + coretan vektor mengikuti scroll.

---

## Fase 4 — Fitur Khotbah Lanjutan & Modularisasi
- [x] Lompat cepat referensi ayat (contoh ketik `Yoh 3:16`).
- [x] Panel Catatan Khotbah pribadi di layar tablet (tidak ikut tampil ke proyektor).
- [x] Refactor `public/js/remote.js` menjadi ES Modules native yang terstruktur.
