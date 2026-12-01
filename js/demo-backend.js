/* Kode.gs PhysicsLearn v1.1.0 dibungkus agar bisa dijalankan di browser (situs demo).
 * Setiap pemanggilan pabrik = satu eksekusi Apps Script baru. Jangan diedit: dibuat oleh demo-web/build.js. */
window.__PL_GAS_PABRIK = function (__layananGAS__) {
  var SpreadsheetApp = __layananGAS__.SpreadsheetApp, DriveApp = __layananGAS__.DriveApp, CacheService = __layananGAS__.CacheService, PropertiesService = __layananGAS__.PropertiesService, LockService = __layananGAS__.LockService, Utilities = __layananGAS__.Utilities, ContentService = __layananGAS__.ContentService, UrlFetchApp = __layananGAS__.UrlFetchApp, Session = __layananGAS__.Session, ScriptApp = __layananGAS__.ScriptApp, Logger = __layananGAS__.Logger, console = __layananGAS__.console;
/**
 * =====================================================================
 *  PhysicsLearn — LMS Pembelajaran Fisika
 *  Backend: Google Apps Script sebagai REST API (JSON murni)
 *  Frontend terpisah (GitHub Pages) memanggil lewat fetch() POST text/plain.
 *
 *  Cara pasang singkat (lengkapnya di PANDUAN-INSTALASI.md):
 *   1. Tempel seluruh berkas ini ke editor Apps Script (berkas Kode.gs).
 *   2. Jalankan setupAppEnvironment() SEKALI → catat akun guru & akses darurat di log.
 *   3. Deploy → Web app → Execute as: Me, Who has access: Anyone.
 *   4. Tempel URL /exec ke js/config.js di frontend.
 *
 *  ATURAN RAHASIA: semua ID & rahasia hanya di Script Properties.
 *  Tidak ada token, sandi, atau hash di kode maupun di Google Sheets.
 * =====================================================================
 */

const APP_VERSION = '1.1.0';
const APP_DEFAULT_NAME = 'PhysicsLearn';
const TZ = 'Asia/Jakarta';
const SESI_HARI = 7;                 // masa berlaku token login (PRD FR-01)
const HASH_ITER = 300;               // iterasi hash sandi (lambat disengaja)

// ---------------------------------------------------------------------
// SKEMA DATABASE (urutan kolom = urutan di sheet). Kolom tambahan v1
// diletakkan di akhir agar kolom PRD tetap di posisi aslinya.
// ---------------------------------------------------------------------
const SKEMA = {
  AppConfig: ['kunci', 'nilai', 'keterangan'],
  Pengaturan: ['kunci', 'nilai'],
  Lokasi: ['id_lokasi', 'nama_lokasi', 'lat', 'lng', 'radius_m', 'akurasi_maks_m', 'aktif'],
  Pengguna: ['id_user', 'peran', 'nama', 'nis', 'email', 'username', 'password_hash', 'salt', 'metode_login',
    'id_kelas', 'foto_url', 'status', 'dibuat_pada', 'login_terakhir', 'wajib_ganti_sandi'],
  Kelas: ['id_kelas', 'nama_kelas', 'tingkat', 'tahun_ajaran', 'kode_kelas', 'status'],
  Materi: ['id_materi', 'id_kelas', 'topik', 'judul', 'deskripsi', 'tipe', 'file_id', 'url', 'thumbnail_url',
    'urutan', 'status_terbit', 'dibuat_pada', 'nama_file'],
  Progres_Materi: ['id_progres', 'id_materi', 'id_siswa', 'status', 'waktu'],
  Tugas: ['id_tugas', 'id_kelas', 'judul', 'instruksi', 'lampiran_file_id', 'tipe_file_diizinkan', 'ukuran_maks_mb',
    'tenggat', 'izinkan_terlambat', 'nilai_maks', 'status', 'lampiran_nama', 'dibuat_pada', 'topik'],
  Pengumpulan: ['id_pengumpulan', 'id_tugas', 'id_siswa', 'file_id', 'nama_file', 'tipe_file', 'ukuran_kb',
    'waktu_kumpul', 'terlambat', 'nilai', 'komentar', 'status', 'dinilai_pada'],
  Bank_Soal: ['id_soal', 'topik', 'tipe', 'pertanyaan', 'gambar_file_id', 'opsi_json', 'kunci', 'bobot',
    'pembahasan', 'tingkat_kesulitan', 'dibuat_pada'],
  Ujian: ['id_ujian', 'id_kelas', 'jenis', 'judul', 'daftar_soal_json', 'durasi_menit', 'mulai', 'selesai',
    'maks_percobaan', 'acak_soal', 'acak_opsi', 'mode_nilai', 'status', 'nilai_dirilis', 'topik', 'dibuat_pada'],
  Jawaban_Ujian: ['id_percobaan', 'id_ujian', 'id_siswa', 'mulai', 'selesai', 'jawaban_json', 'skor_otomatis',
    'skor_uraian', 'nilai_akhir', 'jumlah_pindah_tab', 'status', 'urutan_json', 'uraian_json', 'batas_waktu'],
  Sesi: ['id_sesi', 'id_kelas', 'id_lokasi', 'topik', 'lat', 'lng', 'akurasi_m', 'jarak_m', 'status_lokasi',
    'dibuka', 'ditutup', 'status', 'batas_tutup'],
  Absensi: ['id_absen', 'id_sesi', 'id_siswa', 'status', 'waktu', 'dicatat_oleh', 'keterangan', 'jarak_m'],
  Pengingat: ['id_pengingat', 'id_kelas', 'jenis', 'ref_id', 'judul', 'dibuat_pada', 'kedaluwarsa'],
  Pengingat_Dibaca: ['id_pengingat', 'id_siswa', 'waktu_baca'],
  Log: ['waktu', 'id_user', 'aksi', 'detail']
};

// Kolom yang wajib berformat teks (mencegah angka 0 di depan hilang).
const KOLOM_TEKS = {
  Pengguna: ['id_user', 'nis', 'username', 'email', 'id_kelas'],
  Kelas: ['id_kelas', 'kode_kelas', 'tahun_ajaran'],
  Pengaturan: ['kunci', 'nilai'],
  AppConfig: ['kunci', 'nilai']
};

// Tabel yang terlalu besar/sering berubah untuk di-cache utuh.
const TANPA_CACHE = { Jawaban_Ujian: 1, Log: 1, AppConfig: 1 };

const TOPIK_FISIKA = ['Mekanika', 'Fluida', 'Termodinamika', 'Gelombang & Bunyi', 'Optik', 'Listrik & Magnet', 'Fisika Modern'];

const PENGATURAN_DEFAULT = {
  nama_aplikasi: APP_DEFAULT_NAME,
  tagline: 'Belajar fisika jadi seru',
  logo_file_id: '',
  logo_thumb_url: '',
  favicon_url: '',
  warna_primer: '#2F6DB0',
  warna_sekunder: '#1B3A6B',
  warna_aksen: '#F6C343',
  mode_tema: 'biru-elektron',
  batas_ketuntasan: '75',
  tahun_ajaran: '2026/2027',
  semester: 'Ganjil',
  gps_wajib_siswa: 'N',
  durasi_sesi_menit: '90',
  ukuran_maks_dokumen_mb: '10',
  ukuran_maks_video_mb: '25',
  nama_guru: '',
  nama_sekolah: ''
};
// Pengaturan yang aman dikirim ke browser (allowlist).
const PENGATURAN_PUBLIK = Object.keys(PENGATURAN_DEFAULT).filter(function (k) { return k !== 'logo_file_id'; });

// =====================================================================
// SCRIPT PROPERTIES — satu pintu (dibaca sekali per eksekusi)
// =====================================================================
const PROPS = PropertiesService.getScriptProperties();
let _PROP_MEMO = null;
function prop_(key, def) {
  if (!_PROP_MEMO) _PROP_MEMO = PROPS.getProperties();
  const v = _PROP_MEMO[key];
  return v === undefined || v === null || v === '' ? (def === undefined ? '' : def) : v;
}
function setProp_(key, val) { PROPS.setProperty(key, String(val)); if (_PROP_MEMO) _PROP_MEMO[key] = String(val); }
function setProps_(obj) {
  PROPS.setProperties(obj);
  if (_PROP_MEMO) Object.keys(obj).forEach(function (k) { _PROP_MEMO[k] = String(obj[k]); });
}
function delProp_(key) { PROPS.deleteProperty(key); if (_PROP_MEMO) delete _PROP_MEMO[key]; }

// =====================================================================
// RESPON & ERROR
// =====================================================================
function ok_(data, message) { return { success: true, data: data === undefined ? null : data, message: message || '' }; }
function fail_(message, extra) {
  const r = { success: false, message: message };
  if (extra) Object.keys(extra).forEach(function (k) { r[k] = extra[k]; });
  return r;
}
/** Lempar kesalahan yang pesannya aman ditampilkan ke pengguna. */
function gagal_(pesan, code) { const e = new Error(pesan); e.userFacing = true; e.code = code || ''; throw e; }
function errRes_(err, action) {
  if (err && err.userFacing) return fail_(err.message, err.code ? { code: err.code } : null);
  const ref = Utilities.getUuid().slice(0, 8).toUpperCase();
  console.error('[' + ref + '] ' + action + ': ' + (err && err.stack ? err.stack : err));
  return fail_('Terjadi kesalahan di server (kode ' + ref + '). Coba lagi sebentar lagi.', { code: 'SERVER' });
}
function jsonOut_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// =====================================================================
// UTILITAS UMUM
// =====================================================================
function now_() { return new Date(); }
function iso_(v) {
  if (v === '' || v === null || v === undefined) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v.getTime()) ? '' : v.toISOString();
  return String(v);
}
function tanggal_(v) {                       // ISO / Date / '' → Date atau ''
  if (v === '' || v === null || v === undefined) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return v;
  const d = new Date(v);
  return isNaN(d.getTime()) ? '' : d;
}
function ms_(v) { const d = tanggal_(v); return d ? d.getTime() : 0; }
function num_(v, def) { const n = Number(v); return isNaN(n) ? (def === undefined ? 0 : def) : n; }
function str_(v, max) { const s = v === null || v === undefined ? '' : String(v).trim(); return max ? s.slice(0, max) : s; }
function yes_(v) { return v === true || v === 'Y' || v === 'y' || v === 'true' || v === 1 || v === '1' || v === 'Ya'; }
function lower_(v) { return str_(v).toLowerCase(); }
function bulat_(n, d) { const p = Math.pow(10, d || 0); return Math.round(Number(n) * p) / p; }
function id_(prefix) { return prefix + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 10).toUpperCase(); }
function emailValid_(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || '')); }
function fmtTgl_(d, pola) { return Utilities.formatDate(tanggal_(d) || new Date(), TZ, pola || 'yyyy-MM-dd'); }
function parseJson_(s, def) { try { return s ? JSON.parse(s) : def; } catch (e) { return def; } }
function unik_(arr) { const s = {}; return arr.filter(function (x) { if (s[x]) return false; s[x] = 1; return true; }); }

/** Cegah formula injection: nilai teks diawali = + - @ diberi tanda kutip. */
function aman_(v) {
  if (typeof v === 'string') {
    let s = v.length > 49000 ? v.slice(0, 49000) : v;
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return s;
  }
  return v;
}

/** Jarak dua titik GPS (meter) — rumus Haversine. */
function haversine_(lat1, lng1, lat2, lng2) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

// =====================================================================
// KUNCI (LockService) — pendek, tidak reentrant ganda
// =====================================================================
let _LOCK_DEPTH = 0;
function withLock_(fn) {
  if (_LOCK_DEPTH > 0) return fn();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) gagal_('Server sedang sibuk. Coba lagi beberapa detik lagi.', 'BUSY');
  _LOCK_DEPTH++;
  try { return fn(); }
  finally { _LOCK_DEPTH--; lock.releaseLock(); }
}

// =====================================================================
// CACHE — pecahan (nilai > 100 KB) + versi per lingkup
// =====================================================================
const CacheX = {
  SZ: 90000,
  c: function () { return CacheService.getScriptCache(); },
  get: function (key) {
    try {
      const c = this.c(), head = c.get(key);
      if (head === null || head === undefined) return null;
      if (head.indexOf('__chunks:') !== 0) return JSON.parse(head);
      const n = Number(head.slice(9)), keys = [];
      for (let i = 0; i < n; i++) keys.push(key + '#' + i);
      const parts = c.getAll(keys);
      let s = '';
      for (let i = 0; i < n; i++) { if (parts[keys[i]] === undefined || parts[keys[i]] === null) return null; s += parts[keys[i]]; }
      return JSON.parse(s);
    } catch (e) { return null; }
  },
  put: function (key, val, ttl) {
    try {
      const s = JSON.stringify(val), c = this.c();
      if (s.length <= this.SZ) { c.put(key, s, ttl); return true; }
      const n = Math.ceil(s.length / this.SZ);
      if (n > 10) return false;                      // terlalu besar → baca langsung dari Sheets
      const m = {};
      for (let i = 0; i < n; i++) m[key + '#' + i] = s.substr(i * this.SZ, this.SZ);
      c.putAll(m, ttl);
      c.put(key, '__chunks:' + n, ttl);              // kepala ditulis TERAKHIR
      return true;
    } catch (e) { return false; }
  },
  del: function (key) { try { this.c().remove(key); } catch (e) { /* abaikan */ } }
};

const _VER_MEMO = {};
function ver_(scope) {
  if (_VER_MEMO[scope]) return _VER_MEMO[scope];
  const c = CacheService.getScriptCache();
  let v = c.get('ver_' + scope);
  if (!v) { v = String(Date.now()); c.put('ver_' + scope, v, 21600); }
  _VER_MEMO[scope] = v;
  return v;
}
function bump_(scope) {
  const v = String(Date.now()) + Math.floor(Math.random() * 1000);
  CacheService.getScriptCache().put('ver_' + scope, v, 21600);
  _VER_MEMO[scope] = v;
}

// =====================================================================
// AKSES SPREADSHEET — baca sekali per eksekusi, cache berversi per tabel
// =====================================================================
let _SS = null;
function ss_() {
  if (_SS) return _SS;
  const id = prop_('SPREADSHEET_ID');
  if (!id) gagal_('Aplikasi belum dipasang. Jalankan setupAppEnvironment() di editor Apps Script.', 'SETUP');
  _SS = SpreadsheetApp.openById(id);
  return _SS;
}
function sheet_(nama) {
  const sh = ss_().getSheetByName(nama);
  if (!sh) gagal_('Sheet "' + nama + '" tidak ditemukan. Jalankan setupAppEnvironment() lagi.', 'SETUP');
  return sh;
}

const _TBL = {};
function normSel_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v.getTime()) ? '' : v.toISOString();
  if (typeof v === 'string' && v.charAt(0) === "'") return v.slice(1);
  return v;
}
function bacaSheet_(nama) {
  const sh = sheet_(nama), values = sh.getDataRange().getValues();
  const headers = values.length ? values[0].map(String) : SKEMA[nama].slice();
  const rows = [];
  for (let r = 1; r < values.length; r++) {
    const row = values[r];
    if (row.join('') === '') continue;
    const o = { _r: r + 1 };
    for (let i = 0; i < headers.length; i++) if (headers[i]) o[headers[i]] = normSel_(row[i]);
    rows.push(o);
  }
  return { headers: headers, rows: rows };
}
/** Baca tabel sebagai array objek (setiap objek punya _r = nomor baris). */
function tabel_(nama, opts) {
  opts = opts || {};
  if (!opts.fresh && _TBL[nama]) return _TBL[nama].rows;
  let t = null;
  const key = 'tbl_' + nama + '_' + ver_('t_' + nama);
  if (!opts.fresh && !TANPA_CACHE[nama]) t = CacheX.get(key);
  if (!t) {
    t = bacaSheet_(nama);
    if (!TANPA_CACHE[nama]) CacheX.put(key, t, 21600);
  }
  _TBL[nama] = t;
  return t.rows;
}
function headers_(nama) { if (!_TBL[nama]) tabel_(nama); return _TBL[nama].headers; }
function lepasMemo_(nama) { delete _TBL[nama]; bump_('t_' + nama); bump_('adm'); }
function barisDari_(nama, o) { return headers_(nama).map(function (h) { return h && o[h] !== undefined ? aman_(o[h]) : ''; }); }
function cari_(nama, kolom, nilai) {
  const rows = tabel_(nama);
  for (let i = 0; i < rows.length; i++) if (String(rows[i][kolom]) === String(nilai)) return rows[i];
  return null;
}
function filter_(nama, fn) { return tabel_(nama).filter(fn); }

/** Tambah banyak baris dalam satu kali tulis. */
function tambah_(nama, objs) {
  if (!objs || !objs.length) return;
  const sh = sheet_(nama), h = headers_(nama);
  const data = objs.map(function (o) { return barisDari_(nama, o); });
  const start = Math.max(sh.getLastRow(), 1) + 1;
  sh.getRange(start, 1, data.length, h.length).setValues(data);
  lepasMemo_(nama);
}
/** Perbarui satu baris (objek harus berisi _r). Hanya kolom yang dipatch yang ditulis ulang. */
function ubah_(nama, row, patch) {
  const h = headers_(nama), sh = sheet_(nama);
  const merged = {};
  h.forEach(function (k) { merged[k] = row[k]; });
  Object.keys(patch).forEach(function (k) { merged[k] = patch[k]; });
  let c1 = h.length, c2 = -1;
  Object.keys(patch).forEach(function (k) { const i = h.indexOf(k); if (i > -1) { c1 = Math.min(c1, i); c2 = Math.max(c2, i); } });
  if (c2 < 0) return merged;
  const slice = [];
  for (let i = c1; i <= c2; i++) slice.push(aman_(merged[h[i]] === undefined ? '' : merged[h[i]]));
  sh.getRange(row._r, c1 + 1, 1, slice.length).setValues([slice]);
  lepasMemo_(nama);
  merged._r = row._r;
  return merged;
}
/** Perbarui banyak baris: ditulis sebagai satu blok dari baris terkecil sampai terbesar. */
function ubahBanyak_(nama, list) {
  if (!list.length) return;
  const sh = sheet_(nama), h = headers_(nama);
  let rMin = Infinity, rMax = -1;
  list.forEach(function (it) { rMin = Math.min(rMin, it.row._r); rMax = Math.max(rMax, it.row._r); });
  const block = sh.getRange(rMin, 1, rMax - rMin + 1, h.length).getValues();
  list.forEach(function (it) {
    const line = block[it.row._r - rMin];
    Object.keys(it.patch).forEach(function (k) { const i = h.indexOf(k); if (i > -1) line[i] = aman_(it.patch[k]); });
  });
  sh.getRange(rMin, 1, block.length, h.length).setValues(block);
  lepasMemo_(nama);
}
function hapusBaris_(nama, row) { sheet_(nama).deleteRow(row._r); lepasMemo_(nama); }
/** Hapus banyak baris (dari bawah ke atas agar nomor baris tidak bergeser). */
function hapusBanyak_(nama, rows) {
  const sh = sheet_(nama);
  rows.map(function (r) { return r._r; }).sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
  if (rows.length) lepasMemo_(nama);
}

// =====================================================================
// PENGATURAN (sheet Pengaturan, Kelas C)
// =====================================================================
function pengaturan_() {
  const out = {};
  Object.keys(PENGATURAN_DEFAULT).forEach(function (k) { out[k] = PENGATURAN_DEFAULT[k]; });
  tabel_('Pengaturan').forEach(function (r) { if (r.kunci) out[r.kunci] = r.nilai === undefined ? '' : String(r.nilai); });
  return out;
}
function pengaturanPublik_() {
  const p = pengaturan_(), out = {};
  PENGATURAN_PUBLIK.forEach(function (k) { out[k] = p[k]; });
  out.googleLogin = !!prop_('GOOGLE_CLIENT_ID');
  out.googleClientId = prop_('GOOGLE_CLIENT_ID');   // Client ID bukan rahasia (dibutuhkan browser)
  // Mode demo (hanya di proyek khusus demo): akun etalase ditampilkan di halaman masuk.
  if (prop_('DEMO_MODE') === 'on') out.demo = { aktif: true, akun: demoAkunEtalase_(), reset: '03.00' };
  out.topik = TOPIK_FISIKA;
  return out;
}

// =====================================================================
// LOG AKTIVITAS (tanpa payload rahasia)
// =====================================================================
const _LOGQ = [];
function log_(idUser, aksi, detail) { _LOGQ.push([new Date(), idUser || '-', aksi, str_(detail, 300)]); }
function flushLogs_() {
  if (!_LOGQ.length || !prop_('SPREADSHEET_ID')) return;
  try {
    const sh = sheet_('Log');
    _LOGQ.forEach(function (row) { sh.appendRow(row.map(aman_)); });
    _LOGQ.length = 0;
  } catch (e) { console.error('Gagal menulis log: ' + e.message); }
}
const POLA_RAHASIA = /(token|password|passwd|sandi|secret|rahasia|credential|api[_-]?key|apikey|hash|salt|authorization|otp|pin|base64|file)/i;
function redaksi_(o, d) {
  d = d || 0;
  if (o === null || typeof o !== 'object' || d > 4) return o;
  if (Array.isArray(o)) return o.slice(0, 20).map(function (x) { return redaksi_(x, d + 1); });
  const out = {};
  Object.keys(o).forEach(function (k) { out[k] = POLA_RAHASIA.test(k) ? '[DISAMARKAN]' : redaksi_(o[k], d + 1); });
  return out;
}
// =====================================================================
// KRIPTO — acak kuat, hash sandi, perbandingan aman, penyamaran
// =====================================================================
function acak_(n, huruf) {
  huruf = huruf || 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let s = '';
  while (s.length < n) {
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid())
      .forEach(function (b) { if (s.length < n) s += huruf[(b & 0xff) % huruf.length]; });
  }
  return s;
}
function sandiAcak_(n) { const s = acak_(n || 12); return /\d/.test(s) && /[A-Za-z]/.test(s) ? s : sandiAcak_(n); }
function kodeKelas_() { return acak_(6, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'); }

function hashPass_(pass, salt) {
  let h = String(pass);
  for (let i = 0; i < HASH_ITER; i++) h = Utilities.base64Encode(Utilities.computeHmacSha256Signature(h + salt, salt));
  return h;
}
function samaAman_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
function samarkan_(v) { v = String(v || ''); return !v ? '' : v.length <= 8 ? '••••••' : v.slice(0, 4) + '••••••' + v.slice(-3); }
function sandiKuat_(s, minLen) {
  s = String(s || '');
  return s.length >= (minLen || 8) && /[A-Za-z]/.test(s) && /\d/.test(s);
}

// =====================================================================
// TOKEN SESI HMAC (tanpa state) + pencabutan per akun
// =====================================================================
function secret_() {
  let s = prop_('SESSION_SECRET');
  if (!s) { s = acak_(64); setProp_('SESSION_SECRET', s); }
  return s;
}
function hmac_(s) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(s, secret_())).replace(/=+$/, '');
}
function buatToken_(idUser, peran, darurat) {
  const now = Date.now();
  const p = { u: idUser, r: peran, i: now, x: now + SESI_HARI * 86400000, d: darurat ? 1 : 0 };
  const body = Utilities.base64EncodeWebSafe(JSON.stringify(p)).replace(/=+$/, '');
  return body + '.' + hmac_(body);
}
function verifyToken_(t) {
  try {
    const parts = String(t || '').split('.');
    if (parts.length !== 2 || !samaAman_(hmac_(parts[0]), parts[1])) return null;
    let b = parts[0];
    while (b.length % 4) b += '=';
    const p = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(b)).getDataAsString());
    if (!p.x || p.x < Date.now()) return null;
    const rev = Number(CacheService.getScriptCache().get('rev_' + p.u) || prop_('REV_' + p.u) || 0);
    if (p.i < rev) return null;
    return p;
  } catch (e) { return null; }
}
/** Cabut semua token milik akun (logout dari semua perangkat / dinonaktifkan / reset sandi). */
function cabutSesi_(idUser) {
  const t = String(Date.now());
  setProp_('REV_' + idUser, t);
  CacheService.getScriptCache().put('rev_' + idUser, t, 21600);
}
function rotasiSecretSesi() { setProp_('SESSION_SECRET', acak_(64)); Logger.log('✅ SESSION_SECRET dirotasi — semua pengguna harus masuk lagi.'); }

/** Ubah token menjadi konteks pengguna (selalu dicek ulang ke sheet Pengguna). */
function sesiDariToken_(token) {
  const p = verifyToken_(token);
  if (!p) return null;
  if (p.d) return { id_user: 'darurat', peran: 'guru', nama: 'Akses Darurat', darurat: true, id_kelas: '' };
  const u = cari_('Pengguna', 'id_user', p.u);
  if (!u || u.status !== 'aktif' || u.peran !== p.r) return null;
  return { id_user: u.id_user, peran: u.peran, nama: u.nama, id_kelas: String(u.id_kelas || ''), nis: String(u.nis || ''), email: u.email, row: u };
}

function profilPublik_(u) {
  if (!u) return null;
  const kelas = u.id_kelas ? cari_('Kelas', 'id_kelas', u.id_kelas) : null;
  return {
    id_user: u.id_user, peran: u.peran, nama: u.nama, nis: String(u.nis || ''), email: u.email || '',
    username: u.username || '', id_kelas: String(u.id_kelas || ''), nama_kelas: kelas ? kelas.nama_kelas : '',
    punyaFoto: !!u.foto_url, metode_login: u.metode_login || 'akun', status: u.status,
    wajibGantiSandi: yes_(u.wajib_ganti_sandi), darurat: false
  };
}

// =====================================================================
// LOGIN — sandi, Google, darurat, pendaftaran
// =====================================================================
function cariAkun_(identitas) {
  const id = lower_(identitas);
  if (!id) return null;
  const rows = tabel_('Pengguna');
  for (let i = 0; i < rows.length; i++) {
    const u = rows[i];
    if (lower_(u.username) === id || (u.nis !== '' && String(u.nis).trim() === identitas.trim()) || (u.email && lower_(u.email) === id)) return u;
  }
  return null;
}
function cekKunci_(id) {
  const c = CacheService.getScriptCache(), sampai = Number(c.get('kunci_' + id) || 0);
  if (sampai > Date.now()) {
    gagal_('Terlalu banyak percobaan masuk. Akun dikunci sementara, coba lagi ' + Math.ceil((sampai - Date.now()) / 60000) + ' menit lagi.', 'LOCKED');
  }
}
function catatGagal_(id) {
  const c = CacheService.getScriptCache(), n = Number(c.get('gagal_' + id) || 0) + 1;
  if (n >= 5) { c.put('kunci_' + id, String(Date.now() + 15 * 60000), 900); c.remove('gagal_' + id); }
  else c.put('gagal_' + id, String(n), 900);
  Utilities.sleep(300);
  return n;
}
function statusBolehMasuk_(u) {
  if (u.status === 'menunggu') gagal_('Akun Anda masih menunggu persetujuan guru.', 'PENDING');
  if (u.status !== 'aktif') gagal_('Akun Anda dinonaktifkan. Hubungi guru.', 'INACTIVE');
}
function suksesMasuk_(u) {
  withLock_(function () {
    const fresh = cari_('Pengguna', 'id_user', u.id_user);
    if (fresh) ubah_('Pengguna', fresh, { login_terakhir: new Date() });
  });
  log_(u.id_user, 'LOGIN', u.peran + ' ' + (u.username || u.nis));
  return ok_({ token: buatToken_(u.id_user, u.peran, false), me: profilPublik_(u) }, 'Selamat datang, ' + u.nama + '!');
}

function apiLogin_(ctx, d) {
  const identitas = str_(d.username, 120), sandi = String(d.password || '');
  if (!identitas || !sandi) return fail_('Isi NIS/username dan kata sandi.');
  const kunciId = lower_(identitas);
  const etalase = demoEtalase_(identitas);        // akun demo publik tidak dikunci agar tidak bisa dijahili
  if (!etalase) cekKunci_(kunciId);
  const u = cariAkun_(identitas);
  if (!u || !u.password_hash || !samaAman_(hashPass_(sandi, u.salt), u.password_hash)) {
    const n = etalase ? 0 : catatGagal_(kunciId);
    return fail_('NIS/username atau kata sandi salah.' + (n >= 3 ? ' Sisa percobaan: ' + Math.max(0, 5 - n) + '.' : ''));
  }
  statusBolehMasuk_(u);
  CacheService.getScriptCache().remove('gagal_' + kunciId);
  return suksesMasuk_(u);
}

function verifyGoogleIdToken_(idToken) {
  const cid = prop_('GOOGLE_CLIENT_ID');
  if (!cid) gagal_('Login Google belum diaktifkan oleh guru.');
  const r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) gagal_('Token Google tidak valid atau kedaluwarsa. Coba lagi.');
  const p = JSON.parse(r.getContentText());
  if (p.aud !== cid) gagal_('Token Google bukan untuk aplikasi ini.');
  if (['accounts.google.com', 'https://accounts.google.com'].indexOf(p.iss) === -1) gagal_('Penerbit token tidak dikenal.');
  if (String(p.email_verified) !== 'true') gagal_('Email Google belum terverifikasi.');
  if (Number(p.exp) * 1000 < Date.now()) gagal_('Token Google kedaluwarsa. Coba lagi.');
  return { email: lower_(p.email), nama: p.name || '' };
}
function apiGoogle_(ctx, d) {
  const g = verifyGoogleIdToken_(str_(d.credential, 5000));
  const u = tabel_('Pengguna').filter(function (x) { return x.email && lower_(x.email) === g.email; })[0];
  if (!u) return fail_('Akun belum terdaftar, hubungi guru.', { code: 'NOT_REGISTERED' });
  statusBolehMasuk_(u);
  return suksesMasuk_(u);
}

function apiDaftar_(ctx, d) {
  const nama = str_(d.nama, 80), nis = str_(d.nis, 30), email = lower_(d.email), kode = str_(d.kode_kelas, 12).toUpperCase();
  const sandi = String(d.password || '');
  if (nama.length < 3) return fail_('Nama lengkap minimal 3 huruf.');
  if (!/^[0-9A-Za-z.\-]{3,30}$/.test(nis)) return fail_('NIS hanya boleh berisi angka/huruf (3–30 karakter).');
  if (email && !emailValid_(email)) return fail_('Format email tidak valid.');
  if (!sandiKuat_(sandi)) return fail_('Kata sandi minimal 8 karakter dan berisi huruf serta angka.');
  return withLock_(function () {
    const kelas = tabel_('Kelas', { fresh: true }).filter(function (k) { return String(k.kode_kelas).toUpperCase() === kode && k.status === 'aktif'; })[0];
    if (!kelas) return fail_('Kode kelas tidak ditemukan. Periksa lagi kode dari guru.');
    const users = tabel_('Pengguna', { fresh: true });
    if (users.some(function (u) { return String(u.nis) === nis; })) return fail_('NIS ini sudah terdaftar. Hubungi guru bila lupa kata sandi.');
    if (email && users.some(function (u) { return lower_(u.email) === email; })) return fail_('Email ini sudah dipakai akun lain.');
    const salt = Utilities.getUuid();
    tambah_('Pengguna', [{
      id_user: id_('SIS'), peran: 'siswa', nama: nama, nis: nis, email: email, username: nis.toLowerCase(),
      password_hash: hashPass_(sandi, salt), salt: salt, metode_login: email ? 'akun+google' : 'akun',
      id_kelas: kelas.id_kelas, foto_url: '', status: 'menunggu', dibuat_pada: new Date(), login_terakhir: '', wajib_ganti_sandi: 'N'
    }]);
    log_('-', 'DAFTAR', nis + ' → ' + kelas.nama_kelas);
    return ok_({ status: 'menunggu', nama_kelas: kelas.nama_kelas }, 'Pendaftaran terkirim. Tunggu persetujuan guru.');
  });
}

