# PhysicsLearn — Situs Demo

Ini salinan **demo** dari PhysicsLearn, LMS pembelajaran fisika. Tampilannya sama dengan aplikasi asli, tetapi semuanya berjalan di browser pengunjung. Situs ini tidak terhubung ke Google Sheets, Google Drive, Apps Script, atau data sekolah mana pun, jadi aman dibagikan ke siapa saja untuk dicoba.

## Akun demo

Semua akun memakai sandi yang sama: **`demo1234`**

| Peran | Username | Sandi | Isi |
|---|---|---|---|
| Guru (admin) | `demo.guru` | `demo1234` | Kelola kelas, materi, tugas, ujian, absensi, laporan |
| Siswa · XI MIPA 1 | `demo.siswa1` | `demo1234` | Siswa kelas XI MIPA 1 |
| Siswa · XI MIPA 3 | `demo.siswa2` | `demo1234` | Siswa kelas XI MIPA 3 |

Pengunjung tidak perlu mengetik apa pun. Daftar akun ini tampil di halaman masuk dan cukup diklik tombol **Masuk**. Akun juga bisa diganti kapan saja lewat tab **DEMO** di tepi kanan layar.

Sandi demo ini memang sengaja dibuka untuk umum. Akun ini hanya ada di situs demo dan tidak bisa dipakai untuk masuk ke aplikasi PhysicsLearn yang asli.

## Cara memasang di GitHub Pages

1. Buat akun di https://github.com jika belum punya, lalu verifikasi email.
2. Buka https://github.com/new. Isi nama repository (misalnya `physicslearn-demo`), pilih **Public**, jangan centang "Add a README", lalu klik **Create repository**.
3. Ekstrak ZIP demo di komputer Anda. Buka folder hasil ekstraksi sampai terlihat `index.html`, folder `css`, dan folder `js`.
4. Di halaman repository, klik tautan **uploading an existing file**. Pilih semua isi folder tadi (`index.html`, `README.md`, folder `css`, folder `js`), lalu **seret** ke area unggah. Jangan memakai tombol "choose your files", karena tombol itu tidak bisa membawa folder. Klik **Commit changes**.
5. Periksa halaman repository. Di daftar paling atas harus ada `index.html`, folder `css`, dan folder `js`. Kalau berkas `style.css` atau `app.js` malah terlihat lepas di luar folder, hapus repository lalu ulangi langkah 4.
6. Berkas `.nojekyll` biasanya tersembunyi di Windows dan Mac. Kalau tidak terlihat di repository, klik **Add file → Create new file**, beri nama `.nojekyll`, biarkan kosong, lalu klik **Commit changes**.
7. Buka **Settings → Pages**. Pada **Source** pilih *Deploy from a branch*, branch `main`, folder `/ (root)`, lalu klik **Save**.
8. Tunggu 1–2 menit, lalu muat ulang halaman Settings → Pages. Alamat demo Anda:
   `https://<username-github>.github.io/<nama-repository>/`

### Sudah pernah memasang versi demo yang lama?

Unggah ulang seluruh isi folder ke repository yang sama (langkah 4) dan pilih timpa. Berkas lama `js/demo-kode.js`, `js/demo-server.js`, dan `js/demo-panel.js` sudah tidak dipakai. Berkas itu boleh dihapus, dan kalau dibiarkan pun tidak mengganggu. Pengunjung lama otomatis mendapat data dan akun yang baru saat membuka situs. Kalau halaman masih tampil versi lama, tekan **Ctrl+Shift+R**.

## Cara mencoba

**Sebagai guru** (`demo.guru`):
- **Sesi & Absensi**: buka sesi di "Lab Fisika (Demo)". Lokasi GPS disimulasikan.
- **Ujian**: buka "Ulangan Harian 1 – Mekanika" lalu beri nilai jawaban uraian siswa.
- **Tugas**: "Laporan Praktikum Hukum Archimedes" punya jawaban yang belum dinilai.
- **Laporan**: lihat grafik dan rekap nilai per kelas.
- **Pengaturan → Tema**: ganti warna dan nama aplikasi. Perubahan hanya berlaku di browser Anda.

**Sebagai siswa** (`demo.siswa1` atau `demo.siswa2`):
- **Beranda**: tombol Absen Hadir muncul setelah guru membuka sesi. Coba masuk sebagai guru dulu untuk membuka sesi, lalu ganti ke akun siswa.
- **Ujian**: kerjakan "Latihan Gelombang & Optik".
- **Tugas**: unggah jawaban untuk "LKPD 3 – Teori Kinetik Gas".
- **Profil**: lihat nilai, kehadiran, dan progres belajar.

**Tab DEMO** (tepi kanan layar) berisi:
- daftar akun untuk berpindah peran dengan sekali klik,
- pilihan lokasi GPS: **Di lab** (absen diterima) atau **Di luar ±400 m** (absen ditolak karena di luar radius),
- tombol **Atur ulang data demo** untuk menghapus semua perubahan dan memuat data contoh dari awal.

## Menjalankan di komputer sendiri

Browser tidak bisa menjalankan situs ini dengan cara klik dua kali `index.html`. Gunakan server kecil:

1. Pasang Python dari https://www.python.org jika belum ada.
2. Buka Terminal atau PowerShell di folder demo (folder yang berisi `index.html`).
3. Ketik `python -m http.server 8000` lalu tekan Enter.
4. Buka `http://localhost:8000` di Chrome atau Edge.

## Batasan demo

- Data hanya tersimpan di browser tempat demo dibuka. Perangkat atau browser lain akan menampilkan data awal.
- Tidak terhubung ke database, Google Drive, atau layanan asli mana pun.
- Lokasi GPS palsu (bisa dipilih di tab DEMO). Lokasi asli Anda tidak dibaca.
- Berkas dan foto yang diunggah (termasuk lewat tombol "Ambil foto") hanya disimpan di browser ini, dan berkas yang besar bisa hilang saat halaman dimuat ulang.
- Masuk dengan Google tidak tersedia. Gunakan akun demo di atas.
- Ganti sandi dan "keluar dari semua perangkat" dikunci, supaya akun demo tetap bisa dipakai semua pengunjung.
- Jangan memasukkan data asli siswa atau sekolah.

## Isi folder

```
index.html            halaman utama (aplikasi asli + mesin demo)
css/style.css         tampilan aplikasi (sama dengan web asli)
css/demo.css          tampilan tab dan panel DEMO
js/config.js          penanda mode demo (bukan alamat server sungguhan)
js/demo.js            mesin demo: server di browser, GPS simulasi, panel "Akun & data demo"
js/demo-backend.js    logika server PhysicsLearn versi browser + data contoh + akun demo
js/*.js lainnya       aplikasi PhysicsLearn (sama dengan web asli)
.nojekyll             agar GitHub Pages menyajikan semua berkas apa adanya
```