function apiDarurat_(ctx, d) {
  const c = CacheService.getScriptCache(), kunci = Number(prop_('DARURAT_KUNCI_SAMPAI') || 0);
  if (kunci > Date.now()) return fail_('Akses darurat dikunci sementara. Coba lagi ' + Math.ceil((kunci - Date.now()) / 60000) + ' menit lagi.', { code: 'LOCKED' });
  const user = prop_('EMERGENCY_USER'), hash = prop_('EMERGENCY_PASS_HASH'), salt = prop_('EMERGENCY_SALT');
  if (!user || !hash || !salt) return fail_('Akses darurat belum dikonfigurasi. Jalankan setupAppEnvironment().');
  const okk = samaAman_(String(d.username || ''), user) && samaAman_(hashPass_(String(d.password || ''), salt), hash);
  if (!okk) {
    const n = Number(c.get('darurat_gagal') || 0) + 1;
    c.put('darurat_gagal', String(n), 900);
    if (n >= 5) { setProp_('DARURAT_KUNCI_SAMPAI', String(Date.now() + 15 * 60000)); c.remove('darurat_gagal'); }
    log_('darurat', 'LOGIN_DARURAT_GAGAL', 'Percobaan ke-' + n);
    Utilities.sleep(600);
    return fail_('Nama pengguna atau kata sandi salah.' + (n >= 3 ? ' Sisa percobaan: ' + Math.max(0, 5 - n) + '.' : ''));
  }
  c.remove('darurat_gagal');
  log_('darurat', 'LOGIN_DARURAT', 'Akses darurat dipakai');
  const me = { id_user: 'darurat', peran: 'guru', nama: 'Akses Darurat', darurat: true, wajibGantiSandi: false, punyaFoto: false };
  return ok_({ token: buatToken_('darurat', 'guru', true), me: me }, 'Masuk dengan akses darurat.');
}

function apiKeluarSemua_(ctx) {
  cabutSesi_(ctx.me.id_user);
  return ok_(null, 'Anda keluar dari semua perangkat.');
}

function apiGantiSandi_(ctx, d) {
  if (ctx.me.darurat) return fail_('Akses darurat diganti dari Pengaturan → Keamanan.');
  const baru = String(d.baru || '');
  if (!sandiKuat_(baru)) return fail_('Kata sandi baru minimal 8 karakter dan berisi huruf serta angka.');
  return withLock_(function () {
    const u = tabel_('Pengguna', { fresh: true }).filter(function (x) { return x.id_user === ctx.me.id_user; })[0];
    if (!u) return fail_('Akun tidak ditemukan.');
    if (!yes_(u.wajib_ganti_sandi) && !samaAman_(hashPass_(String(d.lama || ''), u.salt), u.password_hash)) return fail_('Kata sandi lama salah.');
    if (u.nis && baru === String(u.nis)) return fail_('Jangan memakai NIS sebagai kata sandi.');
    const salt = Utilities.getUuid();
    ubah_('Pengguna', u, { password_hash: hashPass_(baru, salt), salt: salt, wajib_ganti_sandi: 'N' });
    log_(u.id_user, 'GANTI_SANDI', '');
    return ok_(null, 'Kata sandi berhasil diganti.');
  });
}

// =====================================================================
// RAHASIA LEWAT DASHBOARD (allowlist + respons tersamar)
// =====================================================================
const RAHASIA_DASHBOARD = {
  GOOGLE_CLIENT_ID: { pola: /^[0-9A-Za-z\-]+\.apps\.googleusercontent\.com$/, pesan: 'Client ID harus berakhiran .apps.googleusercontent.com', maks: 200 }
};
function apiRahasiaStatus_() {
  const out = {};
  Object.keys(RAHASIA_DASHBOARD).forEach(function (k) { out[k] = { ada: !!prop_(k), samar: samarkan_(prop_(k)) }; });
  out.darurat = { user: prop_('EMERGENCY_USER') ? 'darurat' : '', terkunci: Number(prop_('DARURAT_KUNCI_SAMPAI') || 0) > Date.now() };
  return ok_(out);
}
function apiRahasiaSimpan_(ctx, d) {
  const k = String(d.kunci || ''), aturan = RAHASIA_DASHBOARD[k];
  if (!aturan) return fail_('Kunci tidak diizinkan.');
  if (d.nilai === '__HAPUS__') delProp_(k);
  else {
    const v = String(d.nilai || '').trim();
    if (!v) return fail_('Nilai kosong — tidak ada yang diubah.');
    if (aturan.pola && !aturan.pola.test(v)) return fail_(aturan.pesan || 'Format tidak valid.');
    setProp_(k, v.slice(0, aturan.maks || 500));
  }
  bump_('pub');
  log_(ctx.me.id_user, 'RAHASIA', k + (d.nilai === '__HAPUS__' ? ' dihapus' : ' diperbarui'));
  return ok_({ kunci: k, ada: !!prop_(k), samar: samarkan_(prop_(k)) }, 'Tersimpan.');
}
function apiGantiDarurat_(ctx, d) {
  const baru = String(d.baru || '');
  if (!sandiKuat_(baru, 12)) return fail_('Sandi darurat minimal 12 karakter dan berisi huruf serta angka.');
  const salt = Utilities.getUuid();
  setProps_({ EMERGENCY_USER: 'darurat', EMERGENCY_SALT: salt, EMERGENCY_PASS_HASH: hashPass_(baru, salt) });
  delProp_('DARURAT_KUNCI_SAMPAI');
  cabutSesi_('darurat');
  log_(ctx.me.id_user, 'GANTI_DARURAT', 'Kredensial darurat dirotasi');
  return ok_(null, 'Sandi akses darurat diganti. Sesi darurat lama telah dicabut.');
}

// =====================================================================
// FUNGSI EDITOR (jalankan manual dari editor Apps Script bila perlu)
// =====================================================================
function setupRahasia_() {
  secret_();
  if (!prop_('EMERGENCY_PASS_HASH')) {
    const sandi = sandiAcak_(16), salt = Utilities.getUuid();
    setProps_({ EMERGENCY_USER: 'darurat', EMERGENCY_SALT: salt, EMERGENCY_PASS_HASH: hashPass_(sandi, salt) });
    Logger.log('🔐 AKSES DARURAT (catat sekarang — hanya tampil sekali, ganti setelah masuk pertama)');
    Logger.log('   Halaman     : <alamat-frontend>/#/darurat');
    Logger.log('   Pengguna    : darurat');
    Logger.log('   Kata sandi  : ' + sandi);
  }
}
function resetAksesDarurat() {
  const p = sandiAcak_(16), salt = Utilities.getUuid();
  setProps_({ EMERGENCY_USER: 'darurat', EMERGENCY_SALT: salt, EMERGENCY_PASS_HASH: hashPass_(p, salt) });
  delProp_('DARURAT_KUNCI_SAMPAI');
  cabutSesi_('darurat');
  Logger.log('🔐 Akses darurat baru → pengguna: darurat · sandi: ' + p);
}
/** Bila guru lupa sandi: jalankan dari editor, sandi baru tampil di log. */
function resetSandiGuru() {
  const users = tabel_('Pengguna', { fresh: true }).filter(function (u) { return u.peran === 'guru'; });
  if (!users.length) { Logger.log('Belum ada akun guru. Jalankan setupAppEnvironment().'); return; }
  const p = sandiAcak_(12), salt = Utilities.getUuid();
  ubah_('Pengguna', users[0], { password_hash: hashPass_(p, salt), salt: salt, wajib_ganti_sandi: 'Y', status: 'aktif' });
  cabutSesi_(users[0].id_user);
  Logger.log('🔐 Sandi guru baru → username: ' + users[0].username + ' · sandi: ' + p + ' (wajib diganti saat masuk)');
}
// =====================================================================
// DAFTAR RUTE API — setiap aksi menyebut peran yang boleh memanggilnya.
// Peran SELALU diperiksa di server, bukan hanya disembunyikan di tampilan.
// =====================================================================
const PUB = 'publik', G = ['guru'], S = ['siswa'], GS = ['guru', 'siswa'];
const ROUTES = {
  // ---- publik ----
  'app.config': { roles: PUB, fn: apiAppConfig_ },
  'auth.login': { roles: PUB, fn: apiLogin_ },
  'auth.google': { roles: PUB, fn: apiGoogle_ },
  'auth.daftar': { roles: PUB, fn: apiDaftar_ },
  'auth.darurat': { roles: PUB, fn: apiDarurat_ },
  // ---- semua pengguna masuk ----
  'app.boot': { roles: GS, fn: apiBoot_ },
  'auth.keluarSemua': { roles: GS, fn: apiKeluarSemua_ },
  'profil.gantiSandi': { roles: GS, fn: apiGantiSandi_, write: true },
  'profil.foto': { roles: GS, fn: apiFotoSaya_ },
  'profil.unggahFoto': { roles: GS, fn: apiUnggahFoto_, write: true },
  'materi.list': { roles: GS, fn: apiMateriList_ },
  'materi.detail': { roles: GS, fn: apiMateriDetail_ },
  'tugas.list': { roles: GS, fn: apiTugasList_ },
  'tugas.detail': { roles: GS, fn: apiTugasDetail_ },
  'ujian.list': { roles: GS, fn: apiUjianList_ },
  // ---- siswa ----
  'siswa.beranda': { roles: S, fn: apiBerandaSiswa_ },
  'absen.hadir': { roles: S, fn: apiAbsenHadir_, write: true },
  'pengingat.list': { roles: S, fn: apiPengingatList_ },
  'pengingat.baca': { roles: S, fn: apiPengingatBaca_, write: true },
  'materi.selesai': { roles: S, fn: apiMateriSelesai_, write: true },
  'tugas.kumpul': { roles: S, fn: apiTugasKumpul_, write: true },
  'ujian.mulai': { roles: S, fn: apiUjianMulai_, write: true },
  'ujian.simpan': { roles: S, fn: apiUjianSimpan_ },
  'ujian.kirim': { roles: S, fn: apiUjianKirim_, write: true },
  'ujian.hasil': { roles: GS, fn: apiUjianHasil_ },
  'nilai.saya': { roles: S, fn: apiNilaiSaya_ },
  // ---- guru ----
  'guru.dashboard': { roles: G, fn: apiDashboardGuru_, cache: 300 },
  'kelas.list': { roles: G, fn: apiKelasList_ },
  'kelas.simpan': { roles: G, fn: apiKelasSimpan_, write: true },
  'kelas.arsip': { roles: G, fn: apiKelasArsip_, write: true },
  'siswa.list': { roles: G, fn: apiSiswaList_ },
  'siswa.simpan': { roles: G, fn: apiSiswaSimpan_, write: true },
  'siswa.status': { roles: G, fn: apiSiswaStatus_, write: true },
  'siswa.resetSandi': { roles: G, fn: apiSiswaResetSandi_, write: true },
  'siswa.detail': { roles: G, fn: apiSiswaDetail_ },
  'import.pindai': { roles: G, fn: apiImportPindai_ },
  'import.jalankan': { roles: G, fn: apiImportJalankan_, write: true },
  'lokasi.list': { roles: G, fn: apiLokasiList_ },
  'lokasi.simpan': { roles: G, fn: apiLokasiSimpan_, write: true },
  'lokasi.hapus': { roles: G, fn: apiLokasiHapus_, write: true },
  'sesi.aktif': { roles: G, fn: apiSesiAktif_ },
  'sesi.buka': { roles: G, fn: apiSesiBuka_, write: true },
  'sesi.tutup': { roles: G, fn: apiSesiTutup_, write: true },
  'sesi.hadir': { roles: G, fn: apiSesiHadir_ },
  'sesi.riwayat': { roles: G, fn: apiSesiRiwayat_ },
  'absen.ubah': { roles: G, fn: apiAbsenUbah_, write: true },
  'materi.simpan': { roles: G, fn: apiMateriSimpan_, write: true },
  'materi.hapus': { roles: G, fn: apiMateriHapus_, write: true },
  'materi.urut': { roles: G, fn: apiMateriUrut_, write: true },
  'tugas.simpan': { roles: G, fn: apiTugasSimpan_, write: true },
  'tugas.hapus': { roles: G, fn: apiTugasHapus_, write: true },
  'tugas.pengumpulan': { roles: G, fn: apiTugasPengumpulan_ },
  'pengumpulan.nilai': { roles: G, fn: apiPengumpulanNilai_, write: true },
  'soal.list': { roles: G, fn: apiSoalList_ },
  'soal.simpan': { roles: G, fn: apiSoalSimpan_, write: true },
  'soal.hapus': { roles: G, fn: apiSoalHapus_, write: true },
  'soal.impor': { roles: G, fn: apiSoalImpor_, write: true },
  'ujian.simpanGuru': { roles: G, fn: apiUjianSimpanGuru_, write: true },
  'ujian.hapus': { roles: G, fn: apiUjianHapus_, write: true },
  'ujian.detailGuru': { roles: G, fn: apiUjianDetailGuru_ },
  'ujian.pantau': { roles: G, fn: apiUjianPantau_ },
  'ujian.nilaiUraian': { roles: G, fn: apiUjianNilaiUraian_, write: true },
  'ujian.rilis': { roles: G, fn: apiUjianRilis_, write: true },
  'laporan.data': { roles: G, fn: apiLaporanData_, cache: 300 },
  'pengaturan.get': { roles: G, fn: apiPengaturanGet_ },
  'pengaturan.simpan': { roles: G, fn: apiPengaturanSimpan_, write: true },
  'pengaturan.logo': { roles: G, fn: apiPengaturanLogo_, write: true },
  'rahasia.status': { roles: G, fn: apiRahasiaStatus_ },
  'rahasia.simpan': { roles: G, fn: apiRahasiaSimpan_, write: true },
  'keamanan.gantiDarurat': { roles: G, fn: apiGantiDarurat_, write: true },
  'sistem.status': { roles: G, fn: apiSistemStatus_ },
  'sistem.cadangan': { roles: G, fn: apiSistemCadangan_, write: true },
  'log.list': { roles: G, fn: apiLogList_ }
};

// =====================================================================
// ENTRY POINT — doGet (cek & warmup) dan doPost (semua aksi)
// =====================================================================
function doGet(e) {
  const p = (e && e.parameter) || {};
  try {
    if (p.w) {
      warmCaches_(p.w === 'admin' ? 'admin' : 'pub');
      return jsonOut_({ success: true, warm: true, v: APP_VERSION });
    }
    if (p.action === 'app.config') return jsonOut_(apiAppConfig_());
    return jsonOut_({ success: true, app: 'PhysicsLearn API', v: APP_VERSION, message: 'API aktif. Aplikasi memanggil lewat POST.' });
  } catch (err) {
    return jsonOut_(errRes_(err, 'doGet'));
  }
}

function doPost(e) {
  const t0 = Date.now();
  let res, action = '';
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    action = String(body.action || '');
    res = dispatch_(action, body.data || {}, body.token || '');
  } catch (err) {
    res = errRes_(err, action);
  }
  res.ms = Date.now() - t0;
  res.v = APP_VERSION;
  res.serverNow = Date.now();
  if (res.ms > 5000) log_('-', 'LAMBAT', action + ' ' + res.ms + ' ms');
  flushLogs_();
  return jsonOut_(res);
}

function dispatch_(action, data, token) {
  if (action === 'batch') return apiBatch_(data, token);
  const route = ROUTES[action];
  if (!route) return fail_('Aksi tidak dikenal: ' + action);
  const ctx = { action: action, me: null };
  if (route.roles !== PUB) {
    const me = sesiDariToken_(token);
    if (!me) return fail_('Sesi berakhir. Silakan masuk lagi.', { code: 'AUTH' });
    if (route.roles.indexOf(me.peran) === -1) return fail_('Anda tidak punya akses ke fitur ini.', { code: 'FORBIDDEN' });
    ctx.me = me;
    if (prop_('DEMO_MODE') === 'on') {
      const blok = demoBlokir_(action, me, data || {});
      if (blok) return fail_(blok, { code: 'DEMO' });
    }
  }
  try {
    return runRoute_(action, route, ctx, data || {});
  } catch (err) {
    return errRes_(err, action);
  }
}

/** Rute baca yang berat diberi cache berversi 'adm' (dibuang otomatis saat ada penulisan). */
function runRoute_(action, route, ctx, data) {
  if (!route.cache) return route.fn(ctx, data);
  const key = 'rc_' + action + '_' + ver_('adm') + '_' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(data || {}))).slice(0, 16);
  if (!data._fresh) {
    const hit = CacheX.get(key);
    if (hit && hit.success) { hit.cached = true; return hit; }
  }
  const res = route.fn(ctx, data);
  if (res && res.success) CacheX.put(key, res, route.cache);
  return res;
}

/** Gabungkan maks. 10 aksi BACA dalam satu eksekusi server. */
function apiBatch_(data, token) {
  const calls = (data && data.calls) || [];
  if (!Array.isArray(calls) || !calls.length) return fail_('Batch kosong.');
  if (calls.length > 10) return fail_('Maksimal 10 aksi per batch.');
  const results = calls.map(function (c) {
    const route = ROUTES[c.action];
    if (!route) return fail_('Aksi tidak dikenal: ' + c.action);
    if (route.write) return fail_('Aksi tulis tidak boleh di-batch: ' + c.action);
    return dispatch_(c.action, c.data || {}, token);
  });
  return ok_(results);
}

// =====================================================================
// KONFIGURASI PUBLIK & BOOT (satu panggilan saat aplikasi dibuka)
// =====================================================================
function apiAppConfig_() {
  if (!prop_('SPREADSHEET_ID')) return ok_({ belumSetup: true, nama_aplikasi: APP_DEFAULT_NAME, topik: TOPIK_FISIKA });
  const key = 'pubcfg_' + ver_('t_Pengaturan') + '_' + ver_('pub');
  const hit = CacheX.get(key);
  if (hit) return ok_(hit);
  const cfg = pengaturanPublik_();
  CacheX.put(key, cfg, 21600);
  return ok_(cfg);
}

function apiBoot_(ctx, d) {
  const out = { me: ctx.me.darurat ? { id_user: 'darurat', peran: 'guru', nama: 'Akses Darurat', darurat: true } : profilPublik_(ctx.me.row), pengaturan: pengaturanPublik_() };
  if (ctx.me.peran === 'siswa') out.beranda = apiBerandaSiswa_(ctx, d).data;
  else out.dashboard = runRoute_('guru.dashboard', ROUTES['guru.dashboard'], ctx, {}).data;
  return ok_(out);
}

// =====================================================================
// GOOGLE DRIVE — folder & berkas
// =====================================================================
const FOLDER_KUNCI = {
  FOLDER_IDENTITAS: '01_Identitas', FOLDER_MATERI: '02_Materi', FOLDER_TUGAS: '03_Tugas_Guru',
  FOLDER_PENGUMPULAN: '04_Pengumpulan', FOLDER_SOAL: '05_Bank_Soal', FOLDER_FOTO: '06_Foto_Profil', FOLDER_CADANGAN: '07_Cadangan'
};
function folder_(key) {
  const id = prop_(key);
  if (!id) gagal_('Folder Drive belum disiapkan. Jalankan setupAppEnvironment().', 'SETUP');
  return DriveApp.getFolderById(id);
}
function subfolder_(parent, nama) {
  const it = parent.getFoldersByName(nama);
  return it.hasNext() ? it.next() : parent.createFolder(nama);
}
const JENIS_BERKAS = {
  pdf: { ext: ['pdf'], mime: ['application/pdf'] },
  gambar: { ext: ['jpg', 'jpeg', 'png', 'webp', 'gif'], mime: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] },
  video: { ext: ['mp4', 'webm', 'mov'], mime: ['video/mp4', 'video/webm', 'video/quicktime'] },
  word: { ext: ['doc', 'docx'], mime: ['application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'] }
};
function jenisBerkas_(nama, tipe) {
  const ext = String(nama || '').split('.').pop().toLowerCase();
  const keys = Object.keys(JENIS_BERKAS);
  for (let i = 0; i < keys.length; i++) {
    const j = JENIS_BERKAS[keys[i]];
    if (j.ext.indexOf(ext) > -1 || j.mime.indexOf(String(tipe || '').toLowerCase()) > -1) return keys[i];
  }
  return '';
}
/** Validasi berkas base64 dari browser. izin = ['pdf','gambar',...]. */
function cekBerkas_(berkas, izin, maksMbDok, maksMbVideo) {
  if (!berkas || !berkas.base64 || !berkas.nama) gagal_('Berkas belum dipilih.');
  const jenis = jenisBerkas_(berkas.nama, berkas.tipe);
  if (!jenis || (izin && izin.length && izin.indexOf(jenis) === -1)) gagal_('Jenis berkas tidak diizinkan. Yang boleh: ' + (izin || []).join(', ').toUpperCase() + '.');
  const bytes = Math.floor(String(berkas.base64).length * 3 / 4);
  const maks = (jenis === 'video' ? num_(maksMbVideo, 25) : num_(maksMbDok, 10)) * 1024 * 1024;
  if (bytes > maks) gagal_('Ukuran berkas melebihi batas ' + Math.round(maks / 1048576) + ' MB.');
  return { jenis: jenis, bytes: bytes };
}
function simpanBerkas_(berkas, folder, namaFile, publik) {
  const ext = String(berkas.nama).split('.').pop().toLowerCase();
  const blob = Utilities.newBlob(Utilities.base64Decode(String(berkas.base64)), berkas.tipe || 'application/octet-stream',
    (namaFile || berkas.nama).replace(/[\\/:*?"<>|]/g, '_') + (namaFile && namaFile.indexOf('.') === -1 ? '.' + ext : ''));
  const f = folder.createFile(blob);
  if (publik) { try { f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { console.warn('Gagal membuka akses tautan: ' + e.message); } }
  return f;
}
function thumbUrl_(fileId, w) { return fileId ? 'https://drive.google.com/thumbnail?id=' + fileId + '&sz=w' + (w || 640) : ''; }
function previewUrl_(fileId) { return fileId ? 'https://drive.google.com/file/d/' + fileId + '/preview' : ''; }
function arsipkanBerkas_(fileId, folder) {
  if (!fileId) return;
  try { DriveApp.getFileById(fileId).moveTo(subfolder_(folder, '_arsip')); } catch (e) { console.warn('Arsip berkas gagal: ' + e.message); }
}

// =====================================================================
// WARMUP & TRIGGER
// =====================================================================
function warmCaches_(scope) {
  if (!prop_('SPREADSHEET_ID')) return 'belum-setup';
  const c = CacheService.getScriptCache(), flag = 'warm_' + scope;
  if (scope !== 'setup' && c.get(flag)) return 'skip';
  c.put(flag, '1', scope === 'tick' ? 240 : 60);
  ['Pengaturan', 'Pengguna', 'Kelas', 'Lokasi', 'Materi', 'Tugas', 'Ujian', 'Bank_Soal', 'Sesi', 'Pengingat', 'Pengumpulan', 'Absensi', 'Progres_Materi']
    .forEach(function (t) { try { tabel_(t); } catch (e) { /* lanjut */ } });
  apiAppConfig_();
  c.put('warm_last', JSON.stringify({ at: new Date().toISOString(), scope: scope }), 21600);
  return 'ok';
}
/** Trigger tiap 5 menit: memanaskan cache + menutup sesi yang melewati batas waktu. */
function keepWarm() {
  if (prop_('KEEP_WARM') === 'off') return;
  warmCaches_('tick');
  try { tutupSesiKedaluwarsa_(); } catch (e) { console.error('tutupSesi: ' + e.message); }
  flushLogs_();
}
/** Trigger harian: bersihkan pengingat lama. */
function tugasHarian() {
  tutupSesiKedaluwarsa_();
  withLock_(function () {
    const batas = Date.now() - 60 * 86400000;
    const lama = tabel_('Pengingat', { fresh: true }).filter(function (p) { return ms_(p.kedaluwarsa) && ms_(p.kedaluwarsa) < batas; });
    if (lama.length) hapusBanyak_('Pengingat', lama);
  });
  flushLogs_();
}
/** Trigger mingguan: salinan spreadsheet ke folder 07_Cadangan (simpan 8 terakhir). */
function cadanganMingguan() { buatCadangan_(); }
function buatCadangan_() {
  const folder = folder_('FOLDER_CADANGAN');
  const nama = 'Cadangan PhysicsLearn ' + fmtTgl_(new Date(), 'yyyy-MM-dd HHmm');
  DriveApp.getFileById(prop_('SPREADSHEET_ID')).makeCopy(nama, folder);
  const files = [], it = folder.getFiles();
  while (it.hasNext()) files.push(it.next());
  files.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
  files.slice(8).forEach(function (f) { f.setTrashed(true); });
  setProp_('CADANGAN_TERAKHIR', new Date().toISOString());
  return nama;
}
function pasangTrigger_() {
  const kelola = { keepWarm: 1, tugasHarian: 1, cadanganMingguan: 1 };
  ScriptApp.getProjectTriggers().forEach(function (t) { if (kelola[t.getHandlerFunction()]) ScriptApp.deleteTrigger(t); });
  if (prop_('KEEP_WARM') !== 'off') ScriptApp.newTrigger('keepWarm').timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger('tugasHarian').timeBased().everyDays(1).atHour(1).create();
  ScriptApp.newTrigger('cadanganMingguan').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(2).create();
}
function matikanKeepWarm() {
  setProp_('KEEP_WARM', 'off');
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'keepWarm') ScriptApp.deleteTrigger(t); });
  Logger.log('⏸️ keepWarm dimatikan. Sesi kedaluwarsa tetap ditutup saat data dibuka.');
}
function nyalakanKeepWarm() { delProp_('KEEP_WARM'); pasangTrigger_(); Logger.log('▶️ keepWarm dinyalakan (tiap 5 menit).'); }
function cekPerforma() {
  const c = CacheService.getScriptCache();
  Logger.log('Versi           : ' + APP_VERSION);
  Logger.log('Warm terakhir   : ' + (c.get('warm_last') || 'belum pernah'));
  ['Pengguna', 'Materi', 'Tugas', 'Ujian', 'Bank_Soal'].forEach(function (t) {
    Logger.log('Cache ' + t + ' : ' + (CacheX.get('tbl_' + t + '_' + ver_('t_' + t)) ? 'HANGAT' : 'dingin'));
  });
  Logger.log('Trigger         : ' + ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); }).join(', '));
  Logger.log('Script Props    : ' + JSON.stringify(PROPS.getProperties()).length + ' byte (batas ±500 KB)');
}
// =====================================================================
// SETUP — aman dijalankan berulang (idempoten).
// Membuat folder Drive, spreadsheet, semua sheet + kolom, akun guru,
// rahasia (SESSION_SECRET, akses darurat), dan trigger.
// Rahasia yang sudah ada TIDAK ditimpa. Data yang sudah ada TIDAK dihapus.
// =====================================================================
function setupAppEnvironment() {
  Logger.log('🚀 Memulai setup PhysicsLearn v' + APP_VERSION + ' ...');

  // 1) Folder induk + subfolder
  let root = null;
  if (prop_('DRIVE_ROOT_FOLDER_ID')) { try { root = DriveApp.getFolderById(prop_('DRIVE_ROOT_FOLDER_ID')); if (root.isTrashed()) root = null; } catch (e) { root = null; } }
  if (!root) { root = DriveApp.createFolder('PhysicsLearn'); Logger.log('✅ Folder induk dibuat: ' + root.getUrl()); }
  else Logger.log('✔️  Folder induk sudah ada: ' + root.getUrl());
  const props = { DRIVE_ROOT_FOLDER_ID: root.getId() };
  Object.keys(FOLDER_KUNCI).forEach(function (k) { props[k] = subfolder_(root, FOLDER_KUNCI[k]).getId(); });

  // 2) Spreadsheet database
  let ss = null;
  if (prop_('SPREADSHEET_ID')) { try { ss = SpreadsheetApp.openById(prop_('SPREADSHEET_ID')); if (DriveApp.getFileById(ss.getId()).isTrashed()) ss = null; } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create('PhysicsLearn — Database');
    DriveApp.getFileById(ss.getId()).moveTo(root);
    Logger.log('✅ Spreadsheet dibuat: ' + ss.getUrl());
  } else Logger.log('✔️  Spreadsheet sudah ada: ' + ss.getUrl());
  props.SPREADSHEET_ID = ss.getId();
  setProps_(props);
  _SS = ss;
  ss.setSpreadsheetTimeZone(TZ);

  // 3) Sheet + header (kolom yang kurang ditambahkan di akhir, tidak ada yang dihapus)
  Object.keys(SKEMA).forEach(function (nama) {
    let sh = ss.getSheetByName(nama);
    if (!sh) {
      const blank = ss.getSheets().length === 1 && ss.getSheets()[0].getLastRow() === 0 && ss.getSheets()[0].getName().indexOf('Sheet') === 0;
      sh = blank ? ss.getSheets()[0].setName(nama) : ss.insertSheet(nama);
    }
    const want = SKEMA[nama];
    const lastCol = Math.max(sh.getLastColumn(), 1);
    const have = sh.getLastRow() ? sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String).filter(String) : [];
    const kurang = want.filter(function (h) { return have.indexOf(h) === -1; });
    if (!have.length) sh.getRange(1, 1, 1, want.length).setValues([want]);
    else if (kurang.length) sh.getRange(1, have.length + 1, 1, kurang.length).setValues([kurang]);
    const headers = have.length ? have.concat(kurang) : want;
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#1B3A6B').setFontColor('#FFFFFF');
    (KOLOM_TEKS[nama] || []).forEach(function (k) {
      const i = headers.indexOf(k);
      if (i > -1) sh.getRange(2, i + 1, Math.max(sh.getMaxRows() - 1, 1), 1).setNumberFormat('@');
    });
  });
  Object.keys(_TBL).forEach(function (k) { delete _TBL[k]; });
  Object.keys(SKEMA).forEach(function (t) { bump_('t_' + t); });   // header bisa berubah → buang cache lama

  // 4) Pengaturan default (hanya kunci yang belum ada)
  const adaKunci = {};
  bacaSheet_('Pengaturan').rows.forEach(function (r) { adaKunci[r.kunci] = 1; });
  const baru = Object.keys(PENGATURAN_DEFAULT).filter(function (k) { return !adaKunci[k]; })
    .map(function (k) { return { kunci: k, nilai: PENGATURAN_DEFAULT[k] }; });
  if (baru.length) tambah_('Pengaturan', baru);

  // 5) Akun guru pertama
  const guru = bacaSheet_('Pengguna').rows.filter(function (u) { return u.peran === 'guru'; });
  if (!guru.length) {
    const sandi = sandiAcak_(12), salt = Utilities.getUuid();
    let email = '';
    try { email = lower_(Session.getEffectiveUser().getEmail()); } catch (e) { email = ''; }
    tambah_('Pengguna', [{
      id_user: id_('GURU'), peran: 'guru', nama: 'Guru Fisika', nis: '', email: email, username: 'guru',
      password_hash: hashPass_(sandi, salt), salt: salt, metode_login: 'akun+google', id_kelas: '', foto_url: '',
      status: 'aktif', dibuat_pada: new Date(), login_terakhir: '', wajib_ganti_sandi: 'Y'
    }]);
    Logger.log('👩‍🏫 AKUN GURU (catat sekarang — hanya tampil sekali, wajib diganti saat masuk pertama)');
    Logger.log('   Username    : guru');
    Logger.log('   Kata sandi  : ' + sandi);
    if (email) Logger.log('   Email Google: ' + email + ' (bisa dipakai untuk "Masuk dengan Google" setelah Client ID diisi)');
  } else Logger.log('✔️  Akun guru sudah ada (username: ' + guru[0].username + ').');

  // 6) Rahasia internal (tidak menimpa yang sudah ada)
  setupRahasia_();

  // 7) Cermin konfigurasi Kelas B ke AppConfig (catatan baca-saja; kode tidak membacanya)
  const cfg = sheet_('AppConfig');
  if (cfg.getLastRow() > 1) cfg.getRange(2, 1, cfg.getLastRow() - 1, 3).clearContent();
  const catatan = [
    ['APP_VERSION', APP_VERSION, 'Versi backend'],
    ['SPREADSHEET_ID', ss.getId(), 'Database (sumber kebenaran: Script Properties)'],
    ['DRIVE_ROOT_FOLDER_ID', root.getId(), 'Folder induk Drive']
  ];
  Object.keys(FOLDER_KUNCI).forEach(function (k) { catatan.push([k, prop_(k), FOLDER_KUNCI[k]]); });
  catatan.push(['DIPASANG_PADA', new Date().toISOString(), 'Setup terakhir dijalankan']);
  catatan.push(['CATATAN', 'Rahasia (kunci sesi, sandi darurat) TIDAK disimpan di sini', 'Lihat Script Properties']);
  cfg.getRange(2, 1, catatan.length, 3).setValues(catatan);
  cfg.autoResizeColumns(1, 3);

  // 8) Trigger + cache segar
  try { pasangTrigger_(); Logger.log('✅ Trigger terpasang: keepWarm (5 menit), tugasHarian (01.00), cadanganMingguan (Minggu 02.00).'); }
  catch (e) { Logger.log('⚠️ Trigger belum terpasang: ' + e.message); }
  ['Pengaturan', 'Pengguna', 'Kelas', 'Lokasi', 'Materi', 'Progres_Materi', 'Tugas', 'Pengumpulan', 'Bank_Soal', 'Ujian', 'Sesi', 'Absensi', 'Pengingat', 'Pengingat_Dibaca']
    .forEach(function (t) { bump_('t_' + t); });
  bump_('adm'); bump_('pub');
  warmCaches_('setup');

  Logger.log('');
  Logger.log('✅ SETUP SELESAI');
  Logger.log('   Spreadsheet : ' + ss.getUrl());
  Logger.log('   Folder Drive: ' + root.getUrl());
  Logger.log('   Langkah berikut: Deploy → New deployment → Web app (Execute as: Me, Who has access: Anyone).');
}

/**
 * OPSIONAL — isi data contoh untuk mencoba aplikasi (1 kelas, 3 siswa, materi, tugas, soal, ujian).
 * Sandi siswa contoh = NIS-nya (wajib diganti saat masuk). Aman dijalankan sekali.
 */
function isiDataContoh() {
  if (tabel_('Kelas', { fresh: true }).some(function (k) { return k.nama_kelas === 'XI MIPA 2 (Contoh)'; })) {
    Logger.log('Data contoh sudah ada.'); return;
  }
  const idKelas = id_('KLS'), kode = kodeKelas_();
  tambah_('Kelas', [{ id_kelas: idKelas, nama_kelas: 'XI MIPA 2 (Contoh)', tingkat: 'XI', tahun_ajaran: pengaturan_().tahun_ajaran, kode_kelas: kode, status: 'aktif' }]);
  const siswa = [['2024001', 'Aisyah Putri'], ['2024002', 'Bima Arya Nugraha'], ['2024003', 'Citra Kirana']].map(function (s) {
    const salt = Utilities.getUuid();
    return { id_user: id_('SIS'), peran: 'siswa', nama: s[1], nis: s[0], email: '', username: s[0], password_hash: hashPass_(s[0], salt), salt: salt,
      metode_login: 'akun', id_kelas: idKelas, foto_url: '', status: 'aktif', dibuat_pada: new Date(), login_terakhir: '', wajib_ganti_sandi: 'Y' };
  });
  tambah_('Pengguna', siswa);
  tambah_('Materi', [
    { id_materi: id_('MAT'), id_kelas: idKelas, topik: 'Mekanika', judul: 'Gerak Lurus Berubah Beraturan', deskripsi: 'Kecepatan berubah secara teratur: $$v = v_0 + a t$$ dan $$s = v_0 t + \\tfrac{1}{2} a t^2$$', tipe: 'tautan', file_id: '', url: 'https://phet.colorado.edu/id/', thumbnail_url: '', urutan: 1, status_terbit: 'terbit', dibuat_pada: new Date(), nama_file: '' },
    { id_materi: id_('MAT'), id_kelas: idKelas, topik: 'Optik', judul: 'Pembiasan Cahaya & Hukum Snellius', deskripsi: 'Perbandingan sinus sudut datang dan sudut bias: $$n_1 \\sin\\theta_1 = n_2 \\sin\\theta_2$$', tipe: 'simulasi', file_id: '', url: 'https://phet.colorado.edu/sims/html/bending-light/latest/bending-light_all.html?locale=in', thumbnail_url: '', urutan: 2, status_terbit: 'terbit', dibuat_pada: new Date(), nama_file: '' }
  ]);
  const tenggat = new Date(Date.now() + 2 * 86400000);
  tambah_('Tugas', [{ id_tugas: id_('TGS'), id_kelas: idKelas, judul: 'LKPD 1 – Hukum Newton II', instruksi: 'Analisis percepatan balok pada bidang miring. Unggah jawaban dalam PDF atau foto.', lampiran_file_id: '', tipe_file_diizinkan: 'pdf,gambar,word', ukuran_maks_mb: 10, tenggat: tenggat, izinkan_terlambat: 'Y', nilai_maks: 100, status: 'terbit', lampiran_nama: '', dibuat_pada: new Date(), topik: 'Mekanika' }]);
  const soal = [
    { id_soal: id_('SOAL'), topik: 'Mekanika', tipe: 'pg', pertanyaan: 'Sebuah benda bermassa 2 kg didorong gaya 10 N tanpa gesekan. Percepatannya adalah ...', gambar_file_id: '', opsi_json: JSON.stringify([{ k: 'A', t: '2 m/s²' }, { k: 'B', t: '5 m/s²' }, { k: 'C', t: '10 m/s²' }, { k: 'D', t: '20 m/s²' }]), kunci: 'B', bobot: 2, pembahasan: 'a = F / m = 10 / 2 = 5 m/s²', tingkat_kesulitan: 'mudah', dibuat_pada: new Date() },
    { id_soal: id_('SOAL'), topik: 'Optik', tipe: 'isian', pertanyaan: 'Satuan indeks bias adalah ... (tulis "tidak ada" bila tidak bersatuan)', gambar_file_id: '', opsi_json: '[]', kunci: 'tidak ada|tanpa satuan', bobot: 1, pembahasan: 'Indeks bias adalah perbandingan, sehingga tidak bersatuan.', tingkat_kesulitan: 'sedang', dibuat_pada: new Date() },
    { id_soal: id_('SOAL'), topik: 'Mekanika', tipe: 'uraian', pertanyaan: 'Jelaskan perbedaan massa dan berat beserta satuannya.', gambar_file_id: '', opsi_json: '[]', kunci: '', bobot: 3, pembahasan: 'Massa = banyaknya zat (kg), berat = gaya gravitasi (N).', tingkat_kesulitan: 'sedang', dibuat_pada: new Date() }
  ];
  tambah_('Bank_Soal', soal);
  tambah_('Ujian', [{ id_ujian: id_('UJN'), id_kelas: idKelas, jenis: 'latihan', judul: 'Latihan Dinamika', daftar_soal_json: JSON.stringify(soal.map(function (s) { return s.id_soal; })),
    durasi_menit: 20, mulai: new Date(Date.now() - 3600000), selesai: new Date(Date.now() + 7 * 86400000), maks_percobaan: 3, acak_soal: 'Y', acak_opsi: 'Y',
    mode_nilai: 'langsung', status: 'terbit', nilai_dirilis: 'N', topik: 'Mekanika', dibuat_pada: new Date() }]);
  Logger.log('✅ Data contoh dibuat. Kode kelas: ' + kode + ' · Siswa contoh: 2024001 / 2024001 (wajib ganti sandi).');
}
// =====================================================================
// KELAS & AKUN SISWA (FR-02)
// =====================================================================
function kelasMap_() { const m = {}; tabel_('Kelas').forEach(function (k) { m[k.id_kelas] = k; }); return m; }
function siswaKelas_(idKelas, semua) {
  return tabel_('Pengguna').filter(function (u) { return u.peran === 'siswa' && String(u.id_kelas) === String(idKelas) && (semua || u.status === 'aktif'); });
}
function siswaPublik_(u, km) {
  const k = km[u.id_kelas];
  return {
    id_user: u.id_user, nama: u.nama, nis: String(u.nis || ''), email: u.email || '', id_kelas: String(u.id_kelas || ''),
    nama_kelas: k ? k.nama_kelas : '-', status: u.status, metode_login: u.metode_login || 'akun',
    login_terakhir: iso_(u.login_terakhir), dibuat_pada: iso_(u.dibuat_pada), wajib_ganti_sandi: yes_(u.wajib_ganti_sandi)
  };
}

function apiKelasList_(ctx, d) {
  const users = tabel_('Pengguna').filter(function (u) { return u.peran === 'siswa'; });
  const list = tabel_('Kelas').filter(function (k) { return d.semua || k.status !== 'arsip'; }).map(function (k) {
    const anggota = users.filter(function (u) { return String(u.id_kelas) === String(k.id_kelas); });
    return {
      id_kelas: k.id_kelas, nama_kelas: k.nama_kelas, tingkat: k.tingkat, tahun_ajaran: String(k.tahun_ajaran || ''),
      kode_kelas: String(k.kode_kelas || ''), status: k.status,
      jumlah_siswa: anggota.filter(function (u) { return u.status === 'aktif'; }).length,
      menunggu: anggota.filter(function (u) { return u.status === 'menunggu'; }).length
    };
  });
  list.sort(function (a, b) { return String(a.nama_kelas).localeCompare(String(b.nama_kelas)); });
  return ok_(list);
}

function apiKelasSimpan_(ctx, d) {
  const nama = str_(d.nama_kelas, 60);
  if (nama.length < 2) return fail_('Nama kelas wajib diisi.');
  return withLock_(function () {
    const semua = tabel_('Kelas', { fresh: true });
    if (semua.some(function (k) { return lower_(k.nama_kelas) === lower_(nama) && k.id_kelas !== d.id_kelas && k.status !== 'arsip'; }))
      return fail_('Nama kelas "' + nama + '" sudah dipakai.');
    if (d.id_kelas) {
      const k = semua.filter(function (x) { return x.id_kelas === d.id_kelas; })[0];
      if (!k) return fail_('Kelas tidak ditemukan.');
      const patch = { nama_kelas: nama, tingkat: str_(d.tingkat, 10), tahun_ajaran: str_(d.tahun_ajaran, 20) || k.tahun_ajaran };
      if (d.kodeBaru) patch.kode_kelas = kodeUnik_(semua);
      ubah_('Kelas', k, patch);
      log_(ctx.me.id_user, 'KELAS_UBAH', nama);
      return ok_({ id_kelas: k.id_kelas }, 'Kelas diperbarui.');
    }
    const baru = { id_kelas: id_('KLS'), nama_kelas: nama, tingkat: str_(d.tingkat, 10), tahun_ajaran: str_(d.tahun_ajaran, 20) || pengaturan_().tahun_ajaran,
      kode_kelas: kodeUnik_(semua), status: 'aktif' };
    tambah_('Kelas', [baru]);
    log_(ctx.me.id_user, 'KELAS_BARU', nama);
    return ok_(baru, 'Kelas dibuat. Kode kelas: ' + baru.kode_kelas);
  });
}
function kodeUnik_(semua) {
  const ada = {};
  semua.forEach(function (k) { ada[String(k.kode_kelas).toUpperCase()] = 1; });
  let kode = kodeKelas_();
  while (ada[kode]) kode = kodeKelas_();
  return kode;
}
function apiKelasArsip_(ctx, d) {
  return withLock_(function () {
    const k = tabel_('Kelas', { fresh: true }).filter(function (x) { return x.id_kelas === d.id_kelas; })[0];
    if (!k) return fail_('Kelas tidak ditemukan.');
    ubah_('Kelas', k, { status: d.arsip ? 'arsip' : 'aktif' });
    log_(ctx.me.id_user, d.arsip ? 'KELAS_ARSIP' : 'KELAS_AKTIF', k.nama_kelas);
    return ok_(null, d.arsip ? 'Kelas diarsipkan. Nilai tetap tersimpan.' : 'Kelas diaktifkan kembali.');
  });
}

function apiSiswaList_(ctx, d) {
  const km = kelasMap_();
  let list = tabel_('Pengguna').filter(function (u) { return u.peran === 'siswa'; });
  if (d.id_kelas) list = list.filter(function (u) { return String(u.id_kelas) === String(d.id_kelas); });
  if (d.status) list = list.filter(function (u) { return u.status === d.status; });
  list = list.map(function (u) { return siswaPublik_(u, km); });
  list.sort(function (a, b) { return a.nama.localeCompare(b.nama); });
  return ok_(list);
}

function apiSiswaSimpan_(ctx, d) {
  const nama = str_(d.nama, 80), nis = str_(d.nis, 30), email = lower_(d.email), idKelas = str_(d.id_kelas);
  if (nama.length < 3) return fail_('Nama siswa minimal 3 huruf.');
  if (!/^[0-9A-Za-z.\-]{3,30}$/.test(nis)) return fail_('NIS hanya boleh berisi angka/huruf (3–30 karakter).');
  if (email && !emailValid_(email)) return fail_('Format email tidak valid.');
  return withLock_(function () {
    if (!tabel_('Kelas', { fresh: true }).some(function (k) { return k.id_kelas === idKelas; })) return fail_('Pilih kelas yang valid.');
    const users = tabel_('Pengguna', { fresh: true });
    if (users.some(function (u) { return String(u.nis) === nis && u.id_user !== d.id_user; })) return fail_('NIS ' + nis + ' sudah dipakai siswa lain.');
    if (email && users.some(function (u) { return lower_(u.email) === email && u.id_user !== d.id_user; })) return fail_('Email sudah dipakai akun lain.');
    if (d.id_user) {
      const u = users.filter(function (x) { return x.id_user === d.id_user && x.peran === 'siswa'; })[0];
      if (!u) return fail_('Siswa tidak ditemukan.');
      ubah_('Pengguna', u, { nama: nama, nis: nis, email: email, id_kelas: idKelas, username: nis.toLowerCase(), metode_login: email ? 'akun+google' : 'akun' });
      log_(ctx.me.id_user, 'SISWA_UBAH', nis);
      return ok_({ id_user: u.id_user }, 'Data siswa diperbarui.');
    }
    const salt = Utilities.getUuid();
    const baru = { id_user: id_('SIS'), peran: 'siswa', nama: nama, nis: nis, email: email, username: nis.toLowerCase(),
      password_hash: hashPass_(nis, salt), salt: salt, metode_login: email ? 'akun+google' : 'akun', id_kelas: idKelas,
      foto_url: '', status: 'aktif', dibuat_pada: new Date(), login_terakhir: '', wajib_ganti_sandi: 'Y' };
    tambah_('Pengguna', [baru]);
    log_(ctx.me.id_user, 'SISWA_BARU', nis);
    return ok_({ id_user: baru.id_user }, 'Siswa ditambahkan. Sandi awal = NIS (wajib diganti saat masuk).');
  });
}

function apiSiswaStatus_(ctx, d) {
  const ids = (d.ids || []).map(String), status = String(d.status || '');
  if (!ids.length) return fail_('Pilih siswa terlebih dahulu.');
  if (['aktif', 'nonaktif', 'tolak'].indexOf(status) === -1) return fail_('Status tidak dikenal.');
  return withLock_(function () {
    const target = tabel_('Pengguna', { fresh: true }).filter(function (u) { return u.peran === 'siswa' && ids.indexOf(u.id_user) > -1; });
    if (status === 'tolak') {
      const pend = target.filter(function (u) { return u.status === 'menunggu'; });
      hapusBanyak_('Pengguna', pend);
      log_(ctx.me.id_user, 'DAFTAR_TOLAK', pend.length + ' akun');
      return ok_({ jumlah: pend.length }, pend.length + ' pendaftaran ditolak.');
    }
    ubahBanyak_('Pengguna', target.map(function (u) { return { row: u, patch: { status: status } }; }));
    if (status === 'nonaktif') target.forEach(function (u) { cabutSesi_(u.id_user); });
    log_(ctx.me.id_user, 'SISWA_STATUS', status + ' ' + target.length + ' akun');
    return ok_({ jumlah: target.length }, target.length + ' akun diperbarui menjadi ' + status + '.');
  });
}

function apiSiswaResetSandi_(ctx, d) {
  return withLock_(function () {
    const u = tabel_('Pengguna', { fresh: true }).filter(function (x) { return x.id_user === d.id_user && x.peran === 'siswa'; })[0];
    if (!u) return fail_('Siswa tidak ditemukan.');
    let final = acak_(8, 'abcdefghjkmnpqrstuvwxyz23456789');
    while (!/\d/.test(final) || !/[a-z]/.test(final)) final = acak_(8, 'abcdefghjkmnpqrstuvwxyz23456789');
    const salt = Utilities.getUuid();
    ubah_('Pengguna', u, { password_hash: hashPass_(final, salt), salt: salt, wajib_ganti_sandi: 'Y' });
    cabutSesi_(u.id_user);
    log_(ctx.me.id_user, 'RESET_SANDI', String(u.nis));
    return ok_({ sandi: final, nama: u.nama }, 'Sandi sementara dibuat. Berikan ke siswa; wajib diganti saat masuk.');
  });
}

// =====================================================================
// IMPORT DATA SISWA & KELAS — aman diulang (pola gas-migrasi-database)
// Sumber: spreadsheet lama (hanya DIBACA) atau baris CSV/Excel dari browser.
// Kunci alami: NIS (siswa) dan nama kelas (huruf kecil). Dry-run = Pindai.
// =====================================================================
const ALIAS_KOLOM = {
  nis: ['nis', 'nisn', 'no induk', 'nomor induk', 'no. induk', 'nomor_induk', 'no_induk', 'nis siswa', 'username'],
  nama: ['nama', 'nama lengkap', 'nama siswa', 'nama_siswa', 'nama_lengkap', 'name'],
  email: ['email', 'e-mail', 'surel', 'email google', 'alamat email'],
  kelas: ['kelas', 'nama kelas', 'nama_kelas', 'rombel', 'rombongan belajar', 'class']
};
function petaKolom_(headers) {
  const peta = {};
  headers.forEach(function (h) {
    const k = lower_(h).replace(/\s+/g, ' ');
    Object.keys(ALIAS_KOLOM).forEach(function (field) { if (!peta[field] && ALIAS_KOLOM[field].indexOf(k) > -1) peta[field] = h; });
  });
  return peta;
}
function bukaSumber_(idOrUrl) {
  const m = String(idOrUrl || '').match(/\/d\/([A-Za-z0-9_-]{20,})/);
  const id = m ? m[1] : String(idOrUrl || '').trim();
  if (!id) gagal_('Tempel URL atau ID spreadsheet sumber.');
  if (id === prop_('SPREADSHEET_ID')) gagal_('Itu spreadsheet database PhysicsLearn. Tempel spreadsheet data siswa yang lama.');
  try { return SpreadsheetApp.openById(id); }
  catch (e) { gagal_('Spreadsheet tidak bisa dibuka. Pastikan URL benar dan dimiliki/dibagikan ke akun Google pemilik aplikasi.'); }
}
function bacaSumberImport_(d) {
  let rows = [], namaSumber = '';
  if (d.sumber === 'spreadsheet') {
    const ss = bukaSumber_(d.spreadsheet);
    namaSumber = ss.getName();
    let sh = d.sheet ? ss.getSheetByName(d.sheet) : null;
    if (!sh) {
      sh = ss.getSheets().filter(function (s) {
        const v = s.getLastRow() ? s.getRange(1, 1, 1, Math.max(1, s.getLastColumn())).getValues()[0] : [];
        return !!petaKolom_(v.map(String)).nis;
      })[0];
    }
    if (!sh) gagal_('Tidak ada sheet dengan kolom NIS di spreadsheet sumber.');
    const v = sh.getDataRange().getValues(), h = v[0].map(String);
    rows = v.slice(1).filter(function (r) { return r.join('') !== ''; }).map(function (r) {
      const o = {};
      h.forEach(function (k, i) { if (k) o[k] = normSel_(r[i]); });
      return o;
    });
    namaSumber += ' › ' + sh.getName();
  } else {
    rows = Array.isArray(d.baris) ? d.baris.slice(0, 3000) : [];
    namaSumber = str_(d.namaBerkas, 80) || 'Berkas CSV/Excel';
  }
  if (!rows.length) gagal_('Tidak ada baris data di sumber.');
  const peta = petaKolom_(Object.keys(rows[0]));
  if (!peta.nis || !peta.nama) gagal_('Kolom NIS dan Nama wajib ada di sumber (judul kolom: "NIS" dan "Nama").');
  return {
    nama: namaSumber, peta: peta,
    baris: rows.map(function (o) {
      return { nis: str_(o[peta.nis], 30), nama: str_(o[peta.nama], 80), email: peta.email ? lower_(o[peta.email]) : '', kelas: peta.kelas ? str_(o[peta.kelas], 60) : '' };
    })
  };
}
function rencanaImport_(d) {
  const src = bacaSumberImport_(d), warnings = [];
  const kelasAda = tabel_('Kelas', { fresh: !!d._fresh }).filter(function (k) { return k.status !== 'arsip'; });
  const kelasByNama = {};
  kelasAda.forEach(function (k) { kelasByNama[lower_(k.nama_kelas)] = k; });
  const defKelas = d.id_kelas_default ? kelasAda.filter(function (k) { return k.id_kelas === d.id_kelas_default; })[0] : null;

  const kelasBaru = [], kelasBaruByNama = {};
  const users = tabel_('Pengguna', { fresh: !!d._fresh });
  const byNis = {}, emailPakai = {};
  users.forEach(function (u) { if (u.nis !== '') byNis[String(u.nis)] = u; if (u.email) emailPakai[lower_(u.email)] = u.id_user; });

  const rep = { Kelas: { sumber: 0, ditambah: 0, diperbarui: 0, dilewati: 0 }, Siswa: { sumber: src.baris.length, ditambah: 0, diperbarui: 0, dilewati: 0 } };
  const sisipan = [], perubahan = [], dilihat = {};
  src.baris.forEach(function (b, i) {
    const no = i + 2;
    if (!b.nis || !b.nama) { rep.Siswa.dilewati++; warnings.push('Baris ' + no + ': NIS atau nama kosong — dilewati.'); return; }
    if (!/^[0-9A-Za-z.\-]{3,30}$/.test(b.nis)) { rep.Siswa.dilewati++; warnings.push('Baris ' + no + ': NIS "' + b.nis + '" tidak valid — dilewati.'); return; }
    if (dilihat[b.nis]) { rep.Siswa.dilewati++; warnings.push('Baris ' + no + ': NIS ' + b.nis + ' ganda di sumber — dilewati.'); return; }
    dilihat[b.nis] = 1;
    let kelas = null;
    if (b.kelas) {
      kelas = kelasByNama[lower_(b.kelas)] || kelasBaruByNama[lower_(b.kelas)];
      if (!kelas) {
        kelas = { id_kelas: id_('KLS'), nama_kelas: b.kelas, tingkat: (b.kelas.match(/^(X|XI|XII|VII|VIII|IX|\d+)/i) || [''])[0].toUpperCase(),
          tahun_ajaran: pengaturan_().tahun_ajaran, kode_kelas: '', status: 'aktif' };
        kelasBaru.push(kelas); kelasBaruByNama[lower_(b.kelas)] = kelas;
      }
    } else kelas = defKelas;
    if (!kelas) { rep.Siswa.dilewati++; warnings.push('Baris ' + no + ': kelas kosong dan kelas tujuan belum dipilih — dilewati.'); return; }
    let email = b.email;
    if (email && !emailValid_(email)) { warnings.push('Baris ' + no + ': email "' + email + '" tidak valid — dikosongkan.'); email = ''; }
    const ada = byNis[b.nis];
    if (email && emailPakai[email] && (!ada || emailPakai[email] !== ada.id_user)) { warnings.push('Baris ' + no + ': email ' + email + ' sudah dipakai akun lain — dikosongkan.'); email = ''; }
    if (ada) {
      if (ada.peran !== 'siswa') { rep.Siswa.dilewati++; warnings.push('Baris ' + no + ': NIS ' + b.nis + ' milik akun guru — dilewati.'); return; }
      if (!d.timpa) { rep.Siswa.dilewati++; return; }
      const patch = {};
      if (b.nama !== ada.nama) patch.nama = b.nama;
      if (email && email !== lower_(ada.email)) patch.email = email;
      if (kelas.id_kelas !== String(ada.id_kelas)) patch.id_kelas = kelas.id_kelas;
      if (Object.keys(patch).length) { perubahan.push({ row: ada, patch: patch }); rep.Siswa.diperbarui++; } else rep.Siswa.dilewati++;
    } else {
      if (email) emailPakai[email] = 'baru';
      sisipan.push({ nis: b.nis, nama: b.nama, email: email, id_kelas: kelas.id_kelas });
      rep.Siswa.ditambah++;
    }
  });
  rep.Kelas.sumber = unik_(src.baris.map(function (b) { return lower_(b.kelas); }).filter(String)).length;
  rep.Kelas.ditambah = kelasBaru.length;
  rep.Kelas.dilewati = rep.Kelas.sumber - kelasBaru.length;
  return { sumber: src.nama, peta: src.peta, report: rep, warnings: warnings, kelasBaru: kelasBaru, sisipan: sisipan, perubahan: perubahan,
    contoh: src.baris.slice(0, 5) };
}
function apiImportPindai_(ctx, d) {
  const p = rencanaImport_(d);
  return ok_({ dryRun: true, sumber: p.sumber, peta: p.peta, report: p.report, warnings: p.warnings.slice(0, 100), jumlahPeringatan: p.warnings.length, contoh: p.contoh });
}
function apiImportJalankan_(ctx, d) {
  return withLock_(function () {
    d._fresh = true;
    const p = rencanaImport_(d);
    if (p.kelasBaru.length) {
      const semua = tabel_('Kelas', { fresh: true });
      p.kelasBaru.forEach(function (k) { k.kode_kelas = kodeUnik_(semua.concat(p.kelasBaru)); });
      tambah_('Kelas', p.kelasBaru);
    }
    if (p.sisipan.length) {
      tambah_('Pengguna', p.sisipan.map(function (s) {
        const salt = Utilities.getUuid();
        return { id_user: id_('SIS'), peran: 'siswa', nama: s.nama, nis: s.nis, email: s.email, username: s.nis.toLowerCase(),
          password_hash: hashPass_(s.nis, salt), salt: salt, metode_login: s.email ? 'akun+google' : 'akun', id_kelas: s.id_kelas,
          foto_url: '', status: 'aktif', dibuat_pada: new Date(), login_terakhir: '', wajib_ganti_sandi: 'Y' };
      }));
    }
    if (p.perubahan.length) ubahBanyak_('Pengguna', p.perubahan);
    log_(ctx.me.id_user, 'IMPORT_RUN', p.sumber + ' · +' + p.report.Siswa.ditambah + ' siswa, ~' + p.report.Siswa.diperbarui + ', kelas +' + p.report.Kelas.ditambah);
    return ok_({ dryRun: false, sumber: p.sumber, report: p.report, warnings: p.warnings.slice(0, 100), jumlahPeringatan: p.warnings.length },
      'Import selesai: ' + p.report.Siswa.ditambah + ' siswa ditambah, ' + p.report.Siswa.diperbarui + ' diperbarui.');
  });
}

// =====================================================================
// FOTO PROFIL (privat di Drive, dikirim lewat API sebagai data URL)
// =====================================================================
function apiUnggahFoto_(ctx, d) {
  if (ctx.me.darurat) return fail_('Akses darurat tidak punya profil.');
  cekBerkas_(d.berkas, ['gambar'], 1, 1);
  const f = simpanBerkas_(d.berkas, folder_('FOLDER_FOTO'), 'foto_' + ctx.me.id_user + '_' + Date.now() + '.jpg', false);
  return withLock_(function () {
    const u = tabel_('Pengguna', { fresh: true }).filter(function (x) { return x.id_user === ctx.me.id_user; })[0];
    if (u.foto_url) arsipkanBerkas_(u.foto_url, folder_('FOLDER_FOTO'));
    ubah_('Pengguna', u, { foto_url: f.getId() });
    return ok_({ punyaFoto: true }, 'Foto profil diperbarui.');
  });
}
function apiFotoSaya_(ctx, d) {
  const target = ctx.me.peran === 'guru' && d.id_user ? d.id_user : ctx.me.id_user;
  const u = cari_('Pengguna', 'id_user', target);
  if (!u || !u.foto_url) return ok_({ dataUrl: '' });
  const key = 'foto_' + u.foto_url;
  const hit = CacheX.get(key);
  if (hit) return ok_({ dataUrl: hit });
  try {
    const blob = DriveApp.getFileById(u.foto_url).getBlob();
    const url = 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
    CacheX.put(key, url, 21600);
    return ok_({ dataUrl: url });
  } catch (e) { return ok_({ dataUrl: '' }); }
}

// =====================================================================
// LOKASI BELAJAR, SESI & ABSENSI (FR-04, FR-05)
// =====================================================================
function apiLokasiList_() {
  return ok_(tabel_('Lokasi').map(function (l) {
    return { id_lokasi: l.id_lokasi, nama_lokasi: l.nama_lokasi, lat: num_(l.lat), lng: num_(l.lng), radius_m: num_(l.radius_m, 100), akurasi_maks_m: num_(l.akurasi_maks_m, 50), aktif: yes_(l.aktif) };
  }));
}
function apiLokasiSimpan_(ctx, d) {
  const nama = str_(d.nama_lokasi, 60), lat = Number(d.lat), lng = Number(d.lng);
  if (nama.length < 2) return fail_('Nama lokasi wajib diisi.');
  if (isNaN(lat) || isNaN(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return fail_('Koordinat tidak valid. Gunakan tombol "Gunakan lokasi saat ini".');
  const radius = Math.min(Math.max(num_(d.radius_m, 100), 20), 2000), akur = Math.min(Math.max(num_(d.akurasi_maks_m, 50), 10), 500);
  return withLock_(function () {
    if (d.id_lokasi) {
      const l = tabel_('Lokasi', { fresh: true }).filter(function (x) { return x.id_lokasi === d.id_lokasi; })[0];
      if (!l) return fail_('Lokasi tidak ditemukan.');
      ubah_('Lokasi', l, { nama_lokasi: nama, lat: lat, lng: lng, radius_m: radius, akurasi_maks_m: akur, aktif: d.aktif === false ? 'N' : 'Y' });
    } else {
      tambah_('Lokasi', [{ id_lokasi: id_('LOK'), nama_lokasi: nama, lat: lat, lng: lng, radius_m: radius, akurasi_maks_m: akur, aktif: 'Y' }]);
    }
    log_(ctx.me.id_user, 'LOKASI_SIMPAN', nama + ' (' + bulat_(lat, 5) + ', ' + bulat_(lng, 5) + ') r=' + radius);
    return ok_(null, 'Lokasi tersimpan.');
  });
}
function apiLokasiHapus_(ctx, d) {
  return withLock_(function () {
    const l = tabel_('Lokasi', { fresh: true }).filter(function (x) { return x.id_lokasi === d.id_lokasi; })[0];
    if (!l) return fail_('Lokasi tidak ditemukan.');
    hapusBaris_('Lokasi', l);
    return ok_(null, 'Lokasi dihapus.');
  });
}

function sesiAktif_(idKelas) {
  const now = Date.now();
  return tabel_('Sesi').filter(function (s) {
    return s.status === 'buka' && ms_(s.batas_tutup) > now && (!idKelas || String(s.id_kelas) === String(idKelas));
  });
}
function ringkasSesi_(s, km, lm) {
  const anggota = siswaKelas_(s.id_kelas);
  const abs = tabel_('Absensi').filter(function (a) { return a.id_sesi === s.id_sesi; });
  const hadir = abs.filter(function (a) { return a.status === 'hadir'; }).length;
  const l = lm[s.id_lokasi];
  return {
    id_sesi: s.id_sesi, id_kelas: s.id_kelas, nama_kelas: km[s.id_kelas] ? km[s.id_kelas].nama_kelas : '-', topik: s.topik,
    id_lokasi: s.id_lokasi, nama_lokasi: l ? l.nama_lokasi : '-', radius_m: l ? num_(l.radius_m, 100) : 0,
    lat: num_(s.lat), lng: num_(s.lng), akurasi_m: num_(s.akurasi_m), jarak_m: num_(s.jarak_m), status_lokasi: s.status_lokasi,
    dibuka: iso_(s.dibuka), ditutup: iso_(s.ditutup), batas_tutup: iso_(s.batas_tutup), status: s.status,
    hadir: hadir, total: anggota.length, izin: abs.filter(function (a) { return a.status === 'izin' || a.status === 'sakit'; }).length
  };
}
function lokasiMap_() { const m = {}; tabel_('Lokasi').forEach(function (l) { m[l.id_lokasi] = l; }); return m; }

function apiSesiAktif_() {
  tutupSesiKedaluwarsa_();
  const km = kelasMap_(), lm = lokasiMap_();
  return ok_(sesiAktif_().map(function (s) { return ringkasSesi_(s, km, lm); }));
}

function apiSesiBuka_(ctx, d) {
  const lat = Number(d.lat), lng = Number(d.lng), akurasi = Number(d.akurasi);
  if (isNaN(lat) || isNaN(lng)) return fail_('Lokasi GPS belum terbaca. Izinkan akses lokasi di browser lalu coba lagi.', { code: 'GPS_KOSONG' });
  const kelas = cari_('Kelas', 'id_kelas', d.id_kelas);
  if (!kelas || kelas.status === 'arsip') return fail_('Pilih kelas yang aktif.');
  const lok = cari_('Lokasi', 'id_lokasi', d.id_lokasi);
  if (!lok || !yes_(lok.aktif)) return fail_('Pilih lokasi belajar. Atur lokasi di menu Pengaturan → Lokasi.');
  const jarak = haversine_(lat, lng, num_(lok.lat), num_(lok.lng));
  const radius = num_(lok.radius_m, 100), akurMaks = num_(lok.akurasi_maks_m, 50);
  const detail = { jarak_m: Math.round(jarak), radius_m: radius, akurasi_m: Math.round(isNaN(akurasi) ? 9999 : akurasi), akurasi_maks_m: akurMaks, nama_lokasi: lok.nama_lokasi };
  if (isNaN(akurasi) || akurasi > akurMaks) {
    log_(ctx.me.id_user, 'SESI_DITOLAK', 'Akurasi ' + detail.akurasi_m + ' m > ' + akurMaks + ' m');
    return fail_('Akurasi GPS terlalu rendah (±' + detail.akurasi_m + ' m, batas ' + akurMaks + ' m). Nyalakan GPS akurasi tinggi atau pindah ke area terbuka.', { code: 'GPS_AKURASI', detail: detail });
  }
  if (jarak > radius) {
    log_(ctx.me.id_user, 'SESI_DITOLAK', 'Jarak ' + detail.jarak_m + ' m > ' + radius + ' m dari ' + lok.nama_lokasi);
    return fail_('Anda berada ' + detail.jarak_m + ' m dari ' + lok.nama_lokasi + ' (batas ' + radius + ' m). Sesi hanya bisa dibuka di lokasi belajar.', { code: 'GPS_LUAR', detail: detail });
  }
  return withLock_(function () {
    const lama = tabel_('Sesi', { fresh: true }).filter(function (s) { return s.status === 'buka' && String(s.id_kelas) === String(kelas.id_kelas) && ms_(s.batas_tutup) > Date.now(); })[0];
    if (lama) return ok_(ringkasSesi_(lama, kelasMap_(), lokasiMap_()), 'Sesi kelas ini sudah berjalan.');
    const durasi = Math.min(Math.max(num_(d.durasi_menit, num_(pengaturan_().durasi_sesi_menit, 90)), 10), 300);
    const s = { id_sesi: id_('SES'), id_kelas: kelas.id_kelas, id_lokasi: lok.id_lokasi, topik: str_(d.topik, 120) || 'Pembelajaran Fisika',
      lat: lat, lng: lng, akurasi_m: Math.round(akurasi), jarak_m: Math.round(jarak), status_lokasi: 'valid',
      dibuka: new Date(), ditutup: '', status: 'buka', batas_tutup: new Date(Date.now() + durasi * 60000) };
    tambah_('Sesi', [s]);
    log_(ctx.me.id_user, 'SESI_BUKA', kelas.nama_kelas + ' · ' + lok.nama_lokasi + ' · ' + s.jarak_m + ' m');
    return ok_(ringkasSesi_(s, kelasMap_(), lokasiMap_()), 'Sesi dibuka. Siswa sekarang bisa menekan "Hadir".');
  });
}

/** Tutup sesi + catat alfa untuk siswa yang belum absen. Dipanggil di dalam lock. */
function tutupSesiDalamLock_(s, waktuTutup) {
  ubah_('Sesi', s, { status: 'tutup', ditutup: waktuTutup || new Date() });
  const sudah = {};
  tabel_('Absensi', { fresh: true }).filter(function (a) { return a.id_sesi === s.id_sesi; }).forEach(function (a) { sudah[a.id_siswa] = 1; });
  const alfa = siswaKelas_(s.id_kelas).filter(function (u) { return !sudah[u.id_user]; }).map(function (u) {
    return { id_absen: id_('ABS'), id_sesi: s.id_sesi, id_siswa: u.id_user, status: 'alfa', waktu: waktuTutup || new Date(), dicatat_oleh: 'sistem', keterangan: 'Tidak absen sampai sesi ditutup', jarak_m: '' };
  });
  tambah_('Absensi', alfa);
  return alfa.length;
}
function tutupSesiKedaluwarsa_() {
  const now = Date.now();
  const lewat = tabel_('Sesi').filter(function (s) { return s.status === 'buka' && ms_(s.batas_tutup) <= now; });
  if (!lewat.length) return 0;
  return withLock_(function () {
    const fresh = tabel_('Sesi', { fresh: true }).filter(function (s) { return s.status === 'buka' && ms_(s.batas_tutup) <= now; });
    fresh.forEach(function (s) { tutupSesiDalamLock_(s, tanggal_(s.batas_tutup)); });
    return fresh.length;
  });
}
function apiSesiTutup_(ctx, d) {
  return withLock_(function () {
    const s = tabel_('Sesi', { fresh: true }).filter(function (x) { return x.id_sesi === d.id_sesi; })[0];
    if (!s) return fail_('Sesi tidak ditemukan.');
    if (s.status !== 'buka') return ok_(null, 'Sesi sudah ditutup.');
    const n = tutupSesiDalamLock_(s);
    log_(ctx.me.id_user, 'SESI_TUTUP', s.id_sesi + ' · alfa ' + n);
    return ok_({ alfa: n }, 'Sesi ditutup. ' + n + ' siswa tercatat alfa.');
  });
}
function apiSesiHadir_(ctx, d) {
  const s = cari_('Sesi', 'id_sesi', d.id_sesi);
  if (!s) return fail_('Sesi tidak ditemukan.');
  const abs = {};
  tabel_('Absensi').filter(function (a) { return a.id_sesi === s.id_sesi; }).forEach(function (a) { abs[a.id_siswa] = a; });
  const list = siswaKelas_(s.id_kelas).map(function (u) {
    const a = abs[u.id_user];
    return { id_siswa: u.id_user, nama: u.nama, nis: String(u.nis), status: a ? a.status : 'belum', waktu: a ? iso_(a.waktu) : '', keterangan: a ? a.keterangan : '', jarak_m: a ? a.jarak_m : '' };
  }).sort(function (a, b) { return a.nama.localeCompare(b.nama); });
  return ok_({ sesi: ringkasSesi_(s, kelasMap_(), lokasiMap_()), siswa: list });
}
function apiSesiRiwayat_(ctx, d) {
  const km = kelasMap_(), lm = lokasiMap_();
  let list = tabel_('Sesi');
  if (d.id_kelas) list = list.filter(function (s) { return String(s.id_kelas) === String(d.id_kelas); });
  list = list.slice().sort(function (a, b) { return ms_(b.dibuka) - ms_(a.dibuka); }).slice(0, 40);
  return ok_(list.map(function (s) { return ringkasSesi_(s, km, lm); }));
}
function apiAbsenUbah_(ctx, d) {
  const status = String(d.status || '');
  if (['hadir', 'izin', 'sakit', 'alfa'].indexOf(status) === -1) return fail_('Status kehadiran tidak dikenal.');
  return withLock_(function () {
    const s = tabel_('Sesi', { fresh: true }).filter(function (x) { return x.id_sesi === d.id_sesi; })[0];
    if (!s) return fail_('Sesi tidak ditemukan.');
    const a = tabel_('Absensi', { fresh: true }).filter(function (x) { return x.id_sesi === d.id_sesi && x.id_siswa === d.id_siswa; })[0];
    if (a) ubah_('Absensi', a, { status: status, keterangan: str_(d.keterangan, 200), dicatat_oleh: ctx.me.id_user, waktu: a.waktu || new Date() });
    else tambah_('Absensi', [{ id_absen: id_('ABS'), id_sesi: s.id_sesi, id_siswa: d.id_siswa, status: status, waktu: new Date(), dicatat_oleh: ctx.me.id_user, keterangan: str_(d.keterangan, 200), jarak_m: '' }]);
    log_(ctx.me.id_user, 'ABSEN_UBAH', d.id_siswa + ' → ' + status);
    return ok_(null, 'Kehadiran diperbarui.');
  });
}

function apiAbsenHadir_(ctx, d) {
  const s = cari_('Sesi', 'id_sesi', d.id_sesi);
  if (!s || s.status !== 'buka' || ms_(s.batas_tutup) <= Date.now()) return fail_('Sesi sudah ditutup atau belum dibuka.');
  if (String(s.id_kelas) !== ctx.me.id_kelas) return fail_('Sesi ini bukan untuk kelas Anda.');
  let jarak = '';
  if (yes_(pengaturan_().gps_wajib_siswa)) {
    const lat = Number(d.lat), lng = Number(d.lng), akur = Number(d.akurasi);
    const lok = cari_('Lokasi', 'id_lokasi', s.id_lokasi);
    if (isNaN(lat) || isNaN(lng)) return fail_('Guru mewajibkan lokasi. Izinkan akses lokasi lalu tekan Hadir lagi.', { code: 'GPS_KOSONG' });
    if (lok) {
      jarak = Math.round(haversine_(lat, lng, num_(lok.lat), num_(lok.lng)));
      if (!isNaN(akur) && akur > num_(lok.akurasi_maks_m, 50) * 2) return fail_('Akurasi GPS terlalu rendah (±' + Math.round(akur) + ' m). Pindah ke area terbuka lalu coba lagi.', { code: 'GPS_AKURASI' });
      if (jarak > num_(lok.radius_m, 100)) return fail_('Anda berada ' + jarak + ' m dari lokasi belajar. Absen hanya bisa di ' + lok.nama_lokasi + '.', { code: 'GPS_LUAR' });
    }
  }
  return withLock_(function () {
    const sudah = tabel_('Absensi', { fresh: true }).filter(function (a) { return a.id_sesi === s.id_sesi && a.id_siswa === ctx.me.id_user; })[0];
    if (sudah) return ok_({ status: sudah.status, waktu: iso_(sudah.waktu) }, 'Kehadiran Anda sudah tercatat.');
    const rec = { id_absen: id_('ABS'), id_sesi: s.id_sesi, id_siswa: ctx.me.id_user, status: 'hadir', waktu: new Date(), dicatat_oleh: 'siswa', keterangan: '', jarak_m: jarak };
    tambah_('Absensi', [rec]);
    return ok_({ status: 'hadir', waktu: rec.waktu.toISOString() }, 'Kehadiran tercatat. Selamat belajar!');
  });
}
// =====================================================================
// PENGINGAT DASHBOARD (FR-10) — tanpa email/WA
// =====================================================================
function buatPengingat_(idKelas, jenis, refId, judul, kedaluwarsa) {
  tambah_('Pengingat', [{
    id_pengingat: id_('PGN'), id_kelas: idKelas, jenis: jenis, ref_id: refId, judul: str_(judul, 150),
    dibuat_pada: new Date(), kedaluwarsa: tanggal_(kedaluwarsa) || new Date(Date.now() + 14 * 86400000)
  }]);
}
function pengingatSiswa_(me) {
  const now = Date.now(), dibaca = {};
  tabel_('Pengingat_Dibaca').forEach(function (r) { if (r.id_siswa === me.id_user) dibaca[r.id_pengingat] = 1; });
  return tabel_('Pengingat').filter(function (p) {
    return (String(p.id_kelas) === me.id_kelas || p.id_kelas === 'semua') && (!ms_(p.kedaluwarsa) || ms_(p.kedaluwarsa) > now);
  }).map(function (p) {
    return { id_pengingat: p.id_pengingat, jenis: p.jenis, ref_id: p.ref_id, judul: p.judul, dibuat_pada: iso_(p.dibuat_pada), dibaca: !!dibaca[p.id_pengingat] };
  }).sort(function (a, b) { return ms_(b.dibuat_pada) - ms_(a.dibuat_pada); });
}
function apiPengingatList_(ctx) { return ok_(pengingatSiswa_(ctx.me).slice(0, 60)); }
function apiPengingatBaca_(ctx, d) {
  const semua = pengingatSiswa_(ctx.me).filter(function (p) { return !p.dibaca; });
  const target = d.semua ? semua : semua.filter(function (p) { return (d.ids || []).indexOf(p.id_pengingat) > -1; });
  if (!target.length) return ok_({ jumlah: 0 });
  return withLock_(function () {
    tambah_('Pengingat_Dibaca', target.map(function (p) { return { id_pengingat: p.id_pengingat, id_siswa: ctx.me.id_user, waktu_baca: new Date() }; }));
    return ok_({ jumlah: target.length });
  });
}

// =====================================================================
// MATERI PEMBELAJARAN (FR-06)
// =====================================================================
function youtubeId_(url) { const m = String(url || '').match(/(?:youtu\.be\/|[?&]v=|embed\/|shorts\/|live\/)([A-Za-z0-9_-]{11})/); return m ? m[1] : ''; }
function driveId_(url) { const m = String(url || '').match(/(?:\/d\/|[?&]id=)([A-Za-z0-9_-]{20,})/); return m ? m[1] : ''; }
function materiPublik_(m, km) {
  const yt = youtubeId_(m.url), did = m.file_id || driveId_(m.url);
  let embed = '';
  if (m.file_id) embed = previewUrl_(m.file_id);
  else if (yt) embed = 'https://www.youtube.com/embed/' + yt;
  else if (did) embed = previewUrl_(did);
  else if (m.tipe === 'simulasi' && /^https:\/\//.test(m.url)) embed = m.url;
  const thumb = m.thumbnail_url || (yt ? 'https://img.youtube.com/vi/' + yt + '/hqdefault.jpg' : (did && (m.tipe === 'gambar' || m.tipe === 'video' || m.tipe === 'pdf') ? thumbUrl_(did, 640) : ''));
  return {
    id_materi: m.id_materi, id_kelas: String(m.id_kelas), nama_kelas: m.id_kelas === 'semua' ? 'Semua kelas' : (km[m.id_kelas] ? km[m.id_kelas].nama_kelas : '-'),
    topik: m.topik, judul: m.judul, deskripsi: m.deskripsi, tipe: m.tipe, url: m.url, file_id: m.file_id, nama_file: m.nama_file || '',
    embed_url: embed, thumbnail_url: thumb, urutan: num_(m.urutan), status_terbit: m.status_terbit, dibuat_pada: iso_(m.dibuat_pada),
    unduh_url: m.file_id ? 'https://drive.google.com/uc?export=download&id=' + m.file_id : ''
  };
}
function materiUntukSiswa_(me) {
  return tabel_('Materi').filter(function (m) { return m.status_terbit === 'terbit' && (String(m.id_kelas) === me.id_kelas || m.id_kelas === 'semua'); });
}
function selesaiSet_(idSiswa) {
  const s = {};
  tabel_('Progres_Materi').forEach(function (p) { if (p.id_siswa === idSiswa && p.status === 'selesai') s[p.id_materi] = 1; });
  return s;
}
function urutMateri_(a, b) { return TOPIK_FISIKA.indexOf(a.topik) - TOPIK_FISIKA.indexOf(b.topik) || a.urutan - b.urutan || ms_(a.dibuat_pada) - ms_(b.dibuat_pada); }

function apiMateriList_(ctx, d) {
  const km = kelasMap_();
  if (ctx.me.peran === 'siswa') {
    const sel = selesaiSet_(ctx.me.id_user);
    return ok_(materiUntukSiswa_(ctx.me).map(function (m) { const o = materiPublik_(m, km); o.selesai = !!sel[m.id_materi]; return o; }).sort(urutMateri_));
  }
  let list = tabel_('Materi');
  if (d.id_kelas) list = list.filter(function (m) { return String(m.id_kelas) === String(d.id_kelas) || m.id_kelas === 'semua'; });
  const prog = tabel_('Progres_Materi');
  return ok_(list.map(function (m) {
    const o = materiPublik_(m, km);
    o.jumlah_selesai = prog.filter(function (p) { return p.id_materi === m.id_materi && p.status === 'selesai'; }).length;
    o.jumlah_siswa = m.id_kelas === 'semua' ? tabel_('Pengguna').filter(function (u) { return u.peran === 'siswa' && u.status === 'aktif'; }).length : siswaKelas_(m.id_kelas).length;
    return o;
  }).sort(urutMateri_));
}
function apiMateriDetail_(ctx, d) {
  const m = cari_('Materi', 'id_materi', d.id_materi);
  if (!m) return fail_('Materi tidak ditemukan.');
  const km = kelasMap_();
  if (ctx.me.peran === 'siswa') {
    if (m.status_terbit !== 'terbit' || (String(m.id_kelas) !== ctx.me.id_kelas && m.id_kelas !== 'semua')) return fail_('Materi tidak tersedia untuk kelas Anda.');
    const sel = selesaiSet_(ctx.me.id_user);
    const semua = materiUntukSiswa_(ctx.me).map(function (x) { return materiPublik_(x, km); }).sort(urutMateri_);
    const idx = semua.map(function (x) { return x.id_materi; }).indexOf(m.id_materi);
    const o = materiPublik_(m, km);
    o.selesai = !!sel[m.id_materi];
    o.berikutnya = semua.slice(idx + 1).concat(semua.slice(0, Math.max(idx, 0))).slice(0, 3).map(function (x) { x.selesai = !!sel[x.id_materi]; return x; });
    return ok_(o);
  }
  return ok_(materiPublik_(m, km));
}
function apiMateriSelesai_(ctx, d) {
  const m = cari_('Materi', 'id_materi', d.id_materi);
  if (!m) return fail_('Materi tidak ditemukan.');
  return withLock_(function () {
    const p = tabel_('Progres_Materi', { fresh: true }).filter(function (x) { return x.id_materi === m.id_materi && x.id_siswa === ctx.me.id_user; })[0];
    const status = d.selesai === false ? 'belum' : 'selesai';
    if (p) ubah_('Progres_Materi', p, { status: status, waktu: new Date() });
    else tambah_('Progres_Materi', [{ id_progres: id_('PRG'), id_materi: m.id_materi, id_siswa: ctx.me.id_user, status: status, waktu: new Date() }]);
    return ok_({ selesai: status === 'selesai' }, status === 'selesai' ? 'Materi ditandai selesai.' : 'Tanda selesai dibatalkan.');
  });
}

function apiMateriSimpan_(ctx, d) {
  const judul = str_(d.judul, 150), tipe = str_(d.tipe), topik = str_(d.topik), idKelas = str_(d.id_kelas);
  if (judul.length < 3) return fail_('Judul materi minimal 3 huruf.');
  if (['pdf', 'word', 'gambar', 'video', 'tautan', 'simulasi'].indexOf(tipe) === -1) return fail_('Pilih tipe materi.');
  if (TOPIK_FISIKA.indexOf(topik) === -1) return fail_('Pilih topik fisika.');
  if (idKelas !== 'semua' && !cari_('Kelas', 'id_kelas', idKelas)) return fail_('Pilih kelas tujuan.');
  const url = str_(d.url, 500);
  if (url && !/^https:\/\//.test(url)) return fail_('Tautan harus diawali https://');
  const p = pengaturan_();
  let file = null, thumb = null;
  if (d.berkas && d.berkas.base64) {
    const izin = { pdf: ['pdf'], word: ['word'], gambar: ['gambar'], video: ['video'] }[tipe];
    if (!izin) return fail_('Tipe tautan/simulasi tidak memakai unggahan berkas.');
    cekBerkas_(d.berkas, izin, p.ukuran_maks_dokumen_mb, p.ukuran_maks_video_mb);
    const km = kelasMap_();
    const folder = subfolder_(folder_('FOLDER_MATERI'), idKelas === 'semua' ? 'Semua Kelas' : (km[idKelas] ? km[idKelas].nama_kelas : idKelas));
    file = simpanBerkas_(d.berkas, folder, null, true);
  }
  if (d.thumbnail && d.thumbnail.base64) {
    cekBerkas_(d.thumbnail, ['gambar'], 2, 2);
    thumb = simpanBerkas_(d.thumbnail, subfolder_(folder_('FOLDER_MATERI'), '_thumbnail'), null, true);
  }
  const status = d.status_terbit === 'terbit' ? 'terbit' : 'draf';
  return withLock_(function () {
    const semua = tabel_('Materi', { fresh: true });
    let lama = null;
    if (d.id_materi) { lama = semua.filter(function (x) { return x.id_materi === d.id_materi; })[0]; if (!lama) return fail_('Materi tidak ditemukan.'); }
    if (!lama && !file && !url) return fail_(tipe === 'tautan' || tipe === 'simulasi' ? 'Isi tautan materi.' : 'Unggah berkas atau tempel tautan YouTube/Drive.');
    const data = { id_kelas: idKelas, topik: topik, judul: judul, deskripsi: str_(d.deskripsi, 20000), tipe: tipe, url: url, status_terbit: status };
    if (file) { data.file_id = file.getId(); data.nama_file = d.berkas.nama; if (lama && lama.file_id) arsipkanBerkas_(lama.file_id, folder_('FOLDER_MATERI')); }
    else if (!lama) { data.file_id = ''; data.nama_file = ''; }
    if (d.hapusBerkas && lama && lama.file_id && !file) { arsipkanBerkas_(lama.file_id, folder_('FOLDER_MATERI')); data.file_id = ''; data.nama_file = ''; }
    if (thumb) data.thumbnail_url = thumbUrl_(thumb.getId(), 640);
    let idMateri;
    if (lama) { ubah_('Materi', lama, data); idMateri = lama.id_materi; }
    else {
      idMateri = id_('MAT');
      const maks = semua.filter(function (x) { return String(x.id_kelas) === idKelas; }).reduce(function (a, x) { return Math.max(a, num_(x.urutan)); }, 0);
      data.id_materi = idMateri; data.urutan = maks + 1; data.dibuat_pada = new Date();
      if (!data.thumbnail_url) data.thumbnail_url = '';
      tambah_('Materi', [data]);
    }
    if (status === 'terbit' && (!lama || lama.status_terbit !== 'terbit')) buatPengingat_(idKelas, 'materi', idMateri, 'Materi baru: ' + judul, null);
    log_(ctx.me.id_user, lama ? 'MATERI_UBAH' : 'MATERI_BARU', judul + ' [' + status + ']');
    return ok_({ id_materi: idMateri }, status === 'terbit' ? 'Materi diterbitkan. Siswa mendapat pengingat.' : 'Materi disimpan sebagai draf.');
  });
}
function apiMateriHapus_(ctx, d) {
  return withLock_(function () {
    const m = tabel_('Materi', { fresh: true }).filter(function (x) { return x.id_materi === d.id_materi; })[0];
    if (!m) return fail_('Materi tidak ditemukan.');
    if (m.file_id) arsipkanBerkas_(m.file_id, folder_('FOLDER_MATERI'));
    hapusBaris_('Materi', m);
    log_(ctx.me.id_user, 'MATERI_HAPUS', m.judul);
    return ok_(null, 'Materi dihapus. Berkasnya dipindah ke folder arsip.');
  });
}
function apiMateriUrut_(ctx, d) {
  const ids = (d.ids || []).map(String);
  return withLock_(function () {
    const rows = tabel_('Materi', { fresh: true });
    const list = [];
    ids.forEach(function (id, i) { const m = rows.filter(function (x) { return x.id_materi === id; })[0]; if (m && num_(m.urutan) !== i + 1) list.push({ row: m, patch: { urutan: i + 1 } }); });
    ubahBanyak_('Materi', list);
    return ok_(null, 'Urutan materi disimpan.');
  });
}

// =====================================================================
// LKPD & TUGAS (FR-07)
// =====================================================================
function tugasPublik_(t, km) {
  return {
    id_tugas: t.id_tugas, id_kelas: String(t.id_kelas), nama_kelas: km[t.id_kelas] ? km[t.id_kelas].nama_kelas : '-', judul: t.judul,
    instruksi: t.instruksi, topik: t.topik || '', lampiran_file_id: t.lampiran_file_id, lampiran_nama: t.lampiran_nama || '',
    lampiran_url: t.lampiran_file_id ? previewUrl_(t.lampiran_file_id) : '',
    lampiran_unduh: t.lampiran_file_id ? 'https://drive.google.com/uc?export=download&id=' + t.lampiran_file_id : '',
    tipe_file_diizinkan: String(t.tipe_file_diizinkan || 'pdf,gambar,word').split(',').filter(String),
    ukuran_maks_mb: num_(t.ukuran_maks_mb, 10), tenggat: iso_(t.tenggat), izinkan_terlambat: yes_(t.izinkan_terlambat),
    nilai_maks: num_(t.nilai_maks, 100), status: t.status, dibuat_pada: iso_(t.dibuat_pada)
  };
}
function statusTugasSiswa_(t, kumpul) {
  if (kumpul) {
    if (kumpul.status === 'dinilai') return 'dinilai';
    if (kumpul.status === 'revisi') return 'revisi';
    return yes_(kumpul.terlambat) ? 'terlambat' : 'terkumpul';
  }
  if (ms_(t.tenggat) && ms_(t.tenggat) < Date.now()) return yes_(t.izinkan_terlambat) ? 'lewat_tenggat' : 'ditutup';
  return 'belum';
}
function pengumpulanPublik_(k, untukGuru) {
  if (!k) return null;
  const o = {
    id_pengumpulan: k.id_pengumpulan, nama_file: k.nama_file, tipe_file: k.tipe_file, ukuran_kb: num_(k.ukuran_kb),
    waktu_kumpul: iso_(k.waktu_kumpul), terlambat: yes_(k.terlambat), nilai: k.nilai === '' ? '' : num_(k.nilai), komentar: k.komentar || '',
    status: k.status, dinilai_pada: iso_(k.dinilai_pada)
  };
  if (untukGuru) { o.file_id = k.file_id; o.preview_url = previewUrl_(k.file_id); o.buka_url = k.file_id ? 'https://drive.google.com/file/d/' + k.file_id + '/view' : ''; }
  return o;
}
function apiTugasList_(ctx, d) {
  const km = kelasMap_();
  if (ctx.me.peran === 'siswa') {
    const mine = {};
    tabel_('Pengumpulan').forEach(function (k) { if (k.id_siswa === ctx.me.id_user) mine[k.id_tugas] = k; });
    return ok_(tabel_('Tugas').filter(function (t) { return t.status === 'terbit' && String(t.id_kelas) === ctx.me.id_kelas; }).map(function (t) {
      const o = tugasPublik_(t, km);
      o.status_saya = statusTugasSiswa_(t, mine[t.id_tugas]);
      o.pengumpulan = pengumpulanPublik_(mine[t.id_tugas], false);
      return o;
    }).sort(function (a, b) { return ms_(a.tenggat) - ms_(b.tenggat); }));
  }
  let list = tabel_('Tugas');
  if (d.id_kelas) list = list.filter(function (t) { return String(t.id_kelas) === String(d.id_kelas); });
  const kumpul = tabel_('Pengumpulan');
  return ok_(list.map(function (t) {
    const o = tugasPublik_(t, km), ks = kumpul.filter(function (k) { return k.id_tugas === t.id_tugas; });
    o.jumlah_siswa = siswaKelas_(t.id_kelas).length;
    o.terkumpul = ks.length;
    o.belum_dinilai = ks.filter(function (k) { return k.status === 'dikumpulkan'; }).length;
    return o;
  }).sort(function (a, b) { return ms_(b.dibuat_pada) - ms_(a.dibuat_pada); }));
}
function apiTugasDetail_(ctx, d) {
  const t = cari_('Tugas', 'id_tugas', d.id_tugas);
  if (!t) return fail_('Tugas tidak ditemukan.');
  const o = tugasPublik_(t, kelasMap_());
  if (ctx.me.peran === 'siswa') {
    if (t.status !== 'terbit' || String(t.id_kelas) !== ctx.me.id_kelas) return fail_('Tugas tidak tersedia untuk kelas Anda.');
    const k = tabel_('Pengumpulan').filter(function (x) { return x.id_tugas === t.id_tugas && x.id_siswa === ctx.me.id_user; })[0];
    o.status_saya = statusTugasSiswa_(t, k);
    o.pengumpulan = pengumpulanPublik_(k, false);
  }
  return ok_(o);
}
function apiTugasKumpul_(ctx, d) {
  const t = cari_('Tugas', 'id_tugas', d.id_tugas);
  if (!t || t.status !== 'terbit' || String(t.id_kelas) !== ctx.me.id_kelas) return fail_('Tugas tidak tersedia.');
  const lewat = ms_(t.tenggat) && ms_(t.tenggat) < Date.now();
  if (lewat && !yes_(t.izinkan_terlambat)) return fail_('Tenggat sudah lewat dan guru tidak menerima pengumpulan terlambat.');
  const izin = String(t.tipe_file_diizinkan || 'pdf,gambar,word').split(',').filter(String);
  const p = pengaturan_();
  const info = cekBerkas_(d.berkas, izin, Math.min(num_(t.ukuran_maks_mb, 10), num_(p.ukuran_maks_dokumen_mb, 10)), p.ukuran_maks_video_mb);
  const lama = tabel_('Pengumpulan').filter(function (x) { return x.id_tugas === t.id_tugas && x.id_siswa === ctx.me.id_user; })[0];
  if (lama && lama.status === 'dinilai') return fail_('Tugas sudah dinilai sehingga jawaban tidak bisa diganti. Hubungi guru bila perlu revisi.');
  const folder = subfolder_(folder_('FOLDER_PENGUMPULAN'), t.id_tugas);
  const nama = (ctx.me.nis || 'siswa') + '_' + String(ctx.me.nama).replace(/\s+/g, '-').slice(0, 30) + '_' + fmtTgl_(new Date(), 'yyyyMMdd-HHmm');
  const f = simpanBerkas_(d.berkas, folder, nama, false);
  return withLock_(function () {
    const ada = tabel_('Pengumpulan', { fresh: true }).filter(function (x) { return x.id_tugas === t.id_tugas && x.id_siswa === ctx.me.id_user; })[0];
    const data = { file_id: f.getId(), nama_file: d.berkas.nama, tipe_file: info.jenis, ukuran_kb: Math.round(info.bytes / 1024), waktu_kumpul: new Date(),
      terlambat: lewat ? 'Y' : 'N', status: 'dikumpulkan', nilai: '', dinilai_pada: '' };
    if (ada) { arsipkanBerkas_(ada.file_id, folder); data.komentar = ada.komentar; ubah_('Pengumpulan', ada, data); }
    else { data.id_pengumpulan = id_('KMP'); data.id_tugas = t.id_tugas; data.id_siswa = ctx.me.id_user; data.komentar = ''; tambah_('Pengumpulan', [data]); }
    return ok_({ status_saya: lewat ? 'terlambat' : 'terkumpul', waktu_kumpul: data.waktu_kumpul.toISOString() }, lewat ? 'Terkumpul (terlambat).' : 'Tugas berhasil dikumpulkan!');
  });
}

function apiTugasSimpan_(ctx, d) {
  const judul = str_(d.judul, 150), idKelas = str_(d.id_kelas);
  if (judul.length < 3) return fail_('Judul tugas minimal 3 huruf.');
  if (!cari_('Kelas', 'id_kelas', idKelas)) return fail_('Pilih kelas tujuan.');
  const tenggat = tanggal_(d.tenggat);
  if (!tenggat) return fail_('Isi tanggal dan jam tenggat.');
  const izin = (d.tipe_file_diizinkan || []).filter(function (x) { return JENIS_BERKAS[x]; });
  if (!izin.length) return fail_('Pilih minimal satu jenis berkas yang diizinkan.');
  const nilaiMaks = Math.min(Math.max(num_(d.nilai_maks, 100), 1), 1000);
  let file = null;
  if (d.berkas && d.berkas.base64) {
    const p = pengaturan_();
    cekBerkas_(d.berkas, ['pdf', 'word', 'gambar', 'video'], p.ukuran_maks_dokumen_mb, p.ukuran_maks_video_mb);
    file = simpanBerkas_(d.berkas, folder_('FOLDER_TUGAS'), null, true);
  }
  const status = d.status === 'terbit' ? 'terbit' : 'draf';
  return withLock_(function () {
    let lama = null;
    if (d.id_tugas) { lama = tabel_('Tugas', { fresh: true }).filter(function (x) { return x.id_tugas === d.id_tugas; })[0]; if (!lama) return fail_('Tugas tidak ditemukan.'); }
    const data = { id_kelas: idKelas, judul: judul, instruksi: str_(d.instruksi, 20000), tipe_file_diizinkan: izin.join(','), ukuran_maks_mb: Math.min(Math.max(num_(d.ukuran_maks_mb, 10), 1), 25),
      tenggat: tenggat, izinkan_terlambat: d.izinkan_terlambat ? 'Y' : 'N', nilai_maks: nilaiMaks, status: status, topik: TOPIK_FISIKA.indexOf(d.topik) > -1 ? d.topik : '' };
    if (file) { data.lampiran_file_id = file.getId(); data.lampiran_nama = d.berkas.nama; if (lama && lama.lampiran_file_id) arsipkanBerkas_(lama.lampiran_file_id, folder_('FOLDER_TUGAS')); }
    if (d.hapusLampiran && lama && !file) { if (lama.lampiran_file_id) arsipkanBerkas_(lama.lampiran_file_id, folder_('FOLDER_TUGAS')); data.lampiran_file_id = ''; data.lampiran_nama = ''; }
    let idTugas;
    if (lama) { ubah_('Tugas', lama, data); idTugas = lama.id_tugas; }
    else { idTugas = id_('TGS'); data.id_tugas = idTugas; data.dibuat_pada = new Date(); if (!file) { data.lampiran_file_id = ''; data.lampiran_nama = ''; } tambah_('Tugas', [data]); }
    if (status === 'terbit' && (!lama || lama.status !== 'terbit')) buatPengingat_(idKelas, 'tugas', idTugas, 'Tugas baru: ' + judul, tenggat);
    log_(ctx.me.id_user, lama ? 'TUGAS_UBAH' : 'TUGAS_BARU', judul + ' [' + status + ']');
    return ok_({ id_tugas: idTugas }, status === 'terbit' ? 'Tugas diterbitkan. Siswa mendapat pengingat.' : 'Tugas disimpan sebagai draf.');
  });
}
function apiTugasHapus_(ctx, d) {
  return withLock_(function () {
    const t = tabel_('Tugas', { fresh: true }).filter(function (x) { return x.id_tugas === d.id_tugas; })[0];
    if (!t) return fail_('Tugas tidak ditemukan.');
    const ada = tabel_('Pengumpulan').filter(function (k) { return k.id_tugas === t.id_tugas; }).length;
    if (ada && !d.paksa) return fail_('Tugas ini sudah punya ' + ada + ' pengumpulan. Centang "hapus beserta nilai" untuk tetap menghapus.', { code: 'ADA_PENGUMPULAN' });
    if (ada) hapusBanyak_('Pengumpulan', tabel_('Pengumpulan', { fresh: true }).filter(function (k) { return k.id_tugas === t.id_tugas; }));
    hapusBaris_('Tugas', tabel_('Tugas', { fresh: true }).filter(function (x) { return x.id_tugas === d.id_tugas; })[0]);
    log_(ctx.me.id_user, 'TUGAS_HAPUS', t.judul + (ada ? ' (+' + ada + ' pengumpulan)' : ''));
    return ok_(null, 'Tugas dihapus.');
  });
}
function apiTugasPengumpulan_(ctx, d) {
  const t = cari_('Tugas', 'id_tugas', d.id_tugas);
  if (!t) return fail_('Tugas tidak ditemukan.');
  const by = {};
  tabel_('Pengumpulan').forEach(function (k) { if (k.id_tugas === t.id_tugas) by[k.id_siswa] = k; });
  const list = siswaKelas_(t.id_kelas).map(function (u) {
    return { id_siswa: u.id_user, nama: u.nama, nis: String(u.nis), status: statusTugasSiswa_(t, by[u.id_user]), pengumpulan: pengumpulanPublik_(by[u.id_user], true) };
  }).sort(function (a, b) { return a.nama.localeCompare(b.nama); });
  return ok_({ tugas: tugasPublik_(t, kelasMap_()), siswa: list });
}
function apiPengumpulanNilai_(ctx, d) {
  return withLock_(function () {
    const k = tabel_('Pengumpulan', { fresh: true }).filter(function (x) { return x.id_pengumpulan === d.id_pengumpulan; })[0];
    if (!k) return fail_('Pengumpulan tidak ditemukan.');
    const t = cari_('Tugas', 'id_tugas', k.id_tugas);
    const status = d.status === 'revisi' ? 'revisi' : 'dinilai';
    const patch = { komentar: str_(d.komentar, 2000), status: status, dinilai_pada: new Date() };
    if (status === 'dinilai') {
      const n = Number(d.nilai), maks = t ? num_(t.nilai_maks, 100) : 100;
      if (d.nilai === '' || isNaN(n) || n < 0 || n > maks) return fail_('Nilai harus angka 0–' + maks + '.');
      patch.nilai = bulat_(n, 1);
    } else patch.nilai = '';
    ubah_('Pengumpulan', k, patch);
    log_(ctx.me.id_user, status === 'dinilai' ? 'NILAI_TUGAS' : 'REVISI_TUGAS', k.id_pengumpulan + (patch.nilai !== '' ? ' = ' + patch.nilai : ''));
    return ok_(null, status === 'dinilai' ? 'Nilai disimpan.' : 'Dikembalikan ke siswa untuk revisi.');
  });
}

// =====================================================================
// BERANDA SISWA (FR-12)
// =====================================================================
function apiBerandaSiswa_(ctx) {
  const me = ctx.me, km = kelasMap_(), now = Date.now();
  const sesi = sesiAktif_(me.id_kelas)[0] || null;
  let sesiOut = null;
  if (sesi) {
    const a = tabel_('Absensi').filter(function (x) { return x.id_sesi === sesi.id_sesi && x.id_siswa === me.id_user; })[0];
    const l = cari_('Lokasi', 'id_lokasi', sesi.id_lokasi);
    sesiOut = { id_sesi: sesi.id_sesi, topik: sesi.topik, nama_lokasi: l ? l.nama_lokasi : '', batas_tutup: iso_(sesi.batas_tutup), dibuka: iso_(sesi.dibuka),
      sudahAbsen: !!a, statusAbsen: a ? a.status : '', gpsWajib: yes_(pengaturan_().gps_wajib_siswa) };
  }
  const mine = {};
  tabel_('Pengumpulan').forEach(function (k) { if (k.id_siswa === me.id_user) mine[k.id_tugas] = k; });
  const tugasKelas = tabel_('Tugas').filter(function (t) { return t.status === 'terbit' && String(t.id_kelas) === me.id_kelas; });
  const segera = tugasKelas.filter(function (t) {
    const st = statusTugasSiswa_(t, mine[t.id_tugas]);
    return (st === 'belum' || st === 'revisi') && ms_(t.tenggat) - now <= 86400000 * 2;
  }).sort(function (a, b) { return ms_(a.tenggat) - ms_(b.tenggat); }).slice(0, 4).map(function (t) {
    const o = tugasPublik_(t, km); o.status_saya = statusTugasSiswa_(t, mine[t.id_tugas]); return o;
  });
  const ujianAktif = ujianUntukSiswa_(me).filter(function (u) { return u.bisa_mulai || u.status_saya === 'mengerjakan'; }).slice(0, 3);
  const materi = materiUntukSiswa_(me), sel = selesaiSet_(me.id_user);
  const terbaru = materi.slice().sort(function (a, b) { return ms_(b.dibuat_pada) - ms_(a.dibuat_pada); }).slice(0, 4).map(function (m) { const o = materiPublik_(m, km); o.selesai = !!sel[m.id_materi]; return o; });
  const topik = TOPIK_FISIKA.map(function (t) { return { topik: t, jumlah: materi.filter(function (m) { return m.topik === t; }).length }; });
  const pengingat = pengingatSiswa_(me);
  const simulasi = materi.filter(function (m) { return m.tipe === 'simulasi'; }).slice(0, 1).map(function (m) { return materiPublik_(m, km); })[0] || null;
  return ok_({
    sesi: sesiOut, belumDibaca: pengingat.filter(function (p) { return !p.dibaca; }).length,
    segera: segera, ujianAktif: ujianAktif, terbaru: terbaru, topik: topik, simulasi: simulasi,
    progres: { selesai: materi.filter(function (m) { return sel[m.id_materi]; }).length, total: materi.length },
    tugasBelum: tugasKelas.filter(function (t) { const s = statusTugasSiswa_(t, mine[t.id_tugas]); return s === 'belum' || s === 'revisi' || s === 'lewat_tenggat'; }).length
  });
}
// =====================================================================
// BANK SOAL (FR-08)
// =====================================================================
function soalPublik_(s, denganKunci) {
  const o = {
    id_soal: s.id_soal, topik: s.topik, tipe: s.tipe, pertanyaan: s.pertanyaan, bobot: num_(s.bobot, 1),
    gambar_url: s.gambar_file_id ? thumbUrl_(s.gambar_file_id, 800) : '', opsi: parseJson_(s.opsi_json, []),
    tingkat_kesulitan: s.tingkat_kesulitan || 'sedang'
  };
  if (denganKunci) { o.kunci = String(s.kunci || ''); o.pembahasan = s.pembahasan || ''; o.gambar_file_id = s.gambar_file_id || ''; o.dibuat_pada = iso_(s.dibuat_pada); }
  return o;
}
function soalMap_() { const m = {}; tabel_('Bank_Soal').forEach(function (s) { m[s.id_soal] = s; }); return m; }
function apiSoalList_() {
  const pakai = {};
  tabel_('Ujian').forEach(function (u) { parseJson_(u.daftar_soal_json, []).forEach(function (id) { pakai[id] = (pakai[id] || 0) + 1; }); });
  return ok_(tabel_('Bank_Soal').map(function (s) { const o = soalPublik_(s, true); o.dipakai = pakai[s.id_soal] || 0; return o; })
    .sort(function (a, b) { return ms_(b.dibuat_pada) - ms_(a.dibuat_pada); }));
}
function validasiSoal_(d) {
  const tipe = str_(d.tipe), pertanyaan = str_(d.pertanyaan, 10000);
  if (['pg', 'isian', 'uraian'].indexOf(tipe) === -1) return 'Pilih tipe soal.';
  if (pertanyaan.length < 5) return 'Pertanyaan terlalu pendek.';
  if (TOPIK_FISIKA.indexOf(d.topik) === -1) return 'Pilih topik fisika.';
  if (tipe === 'pg') {
    const opsi = (d.opsi || []).filter(function (o) { return str_(o.t); });
    if (opsi.length < 4 || opsi.length > 5) return 'Soal pilihan ganda butuh 4–5 opsi terisi.';
    if (!opsi.some(function (o) { return o.k === d.kunci; })) return 'Pilih kunci jawaban dari opsi yang terisi.';
  }
  if (tipe === 'isian' && !str_(d.kunci)) return 'Isi kunci jawaban (pisahkan beberapa kunci dengan tanda |).';
  const b = Number(d.bobot);
  if (isNaN(b) || b <= 0 || b > 100) return 'Bobot harus angka 1–100.';
  return '';
}
function dataSoal_(d) {
  const opsi = d.tipe === 'pg' ? (d.opsi || []).filter(function (o) { return str_(o.t); }).map(function (o, i) { return { k: 'ABCDE'.charAt(i), t: str_(o.t, 1000), _lama: o.k }; }) : [];
  let kunci = str_(d.kunci, 500);
  if (d.tipe === 'pg') { const hit = opsi.filter(function (o) { return o._lama === kunci; })[0]; kunci = hit ? hit.k : ''; }
  opsi.forEach(function (o) { delete o._lama; });
  return { topik: d.topik, tipe: d.tipe, pertanyaan: str_(d.pertanyaan, 10000), opsi_json: JSON.stringify(opsi), kunci: kunci,
    bobot: num_(d.bobot, 1), pembahasan: str_(d.pembahasan, 5000), tingkat_kesulitan: ['mudah', 'sedang', 'sulit'].indexOf(d.tingkat_kesulitan) > -1 ? d.tingkat_kesulitan : 'sedang' };
}
function apiSoalSimpan_(ctx, d) {
  const err = validasiSoal_(d);
  if (err) return fail_(err);
  let gambar = null;
  if (d.gambar && d.gambar.base64) { cekBerkas_(d.gambar, ['gambar'], 3, 3); gambar = simpanBerkas_(d.gambar, folder_('FOLDER_SOAL'), null, true); }
  return withLock_(function () {
    const data = dataSoal_(d);
    if (gambar) data.gambar_file_id = gambar.getId();
    if (d.hapusGambar && !gambar) data.gambar_file_id = '';
    if (d.id_soal) {
      const s = tabel_('Bank_Soal', { fresh: true }).filter(function (x) { return x.id_soal === d.id_soal; })[0];
      if (!s) return fail_('Soal tidak ditemukan.');
      ubah_('Bank_Soal', s, data);
      log_(ctx.me.id_user, 'SOAL_UBAH', s.id_soal);
      return ok_({ id_soal: s.id_soal }, 'Soal diperbarui.');
    }
    data.id_soal = id_('SOAL'); data.dibuat_pada = new Date();
    if (!data.gambar_file_id) data.gambar_file_id = '';
    tambah_('Bank_Soal', [data]);
    return ok_({ id_soal: data.id_soal }, 'Soal ditambahkan ke bank soal.');
  });
}
function apiSoalHapus_(ctx, d) {
  const dipakai = tabel_('Ujian').filter(function (u) { return parseJson_(u.daftar_soal_json, []).indexOf(d.id_soal) > -1; });
  if (dipakai.length) return fail_('Soal dipakai di: ' + dipakai.map(function (u) { return u.judul; }).join(', ') + '. Keluarkan dari ujian dulu.');
  return withLock_(function () {
    const s = tabel_('Bank_Soal', { fresh: true }).filter(function (x) { return x.id_soal === d.id_soal; })[0];
    if (!s) return fail_('Soal tidak ditemukan.');
    hapusBaris_('Bank_Soal', s);
    return ok_(null, 'Soal dihapus.');
  });
}
/** Impor soal dari templat Excel/CSV (diparse di browser). Kolom: topik, tipe, pertanyaan, opsi_a..opsi_e, kunci, bobot, pembahasan, tingkat */
function apiSoalImpor_(ctx, d) {
  const baris = Array.isArray(d.baris) ? d.baris.slice(0, 500) : [];
  if (!baris.length) return fail_('Tidak ada baris soal.');
  const valid = [], galat = [];
  const tipeMap = { 'pg': 'pg', 'pilihan ganda': 'pg', 'isian': 'isian', 'isian singkat': 'isian', 'uraian': 'uraian', 'esai': 'uraian', 'essay': 'uraian' };
  baris.forEach(function (r, i) {
    const g = {};
    Object.keys(r).forEach(function (k) { g[lower_(k).replace(/\s+/g, '_')] = r[k]; });
    const tipe = tipeMap[lower_(g.tipe)] || '';
    const topik = TOPIK_FISIKA.filter(function (t) { return lower_(t) === lower_(g.topik); })[0] || '';
    const item = { topik: topik, tipe: tipe, pertanyaan: str_(g.pertanyaan), kunci: tipe === 'pg' ? str_(g.kunci).toUpperCase() : str_(g.kunci), bobot: num_(g.bobot, 1) || 1,
      pembahasan: str_(g.pembahasan), tingkat_kesulitan: lower_(g.tingkat || g.tingkat_kesulitan) || 'sedang',
      opsi: ['a', 'b', 'c', 'd', 'e'].map(function (h) { return { k: h.toUpperCase(), t: str_(g['opsi_' + h]) }; }) };
    const e = validasiSoal_(item);
    if (e) galat.push('Baris ' + (i + 2) + ': ' + e); else valid.push(item);
  });
  if (d.dryRun) return ok_({ dryRun: true, valid: valid.length, galat: galat });
  if (!valid.length) return fail_('Tidak ada soal valid untuk diimpor.', { galat: galat });
  return withLock_(function () {
    tambah_('Bank_Soal', valid.map(function (item) { const s = dataSoal_(item); s.id_soal = id_('SOAL'); s.dibuat_pada = new Date(); s.gambar_file_id = ''; return s; }));
    log_(ctx.me.id_user, 'SOAL_IMPOR', valid.length + ' soal');
    return ok_({ dryRun: false, valid: valid.length, galat: galat }, valid.length + ' soal berhasil diimpor.');
  });
}

// =====================================================================
// UJIAN & LATIHAN ONLINE (FR-09)
// =====================================================================
function ujianPublik_(u, km) {
  const now = Date.now(), m = ms_(u.mulai), s = ms_(u.selesai);
  return {
    id_ujian: u.id_ujian, id_kelas: String(u.id_kelas), nama_kelas: km[u.id_kelas] ? km[u.id_kelas].nama_kelas : '-', jenis: u.jenis, judul: u.judul,
    topik: u.topik || '', soal_ids: parseJson_(u.daftar_soal_json, []), durasi_menit: num_(u.durasi_menit, 60), mulai: iso_(u.mulai), selesai: iso_(u.selesai),
    maks_percobaan: num_(u.maks_percobaan, 1), acak_soal: yes_(u.acak_soal), acak_opsi: yes_(u.acak_opsi), mode_nilai: u.mode_nilai || 'langsung',
    status: u.status, nilai_dirilis: yes_(u.nilai_dirilis), dibuat_pada: iso_(u.dibuat_pada),
    jendela: now < m ? 'akan' : (now > s ? 'berakhir' : 'berlangsung')
  };
}
function percobaan_(filterFn) {
  return tabel_('Jawaban_Ujian').filter(filterFn).map(function (p) { return p; });
}
function bolehLihatNilai_(u) { return u.jenis === 'latihan' || u.mode_nilai === 'langsung' || yes_(u.nilai_dirilis); }
function ujianUntukSiswa_(me) {
  const km = kelasMap_(), now = Date.now();
  const atts = tabel_('Jawaban_Ujian').filter(function (p) { return p.id_siswa === me.id_user; });
  return tabel_('Ujian').filter(function (u) { return u.status === 'terbit' && String(u.id_kelas) === me.id_kelas; }).map(function (u) {
    const o = ujianPublik_(u, km), mine = atts.filter(function (p) { return p.id_ujian === u.id_ujian; });
    const aktif = mine.filter(function (p) { return p.status === 'mengerjakan' && ms_(p.batas_waktu) > now; })[0];
    const selesai = mine.filter(function (p) { return p.status !== 'mengerjakan'; });
    const lihat = bolehLihatNilai_(u);
    const nilaiArr = selesai.filter(function (p) { return p.nilai_akhir !== ''; }).map(function (p) { return num_(p.nilai_akhir); });
    o.jumlah_soal = o.soal_ids.length;
    o.percobaan = mine.length;
    o.id_percobaan_aktif = aktif ? aktif.id_percobaan : '';
    o.id_percobaan_terakhir = selesai.length ? selesai.slice().sort(function (a, b) { return ms_(b.selesai) - ms_(a.selesai); })[0].id_percobaan : '';
    o.status_saya = aktif ? 'mengerjakan' : (selesai.some(function (p) { return p.status === 'menunggu_koreksi'; }) ? 'menunggu_koreksi' : (selesai.length ? 'selesai' : 'belum'));
    o.nilai_terbaik = lihat && nilaiArr.length ? Math.max.apply(null, nilaiArr) : '';
    o.nilai_terlihat = lihat;
    o.bisa_mulai = !aktif && o.jendela === 'berlangsung' && mine.filter(function (p) { return p.status !== 'mengerjakan' || ms_(p.batas_waktu) <= now; }).length < o.maks_percobaan;
    delete o.soal_ids;
    return o;
  }).sort(function (a, b) { return ms_(a.mulai) - ms_(b.mulai); });
}
function apiUjianList_(ctx, d) {
  if (ctx.me.peran === 'siswa') return ok_(ujianUntukSiswa_(ctx.me));
  const km = kelasMap_(), atts = tabel_('Jawaban_Ujian');
  let list = tabel_('Ujian');
  if (d.id_kelas) list = list.filter(function (u) { return String(u.id_kelas) === String(d.id_kelas); });
  return ok_(list.map(function (u) {
    const o = ujianPublik_(u, km), mine = atts.filter(function (p) { return p.id_ujian === u.id_ujian; });
    const n = mine.filter(function (p) { return p.nilai_akhir !== ''; }).map(function (p) { return num_(p.nilai_akhir); });
    o.jumlah_soal = o.soal_ids.length;
    o.jumlah_percobaan = mine.length;
    o.mengerjakan = mine.filter(function (p) { return p.status === 'mengerjakan'; }).length;
    o.menunggu_koreksi = mine.filter(function (p) { return p.status === 'menunggu_koreksi'; }).length;
    o.rata_rata = n.length ? bulat_(n.reduce(function (a, b) { return a + b; }, 0) / n.length, 1) : '';
    return o;
  }).sort(function (a, b) { return ms_(b.mulai) - ms_(a.mulai); }));
}

function acakDeterministik_(arr, seed) {
  const a = arr.slice();
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  for (let i = a.length - 1; i > 0; i--) { h = (h * 1103515245 + 12345) >>> 0; const j = h % (i + 1); const t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
}
function soalUntukPercobaan_(p, sm) {
  const urut = parseJson_(p.urutan_json, { q: [], o: {} });
  return urut.q.filter(function (id) { return sm[id]; }).map(function (id) {
    const s = soalPublik_(sm[id], false);
    if (s.tipe === 'pg' && urut.o[id]) {
      const by = {};
      s.opsi.forEach(function (o) { by[o.k] = o; });
      s.opsi = urut.o[id].filter(function (k) { return by[k]; }).map(function (k) { return by[k]; });
    }
    return s;
  });
}
function metaPercobaan_(p) { return { id_siswa: p.id_siswa, id_ujian: p.id_ujian, batas_waktu: iso_(p.batas_waktu), status: p.status }; }

function apiUjianMulai_(ctx, d) {
  const u = cari_('Ujian', 'id_ujian', d.id_ujian);
  if (!u || u.status !== 'terbit' || String(u.id_kelas) !== ctx.me.id_kelas) return fail_('Ujian tidak tersedia untuk kelas Anda.');
  const now = Date.now();
  if (now < ms_(u.mulai)) return fail_('Ujian belum dimulai. Jadwal: ' + fmtTgl_(u.mulai, 'dd MMM yyyy HH:mm') + ' WIB.');
  if (now > ms_(u.selesai)) return fail_('Waktu ujian sudah berakhir.');
  const sm = soalMap_();
  const res = withLock_(function () {
    const mine = tabel_('Jawaban_Ujian', { fresh: true }).filter(function (p) { return p.id_ujian === u.id_ujian && p.id_siswa === ctx.me.id_user; });
    const aktif = mine.filter(function (p) { return p.status === 'mengerjakan' && ms_(p.batas_waktu) > now; })[0];
    if (aktif) return { p: aktif, lanjut: true };
    if (mine.length >= num_(u.maks_percobaan, 1)) return { err: 'Batas percobaan (' + num_(u.maks_percobaan, 1) + 'x) sudah habis.' };
    const ids = parseJson_(u.daftar_soal_json, []).filter(function (id) { return sm[id]; });
    if (!ids.length) return { err: 'Ujian ini belum berisi soal. Hubungi guru.' };
    const idP = id_('PCB');
    const q = yes_(u.acak_soal) ? acakDeterministik_(ids, idP) : ids;
    const o = {};
    if (yes_(u.acak_opsi)) q.forEach(function (id) { if (sm[id].tipe === 'pg') o[id] = acakDeterministik_(parseJson_(sm[id].opsi_json, []).map(function (x) { return x.k; }), idP + id); });
    const batas = new Date(Math.min(now + num_(u.durasi_menit, 60) * 60000, ms_(u.selesai)));
    const p = { id_percobaan: idP, id_ujian: u.id_ujian, id_siswa: ctx.me.id_user, mulai: new Date(now), selesai: '', jawaban_json: '{}', skor_otomatis: '',
      skor_uraian: '', nilai_akhir: '', jumlah_pindah_tab: 0, status: 'mengerjakan', urutan_json: JSON.stringify({ q: q, o: o }), uraian_json: '', batas_waktu: batas };
    tambah_('Jawaban_Ujian', [p]);
    return { p: p, lanjut: false };
  });
  if (res.err) return fail_(res.err);
  const p = res.p;
  CacheX.put('att_' + p.id_percobaan, metaPercobaan_(p), 21600);
  const draft = CacheX.get('draft_' + p.id_percobaan) || { jawaban: parseJson_(p.jawaban_json, {}), pindah_tab: num_(p.jumlah_pindah_tab) };
  return ok_({
    percobaan: { id_percobaan: p.id_percobaan, mulai: iso_(p.mulai), batas_waktu: iso_(p.batas_waktu), lanjut: res.lanjut },
    ujian: { id_ujian: u.id_ujian, judul: u.judul, jenis: u.jenis, durasi_menit: num_(u.durasi_menit, 60), topik: u.topik || '' },
    soal: soalUntukPercobaan_(p, sm), jawaban: draft.jawaban || {}, pindah_tab: draft.pindah_tab || 0
  }, res.lanjut ? 'Melanjutkan pengerjaan.' : 'Selamat mengerjakan!');
}

/** Simpan otomatis: hanya ke CacheService (tanpa lock, tanpa tulis Sheets) agar kuat untuk 45 siswa serentak. */
function apiUjianSimpan_(ctx, d) {
  let meta = CacheX.get('att_' + d.id_percobaan);
  if (!meta) {
    const p = tabel_('Jawaban_Ujian').filter(function (x) { return x.id_percobaan === d.id_percobaan; })[0];
    if (!p) return fail_('Percobaan tidak ditemukan.');
    meta = metaPercobaan_(p);
    CacheX.put('att_' + d.id_percobaan, meta, 21600);
  }
  if (meta.id_siswa !== ctx.me.id_user) return fail_('Percobaan ini bukan milik Anda.', { code: 'FORBIDDEN' });
  if (meta.status !== 'mengerjakan') return fail_('Ujian sudah dikirim.', { code: 'SELESAI' });
  const jaw = d.jawaban && typeof d.jawaban === 'object' ? d.jawaban : {};
  if (JSON.stringify(jaw).length > 60000) return fail_('Jawaban terlalu panjang.');
  CacheX.put('draft_' + d.id_percobaan, { jawaban: jaw, pindah_tab: num_(d.pindah_tab), t: Date.now() }, 21600);
  return ok_({ tersimpan: Date.now(), sisa_ms: ms_(meta.batas_waktu) - Date.now() });
}

function normIsian_(s) { return String(s || '').toLowerCase().replace(/\s+/g, '').replace(/,/g, '.'); }
/** Hitung skor. uraian = {id_soal: skor} dari guru (boleh kosong). */
function hitungSkor_(ids, sm, jawaban, uraian) {
  let otomatis = 0, skorUraian = 0, total = 0, adaUraian = false, uraianLengkap = true;
  const per = ids.filter(function (id) { return sm[id]; }).map(function (id) {
    const s = sm[id], bobot = num_(s.bobot, 1), j = jawaban[id];
    total += bobot;
    let skor = 0, benar = null;
    if (s.tipe === 'pg') { benar = String(j || '') === String(s.kunci); skor = benar ? bobot : 0; otomatis += skor; }
    else if (s.tipe === 'isian') {
      benar = String(s.kunci || '').split('|').map(normIsian_).filter(String).indexOf(normIsian_(j)) > -1 && normIsian_(j) !== '';
      skor = benar ? bobot : 0; otomatis += skor;
    } else {
      adaUraian = true;
      if (uraian && uraian[id] !== undefined && uraian[id] !== '') { skor = Math.min(Math.max(num_(uraian[id]), 0), bobot); skorUraian += skor; }
      else uraianLengkap = false;
    }
    return { id_soal: id, tipe: s.tipe, bobot: bobot, jawaban: j === undefined ? '' : j, benar: benar, skor: skor };
  });
  const nilai = total ? bulat_((otomatis + skorUraian) / total * 100, 1) : 0;
  return { otomatis: otomatis, uraian: skorUraian, total: total, adaUraian: adaUraian, uraianLengkap: uraianLengkap, nilai: nilai, per: per };
}
/** Finalisasi satu percobaan (dipanggil di dalam lock). */
function finalisasiDalamLock_(p, jawaban, pindahTab) {
  const sm = soalMap_(), urut = parseJson_(p.urutan_json, { q: [] });
  const h = hitungSkor_(urut.q, sm, jawaban, null);
  const patch = { selesai: new Date(), jawaban_json: JSON.stringify(jawaban), skor_otomatis: h.otomatis, skor_uraian: h.adaUraian ? '' : 0,
    nilai_akhir: h.adaUraian ? '' : h.nilai, jumlah_pindah_tab: num_(pindahTab), status: h.adaUraian ? 'menunggu_koreksi' : 'selesai' };
  ubah_('Jawaban_Ujian', p, patch);
  CacheX.put('att_' + p.id_percobaan, { id_siswa: p.id_siswa, id_ujian: p.id_ujian, batas_waktu: iso_(p.batas_waktu), status: patch.status }, 21600);
  CacheX.del('draft_' + p.id_percobaan);
  return { h: h, status: patch.status };
}
function finalisasiKedaluwarsa_(filterFn) {
  const now = Date.now(), grace = 5 * 60000;
  const kandidat = tabel_('Jawaban_Ujian').filter(function (p) { return p.status === 'mengerjakan' && ms_(p.batas_waktu) + grace < now && (!filterFn || filterFn(p)); });
  if (!kandidat.length) return 0;
  return withLock_(function () {
    const fresh = tabel_('Jawaban_Ujian', { fresh: true }).filter(function (p) { return p.status === 'mengerjakan' && ms_(p.batas_waktu) + grace < now && (!filterFn || filterFn(p)); });
    fresh.forEach(function (p) {
      const dr = CacheX.get('draft_' + p.id_percobaan) || {};
      finalisasiDalamLock_(p, dr.jawaban || parseJson_(p.jawaban_json, {}), dr.pindah_tab || p.jumlah_pindah_tab);
    });
    return fresh.length;
  });
}

function apiUjianKirim_(ctx, d) {
  const out = withLock_(function () {
    const p = tabel_('Jawaban_Ujian', { fresh: true }).filter(function (x) { return x.id_percobaan === d.id_percobaan; })[0];
    if (!p || p.id_siswa !== ctx.me.id_user) return { err: 'Percobaan tidak ditemukan.' };
    if (p.status !== 'mengerjakan') return { sudah: p };
    let jaw = d.jawaban && typeof d.jawaban === 'object' ? d.jawaban : {};
    const graceMs = 120000;
    if (Date.now() > ms_(p.batas_waktu) + graceMs) {
      const dr = CacheX.get('draft_' + p.id_percobaan);
      if (dr && dr.t <= ms_(p.batas_waktu) + graceMs) jaw = dr.jawaban;      // pakai jawaban terakhir sebelum batas waktu
    }
    const f = finalisasiDalamLock_(p, jaw, d.pindah_tab);
    return { p: p, f: f };
  });
  if (out.err) return fail_(out.err);
  const idP = out.sudah ? out.sudah.id_percobaan : out.p.id_percobaan;
  const hasil = apiUjianHasil_(ctx, { id_percobaan: idP });
  if (hasil.success) hasil.message = out.sudah ? 'Jawaban sudah terkirim sebelumnya.' : (out.f.status === 'menunggu_koreksi' ? 'Jawaban terkirim. Soal uraian akan dinilai guru.' : 'Jawaban terkirim!');
  return hasil;
}

function apiUjianHasil_(ctx, d) {
  const p = tabel_('Jawaban_Ujian').filter(function (x) { return x.id_percobaan === d.id_percobaan; })[0];
  if (!p) return fail_('Hasil tidak ditemukan.');
  if (ctx.me.peran === 'siswa' && p.id_siswa !== ctx.me.id_user) return fail_('Hasil ini bukan milik Anda.', { code: 'FORBIDDEN' });
  const u = cari_('Ujian', 'id_ujian', p.id_ujian);
  if (!u) return fail_('Ujian sudah dihapus.');
  const sm = soalMap_(), urut = parseJson_(p.urutan_json, { q: [] });
  const guru = ctx.me.peran === 'guru';
  const lihatNilai = guru || bolehLihatNilai_(u);
  const lihatPembahasan = guru || u.jenis === 'latihan' || yes_(u.nilai_dirilis);
  const h = hitungSkor_(urut.q, sm, parseJson_(p.jawaban_json, {}), parseJson_(p.uraian_json, {}));
  const out = {
    id_percobaan: p.id_percobaan, ujian: { id_ujian: u.id_ujian, judul: u.judul, jenis: u.jenis, mode_nilai: u.mode_nilai, nilai_dirilis: yes_(u.nilai_dirilis) },
    status: p.status, mulai: iso_(p.mulai), selesai: iso_(p.selesai), jumlah_pindah_tab: num_(p.jumlah_pindah_tab),
    nilai_terlihat: lihatNilai, pembahasan_terlihat: lihatPembahasan, batas_ketuntasan: num_(pengaturan_().batas_ketuntasan, 75)
  };
  if (lihatNilai) {
    out.nilai_akhir = p.nilai_akhir === '' ? '' : num_(p.nilai_akhir);
    out.ringkas = { benar: h.per.filter(function (x) { return x.benar === true; }).length, salah: h.per.filter(function (x) { return x.benar === false && x.jawaban !== ''; }).length,
      kosong: h.per.filter(function (x) { return x.jawaban === '' || x.jawaban === undefined; }).length, uraian: h.per.filter(function (x) { return x.tipe === 'uraian'; }).length };
  }
  if (lihatPembahasan) {
    out.soal = h.per.map(function (x) {
      const s = sm[x.id_soal], o = soalPublik_(s, true);
      o.jawaban = x.jawaban; o.benar = x.benar; o.skor = x.skor;
      return o;
    });
  }
  if (guru) { const sis = cari_('Pengguna', 'id_user', p.id_siswa); out.siswa = sis ? { nama: sis.nama, nis: String(sis.nis) } : null; }
  return ok_(out);
}

function apiUjianSimpanGuru_(ctx, d) {
  const judul = str_(d.judul, 150), idKelas = str_(d.id_kelas);
  if (judul.length < 3) return fail_('Judul minimal 3 huruf.');
  if (!cari_('Kelas', 'id_kelas', idKelas)) return fail_('Pilih kelas.');
  const sm = soalMap_();
  const ids = unik_((d.soal_ids || []).map(String)).filter(function (id) { return sm[id]; });
  const mulai = tanggal_(d.mulai), selesai = tanggal_(d.selesai);
  if (!mulai || !selesai || selesai <= mulai) return fail_('Atur jadwal mulai dan selesai dengan benar.');
  const durasi = Math.min(Math.max(num_(d.durasi_menit, 60), 5), 600);
  const status = d.status === 'terbit' ? 'terbit' : 'draf';
  if (status === 'terbit' && !ids.length) return fail_('Pilih minimal satu soal sebelum menerbitkan.');
  return withLock_(function () {
    let lama = null;
    if (d.id_ujian) { lama = tabel_('Ujian', { fresh: true }).filter(function (x) { return x.id_ujian === d.id_ujian; })[0]; if (!lama) return fail_('Ujian tidak ditemukan.'); }
    const data = { id_kelas: idKelas, jenis: d.jenis === 'latihan' ? 'latihan' : 'ujian', judul: judul, daftar_soal_json: JSON.stringify(ids), durasi_menit: durasi,
      mulai: mulai, selesai: selesai, maks_percobaan: Math.min(Math.max(num_(d.maks_percobaan, 1), 1), 20), acak_soal: d.acak_soal ? 'Y' : 'N', acak_opsi: d.acak_opsi ? 'Y' : 'N',
      mode_nilai: d.mode_nilai === 'setelah' ? 'setelah' : 'langsung', status: status, topik: TOPIK_FISIKA.indexOf(d.topik) > -1 ? d.topik : '' };
    let idU;
    if (lama) { ubah_('Ujian', lama, data); idU = lama.id_ujian; }
    else { idU = id_('UJN'); data.id_ujian = idU; data.nilai_dirilis = 'N'; data.dibuat_pada = new Date(); tambah_('Ujian', [data]); }
    if (status === 'terbit' && (!lama || lama.status !== 'terbit')) buatPengingat_(idKelas, data.jenis, idU, (data.jenis === 'latihan' ? 'Latihan baru: ' : 'Ujian baru: ') + judul, selesai);
    log_(ctx.me.id_user, lama ? 'UJIAN_UBAH' : 'UJIAN_BARU', judul + ' [' + status + ', ' + ids.length + ' soal]');
    return ok_({ id_ujian: idU }, status === 'terbit' ? 'Diterbitkan. Siswa mendapat pengingat.' : 'Disimpan sebagai draf.');
  });
}
function apiUjianHapus_(ctx, d) {
  return withLock_(function () {
    const u = tabel_('Ujian', { fresh: true }).filter(function (x) { return x.id_ujian === d.id_ujian; })[0];
    if (!u) return fail_('Ujian tidak ditemukan.');
    const atts = tabel_('Jawaban_Ujian', { fresh: true }).filter(function (p) { return p.id_ujian === u.id_ujian; });
    if (atts.length && !d.paksa) return fail_('Sudah ada ' + atts.length + ' pengerjaan. Centang "hapus beserta nilai" untuk tetap menghapus.', { code: 'ADA_PERCOBAAN' });
    hapusBanyak_('Jawaban_Ujian', atts);
    hapusBaris_('Ujian', tabel_('Ujian', { fresh: true }).filter(function (x) { return x.id_ujian === d.id_ujian; })[0]);
    log_(ctx.me.id_user, 'UJIAN_HAPUS', u.judul);
    return ok_(null, 'Ujian dihapus.');
  });
}
function apiUjianDetailGuru_(ctx, d) {
  const u = cari_('Ujian', 'id_ujian', d.id_ujian);
  if (!u) return fail_('Ujian tidak ditemukan.');
  const sm = soalMap_(), o = ujianPublik_(u, kelasMap_());
  o.soal = o.soal_ids.filter(function (id) { return sm[id]; }).map(function (id) { return soalPublik_(sm[id], true); });
  return ok_(o);
}
function apiUjianPantau_(ctx, d) {
  const u = cari_('Ujian', 'id_ujian', d.id_ujian);
  if (!u) return fail_('Ujian tidak ditemukan.');
  finalisasiKedaluwarsa_(function (p) { return p.id_ujian === u.id_ujian; });
  const now = Date.now(), sm = soalMap_();
  const atts = tabel_('Jawaban_Ujian', { fresh: true }).filter(function (p) { return p.id_ujian === u.id_ujian; });
  const list = siswaKelas_(u.id_kelas).map(function (s) {
    const mine = atts.filter(function (p) { return p.id_siswa === s.id_user; }).sort(function (a, b) { return ms_(b.mulai) - ms_(a.mulai); });
    const last = mine[0];
    const nilaiArr = mine.filter(function (p) { return p.nilai_akhir !== ''; }).map(function (p) { return num_(p.nilai_akhir); });
    let dr = null;
    if (last && last.status === 'mengerjakan') dr = CacheX.get('draft_' + last.id_percobaan);
    return {
      id_siswa: s.id_user, nama: s.nama, nis: String(s.nis), percobaan: mine.length,
      status: last ? last.status : 'belum', id_percobaan: last ? last.id_percobaan : '',
      sisa_ms: last && last.status === 'mengerjakan' ? Math.max(0, ms_(last.batas_waktu) - now) : 0,
      terjawab: last ? Object.keys(dr ? dr.jawaban || {} : parseJson_(last.jawaban_json, {})).length : 0,
      pindah_tab: last ? num_(dr ? dr.pindah_tab : last.jumlah_pindah_tab) : 0,
      nilai_terbaik: nilaiArr.length ? Math.max.apply(null, nilaiArr) : ''
    };
  }).sort(function (a, b) { return a.nama.localeCompare(b.nama); });
  const koreksi = atts.filter(function (p) { return p.status === 'menunggu_koreksi' || (p.status === 'dinilai' && d.semuaUraian); }).map(function (p) {
    const s = cari_('Pengguna', 'id_user', p.id_siswa), jaw = parseJson_(p.jawaban_json, {}), ur = parseJson_(p.uraian_json, {});
    const urut = parseJson_(p.urutan_json, { q: [] });
    return {
      id_percobaan: p.id_percobaan, nama: s ? s.nama : '-', nis: s ? String(s.nis) : '', status: p.status, skor_otomatis: num_(p.skor_otomatis),
      uraian: urut.q.filter(function (id) { return sm[id] && sm[id].tipe === 'uraian'; }).map(function (id) {
        return { id_soal: id, pertanyaan: sm[id].pertanyaan, rubrik: sm[id].kunci || sm[id].pembahasan || '', bobot: num_(sm[id].bobot, 1), jawaban: jaw[id] || '', skor: ur[id] === undefined ? '' : ur[id] };
      })
    };
  });
  const o = ujianPublik_(u, kelasMap_());
  o.jumlah_soal = o.soal_ids.length;
  return ok_({ ujian: o, siswa: list, koreksi: koreksi });
}
function apiUjianNilaiUraian_(ctx, d) {
  return withLock_(function () {
    const p = tabel_('Jawaban_Ujian', { fresh: true }).filter(function (x) { return x.id_percobaan === d.id_percobaan; })[0];
    if (!p) return fail_('Percobaan tidak ditemukan.');
    if (p.status === 'mengerjakan') return fail_('Siswa masih mengerjakan.');
    const sm = soalMap_(), urut = parseJson_(p.urutan_json, { q: [] }), skor = d.skor || {}, bersih = {};
    for (let i = 0; i < urut.q.length; i++) {
      const id = urut.q[i], s = sm[id];
      if (!s || s.tipe !== 'uraian') continue;
      const n = Number(skor[id]);
      if (skor[id] === '' || skor[id] === undefined || isNaN(n) || n < 0 || n > num_(s.bobot, 1)) return fail_('Skor uraian harus 0–' + num_(s.bobot, 1) + ' untuk setiap soal.');
      bersih[id] = bulat_(n, 1);
    }
    const h = hitungSkor_(urut.q, sm, parseJson_(p.jawaban_json, {}), bersih);
    ubah_('Jawaban_Ujian', p, { uraian_json: JSON.stringify(bersih), skor_uraian: h.uraian, skor_otomatis: h.otomatis, nilai_akhir: h.nilai, status: 'dinilai' });
    log_(ctx.me.id_user, 'NILAI_URAIAN', p.id_percobaan + ' = ' + h.nilai);
    return ok_({ nilai_akhir: h.nilai }, 'Nilai uraian disimpan. Nilai akhir: ' + h.nilai);
  });
}
function apiUjianRilis_(ctx, d) {
  return withLock_(function () {
    const u = tabel_('Ujian', { fresh: true }).filter(function (x) { return x.id_ujian === d.id_ujian; })[0];
    if (!u) return fail_('Ujian tidak ditemukan.');
    const rilis = d.rilis !== false;
    ubah_('Ujian', u, { nilai_dirilis: rilis ? 'Y' : 'N' });
    if (rilis) buatPengingat_(u.id_kelas, 'nilai', u.id_ujian, 'Nilai dirilis: ' + u.judul, null);
    log_(ctx.me.id_user, rilis ? 'NILAI_RILIS' : 'NILAI_TARIK', u.judul);
    return ok_(null, rilis ? 'Nilai dirilis ke siswa.' : 'Rilis nilai dibatalkan.');
  });
}
// =====================================================================
// NILAI & LAPORAN (FR-11)
// =====================================================================
function mingguKe_(d) {          // label minggu: tanggal Senin minggu itu (yyyy-MM-dd)
  const t = tanggal_(d);
  if (!t) return '';
  const lokal = new Date(Utilities.formatDate(t, TZ, "yyyy-MM-dd'T'00:00:00"));
  const hari = (lokal.getDay() + 6) % 7;
  lokal.setDate(lokal.getDate() - hari);
  return Utilities.formatDate(lokal, TZ, 'yyyy-MM-dd');
}
function rata_(arr) { return arr.length ? bulat_(arr.reduce(function (a, b) { return a + b; }, 0) / arr.length, 1) : ''; }

/** Kumpulan data nilai satu kelas: kolom penilaian, matriks nilai, kehadiran, progres. */
function dataKelas_(idKelas) {
  const siswa = siswaKelas_(idKelas).slice().sort(function (a, b) { return a.nama.localeCompare(b.nama); });
  const tugas = tabel_('Tugas').filter(function (t) { return String(t.id_kelas) === String(idKelas) && t.status === 'terbit'; });
  const ujian = tabel_('Ujian').filter(function (u) { return String(u.id_kelas) === String(idKelas) && u.status === 'terbit'; });
  const kumpul = tabel_('Pengumpulan'), atts = tabel_('Jawaban_Ujian');
  const kolom = tugas.map(function (t) {
    return { id: t.id_tugas, jenis: 'tugas', judul: t.judul, topik: t.topik || '', tanggal: iso_(t.tenggat), maks: num_(t.nilai_maks, 100) };
  }).concat(ujian.map(function (u) {
    return { id: u.id_ujian, jenis: u.jenis, judul: u.judul, topik: u.topik || '', tanggal: iso_(u.mulai), maks: 100 };
  })).sort(function (a, b) { return ms_(a.tanggal) - ms_(b.tanggal); });

  const nilai = {};    // nilai[id_siswa][id_kolom] = 0..100
  siswa.forEach(function (s) { nilai[s.id_user] = {}; });
  kumpul.forEach(function (k) {
    if (k.status !== 'dinilai' || !nilai[k.id_siswa]) return;
    const t = tugas.filter(function (x) { return x.id_tugas === k.id_tugas; })[0];
    if (t) nilai[k.id_siswa][t.id_tugas] = bulat_(num_(k.nilai) / num_(t.nilai_maks, 100) * 100, 1);
  });
  atts.forEach(function (p) {
    if (p.nilai_akhir === '' || !nilai[p.id_siswa]) return;
    const u = ujian.filter(function (x) { return x.id_ujian === p.id_ujian; })[0];
    if (!u) return;
    const n = num_(p.nilai_akhir), cur = nilai[p.id_siswa][u.id_ujian];
    if (cur === undefined || n > cur) nilai[p.id_siswa][u.id_ujian] = n;
  });

  // Statistik kehadiran hanya dari sesi yang SUDAH ditutup: sesi berjalan belum lengkap
  // (siswa yang belum absen baru dicatat alfa saat sesi ditutup) dan dipantau langsung di kartu sesi.
  const sesi = tabel_('Sesi').filter(function (s) { return String(s.id_kelas) === String(idKelas) && s.status === 'tutup'; });
  const idSesi = {};
  sesi.forEach(function (s) { idSesi[s.id_sesi] = s; });
  const abs = tabel_('Absensi').filter(function (a) { return idSesi[a.id_sesi]; });
  const hadir = {};
  siswa.forEach(function (s) { hadir[s.id_user] = { hadir: 0, izin: 0, sakit: 0, alfa: 0 }; });
  abs.forEach(function (a) { if (hadir[a.id_siswa] && hadir[a.id_siswa][a.status] !== undefined) hadir[a.id_siswa][a.status]++; });

  const mingguan = {};
  sesi.forEach(function (s) {
    const w = mingguKe_(s.dibuka);
    if (!mingguan[w]) mingguan[w] = { minggu: w, sesi: 0, hadir: 0, slot: 0 };
    mingguan[w].sesi++;
    mingguan[w].slot += siswa.length;
  });
  abs.forEach(function (a) { if (a.status === 'hadir') { const w = mingguKe_(idSesi[a.id_sesi].dibuka); if (mingguan[w]) mingguan[w].hadir++; } });
  const tren = Object.keys(mingguan).sort().slice(-8).map(function (w) {
    const m = mingguan[w];
    return { minggu: w, sesi: m.sesi, persen: m.slot ? bulat_(m.hadir / m.slot * 100, 1) : 0 };
  });

  const materi = tabel_('Materi').filter(function (m) { return m.status_terbit === 'terbit' && (String(m.id_kelas) === String(idKelas) || m.id_kelas === 'semua'); });
  const idMat = {};
  materi.forEach(function (m) { idMat[m.id_materi] = 1; });
  const prog = {};
  tabel_('Progres_Materi').forEach(function (p) { if (p.status === 'selesai' && idMat[p.id_materi]) prog[p.id_siswa] = (prog[p.id_siswa] || 0) + 1; });
  return { siswa: siswa, kolom: kolom, nilai: nilai, hadir: hadir, tren: tren, jumlahSesi: sesi.length, jumlahMateri: materi.length, prog: prog };
}

function apiLaporanData_(ctx, d) {
  finalisasiKedaluwarsa_(null);
  const kelas = cari_('Kelas', 'id_kelas', d.id_kelas);
  if (!kelas) return fail_('Pilih kelas.');
  const batas = num_(pengaturan_().batas_ketuntasan, 75);
  const dk = dataKelas_(kelas.id_kelas);
  const baris = dk.siswa.map(function (s) {
    const n = dk.nilai[s.id_user], vals = Object.keys(n).map(function (k) { return n[k]; });
    const h = dk.hadir[s.id_user], tot = h.hadir + h.izin + h.sakit + h.alfa;
    const rr = rata_(vals);
    return { id_siswa: s.id_user, nama: s.nama, nis: String(s.nis), nilai: n, rata_rata: rr, tuntas: rr === '' ? null : rr >= batas,
      hadir: h, persen_hadir: tot ? bulat_(h.hadir / tot * 100, 1) : '', progres: dk.jumlahMateri ? bulat_((dk.prog[s.id_user] || 0) / dk.jumlahMateri * 100, 0) : 0 };
  });
  const ringkas = dk.kolom.map(function (k) {
    const vals = dk.siswa.map(function (s) { return dk.nilai[s.id_user][k.id]; }).filter(function (v) { return v !== undefined; });
    return { id: k.id, jenis: k.jenis, judul: k.judul, topik: k.topik, tanggal: k.tanggal, jumlah: vals.length, rata_rata: rata_(vals),
      min: vals.length ? Math.min.apply(null, vals) : '', maks: vals.length ? Math.max.apply(null, vals) : '',
      tuntas: vals.filter(function (v) { return v >= batas; }).length, sebaran: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (b) { return vals.filter(function (v) { return Math.min(9, Math.floor(v / 10)) === b; }).length; }) };
  });
  return ok_({
    kelas: { id_kelas: kelas.id_kelas, nama_kelas: kelas.nama_kelas }, batas_ketuntasan: batas, kolom: dk.kolom, baris: baris, ringkas: ringkas,
    tren_kehadiran: dk.tren, jumlah_sesi: dk.jumlahSesi, jumlah_materi: dk.jumlahMateri, dibuat: new Date().toISOString()
  });
}

/** Rapor pribadi: dipakai siswa (hanya yang sudah dirilis) dan guru (semua). */
function raporSiswa_(u, untukGuru) {
  const km = kelasMap_();
  const tugas = tabel_('Tugas').filter(function (t) { return String(t.id_kelas) === String(u.id_kelas) && t.status === 'terbit'; });
  const kumpul = tabel_('Pengumpulan').filter(function (k) { return k.id_siswa === u.id_user; });
  const daftarTugas = tugas.map(function (t) {
    const k = kumpul.filter(function (x) { return x.id_tugas === t.id_tugas; })[0];
    return { id: t.id_tugas, jenis: 'tugas', judul: t.judul, tanggal: iso_(t.tenggat), status: statusTugasSiswa_(t, k), nilai: k && k.status === 'dinilai' ? num_(k.nilai) : '',
      nilai_maks: num_(t.nilai_maks, 100), persen: k && k.status === 'dinilai' ? bulat_(num_(k.nilai) / num_(t.nilai_maks, 100) * 100, 1) : '', komentar: k ? k.komentar || '' : '' };
  });
  const atts = tabel_('Jawaban_Ujian').filter(function (p) { return p.id_siswa === u.id_user; });
  const daftarUjian = tabel_('Ujian').filter(function (x) { return String(x.id_kelas) === String(u.id_kelas) && x.status === 'terbit'; }).map(function (x) {
    const mine = atts.filter(function (p) { return p.id_ujian === x.id_ujian; });
    const lihat = untukGuru || bolehLihatNilai_(x);
    const vals = mine.filter(function (p) { return p.nilai_akhir !== ''; }).map(function (p) { return num_(p.nilai_akhir); });
    const last = mine.slice().sort(function (a, b) { return ms_(b.mulai) - ms_(a.mulai); })[0];
    return { id: x.id_ujian, jenis: x.jenis, judul: x.judul, tanggal: iso_(x.mulai), percobaan: mine.length, status: last ? last.status : 'belum',
      nilai: lihat && vals.length ? Math.max.apply(null, vals) : '', terlihat: lihat, id_percobaan: last ? last.id_percobaan : '' };
  });
  const sesi = tabel_('Sesi').filter(function (s) { return String(s.id_kelas) === String(u.id_kelas); });
  const sesiMap = {};
  sesi.forEach(function (s) { sesiMap[s.id_sesi] = s; });
  const abs = tabel_('Absensi').filter(function (a) { return a.id_siswa === u.id_user && sesiMap[a.id_sesi]; });
  const rek = { hadir: 0, izin: 0, sakit: 0, alfa: 0 };
  abs.forEach(function (a) { if (rek[a.status] !== undefined) rek[a.status]++; });
  const tot = rek.hadir + rek.izin + rek.sakit + rek.alfa;
  const riwayat = abs.map(function (a) { const s = sesiMap[a.id_sesi]; return { tanggal: iso_(s.dibuka), topik: s.topik, status: a.status, keterangan: a.keterangan || '' }; })
    .sort(function (a, b) { return ms_(b.tanggal) - ms_(a.tanggal); }).slice(0, 30);
  const mingguan = {};
  abs.forEach(function (a) { const w = mingguKe_(sesiMap[a.id_sesi].dibuka); if (!mingguan[w]) mingguan[w] = { minggu: w, hadir: 0, total: 0 }; mingguan[w].total++; if (a.status === 'hadir') mingguan[w].hadir++; });
  const materi = materiUntukSiswa_({ id_kelas: String(u.id_kelas) }), sel = selesaiSet_(u.id_user);
  const tren = daftarTugas.filter(function (x) { return x.persen !== ''; }).map(function (x) { return { tanggal: x.tanggal, judul: x.judul, nilai: x.persen }; })
    .concat(daftarUjian.filter(function (x) { return x.nilai !== ''; }).map(function (x) { return { tanggal: x.tanggal, judul: x.judul, nilai: x.nilai }; }))
    .sort(function (a, b) { return ms_(a.tanggal) - ms_(b.tanggal); });
  return {
    profil: { id_user: u.id_user, nama: u.nama, nis: String(u.nis), email: u.email || '', nama_kelas: km[u.id_kelas] ? km[u.id_kelas].nama_kelas : '-', status: u.status,
      login_terakhir: iso_(u.login_terakhir), punyaFoto: !!u.foto_url },
    tugas: daftarTugas, ujian: daftarUjian, kehadiran: { rekap: rek, total_sesi: tot, persen: tot ? bulat_(rek.hadir / tot * 100, 1) : '', riwayat: riwayat,
      mingguan: Object.keys(mingguan).sort().slice(-8).map(function (w) { const m = mingguan[w]; return { minggu: w, persen: m.total ? bulat_(m.hadir / m.total * 100, 0) : 0 }; }) },
    progres: { selesai: materi.filter(function (m) { return sel[m.id_materi]; }).length, total: materi.length },
    tren: tren, rata_rata: rata_(tren.map(function (x) { return x.nilai; })), batas_ketuntasan: num_(pengaturan_().batas_ketuntasan, 75)
  };
}
function apiNilaiSaya_(ctx) {
  finalisasiKedaluwarsa_(function (p) { return p.id_siswa === ctx.me.id_user; });
  return ok_(raporSiswa_(ctx.me.row, false));
}
function apiSiswaDetail_(ctx, d) {
  const u = cari_('Pengguna', 'id_user', d.id_user);
  if (!u || u.peran !== 'siswa') return fail_('Siswa tidak ditemukan.');
  return ok_(raporSiswa_(u, true));
}

// =====================================================================
// DASHBOARD GURU (FR-12)
// =====================================================================
function apiDashboardGuru_(ctx) {
  tutupSesiKedaluwarsa_();
  const km = kelasMap_(), lm = lokasiMap_(), now = Date.now(), hariIni = fmtTgl_(new Date());
  const kelasAktif = tabel_('Kelas').filter(function (k) { return k.status !== 'arsip'; });
  const siswa = tabel_('Pengguna').filter(function (u) { return u.peran === 'siswa'; });
  const aktif = siswa.filter(function (u) { return u.status === 'aktif'; });
  const kumpul = tabel_('Pengumpulan'), tugas = tabel_('Tugas');
  const belumDinilai = kumpul.filter(function (k) { return k.status === 'dikumpulkan'; });
  const tugasBelum = {};
  belumDinilai.forEach(function (k) { tugasBelum[k.id_tugas] = (tugasBelum[k.id_tugas] || 0) + 1; });
  const topTugas = Object.keys(tugasBelum).sort(function (a, b) { return tugasBelum[b] - tugasBelum[a]; })[0];
  const tTop = topTugas ? tugas.filter(function (t) { return t.id_tugas === topTugas; })[0] : null;
  const ujian = tabel_('Ujian').filter(function (u) { return u.status === 'terbit' && ms_(u.mulai) <= now && ms_(u.selesai) >= now; });
  const sesiHariIni = tabel_('Sesi').filter(function (s) { return fmtTgl_(s.dibuka) === hariIni; });
  const sesiAktifList = sesiAktif_().map(function (s) { return ringkasSesi_(s, km, lm); });

  const perKelas = kelasAktif.map(function (k) {
    const dk = dataKelas_(k.id_kelas), vals = [];
    Object.keys(dk.nilai).forEach(function (id) { Object.keys(dk.nilai[id]).forEach(function (c) { vals.push(dk.nilai[id][c]); }); });
    return { id_kelas: k.id_kelas, nama_kelas: k.nama_kelas, rata_rata: rata_(vals), jumlah_nilai: vals.length, tren: dk.tren };
  });
  const semuaNilai = [];
  perKelas.forEach(function (k) { if (k.rata_rata !== '') for (let i = 0; i < k.jumlah_nilai; i++) semuaNilai.push(k.rata_rata); });
  const trenGabung = {};
  perKelas.forEach(function (k) { k.tren.forEach(function (t) { if (!trenGabung[t.minggu]) trenGabung[t.minggu] = []; trenGabung[t.minggu].push(t.persen); }); });
  const tren = Object.keys(trenGabung).sort().slice(-6).map(function (w) { return { minggu: w, persen: rata_(trenGabung[w]) }; });
  const users = {};
  siswa.forEach(function (u) { users[u.id_user] = u; });
  const terbaru = kumpul.slice().sort(function (a, b) { return ms_(b.waktu_kumpul) - ms_(a.waktu_kumpul); }).slice(0, 6).map(function (k) {
    const t = tugas.filter(function (x) { return x.id_tugas === k.id_tugas; })[0], u = users[k.id_siswa];
    return { id_pengumpulan: k.id_pengumpulan, id_tugas: k.id_tugas, judul: t ? t.judul : '-', nama: u ? u.nama : '-', nama_kelas: u && km[u.id_kelas] ? km[u.id_kelas].nama_kelas : '-',
      waktu: iso_(k.waktu_kumpul), status: k.status, terlambat: yes_(k.terlambat), nilai: k.nilai === '' ? '' : num_(k.nilai) };
  });
  return ok_({
    stat: { siswa: aktif.length, kelas: kelasAktif.length, sesi_hari_ini: sesiHariIni.length, belum_dinilai: belumDinilai.length,
      ujian_berlangsung: ujian.length, menunggu: siswa.filter(function (u) { return u.status === 'menunggu'; }).length,
      rata_rata: semuaNilai.length ? rata_(semuaNilai) : '', tugas_teratas: tTop ? { id_tugas: tTop.id_tugas, judul: tTop.judul, jumlah: tugasBelum[topTugas] } : null },
    sesi_aktif: sesiAktifList, per_kelas: perKelas.map(function (k) { return { id_kelas: k.id_kelas, nama_kelas: k.nama_kelas, rata_rata: k.rata_rata }; }),
    tren_kehadiran: tren, terbaru: terbaru, aktivitas: logTerakhir_(8),
    kelas: kelasAktif.map(function (k) { return { id_kelas: k.id_kelas, nama_kelas: k.nama_kelas }; }),
    lokasi: tabel_('Lokasi').filter(function (l) { return yes_(l.aktif); }).map(function (l) { return { id_lokasi: l.id_lokasi, nama_lokasi: l.nama_lokasi, radius_m: num_(l.radius_m, 100) }; }),
    batas_ketuntasan: num_(pengaturan_().batas_ketuntasan, 75)
  });
}

// =====================================================================
// PENGATURAN IDENTITAS (FR-03) & SISTEM
// =====================================================================
function apiPengaturanGet_() {
  return ok_({ pengaturan: pengaturan_(), lokasi: apiLokasiList_().data, topik: TOPIK_FISIKA });
}
function apiPengaturanSimpan_(ctx, d) {
  const masuk = d.nilai || {}, bersih = {};
  const hex = /^#[0-9A-Fa-f]{6}$/;
  Object.keys(masuk).forEach(function (k) {
    if (PENGATURAN_DEFAULT[k] === undefined || /^logo_|^favicon/.test(k)) return;
    bersih[k] = str_(masuk[k], 200);
  });
  if (bersih.nama_aplikasi !== undefined && (bersih.nama_aplikasi.length < 3 || bersih.nama_aplikasi.length > 40)) return fail_('Nama aplikasi harus 3–40 karakter.');
  ['warna_primer', 'warna_sekunder', 'warna_aksen'].forEach(function (k) { if (bersih[k] !== undefined && !hex.test(bersih[k])) bersih[k] = PENGATURAN_DEFAULT[k]; });
  if (bersih.batas_ketuntasan !== undefined) bersih.batas_ketuntasan = String(Math.min(Math.max(num_(bersih.batas_ketuntasan, 75), 0), 100));
  if (bersih.durasi_sesi_menit !== undefined) bersih.durasi_sesi_menit = String(Math.min(Math.max(num_(bersih.durasi_sesi_menit, 90), 10), 300));
  if (bersih.ukuran_maks_dokumen_mb !== undefined) bersih.ukuran_maks_dokumen_mb = String(Math.min(Math.max(num_(bersih.ukuran_maks_dokumen_mb, 10), 1), 25));
  if (bersih.ukuran_maks_video_mb !== undefined) bersih.ukuran_maks_video_mb = String(Math.min(Math.max(num_(bersih.ukuran_maks_video_mb, 25), 1), 35));
  if (bersih.gps_wajib_siswa !== undefined) bersih.gps_wajib_siswa = yes_(bersih.gps_wajib_siswa) ? 'Y' : 'N';
  return withLock_(function () {
    simpanPengaturan_(bersih);
    log_(ctx.me.id_user, 'PENGATURAN', Object.keys(bersih).join(', '));
    return ok_(pengaturanPublik_(), 'Pengaturan disimpan. Berlaku untuk semua pengguna saat aplikasi dimuat ulang.');
  });
}
function simpanPengaturan_(obj) {
  const rows = tabel_('Pengaturan', { fresh: true }), byKey = {}, ubahList = [], baru = [];
  rows.forEach(function (r) { byKey[r.kunci] = r; });
  Object.keys(obj).forEach(function (k) {
    if (byKey[k]) { if (String(byKey[k].nilai) !== String(obj[k])) ubahList.push({ row: byKey[k], patch: { nilai: obj[k] } }); }
    else baru.push({ kunci: k, nilai: obj[k] });
  });
  if (ubahList.length) ubahBanyak_('Pengaturan', ubahList);
  if (baru.length) tambah_('Pengaturan', baru);
  bump_('pub');
}
function apiPengaturanLogo_(ctx, d) {
  const folder = folder_('FOLDER_IDENTITAS'), p = pengaturan_();
  if (d.hapus) {
    if (p.logo_file_id) arsipkanBerkas_(p.logo_file_id, folder);
    withLock_(function () { simpanPengaturan_({ logo_file_id: '', logo_thumb_url: '', favicon_url: '' }); });
    log_(ctx.me.id_user, 'LOGO_HAPUS', '');
    return ok_(pengaturanPublik_(), 'Logo dikembalikan ke default.');
  }
  cekBerkas_(d.logo, ['gambar'], 2, 2);
  if (/svg/i.test(String(d.logo.tipe)) || /\.svg$/i.test(String(d.logo.nama))) return fail_('Logo SVG tidak diizinkan. Gunakan PNG, JPG, atau WebP.');
  const logo = simpanBerkas_(d.logo, folder, 'logo_512_' + Date.now() + '.png', true);
  let fav = null;
  if (d.favicon && d.favicon.base64) { cekBerkas_(d.favicon, ['gambar'], 1, 1); fav = simpanBerkas_(d.favicon, folder, 'favicon_192_' + Date.now() + '.png', true); }
  if (p.logo_file_id) arsipkanBerkas_(p.logo_file_id, folder);
  withLock_(function () {
    simpanPengaturan_({ logo_file_id: logo.getId(), logo_thumb_url: thumbUrl_(logo.getId(), 512), favicon_url: fav ? thumbUrl_(fav.getId(), 192) : thumbUrl_(logo.getId(), 192) });
  });
  log_(ctx.me.id_user, 'LOGO_UBAH', logo.getId());
  return ok_(pengaturanPublik_(), 'Logo diperbarui.');
}
function apiSistemStatus_(ctx, d) {
  const key = 'sys_status';
  if (!d._fresh) { const hit = CacheX.get(key); if (hit) return ok_(hit); }
  let pakai = 0, batas = 0;
  try { pakai = DriveApp.getStorageUsed(); batas = DriveApp.getStorageLimit(); } catch (e) { /* abaikan */ }
  const jumlah = {};
  ['Pengguna', 'Kelas', 'Materi', 'Tugas', 'Pengumpulan', 'Bank_Soal', 'Ujian', 'Sesi', 'Absensi'].forEach(function (t) { jumlah[t] = tabel_(t).length; });
  let trig = [];
  try { trig = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); }); } catch (e) { trig = []; }
  const out = { versi: APP_VERSION, drive_terpakai: pakai, drive_batas: batas, cadangan_terakhir: prop_('CADANGAN_TERAKHIR'), jumlah: jumlah,
    trigger: trig, keep_warm: prop_('KEEP_WARM') !== 'off', warm_terakhir: parseJson_(CacheService.getScriptCache().get('warm_last'), null),
    spreadsheet_url: 'https://docs.google.com/spreadsheets/d/' + prop_('SPREADSHEET_ID') + '/edit', folder_url: 'https://drive.google.com/drive/folders/' + prop_('DRIVE_ROOT_FOLDER_ID') };
  CacheX.put(key, out, 300);
  return ok_(out);
}
function apiSistemCadangan_(ctx) {
  const nama = buatCadangan_();
  CacheX.del('sys_status');
  log_(ctx.me.id_user, 'CADANGAN', nama);
  return ok_({ nama: nama }, 'Cadangan dibuat: ' + nama);
}
function logTerakhir_(n) {
  try {
    const sh = sheet_('Log'), last = sh.getLastRow();
    if (last < 2) return [];
    const start = Math.max(2, last - n + 1);
    const users = {};
    tabel_('Pengguna').forEach(function (u) { users[u.id_user] = u.nama; });
    return sh.getRange(start, 1, last - start + 1, 4).getValues().reverse().map(function (r) {
      return { waktu: iso_(r[0]), nama: users[r[1]] || (r[1] === 'darurat' ? 'Akses Darurat' : r[1]), aksi: r[2], detail: normSel_(r[3]) };
    });
  } catch (e) { return []; }
}
function apiLogList_(ctx, d) { return ok_(logTerakhir_(Math.min(num_(d.n, 100), 300))); }
// =====================================================================
// DATA DEMO & MODE DEMO
//  • isiDataDemo()    → isi data contoh (2 kelas, 30 siswa, nilai, ujian, absensi)
//  • hapusDataDemo()  → hapus semua data demo, data asli tidak tersentuh
//  • siapkanDemo()    → SATU KLIK untuk proyek KHUSUS demo: setup + data demo +
//                       akun guru demo + akun demo tampil di halaman masuk +
//                       reset otomatis setiap hari 03.00
//  • matikanModeDemo()→ sembunyikan akun demo dari halaman masuk
// Semua ID data demo diawali "DEMO". Sandi akun demo memang sengaja publik
// (ditampilkan di halaman masuk) dan hanya berlaku di proyek demo.
// =====================================================================

/** Isi data demo. Aman: berhenti bila data demo sudah ada atau NIS demo bentrok dengan data asli. */
function isiDataDemo() {
  if (!prop_('SPREADSHEET_ID')) throw new Error('Jalankan setupAppEnvironment() terlebih dahulu.');
  const t0 = Date.now();
  if (tabel_('Kelas', { fresh: true }).some(function (k) { return demoId_(k.id_kelas); })) {
    Logger.log('ℹ️ Data demo sudah ada. Jalankan hapusDataDemo() dulu bila ingin mengisi ulang.');
    demoCetakAkun_();
    return;
  }
  const K = demoKonten_();
  const nisDemo = {};
  K.kelas.forEach(function (k) { k.siswa.forEach(function (s) { nisDemo[s[0]] = 1; }); });
  const bentrok = tabel_('Pengguna', { fresh: true }).filter(function (u) { return nisDemo[String(u.nis)] || nisDemo[String(u.username)]; });
  if (bentrok.length) throw new Error('NIS demo (9901xx/9902xx) sudah dipakai akun lain: ' + bentrok.map(function (u) { return u.nis || u.username; }).join(', ') + '. Data demo tidak diisi.');

  const acak = demoAcak_(20261103);
  const r = function (a, b) { return a + acak() * (b - a); };
  const now = Date.now();

  // ---- 1) Berkas contoh di Drive (dibuat di luar lock; bisa beberapa detik) ----
  const cap = Utilities.formatDate(new Date(), TZ, 'yyyyMMdd-HHmmss');
  const folderMat = folder_('FOLDER_MATERI').createFolder('DEMO-' + cap);
  const folderKum = folder_('FOLDER_PENGUMPULAN').createFolder('DEMO-' + cap);
  const pdfMateri = folderMat.createFile(Utilities.newBlob(K.htmlRingkasan, 'text/html', 'ringkasan.html').getAs('application/pdf').setName('Ringkasan Hukum Newton (Demo).pdf'));
  try { pdfMateri.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { console.warn('Akses tautan PDF demo: ' + e.message); }
  const pdfJawab = folderKum.createFile(Utilities.newBlob(K.htmlJawaban, 'text/html', 'jawaban.html').getAs('application/pdf').setName('Contoh Jawaban Siswa (Demo).pdf'));
  setProp_('DEMO_BERKAS', JSON.stringify({ files: [pdfMateri.getId(), pdfJawab.getId()], folders: [folderMat.getId(), folderKum.getId()] }));

  // ---- 2) Akun siswa (hash sandi dihitung di luar lock karena lambat disengaja) ----
  const tahun = pengaturan_().tahun_ajaran;
  const semuaKelas = tabel_('Kelas', { fresh: true }).slice();
  const kelasBaru = [], siswaBaru = [], profil = {};
  K.kelas.forEach(function (k, ki) {
    const kls = { id_kelas: id_('DEMOKLS'), nama_kelas: k.nama, tingkat: 'XI', tahun_ajaran: tahun, kode_kelas: kodeUnik_(semuaKelas.concat(kelasBaru)), status: 'aktif' };
    kelasBaru.push(kls);
    k.id = kls.id_kelas;
    k.kode = kls.kode_kelas;
    k.anggota = k.siswa.map(function (s, i) {
      const salt = Utilities.getUuid();
      const kemampuan = s[2] || r(0.5, 0.93);
      const u = { id_user: id_('DEMOSIS'), peran: 'siswa', nama: s[1], nis: s[0], email: '', username: s[0], password_hash: hashPass_(s[0], salt), salt: salt,
        metode_login: 'akun', id_kelas: kls.id_kelas, foto_url: '', status: 'aktif', dibuat_pada: new Date(now - 50 * 86400000),
        login_terakhir: i % 5 === 4 ? '' : new Date(now - r(1, 72) * 3600000), wajib_ganti_sandi: 'N' };
      siswaBaru.push(u);
      profil[u.id_user] = { kemampuan: kemampuan, unggulan: !!s[2] && s[2] >= 0.85, ki: ki, i: i };
      return u;
    });
  });

  // ---- 3) Semua baris disusun di memori, lalu ditulis per tabel dalam satu lock ----
  const lokasiAda = tabel_('Lokasi', { fresh: true }).filter(function (l) { return yes_(l.aktif); })[0];
  const lokasiBaru = lokasiAda ? null : { id_lokasi: id_('DEMOLOK'), nama_lokasi: 'Lab Fisika (Demo)', lat: -6.2, lng: 106.8166, radius_m: 80, akurasi_maks_m: 50, aktif: 'N' };
  const lok = lokasiAda || lokasiBaru;

  const B = { Materi: [], Progres_Materi: [], Tugas: [], Pengumpulan: [], Bank_Soal: [], Ujian: [], Jawaban_Ujian: [], Sesi: [], Absensi: [], Pengingat: [], Pengingat_Dibaca: [] };

  // Bank soal (dipakai bersama kedua kelas)
  const soalId = {};
  K.soal.forEach(function (s) {
    const row = { id_soal: id_('DEMOSOAL'), topik: s.topik, tipe: s.tipe, pertanyaan: s.q, gambar_file_id: '', opsi_json: JSON.stringify(s.opsi || []), kunci: s.kunci || '',
      bobot: s.bobot, pembahasan: s.bahas, tingkat_kesulitan: s.level, dibuat_pada: new Date(now - 40 * 86400000) };
    soalId[s.kode] = row.id_soal;
    B.Bank_Soal.push(row);
  });
  const sm = {};
  B.Bank_Soal.forEach(function (s) { sm[s.id_soal] = s; });

  K.kelas.forEach(function (k, ki) {
    // Materi + progres belajar
    const materiKelas = K.materi.map(function (m, mi) {
      const row = { id_materi: id_('DEMOMAT'), id_kelas: k.id, topik: m.topik, judul: m.judul, deskripsi: m.desk, tipe: m.tipe,
        file_id: m.tipe === 'pdf' ? pdfMateri.getId() : '', url: m.url || '', thumbnail_url: '', urutan: mi + 1,
        status_terbit: m.draf ? 'draf' : 'terbit', dibuat_pada: demoTgl_(-m.hari, 7, 0), nama_file: m.tipe === 'pdf' ? 'Ringkasan Hukum Newton (Demo).pdf' : '' };
      B.Materi.push(row);
      return row;
    });
    k.anggota.forEach(function (u) {
      const p = profil[u.id_user];
      materiKelas.forEach(function (m, mi) {
        if (m.status_terbit !== 'terbit') return;
        const umur = (now - ms_(m.dibuat_pada)) / 86400000;
        const peluang = Math.min(0.97, p.kemampuan * (umur > 10 ? 1.05 : umur > 3 ? 0.75 : 0.4));
        if (p.unggulan && mi === 6) return;            // akun unggulan: sisakan 1 materi agar bisa dicoba "Tandai selesai"
        if (acak() < peluang) B.Progres_Materi.push({ id_progres: id_('DEMOPRG'), id_materi: m.id_materi, id_siswa: u.id_user, status: 'selesai', waktu: new Date(ms_(m.dibuat_pada) + r(0.2, Math.max(0.3, umur - 0.1)) * 86400000) });
      });
    });

    // Tugas + pengumpulan + nilai
    K.tugas.forEach(function (t) {
      const tenggat = demoTgl_(t.hari, 23, 59);
      const tg = { id_tugas: id_('DEMOTGS'), id_kelas: k.id, judul: t.judul, instruksi: t.instruksi, lampiran_file_id: '', tipe_file_diizinkan: t.tipe || 'pdf,gambar,word',
        ukuran_maks_mb: t.tipe === 'video' ? 25 : 10, tenggat: tenggat, izinkan_terlambat: 'Y', nilai_maks: 100, status: 'terbit', lampiran_nama: '',
        dibuat_pada: new Date(ms_(tenggat) - 10 * 86400000), topik: t.topik };
      B.Tugas.push(tg);
      if (t.hari > 0) B.Pengingat.push({ id_pengingat: id_('DEMOPGN'), id_kelas: k.id, jenis: 'tugas', ref_id: tg.id_tugas, judul: 'Tugas baru: ' + t.judul, dibuat_pada: tg.dibuat_pada, kedaluwarsa: tenggat });
      k.anggota.forEach(function (u) {
        const p = profil[u.id_user];
        if (t.hari > 0 && (p.unggulan || acak() > t.kumpul)) return;        // tugas berjalan: akun unggulan belum mengumpulkan
        if (t.hari <= 0 && !p.unggulan && acak() > 0.72 + p.kemampuan * 0.27) return;   // sebagian kecil tidak mengumpulkan
        const telat = t.hari <= 0 && !p.unggulan && acak() < 0.22 - p.kemampuan * 0.18;
        const waktu = new Date(ms_(tenggat) + (telat ? r(2, 40) : -r(3, 120)) * 3600000);
        if (ms_(waktu) > now) return;
        const dinilai = t.hari <= 0 && (p.unggulan || acak() < t.dinilai);   // akun unggulan: semua tugas lampau sudah dinilai
        const nilai = Math.max(45, Math.min(100, Math.round(52 + p.kemampuan * 45 + r(-6, 6) - (telat ? 5 : 0))));
        B.Pengumpulan.push({ id_pengumpulan: id_('DEMOKMP'), id_tugas: tg.id_tugas, id_siswa: u.id_user, file_id: pdfJawab.getId(),
          nama_file: t.kode + '_' + u.nis + '.pdf', tipe_file: 'pdf', ukuran_kb: Math.round(r(160, 950)), waktu_kumpul: waktu, terlambat: telat ? 'Y' : 'N',
          nilai: dinilai ? nilai : '', komentar: dinilai ? K.komentar[nilai >= 85 ? 0 : nilai >= 75 ? 1 : 2] : '', status: dinilai ? 'dinilai' : 'dikumpulkan',
          dinilai_pada: dinilai ? new Date(Math.min(now - 3600000, ms_(waktu) + r(1, 4) * 86400000)) : '' });
      });
    });

    // Ujian/latihan + percobaan siswa
    K.ujian.forEach(function (uj) {
      if (uj.hanyaKelas !== undefined && uj.hanyaKelas !== ki) return;
      const ids = uj.soal.map(function (kode) { return soalId[kode]; });
      const mulai = demoTgl_(uj.mulai[0], uj.mulai[1], uj.mulai[2]), selesai = demoTgl_(uj.selesai[0], uj.selesai[1], uj.selesai[2]);
      const row = { id_ujian: id_('DEMOUJN'), id_kelas: k.id, jenis: uj.jenis, judul: uj.judul, daftar_soal_json: JSON.stringify(ids), durasi_menit: uj.durasi,
        mulai: mulai, selesai: selesai, maks_percobaan: uj.maks, acak_soal: 'Y', acak_opsi: 'Y', mode_nilai: uj.mode, status: uj.draf ? 'draf' : 'terbit',
        nilai_dirilis: uj.rilis ? 'Y' : 'N', topik: uj.topik, dibuat_pada: new Date(ms_(mulai) - 3 * 86400000) };
      B.Ujian.push(row);
      if (uj.draf) return;
      if (ms_(selesai) > now) B.Pengingat.push({ id_pengingat: id_('DEMOPGN'), id_kelas: k.id, jenis: uj.jenis, ref_id: row.id_ujian, judul: (uj.jenis === 'latihan' ? 'Latihan baru: ' : 'Ujian baru: ') + uj.judul, dibuat_pada: row.dibuat_pada, kedaluwarsa: selesai });
      let belumDikoreksi = 0;
      k.anggota.forEach(function (u) {
        const p = profil[u.id_user];
        if (uj.jenis === 'latihan' && (p.unggulan || acak() < 0.45)) return;   // latihan berjalan: akun unggulan belum mencoba
        if (uj.jenis !== 'latihan' && !p.unggulan && acak() < 0.06) return;     // sebagian kecil tidak ikut ujian
        const kali = uj.jenis === 'latihan' && acak() < 0.3 ? 2 : 1;
        for (let n = 0; n < kali; n++) {
          const idP = id_('DEMOPCB');
          const q = acakDeterministik_(ids, idP), o = {};
          q.forEach(function (id) { if (sm[id].tipe === 'pg') o[id] = acakDeterministik_(parseJson_(sm[id].opsi_json, []).map(function (x) { return x.k; }), idP + id); });
          const tingkat = Math.min(0.97, p.kemampuan + n * 0.12);
          const jawaban = {}, uraian = {};
          q.forEach(function (id) {
            const s = sm[id], def = K.soalPerId[s.pertanyaan], benar = acak() < tingkat;
            if (s.tipe === 'pg') jawaban[id] = benar ? s.kunci : def.salah[Math.floor(acak() * def.salah.length)];
            else if (s.tipe === 'isian') jawaban[id] = benar ? def.jawabBenar : def.jawabSalah[Math.floor(acak() * def.jawabSalah.length)];
            else { jawaban[id] = tingkat > 0.75 ? def.uraianBaik : def.uraianSingkat; uraian[id] = Math.max(1, Math.min(num_(s.bobot), Math.round(num_(s.bobot) * Math.min(1, tingkat + r(-0.15, 0.1))))); }
          });
          const t1 = new Date(Math.min(ms_(mulai) + r(0, uj.jenis === 'latihan' ? 6 * 86400000 : 8 * 60000), now - 3 * 3600000)), lama = r(0.4, 0.95) * uj.durasi * 60000;
          const adaUraian = q.some(function (id) { return sm[id].tipe === 'uraian'; });
          const tunggu = adaUraian && ki === 0 && !p.unggulan && belumDikoreksi < 3 && acak() < 0.3;
          if (tunggu) belumDikoreksi++;
          const h = hitungSkor_(q, sm, jawaban, tunggu ? null : uraian);
          B.Jawaban_Ujian.push({ id_percobaan: idP, id_ujian: row.id_ujian, id_siswa: u.id_user, mulai: t1, selesai: new Date(ms_(t1) + lama), jawaban_json: JSON.stringify(jawaban),
            skor_otomatis: h.otomatis, skor_uraian: adaUraian ? (tunggu ? '' : h.uraian) : 0, nilai_akhir: adaUraian && tunggu ? '' : h.nilai,
            jumlah_pindah_tab: acak() < 0.15 ? Math.ceil(r(0, 3)) : 0, status: adaUraian ? (tunggu ? 'menunggu_koreksi' : 'dinilai') : 'selesai',
            urutan_json: JSON.stringify({ q: q, o: o }), uraian_json: adaUraian && !tunggu ? JSON.stringify(uraian) : '', batas_waktu: new Date(Math.min(ms_(t1) + uj.durasi * 60000, ms_(selesai))) });
        }
      });
    });

    // Sesi absensi 6 minggu terakhir (sudah ditutup) + daftar hadir
    for (let hari = 42; hari >= 0; hari--) {
      const tgl = demoTgl_(-hari, 12, 0), hariKe = tgl.getUTCDay();          // 12.00 WIB → tanggal UTC sama
      const jadwal = k.jadwal.filter(function (j) { return j[0] === hariKe; })[0];
      if (!jadwal) continue;
      const dibuka = demoTgl_(-hari, jadwal[1], jadwal[2]), ditutup = new Date(ms_(dibuka) + 90 * 60000);
      if (ms_(ditutup) > now) continue;
      const minggu = Math.min(K.topikMingguan.length - 1, Math.floor((42 - hari) / 7));
      const ses = { id_sesi: id_('DEMOSES'), id_kelas: k.id, id_lokasi: lok.id_lokasi, topik: K.topikMingguan[minggu],
        lat: num_(lok.lat) + r(-0.00008, 0.00008), lng: num_(lok.lng) + r(-0.00008, 0.00008), akurasi_m: Math.round(r(6, 22)), jarak_m: Math.round(r(3, 18)),
        status_lokasi: 'valid', dibuka: dibuka, ditutup: ditutup, status: 'tutup', batas_tutup: ditutup };
      B.Sesi.push(ses);
      k.anggota.forEach(function (u) {
        const p = profil[u.id_user], x = acak();
        const pHadir = 0.8 + p.kemampuan * 0.17;
        let st = 'hadir';
        if (x > pHadir) st = acak() < 0.45 ? (acak() < 0.5 ? 'izin' : 'sakit') : 'alfa';
        B.Absensi.push({ id_absen: id_('DEMOABS'), id_sesi: ses.id_sesi, id_siswa: u.id_user, status: st,
          waktu: st === 'hadir' ? new Date(ms_(dibuka) + r(1, 16) * 60000) : (st === 'alfa' ? ditutup : new Date(ms_(dibuka) + r(5, 40) * 60000)),
          dicatat_oleh: st === 'hadir' ? 'siswa' : st === 'alfa' ? 'sistem' : 'guru',
          keterangan: st === 'izin' ? 'Izin keperluan keluarga' : st === 'sakit' ? 'Sakit, surat dari orang tua' : st === 'alfa' ? 'Tidak absen sampai sesi ditutup' : '',
          jarak_m: st === 'hadir' ? Math.round(r(3, 45)) : '' });
      });
    }

    // Pengingat materi terbaru + sebagian sudah dibaca
    const terbaru = materiKelas.filter(function (m) { return m.status_terbit === 'terbit'; }).sort(function (a, b) { return ms_(b.dibuat_pada) - ms_(a.dibuat_pada); })[0];
    B.Pengingat.push({ id_pengingat: id_('DEMOPGN'), id_kelas: k.id, jenis: 'materi', ref_id: terbaru.id_materi, judul: 'Materi baru: ' + terbaru.judul, dibuat_pada: terbaru.dibuat_pada, kedaluwarsa: new Date(ms_(terbaru.dibuat_pada) + 14 * 86400000) });
  });
  B.Pengingat.forEach(function (pg) {
    const kelas = K.kelas.filter(function (k) { return k.id === pg.id_kelas; })[0];
    kelas.anggota.forEach(function (u) {
      if (!profil[u.id_user].unggulan && acak() < 0.5) B.Pengingat_Dibaca.push({ id_pengingat: pg.id_pengingat, id_siswa: u.id_user, waktu_baca: new Date(Math.min(now, ms_(pg.dibuat_pada) + r(1, 30) * 3600000)) });
    });
  });

  // ---- 4) Tulis ----
  withLock_(function () {
    if (tabel_('Kelas', { fresh: true }).some(function (k) { return demoId_(k.id_kelas); })) throw new Error('Data demo baru saja diisi oleh eksekusi lain.');
    if (lokasiBaru) tambah_('Lokasi', [lokasiBaru]);
    tambah_('Kelas', kelasBaru);
    tambah_('Pengguna', siswaBaru);
    Object.keys(B).forEach(function (nama) { tambah_(nama, B[nama]); });
  });
  bump_('adm'); bump_('pub');
  log_('-', 'DEMO_ISI', kelasBaru.length + ' kelas, ' + siswaBaru.length + ' siswa');
  flushLogs_();

  Logger.log('✅ DATA DEMO SELESAI DIISI (' + Math.round((Date.now() - t0) / 1000) + ' detik)');
  Logger.log('   Kelas: ' + kelasBaru.length + ' · Siswa: ' + siswaBaru.length + ' · Materi: ' + B.Materi.length + ' · Tugas: ' + B.Tugas.length +
    ' · Pengumpulan: ' + B.Pengumpulan.length + ' · Soal: ' + B.Bank_Soal.length + ' · Ujian: ' + B.Ujian.length + ' · Percobaan: ' + B.Jawaban_Ujian.length +
    ' · Sesi: ' + B.Sesi.length + ' · Absensi: ' + B.Absensi.length);
  if (lokasiBaru) Logger.log('   Lokasi "Lab Fisika (Demo)" dibuat nonaktif sebagai penanda riwayat sesi. Untuk mencoba buka sesi, tambahkan lokasi asli di Pengaturan → Lokasi.');
  demoCetakAkun_();
}

/** Hapus SEMUA data demo (ID diawali DEMO, isi kelas demo, dan jejak akun demo). Data asli tidak tersentuh. */
function hapusDataDemo() {
  if (prop_('DEMO_MODE') === 'on') matikanModeDemo();
  delProp_('DEMO_AKUN');
  demoHapus_(false);
}

/**
 * Inti penghapusan. semua=false → hanya data demo (ID DEMO… dan isi kelas demo).
 * semua=true (khusus reset proyek demo) → seluruh isi kelas/siswa/materi/tugas/ujian/sesi, kecuali akun guru pemilik.
 */
function demoHapus_(semua) {
  if (!prop_('SPREADSHEET_ID')) throw new Error('Aplikasi belum dipasang.');
  const jumlah = {}, fileHapus = {};
  withLock_(function () {
    const set = function (rows, kol) { const s = {}; rows.forEach(function (x) { s[x[kol]] = 1; }); return s; };
    const kelas = tabel_('Kelas', { fresh: true }).filter(function (k) { return semua || demoId_(k.id_kelas); });
    const kS = set(kelas, 'id_kelas');
    const users = tabel_('Pengguna', { fresh: true }).filter(function (u) { return demoId_(u.id_user) || (u.peran === 'siswa' && (semua || kS[u.id_kelas])); });
    const uS = set(users, 'id_user');
    const diKelas = function (idKol) { return function (x) { return semua || demoId_(x[idKol]) || kS[x.id_kelas]; }; };
    const materi = tabel_('Materi', { fresh: true }).filter(diKelas('id_materi'));
    const tugas = tabel_('Tugas', { fresh: true }).filter(diKelas('id_tugas'));
    const ujian = tabel_('Ujian', { fresh: true }).filter(diKelas('id_ujian'));
    const sesi = tabel_('Sesi', { fresh: true }).filter(diKelas('id_sesi'));
    const mS = set(materi, 'id_materi'), tS = set(tugas, 'id_tugas'), jS = set(ujian, 'id_ujian'), sS = set(sesi, 'id_sesi');
    // Soal demo hanya dihapus bila tidak dipakai ujian yang tetap ada
    const dipakai = {};
    tabel_('Ujian').filter(function (u) { return !jS[u.id_ujian]; }).forEach(function (u) { parseJson_(u.daftar_soal_json, []).forEach(function (id) { dipakai[id] = 1; }); });
    const soal = tabel_('Bank_Soal', { fresh: true }).filter(function (s) { return (semua || demoId_(s.id_soal)) && !dipakai[s.id_soal]; });
    const kumpul = tabel_('Pengumpulan', { fresh: true }).filter(function (x) { return demoId_(x.id_pengumpulan) || tS[x.id_tugas] || uS[x.id_siswa]; });
    const jawab = tabel_('Jawaban_Ujian', { fresh: true }).filter(function (x) { return demoId_(x.id_percobaan) || jS[x.id_ujian] || uS[x.id_siswa]; });
    const absen = tabel_('Absensi', { fresh: true }).filter(function (x) { return demoId_(x.id_absen) || sS[x.id_sesi] || uS[x.id_siswa]; });
    const prog = tabel_('Progres_Materi', { fresh: true }).filter(function (x) { return demoId_(x.id_progres) || mS[x.id_materi] || uS[x.id_siswa]; });
    const pgn = tabel_('Pengingat', { fresh: true }).filter(function (x) { return semua || demoId_(x.id_pengingat) || kS[x.id_kelas] || mS[x.ref_id] || tS[x.ref_id] || jS[x.ref_id]; });
    const pS = set(pgn, 'id_pengingat');
    const baca = tabel_('Pengingat_Dibaca', { fresh: true }).filter(function (x) { return pS[x.id_pengingat] || uS[x.id_siswa]; });
    const sesiSisa = {};
    tabel_('Sesi').filter(function (s) { return !sS[s.id_sesi]; }).forEach(function (s) { sesiSisa[s.id_lokasi] = 1; });
    const lokasi = tabel_('Lokasi', { fresh: true }).filter(function (l) { return demoId_(l.id_lokasi) && !sesiSisa[l.id_lokasi]; });

    // Berkas Drive milik baris yang dihapus (dibuang dari Drive setelah lock dilepas)
    kumpul.forEach(function (x) { if (x.file_id) fileHapus[x.file_id] = 1; });
    materi.forEach(function (x) { if (x.file_id) fileHapus[x.file_id] = 1; });
    tugas.forEach(function (x) { if (x.lampiran_file_id) fileHapus[x.lampiran_file_id] = 1; });
    users.forEach(function (x) { if (x.foto_url && !/^https?:/.test(x.foto_url)) fileHapus[x.foto_url] = 1; });
    soal.forEach(function (x) { if (x.gambar_file_id) fileHapus[x.gambar_file_id] = 1; });
    tabel_('Materi').filter(function (x) { return !mS[x.id_materi]; }).forEach(function (x) { delete fileHapus[x.file_id]; });
    const kmpS = set(kumpul, 'id_pengumpulan');
    tabel_('Pengumpulan').filter(function (x) { return !kmpS[x.id_pengumpulan]; }).forEach(function (x) { delete fileHapus[x.file_id]; });

    const urutan = [['Pengingat_Dibaca', baca], ['Pengingat', pgn], ['Absensi', absen], ['Sesi', sesi], ['Jawaban_Ujian', jawab], ['Ujian', ujian],
      ['Pengumpulan', kumpul], ['Tugas', tugas], ['Progres_Materi', prog], ['Materi', materi], ['Bank_Soal', soal], ['Pengguna', users], ['Kelas', kelas], ['Lokasi', lokasi]];
    urutan.forEach(function (x) { demoHapusBaris_(x[0], x[1]); jumlah[x[0]] = x[1].length; });
    jumlah._tugasIds = Object.keys(tS);
  });

  // Buang berkas & folder demo dari Drive
  let berkas = 0;
  const catatan = parseJson_(prop_('DEMO_BERKAS'), { files: [], folders: [] });
  catatan.files.forEach(function (id) { fileHapus[id] = 1; });
  Object.keys(fileHapus).forEach(function (id) { try { DriveApp.getFileById(id).setTrashed(true); berkas++; } catch (e) { /* sudah terhapus */ } });
  catatan.folders.forEach(function (id) { try { DriveApp.getFolderById(id).setTrashed(true); } catch (e) { /* abaikan */ } });
  try {
    const induk = folder_('FOLDER_PENGUMPULAN');
    jumlah._tugasIds.forEach(function (id) { const it = induk.getFoldersByName(id); while (it.hasNext()) it.next().setTrashed(true); });
  } catch (e) { /* abaikan */ }
  delProp_('DEMO_BERKAS');
  delete jumlah._tugasIds;
  bump_('adm'); bump_('pub');
  log_('-', 'DEMO_HAPUS', JSON.stringify(jumlah));
  flushLogs_();

  const total = Object.keys(jumlah).reduce(function (a, k) { return a + jumlah[k]; }, 0);
  Logger.log(total ? (semua ? '🧹 Isi proyek demo dikosongkan: ' : '🧹 Data demo dihapus: ') + Object.keys(jumlah).filter(function (k) { return jumlah[k]; }).map(function (k) { return k + ' ' + jumlah[k]; }).join(' · ') + ' · berkas Drive ' + berkas
    : 'ℹ️ Tidak ada data demo yang perlu dihapus.');
}

// ---------------------------------------------------------------------
// Pembantu (semua bernama demo… agar tidak bentrok dengan Kode.gs)
// ---------------------------------------------------------------------
function demoId_(id) { return /^DEMO/.test(String(id || '')); }

/** PRNG berbenih (mulberry32) agar data demo selalu sama polanya. */
function demoAcak_(benih) {
  let a = benih >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tanggal relatif hari ini pada jam WIB tertentu. */
function demoTgl_(offsetHari, jam, menit) {
  const ymd = Utilities.formatDate(new Date(Date.now() + offsetHari * 86400000), TZ, 'yyyy-MM-dd');
  const dua = function (n) { return (n < 10 ? '0' : '') + n; };
  return new Date(ymd + 'T' + dua(jam) + ':' + dua(menit) + ':00+07:00');
}

/** Hapus baris per blok berurutan (jauh lebih cepat daripada satu per satu). */
function demoHapusBaris_(nama, rows) {
  if (!rows.length) return;
  const sh = sheet_(nama);
  const nomor = rows.map(function (x) { return x._r; }).sort(function (a, b) { return b - a; });
  // Sheets menolak menghapus SEMUA baris non-beku: sisakan satu baris kosong bila perlu.
  if (sh.getMaxRows() - nomor.length <= 1) sh.insertRowsAfter(sh.getMaxRows(), 1);
  let akhir = nomor[0], awal = nomor[0];
  for (let i = 1; i <= nomor.length; i++) {
    if (i < nomor.length && nomor[i] === awal - 1) { awal = nomor[i]; continue; }
    sh.deleteRows(awal, akhir - awal + 1);
    if (i < nomor.length) { akhir = nomor[i]; awal = nomor[i]; }
  }
  lepasMemo_(nama);
}

/** Cetak daftar akun demo ke log. */
function demoCetakAkun_() {
  const kelas = tabel_('Kelas', { fresh: true }).filter(function (k) { return demoId_(k.id_kelas); });
  const siswa = tabel_('Pengguna', { fresh: true }).filter(function (u) { return demoId_(u.id_user); });
  Logger.log('');
  Logger.log('👥 AKUN DEMO SISWA (username = NIS, kata sandi = NIS)');
  kelas.forEach(function (k) {
    Logger.log('   ' + k.nama_kelas + ' · kode kelas ' + k.kode_kelas);
    siswa.filter(function (u) { return u.id_kelas === k.id_kelas; }).slice(0, 3).forEach(function (u) { Logger.log('     ' + u.nis + ' / ' + u.nis + '  — ' + u.nama); });
    Logger.log('     … dan ' + Math.max(0, siswa.filter(function (u) { return u.id_kelas === k.id_kelas; }).length - 3) + ' siswa lain (NIS berurutan).');
  });
  Logger.log('   Akun guru: tetap akun guru Anda sendiri.');
  Logger.log('   Hapus semua data demo: jalankan hapusDataDemo().');
}

/** Isi konten demo (teks, soal, jadwal). Disusun sebagai fungsi agar tidak ada konstanta global. */
function demoKonten_() {
  const K = {};
  K.kelas = [
    { nama: 'XI MIPA 1 (Demo)', jadwal: [[1, 7, 30], [4, 10, 15]], siswa: [
      ['990101', 'Aisyah Nur Rahma', 0.93], ['990102', 'Bagas Pratama', 0.64], ['990103', 'Citra Lestari', 0.48], ['990104', 'Dimas Saputra'], ['990105', 'Eka Putri Wulandari'],
      ['990106', 'Fajar Ramadhan'], ['990107', 'Gita Anjani'], ['990108', 'Hafiz Maulana'], ['990109', 'Indah Permatasari'], ['990110', 'Joko Susilo'],
      ['990111', 'Kirana Ayu Lestari'], ['990112', 'Lutfi Hakim'], ['990113', 'Melati Sukmawati'], ['990114', 'Nanda Firmansyah'], ['990115', 'Olivia Hartono']] },
    { nama: 'XI MIPA 3 (Demo)', jadwal: [[2, 9, 0], [5, 7, 30]], siswa: [
      ['990201', 'Putra Wijaya', 0.88], ['990202', 'Qonita Zahra'], ['990203', 'Rizky Aditya'], ['990204', 'Salsabila Putri'], ['990205', 'Taufik Hidayat'],
      ['990206', 'Umi Kalsum'], ['990207', 'Vino Prasetyo'], ['990208', 'Wulan Sari'], ['990209', 'Yusuf Ardiansyah'], ['990210', 'Zahra Amelia'],
      ['990211', 'Arif Nugroho'], ['990212', 'Bella Safitri'], ['990213', 'Cahyo Wibowo'], ['990214', 'Dewi Anggraini'], ['990215', 'Erlangga Putra']] }
  ];
  const phet = function (sim) { return 'https://phet.colorado.edu/sims/html/' + sim + '/latest/' + sim + '_all.html?locale=in'; };
  K.materi = [
    { topik: 'Mekanika', judul: 'Gerak Parabola', tipe: 'simulasi', url: phet('projectile-motion'), hari: 40,
      desk: 'Gerak parabola adalah perpaduan GLB pada sumbu x dan GLBB pada sumbu y:\n$$x = v_0 \\cos\\theta \\, t$$\n$$y = v_0 \\sin\\theta \\, t - \\tfrac{1}{2} g t^2$$\nCoba ubah sudut elevasi di simulasi dan amati sudut yang menghasilkan jarak terjauh.' },
    { topik: 'Mekanika', judul: 'Hukum Newton tentang Gerak', tipe: 'pdf', hari: 33,
      desk: 'Ringkasan Hukum I, II, dan III Newton beserta contoh soal. Hukum II Newton: $$\\Sigma F = m \\, a$$' },
    { topik: 'Mekanika', judul: 'Usaha dan Energi Mekanik', tipe: 'simulasi', url: phet('energy-skate-park-basics'), hari: 26,
      desk: 'Usaha oleh gaya konstan: $$W = F \\, s \\cos\\theta$$ Energi mekanik: $$E_M = E_K + E_P = \\tfrac{1}{2} m v^2 + m g h$$ Amati energi pemain skateboard saat gesekan dimatikan.' },
    { topik: 'Fluida', judul: 'Tekanan Hidrostatis & Hukum Archimedes', tipe: 'simulasi', url: phet('under-pressure'), hari: 19,
      desk: 'Tekanan hidrostatis: $$P_h = \\rho \\, g \\, h$$ Gaya angkat (Archimedes): $$F_A = \\rho_f \\, g \\, V_{tercelup}$$' },
    { topik: 'Termodinamika', judul: 'Teori Kinetik Gas', tipe: 'simulasi', url: phet('gas-properties'), hari: 12,
      desk: 'Persamaan gas ideal: $$PV = nRT$$ Energi kinetik rata-rata partikel: $$\\bar{E}_K = \\tfrac{3}{2} k T$$' },
    { topik: 'Gelombang & Bunyi', judul: 'Gelombang Mekanik pada Tali', tipe: 'simulasi', url: phet('wave-on-a-string'), hari: 6,
      desk: 'Hubungan cepat rambat, panjang gelombang, dan frekuensi: $$v = \\lambda f$$ Ubah frekuensi di simulasi dan amati perubahan panjang gelombangnya.' },
    { topik: 'Optik', judul: 'Pembiasan Cahaya (Hukum Snellius)', tipe: 'simulasi', url: phet('bending-light'), hari: 2,
      desk: 'Saat cahaya berpindah medium: $$n_1 \\sin\\theta_1 = n_2 \\sin\\theta_2$$ Cahaya dari medium kurang rapat ke lebih rapat dibiaskan mendekati garis normal.' },
    { topik: 'Listrik & Magnet', judul: 'Rangkaian Listrik Arus Searah', tipe: 'simulasi', url: phet('circuit-construction-kit-dc'), hari: 1, draf: true,
      desk: 'Hukum Ohm: $$V = I R$$ Hambatan seri: $$R_s = R_1 + R_2 + \\dots$$ Hambatan paralel: $$\\frac{1}{R_p} = \\frac{1}{R_1} + \\frac{1}{R_2} + \\dots$$' }
  ];
  K.topikMingguan = ['Gerak Parabola', 'Hukum Newton', 'Usaha dan Energi', 'Fluida Statis', 'Teori Kinetik Gas', 'Gelombang Mekanik', 'Pembiasan Cahaya'];
  K.tugas = [
    { kode: 'LKPD1', judul: 'LKPD 1 – Analisis Gerak Parabola', topik: 'Mekanika', hari: -30, dinilai: 1,
      instruksi: 'Gunakan simulasi Gerak Parabola. Tembakkan proyektil dengan kecepatan 15 m/s pada sudut 15°, 30°, 45°, 60°, dan 75°. Catat jarak mendatar setiap percobaan dalam tabel, buat grafik jarak terhadap sudut, lalu simpulkan sudut yang menghasilkan jarak terjauh. Unggah dalam PDF atau foto.' },
    { kode: 'LKPD2', judul: 'LKPD 2 – Hukum Newton pada Bidang Miring', topik: 'Mekanika', hari: -16, dinilai: 0.85,
      instruksi: 'Balok 4 kg berada pada bidang miring licin bersudut 37° (sin 37° = 0,6; g = 10 m/s²). Gambar diagram gayanya, hitung percepatan balok, lalu hitung kecepatannya setelah 2 sekon dari keadaan diam. Tulis langkah lengkap.' },
    { kode: 'PRAK1', judul: 'Laporan Praktikum Hukum Archimedes', topik: 'Fluida', hari: -3, dinilai: 0.35,
      instruksi: 'Susun laporan praktikum: tujuan, alat dan bahan, data berat benda di udara dan di air, perhitungan gaya angkat, serta kesimpulan. Bandingkan gaya angkat hasil pengukuran dengan perhitungan ρ g V.' },
    { kode: 'LKPD3', judul: 'LKPD 3 – Teori Kinetik Gas', topik: 'Termodinamika', hari: 1, kumpul: 0.35,
      instruksi: 'Dengan simulasi Sifat Gas, ubah suhu pada volume tetap dan catat tekanannya (minimal 5 data). Buat grafik P terhadap T dan jelaskan hubungannya dengan persamaan PV = nRT.' },
    { kode: 'PROYEK', judul: 'Proyek Video – Gelombang Bunyi di Sekitar Kita', topik: 'Gelombang & Bunyi', hari: 9, kumpul: 0.1, tipe: 'video,pdf',
      instruksi: 'Buat video berdurasi maksimal 2 menit yang menunjukkan satu contoh gelombang bunyi di sekitar Anda (misalnya alat musik). Jelaskan sumber getar, medium perambatan, dan perkiraan frekuensinya.' }
  ];
  K.komentar = ['Sangat baik. Analisis runtut dan satuan lengkap.', 'Sudah baik. Perhatikan lagi penulisan satuan dan angka penting.', 'Langkah perhitungan belum lengkap. Pelajari lagi contoh soal di materi lalu perbaiki.'];

  K.soal = [
    { kode: 'S1', topik: 'Mekanika', tipe: 'pg', bobot: 2, level: 'sedang', q: 'Sebuah bola ditendang dengan kecepatan awal 20 m/s dan sudut elevasi 30°. Jika g = 10 m/s², tinggi maksimum bola adalah ...',
      opsi: ['2,5 m', '5 m', '10 m', '15 m', '20 m'], kunci: 'B', bahas: 'h = v₀² sin²θ / (2g) = 400 × 0,25 / 20 = 5 m' },
    { kode: 'S2', topik: 'Mekanika', tipe: 'pg', bobot: 2, level: 'sedang', q: 'Peluru ditembakkan dengan kecepatan awal 40 m/s pada sudut elevasi 45°. Jarak mendatar maksimumnya adalah ... (g = 10 m/s²)',
      opsi: ['80 m', '120 m', '160 m', '200 m', '320 m'], kunci: 'C', bahas: 'R = v₀² sin 2θ / g = 1600 × 1 / 10 = 160 m' },
    { kode: 'S3', topik: 'Mekanika', tipe: 'pg', bobot: 2, level: 'mudah', q: 'Balok bermassa 5 kg ditarik gaya mendatar 30 N di atas lantai licin. Percepatan balok adalah ...',
      opsi: ['3 m/s²', '5 m/s²', '6 m/s²', '10 m/s²', '150 m/s²'], kunci: 'C', bahas: 'a = F / m = 30 / 5 = 6 m/s²' },
    { kode: 'S4', topik: 'Mekanika', tipe: 'pg', bobot: 2, level: 'sedang', q: 'Benda bermassa 2 kg meluncur pada bidang miring licin bersudut 30° (g = 10 m/s²). Percepatan benda adalah ...',
      opsi: ['2,5 m/s²', '5 m/s²', '8,7 m/s²', '10 m/s²', '20 m/s²'], kunci: 'B', bahas: 'a = g sin 30° = 10 × 0,5 = 5 m/s² (massa tidak berpengaruh)' },
    { kode: 'S5', topik: 'Mekanika', tipe: 'isian', bobot: 2, level: 'mudah', q: 'Mobil bermassa 1.000 kg melaju dengan kecepatan 10 m/s. Energi kinetiknya adalah ... joule (tulis angka saja).',
      kunci: '50000|50.000|50000 J|50 kJ', bahas: 'Ek = ½ m v² = ½ × 1000 × 100 = 50.000 J', jawabBenar: '50000', jawabSalah: ['100000', '5000', '25000'] },
    { kode: 'S6', topik: 'Mekanika', tipe: 'uraian', bobot: 4, level: 'sedang', q: 'Jelaskan mengapa penumpang bus terdorong ke depan ketika bus direm mendadak. Kaitkan jawaban Anda dengan Hukum Newton.',
      bahas: 'Hukum I Newton (kelembaman): tubuh penumpang cenderung mempertahankan keadaan geraknya. Saat bus melambat, tubuh tetap bergerak ke depan sehingga terdorong ke depan.',
      uraianBaik: 'Karena sifat kelembaman benda (Hukum I Newton). Saat bus direm, tubuh penumpang cenderung tetap bergerak dengan kecepatan semula, sedangkan bus melambat, sehingga penumpang terdorong ke depan.',
      uraianSingkat: 'Karena bus berhenti tiba-tiba jadi badan ikut terdorong ke depan.' },
    { kode: 'S7', topik: 'Fluida', tipe: 'pg', bobot: 2, level: 'mudah', q: 'Tekanan hidrostatis pada kedalaman 5 m di dalam air (ρ = 1.000 kg/m³, g = 10 m/s²) adalah ...',
      opsi: ['5.000 Pa', '10.000 Pa', '50.000 Pa', '100.000 Pa', '500.000 Pa'], kunci: 'C', bahas: 'P = ρ g h = 1000 × 10 × 5 = 50.000 Pa' },
    { kode: 'S8', topik: 'Fluida', tipe: 'pg', bobot: 2, level: 'sedang', q: 'Benda bervolume 0,002 m³ tercelup seluruhnya di dalam air (ρ = 1.000 kg/m³, g = 10 m/s²). Gaya angkat yang dialami benda adalah ...',
      opsi: ['2 N', '10 N', '20 N', '200 N', '2.000 N'], kunci: 'C', bahas: 'F_A = ρ g V = 1000 × 10 × 0,002 = 20 N' },
    { kode: 'S9', topik: 'Fluida', tipe: 'isian', bobot: 2, level: 'mudah', q: 'Prinsip kerja dongkrak hidrolik dijelaskan oleh hukum ...',
      kunci: 'Pascal|hukum Pascal', bahas: 'Hukum Pascal: tekanan pada fluida tertutup diteruskan ke segala arah sama besar.', jawabBenar: 'Pascal', jawabSalah: ['Archimedes', 'Bernoulli'] },
    { kode: 'S10', topik: 'Termodinamika', tipe: 'pg', bobot: 2, level: 'sedang', q: 'Gas ideal dalam wadah tertutup dipanaskan pada volume tetap sehingga suhu mutlaknya menjadi 2 kali semula. Tekanan gas menjadi ...',
      opsi: ['½ kali semula', 'sama seperti semula', '2 kali semula', '4 kali semula', '8 kali semula'], kunci: 'C', bahas: 'Pada volume tetap P/T konstan, sehingga P sebanding dengan T: tekanan menjadi 2 kali.' },
    { kode: 'S11', topik: 'Termodinamika', tipe: 'pg', bobot: 2, level: 'mudah', q: 'Energi kinetik rata-rata partikel gas ideal sebanding dengan ...',
      opsi: ['volume gas', 'massa wadah', 'suhu mutlak gas', 'jumlah mol gas', 'massa jenis wadah'], kunci: 'C', bahas: 'Ek rata-rata = (3/2) k T, sebanding dengan suhu mutlak.' },
    { kode: 'S12', topik: 'Gelombang & Bunyi', tipe: 'pg', bobot: 2, level: 'mudah', q: 'Gelombang pada tali memiliki frekuensi 5 Hz dan panjang gelombang 0,4 m. Cepat rambat gelombang tersebut adalah ...',
      opsi: ['0,08 m/s', '1,25 m/s', '2 m/s', '5,4 m/s', '12,5 m/s'], kunci: 'C', bahas: 'v = λ f = 0,4 × 5 = 2 m/s' },
    { kode: 'S13', topik: 'Gelombang & Bunyi', tipe: 'isian', bobot: 2, level: 'mudah', q: 'Satuan SI untuk frekuensi adalah ...',
      kunci: 'hertz|Hz', bahas: '1 hertz = 1 getaran per sekon.', jawabBenar: 'Hz', jawabSalah: ['meter', 'sekon'] },
    { kode: 'S14', topik: 'Optik', tipe: 'pg', bobot: 2, level: 'sedang', q: 'Cahaya merambat dari udara (n = 1) masuk ke air (n = 4/3). Saat memasuki air, cahaya akan ...',
      opsi: ['dibiaskan menjauhi garis normal', 'dibiaskan mendekati garis normal', 'tidak dibiaskan sama sekali', 'dipantulkan seluruhnya', 'bertambah cepat rambatnya'], kunci: 'B', bahas: 'Dari medium kurang rapat ke lebih rapat, sinar dibiaskan mendekati normal dan cepat rambatnya berkurang.' },
    { kode: 'S15', topik: 'Optik', tipe: 'isian', bobot: 2, level: 'sedang', q: 'Indeks bias suatu kaca adalah 1,5. Cepat rambat cahaya di kaca tersebut adalah ... × 10⁸ m/s (c = 3 × 10⁸ m/s). Tulis angka saja.',
      kunci: '2|2,0', bahas: 'v = c / n = 3 × 10⁸ / 1,5 = 2 × 10⁸ m/s', jawabBenar: '2', jawabSalah: ['4,5', '1,5'] },
    { kode: 'S16', topik: 'Listrik & Magnet', tipe: 'pg', bobot: 2, level: 'mudah', q: 'Tiga resistor 2 Ω, 3 Ω, dan 5 Ω disusun seri lalu dihubungkan ke baterai 20 V. Kuat arus yang mengalir adalah ...',
      opsi: ['0,5 A', '1 A', '2 A', '4 A', '10 A'], kunci: 'C', bahas: 'R total = 10 Ω, I = V / R = 20 / 10 = 2 A' },
    { kode: 'S17', topik: 'Listrik & Magnet', tipe: 'uraian', bobot: 4, level: 'sulit', q: 'Sebutkan dua perbedaan rangkaian seri dan paralel, lalu jelaskan mengapa instalasi listrik rumah menggunakan rangkaian paralel.',
      bahas: 'Seri: arus sama, tegangan terbagi, satu putus semua padam. Paralel: tegangan sama, arus terbagi, alat lain tetap menyala. Rumah memakai paralel agar setiap alat mendapat tegangan penuh dan bisa dinyalakan sendiri-sendiri.',
      uraianBaik: 'Pada rangkaian seri arusnya sama dan tegangan terbagi, pada paralel tegangannya sama dan arus terbagi. Rumah memakai paralel agar tiap alat mendapat tegangan 220 V dan jika satu lampu mati yang lain tetap menyala.',
      uraianSingkat: 'Seri satu jalur, paralel bercabang. Rumah pakai paralel supaya lampu tidak mati semua.' }
  ];
  const huruf = ['A', 'B', 'C', 'D', 'E'];
  K.soalPerId = {};
  K.soal.forEach(function (s) {
    if (s.tipe === 'pg') {
      s.opsi = s.opsi.map(function (t, i) { return { k: huruf[i], t: t }; });
      s.salah = huruf.slice(0, s.opsi.length).filter(function (h) { return h !== s.kunci; });
    }
    K.soalPerId[s.q] = s;
  });
  K.ujian = [
    { judul: 'Ulangan Harian 1 – Mekanika', jenis: 'ujian', topik: 'Mekanika', soal: ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'], durasi: 45,
      mulai: [-21, 8, 0], selesai: [-21, 10, 0], maks: 1, mode: 'langsung', rilis: true },
    { judul: 'Kuis Fluida & Termodinamika', jenis: 'ujian', topik: 'Fluida', soal: ['S7', 'S8', 'S9', 'S10', 'S11'], durasi: 30,
      mulai: [-6, 9, 0], selesai: [-6, 11, 0], maks: 1, mode: 'setelah', rilis: false },
    { judul: 'Latihan Gelombang & Optik', jenis: 'latihan', topik: 'Gelombang & Bunyi', soal: ['S12', 'S13', 'S14', 'S15'], durasi: 20,
      mulai: [-2, 7, 0], selesai: [12, 21, 0], maks: 3, mode: 'langsung', rilis: false },
    { judul: 'Penilaian Tengah Semester (draf)', jenis: 'ujian', topik: 'Mekanika', soal: ['S1', 'S3', 'S5', 'S7', 'S8', 'S10', 'S12', 'S14', 'S16', 'S17'], durasi: 90,
      mulai: [14, 7, 30], selesai: [14, 9, 30], maks: 1, mode: 'setelah', rilis: false, draf: true, hanyaKelas: 0 }
  ];

  K.htmlRingkasan = '<html><body style="font-family:Arial,sans-serif;color:#1F2A44;line-height:1.5">' +
    '<h1 style="color:#2F6DB0">Ringkasan: Hukum Newton tentang Gerak</h1><p><i>Materi demo PhysicsLearn — Fisika Kelas XI</i></p>' +
    '<h2>Hukum I Newton (Kelembaman)</h2><p>Jika resultan gaya pada benda nol (ΣF = 0), benda yang diam tetap diam dan benda yang bergerak tetap bergerak lurus beraturan.</p>' +
    '<h2>Hukum II Newton</h2><p>Percepatan benda sebanding dengan resultan gaya dan berbanding terbalik dengan massanya: <b>ΣF = m · a</b>.</p>' +
    '<h2>Hukum III Newton (Aksi–Reaksi)</h2><p>Setiap gaya aksi menimbulkan gaya reaksi yang sama besar dan berlawanan arah, bekerja pada dua benda yang berbeda: <b>F<sub>aksi</sub> = −F<sub>reaksi</sub></b>.</p>' +
    '<h2>Contoh Soal</h2><p>Balok 4 kg ditarik gaya 20 N di lantai licin. Percepatannya a = F / m = 20 / 4 = <b>5 m/s²</b>.</p>' +
    '<h2>Latihan</h2><ol><li>Gaya 12 N bekerja pada benda 3 kg. Berapa percepatannya?</li><li>Sebutkan dua contoh Hukum III Newton dalam kehidupan sehari-hari.</li></ol></body></html>';
  K.htmlJawaban = '<html><body style="font-family:Arial,sans-serif;color:#1F2A44;line-height:1.5">' +
    '<h1 style="color:#2F6DB0">Lembar Jawaban (Contoh Demo)</h1><p>Berkas ini adalah contoh jawaban siswa untuk data demo PhysicsLearn.</p>' +
    '<h2>Data Pengamatan</h2><table border="1" cellpadding="6" style="border-collapse:collapse"><tr><th>Sudut (°)</th><th>Jarak (m)</th></tr>' +
    '<tr><td>15</td><td>11,5</td></tr><tr><td>30</td><td>19,9</td></tr><tr><td>45</td><td>23,0</td></tr><tr><td>60</td><td>19,9</td></tr><tr><td>75</td><td>11,5</td></tr></table>' +
    '<h2>Kesimpulan</h2><p>Jarak terjauh dicapai pada sudut 45°. Sudut yang saling berpenyiku (30° dan 60°) menghasilkan jarak yang sama.</p></body></html>';
  return K;
}

// ---------------------------------------------------------------------
// MODE DEMO (situs demo: akun tampil di halaman masuk, tinggal klik "Masuk")
// ---------------------------------------------------------------------
/**
 * SATU KLIK untuk proyek Apps Script KHUSUS demo.
 * Menolak berjalan bila proyek sudah berisi kelas/siswa asli, karena akun guru demo
 * (yang sandinya tampil publik) bisa mengubah semua data di proyek ini.
 */
function siapkanDemo() {
  if (!prop_('SPREADSHEET_ID')) setupAppEnvironment();
  const kelasAsli = tabel_('Kelas', { fresh: true }).filter(function (k) { return !demoId_(k.id_kelas); });
  const siswaAsli = tabel_('Pengguna', { fresh: true }).filter(function (u) { return u.peran === 'siswa' && !demoId_(u.id_user); });
  if (prop_('DEMO_MODE') !== 'on' && (kelasAsli.length || siswaAsli.length)) {
    throw new Error('Mode demo hanya untuk proyek KHUSUS demo. Proyek ini sudah berisi data asli (' + kelasAsli.length + ' kelas, ' + siswaAsli.length +
      ' siswa), dan akun guru demo yang sandinya tampil publik bisa mengubah semuanya. Buat proyek Apps Script baru untuk demo.');
  }
  if (!tabel_('Kelas', { fresh: true }).some(function (k) { return demoId_(k.id_kelas); })) isiDataDemo();
  else Logger.log('✔️ Data demo sudah ada.');
  buatAkunDemo_();
  setProp_('DEMO_MODE', 'on');
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'resetDemoHarian') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('resetDemoHarian').timeBased().everyDays(1).atHour(3).create();
  bump_('pub'); bump_('adm');
  log_('-', 'DEMO_MODE', 'aktif');
  flushLogs_();
  Logger.log('');
  Logger.log('🎓 MODE DEMO AKTIF — akun berikut tampil di halaman masuk (tinggal klik "Masuk"):');
  demoAkunEtalase_().forEach(function (a) { Logger.log('   ' + a.label + ' : ' + a.username + ' / ' + a.password); });
  Logger.log('   Data demo direset otomatis setiap hari ±03.00 (trigger resetDemoHarian).');
  Logger.log('   Langkah berikut: Deploy → New deployment → Web app (Execute as: Me, Who has access: Anyone),');
  Logger.log('   lalu isi URL /exec-nya ke DEMO_GAS_URL di js/config.js dan buka situs dengan ?demo di akhir alamat.');
}

/** Sembunyikan akun demo dari halaman masuk dan hentikan reset harian (data tetap ada). */
function matikanModeDemo() {
  delProp_('DEMO_MODE');
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'resetDemoHarian') ScriptApp.deleteTrigger(t); });
  bump_('pub');
  Logger.log('⏸️ Mode demo dimatikan. Akun demo tidak lagi tampil di halaman masuk. Jalankan siapkanDemo() untuk menyalakan lagi.');
}

/** Trigger harian: kosongkan semua isi proyek demo (termasuk buatan pengunjung) lalu isi ulang. */
function resetDemoHarian() {
  if (prop_('DEMO_MODE') !== 'on') return;
  demoHapus_(true);
  isiDataDemo();
  buatAkunDemo_();
  bump_('pub'); bump_('adm');
  log_('-', 'DEMO_RESET', 'data demo diisi ulang');
  flushLogs_();
}

/** Akun yang ditampilkan di halaman masuk (sandi sengaja publik, hanya di proyek demo). */
function demoAkunEtalase_() { return parseJson_(prop_('DEMO_AKUN'), []); }
function demoEtalase_(username) {
  if (prop_('DEMO_MODE') !== 'on') return false;
  const u = lower_(username);
  return demoAkunEtalase_().some(function (a) { return lower_(a.username) === u; });
}

/** Buat/perbarui akun guru demo dan susun daftar akun etalase. Sandi guru demo tetap sama antar-reset. */
function buatAkunDemo_() {
  const lama = demoAkunEtalase_().filter(function (a) { return a.peran === 'guru'; })[0];
  const sandi = lama ? lama.password : 'Demo' + acak_(4, '23456789');
  const salt = Utilities.getUuid(), hash = hashPass_(sandi, salt);
  withLock_(function () {
    const ada = tabel_('Pengguna', { fresh: true }).filter(function (u) { return lower_(u.username) === 'guru.demo'; })[0];
    if (ada) ubah_('Pengguna', ada, { peran: 'guru', password_hash: hash, salt: salt, status: 'aktif', wajib_ganti_sandi: 'N' });
    else tambah_('Pengguna', [{ id_user: id_('DEMOGURU'), peran: 'guru', nama: 'Guru Demo', nis: '', email: '', username: 'guru.demo', password_hash: hash, salt: salt,
      metode_login: 'akun', id_kelas: '', foto_url: '', status: 'aktif', dibuat_pada: new Date(), login_terakhir: '', wajib_ganti_sandi: 'N' }]);
  });
  const K = demoKonten_();
  const daftar = [{ peran: 'guru', label: 'Guru (admin)', username: 'guru.demo', password: sandi, ket: 'Kelola kelas, materi, nilai, ujian, laporan' }];
  K.kelas.forEach(function (k) {
    const s = k.siswa[0];
    daftar.push({ peran: 'siswa', label: 'Siswa · ' + k.nama.replace(' (Demo)', ''), username: s[0], password: s[0], ket: s[1] });
  });
  setProp_('DEMO_AKUN', JSON.stringify(daftar));
  return daftar;
}

/** Penjaga mode demo (dipanggil router): kunci aksi yang bisa membuat akun demo tidak bisa dipakai pengunjung lain. */
function demoBlokir_(action, me, d) {
  const akunDemo = demoId_(me.id_user);
  const KUNCI = { 'profil.gantiSandi': 1, 'auth.keluarSemua': 1, 'rahasia.simpan': 1, 'keamanan.gantiDarurat': 1, 'pengaturan.simpan': 1, 'pengaturan.logo': 1 };
  if (akunDemo && KUNCI[action]) return 'Fitur ini dikunci di mode demo agar akun demo tetap bisa dipakai semua pengunjung.';
  if (akunDemo && /^import\./.test(action) && d.sumber === 'spreadsheet') return 'Di mode demo, impor dari Google Sheets dinonaktifkan. Gunakan berkas CSV/Excel.';
  if (action === 'siswa.status' || action === 'siswa.resetSandi') {
    const etalase = {};
    demoAkunEtalase_().forEach(function (a) { etalase[lower_(a.username)] = 1; });
    const target = action === 'siswa.status' ? (d.ids || []).map(String) : [String(d.id_user || '')];
    if (tabel_('Pengguna').some(function (u) { return target.indexOf(u.id_user) > -1 && etalase[lower_(u.username)]; })) {
      return 'Akun demo yang tampil di halaman masuk tidak bisa dinonaktifkan atau direset.';
    }
  }
  return '';
}

// ===================== Penyesuaian situs demo (browser) =====================
// Data tiap pengunjung terpisah, jadi pengaturan tampilan boleh dicoba bebas.
var __demoBlokirAsli = demoBlokir_;
demoBlokir_ = function (action, me, d) {
  if (action === 'pengaturan.simpan' || action === 'pengaturan.logo') return '';
  return __demoBlokirAsli(action, me, d);
};
var __pengaturanPublikAsli = pengaturanPublik_;
pengaturanPublik_ = function () {
  var o = __pengaturanPublikAsli();
  if (o.demo) { o.demo.catatan = 'Data contoh yang tersimpan hanya di browser ini. Semua akun memakai sandi ' + DEMO_SANDI + '. Atur ulang lewat tombol DEMO.'; o.demo.lokal = true; o.demo.sandi = DEMO_SANDI; }
  return o;
};
/** Siapkan database demo di browser: setup + data contoh + akun demo + lokasi lab aktif. */
function demoLokalSiapkan_() {
  siapkanDemo();
  withLock_(function () {
    tabel_('Lokasi', { fresh: true }).forEach(function (l) {
      if (demoId_(l.id_lokasi) && !yes_(l.aktif)) ubah_('Lokasi', l, { aktif: 'Y', radius_m: 100 });
    });
  });
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });   // tidak ada pemicu waktu di browser
  bump_('pub'); bump_('adm');
}
// ===================== Akun demo (skill demo-web-github-pages) =====================
// Username jelas + satu sandi yang sama untuk semua akun. Sandi ini sengaja publik:
// situs demo tidak terhubung ke server, Google Sheets, atau data sekolah mana pun.
var DEMO_SANDI = 'demo1234';
buatAkunDemo_ = function () {
  var K = demoKonten_();
  var target = [{ peran: 'guru', username: 'demo.guru', label: 'Guru (admin)', ket: 'Kelola kelas, materi, nilai, ujian, laporan' }];
  K.kelas.forEach(function (k, i) {
    var s = k.siswa[0];
    target.push({ peran: 'siswa', username: 'demo.siswa' + (i + 1), nis: String(s[0]), label: 'Siswa · ' + k.nama.replace(' (Demo)', ''), ket: s[1] + ' (NIS ' + s[0] + ')' });
  });
  withLock_(function () {
    var users = tabel_('Pengguna', { fresh: true });
    target.forEach(function (t) {
      var salt = Utilities.getUuid(), hash = hashPass_(DEMO_SANDI, salt);
      var ubahan = { username: t.username, password_hash: hash, salt: salt, status: 'aktif', wajib_ganti_sandi: 'N' };
      if (t.peran === 'guru') {
        var g = users.filter(function (u) { var n = lower_(u.username); return n === 'demo.guru' || n === 'guru.demo'; })[0];
        ubahan.peran = 'guru';
        if (g) ubah_('Pengguna', g, ubahan);
        else tambah_('Pengguna', [{ id_user: id_('DEMOGURU'), peran: 'guru', nama: 'Guru Demo', nis: '', email: '', username: t.username, password_hash: hash, salt: salt,
          metode_login: 'akun', id_kelas: '', foto_url: '', status: 'aktif', dibuat_pada: new Date(), login_terakhir: '', wajib_ganti_sandi: 'N' }]);
      } else {
        var s = users.filter(function (u) { return demoId_(u.id_user) && u.peran === 'siswa' && String(u.nis) === t.nis; })[0];
        if (s) ubah_('Pengguna', s, ubahan);
      }
    });
  });
  var daftar = target.map(function (t) { return { peran: t.peran, label: t.label, username: t.username, password: DEMO_SANDI, ket: t.ket }; });
  setProp_('DEMO_AKUN', JSON.stringify(daftar));
  return daftar;
};
return { doGet: doGet, doPost: doPost, demoLokalSiapkan_: demoLokalSiapkan_ };
};
