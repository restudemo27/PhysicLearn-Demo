/* =====================================================================
 * PhysicsLearn — MESIN DEMO (js/demo.js)
 * 1. Menjalankan logika server (js/demo-backend.js) di browser dan mencegat semua
 *    permintaan API, jadi tidak ada yang dikirim ke Google Sheets, Drive, atau Apps Script.
 * 2. Data disimpan di localStorage browser pengunjung (bila diizinkan).
 * 3. Lokasi GPS disimulasikan (Di lab / Di luar), lokasi asli tidak dibaca.
 * 4. Panel "Akun & data demo": masuk cepat, pilih lokasi, atur ulang data.
 * ===================================================================== */
/* =====================================================================
 * PhysicsLearn DEMO — server Apps Script yang dijalankan di dalam browser.
 *
 * Kode.gs asli (demo-kode.js) dijalankan apa adanya. Layanan Google yang
 * dipakainya (Sheets, Drive, Cache, Properties, Lock, Utilities, Script)
 * ditiru di memori dan disimpan di penyimpanan browser pengunjung.
 * Tidak ada permintaan yang keluar ke Google: fetch/XHR ke URL server demo
 * dicegat dan dijawab di sini. Setiap pengunjung punya data sendiri.
 * ===================================================================== */
(function (root) {
  'use strict';

  // ------------------------------------------------------------------
  // Kriptografi sinkron (Apps Script sinkron; Web Crypto asinkron)
  // ------------------------------------------------------------------
  const K256 = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  function sha256(data) {
    const l = data.length, n = ((l + 9 + 63) >>> 6) * 64, buf = new Uint8Array(n);
    buf.set(data); buf[l] = 0x80;
    const dv = new DataView(buf.buffer), bits = l * 8;
    dv.setUint32(n - 4, bits >>> 0); dv.setUint32(n - 8, Math.floor(bits / 4294967296));
    const H = new Int32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const W = new Int32Array(64);
    for (let off = 0; off < n; off += 64) {
      for (let i = 0; i < 16; i++) W[i] = dv.getInt32(off + i * 4);
      for (let i = 16; i < 64; i++) {
        const x = W[i - 15], y = W[i - 2];
        const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
      }
      let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const t1 = (h + S1 + ((e & f) ^ (~e & g)) + K256[i] + W[i]) | 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    const out = new Uint8Array(32), odv = new DataView(out.buffer);
    for (let i = 0; i < 8; i++) odv.setInt32(i * 4, H[i]);
    return out;
  }
  function hmacSha256(key, msg) {
    if (key.length > 64) key = sha256(key);
    const k = new Uint8Array(64); k.set(key);
    const ip = new Uint8Array(64 + msg.length), op = new Uint8Array(96);
    for (let i = 0; i < 64; i++) { ip[i] = k[i] ^ 0x36; op[i] = k[i] ^ 0x5c; }
    ip.set(msg, 64);
    op.set(sha256(ip), 64);
    return sha256(op);
  }
  const MD5_S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
  const MD5_K = new Int32Array(64);
  for (let i = 0; i < 64; i++) MD5_K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0;
  function md5(data) {
    const l = data.length, n = (((l + 8) >>> 6) + 1) * 64, buf = new Uint8Array(n);
    buf.set(data); buf[l] = 0x80;
    const dv = new DataView(buf.buffer), bits = l * 8;
    dv.setUint32(n - 8, bits >>> 0, true); dv.setUint32(n - 4, Math.floor(bits / 4294967296), true);
    let a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476;
    const M = new Int32Array(16);
    for (let off = 0; off < n; off += 64) {
      for (let j = 0; j < 16; j++) M[j] = dv.getInt32(off + j * 4, true);
      let A = a0, B = b0, C = c0, D = d0;
      for (let i = 0; i < 64; i++) {
        let F, g;
        if (i < 16) { F = (B & C) | (~B & D); g = i; }
        else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
        else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
        else { F = C ^ (B | ~D); g = (7 * i) % 16; }
        F = (F + A + MD5_K[i] + M[g]) | 0;
        A = D; D = C; C = B;
        B = (B + ((F << MD5_S[i]) | (F >>> (32 - MD5_S[i])))) | 0;
      }
      a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
    }
    const out = new Uint8Array(16), odv = new DataView(out.buffer);
    odv.setInt32(0, a0, true); odv.setInt32(4, b0, true); odv.setInt32(8, c0, true); odv.setInt32(12, d0, true);
    return out;
  }

  // ------------------------------------------------------------------
  // Byte & teks (Apps Script memakai Byte[] bertanda -128..127)
  // ------------------------------------------------------------------
  const enc = new TextEncoder(), dec = new TextDecoder();
  function keU8(v) {
    if (typeof v === 'string') return enc.encode(v);
    if (v instanceof Uint8Array) return v;
    if (v instanceof Int8Array) return new Uint8Array(v.buffer, v.byteOffset, v.length);
    const u = new Uint8Array(v.length);
    for (let i = 0; i < v.length; i++) u[i] = v[i] & 0xff;
    return u;
  }
  const keBertanda = (u8) => Array.from(u8, (b) => (b > 127 ? b - 256 : b));          // untuk hasil digest (kecil)
  const keI8 = (u8) => new Int8Array(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.length));
  function b64Enc(u8) {
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function b64Dec(s) {
    const bin = atob(String(s).replace(/[\r\n\s]/g, ''));
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  function uuid() {
    if (root.crypto && root.crypto.randomUUID) return root.crypto.randomUUID();
    const b = new Uint8Array(16);
    if (root.crypto && root.crypto.getRandomValues) root.crypto.getRandomValues(b); else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    const h = Array.from(b, (x) => (x < 16 ? '0' : '') + x.toString(16)).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }

  // Utilities.formatDate untuk Asia/Jakarta (UTC+7, tanpa musim panas)
  const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dua = (n) => (n < 10 ? '0' : '') + n;
  function formatDate(d, tz, pola) {
    const t = new Date(new Date(d).getTime() + 7 * 3600000);
    let out = '', i = 0;
    while (i < pola.length) {
      if (pola[i] === "'") { const j = pola.indexOf("'", i + 1); out += pola.slice(i + 1, j < 0 ? pola.length : j); i = j < 0 ? pola.length : j + 1; continue; }
      const sisa = pola.slice(i);
      const tok = ['yyyy', 'MMM', 'MM', 'dd', 'HH', 'mm', 'ss'].find((x) => sisa.startsWith(x));
      if (tok) {
        out += { yyyy: t.getUTCFullYear(), MMM: BULAN[t.getUTCMonth()], MM: dua(t.getUTCMonth() + 1), dd: dua(t.getUTCDate()), HH: dua(t.getUTCHours()), mm: dua(t.getUTCMinutes()), ss: dua(t.getUTCSeconds()) }[tok];
        i += tok.length;
      } else { out += pola[i]; i++; }
    }
    return out;
  }

  // ------------------------------------------------------------------
  // "Dunia": isi Sheets, Drive, Script Properties milik satu pengunjung
  // ------------------------------------------------------------------
  function duniaBaru() { return { v: 1, ss: {}, props: {}, folders: {}, files: {}, triggers: [], seq: 0, cache: {} }; }
  const idBaru = (dunia, p) => p + uuid().replace(/-/g, '').slice(0, 20) + (++dunia.seq);

  function kemasSel(v) { return v instanceof Date ? { $d: v.getTime() } : v; }
  function bukaSel(v) { return v && typeof v === 'object' && '$d' in v ? new Date(v.$d) : v; }
  /** Ubah dunia menjadi teks JSON. Berkas besar tidak ikut disimpan (anggaran byte). */
  function kemasDunia(dunia, anggaran) {
    let sisa = anggaran === undefined ? 1500000 : anggaran;
    const ss = {};
    Object.keys(dunia.ss).forEach((id) => {
      const s = dunia.ss[id], lembar = {};
      Object.keys(s.lembar).forEach((n) => { const sh = s.lembar[n]; lembar[n] = { data: sh.data.map((r) => (r ? r.map(kemasSel) : r)), teks: sh.teks, maks: sh.maks }; });
      ss[id] = { id: s.id, nama: s.nama, urutan: s.urutan, lembar };
    });
    const files = {};
    Object.keys(dunia.files).sort((a, b) => (dunia.files[a].created || 0) - (dunia.files[b].created || 0)).forEach((id) => {
      const f = dunia.files[id], o = Object.assign({}, f);
      delete o.bytes;
      if (f.bytes && !f.trashed && f.bytes.length <= sisa) { o.b64 = b64Enc(keU8(f.bytes)); sisa -= f.bytes.length; }
      else if (f.bytes && !f.trashed) o.hilang = true;
      files[id] = o;
    });
    return JSON.stringify({ v: dunia.v, ss, props: dunia.props, folders: dunia.folders, files, triggers: dunia.triggers, seq: dunia.seq });
  }
  function bukaDunia(teks) {
    const o = JSON.parse(teks);
    if (!o || o.v !== 1) return null;
    const d = duniaBaru();
    Object.keys(o.ss || {}).forEach((id) => {
      const s = o.ss[id], lembar = {};
      Object.keys(s.lembar).forEach((n) => { const sh = s.lembar[n]; lembar[n] = { nama: n, data: sh.data.map((r) => (r ? r.map(bukaSel) : r)), teks: sh.teks || {}, maks: sh.maks || 1000 }; });
      d.ss[id] = { id: s.id, nama: s.nama, urutan: s.urutan, lembar };
    });
    d.props = o.props || {}; d.folders = o.folders || {}; d.triggers = o.triggers || []; d.seq = o.seq || 0;
    Object.keys(o.files || {}).forEach((id) => {
      const f = Object.assign({}, o.files[id]);
      if (f.b64) { f.bytes = keI8(b64Dec(f.b64)); delete f.b64; } else f.bytes = f.bytes || new Int8Array(0);
      d.files[id] = f;
    });
    return d;
  }

  // ------------------------------------------------------------------
  // Layanan Apps Script (setiap eksekusi mendapat set baru, seperti GAS)
  // ------------------------------------------------------------------
  function buatLayanan(dunia, catat) {
    let pegangLock = false;

    // ---- Spreadsheet ----
    function ubahNilai(sh, kol, v) {
      if (v === null || v === undefined) return '';
      if (v instanceof Date) return new Date(v.getTime());
      if (typeof v === 'boolean' || typeof v === 'number') return v;
      const s = String(v);
      if (s.charAt(0) === "'") return { text: s.slice(1) };
      if (sh.teks[kol]) return s;
      if (/^-?\d+(\.\d+)?$/.test(s) && s.length < 16) return Number(s);
      return s;
    }
    function rentang(sh, r, c, nr, nc) {
      const rg = {
        getValues: () => {
          const out = [];
          for (let i = 0; i < nr; i++) {
            const row = [], src = sh.data[r - 1 + i];
            for (let j = 0; j < nc; j++) {
              let v = src ? src[c - 1 + j] : '';
              if (v === undefined || v === null) v = '';
              if (v && typeof v === 'object' && 'text' in v) v = v.text;
              if (v instanceof Date) v = new Date(v.getTime());
              row.push(v);
            }
            out.push(row);
          }
          return out;
        },
        setValues: (vals) => {
          if (vals.length !== nr || vals.some((row) => row.length !== nc)) throw new Error('The number of rows or columns in the data does not match the range.');
          for (let i = 0; i < nr; i++) {
            if (!sh.data[r - 1 + i]) sh.data[r - 1 + i] = [];
            for (let j = 0; j < nc; j++) {
              const v = vals[i][j];
              if (typeof v === 'string' && v.length > 50000) throw new Error('Your input contains more than the maximum of 50000 characters in a single cell.');
              sh.data[r - 1 + i][c - 1 + j] = ubahNilai(sh, c - 1 + j, v);
            }
          }
          return rg;
        },
        setNumberFormat: (f) => { if (f === '@') for (let j = 0; j < nc; j++) sh.teks[c - 1 + j] = true; return rg; },
        clearContent: () => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) if (sh.data[r - 1 + i]) sh.data[r - 1 + i][c - 1 + j] = ''; return rg; },
        setFontWeight: () => rg, setBackground: () => rg, setFontColor: () => rg
      };
      return rg;
    }
    function lembarApi(s, sh) {
      const api = {
        getName: () => sh.nama,
        setName: (n) => { delete s.lembar[sh.nama]; s.urutan[s.urutan.indexOf(sh.nama)] = n; sh.nama = n; s.lembar[n] = sh; return api; },
        getLastRow: () => { for (let r = sh.data.length - 1; r >= 0; r--) if (sh.data[r] && sh.data[r].some((v) => v !== '' && v !== null && v !== undefined)) return r + 1; return 0; },
        getLastColumn: () => sh.data.reduce((m, row) => { let last = 0; (row || []).forEach((v, i) => { if (v !== '' && v !== null && v !== undefined) last = i + 1; }); return Math.max(m, last); }, 0),
        getMaxRows: () => Math.max(sh.maks, sh.data.length),
        getDataRange: () => rentang(sh, 1, 1, Math.max(api.getLastRow(), 1), Math.max(api.getLastColumn(), 1)),
        getRange: (r, c, nr, nc) => rentang(sh, r, c, nr || 1, nc || 1),
        appendRow: (row) => { rentang(sh, api.getLastRow() + 1, 1, 1, row.length).setValues([row]); return api; },
        deleteRow: (r) => api.deleteRows(r, 1),
        deleteRows: (r, n) => {
          const maks = api.getMaxRows();
          if (r < 2 || r + n - 1 > maks) throw new Error('Those rows are out of bounds.');
          if (maks - n < 2) throw new Error('Sorry, it is not possible to delete all non-frozen rows.');
          sh.data.splice(r - 1, n); sh.maks = maks - n; return api;
        },
        insertRowsAfter: (r, n) => { sh.maks = api.getMaxRows() + n; return api; },
        setFrozenRows: () => api, autoResizeColumns: () => api
      };
      return api;
    }
    function ssApi(s) {
      const api = {
        getId: () => s.id, getName: () => s.nama, getUrl: () => 'https://docs.google.com/spreadsheets/d/' + s.id,
        getSheetByName: (n) => (s.lembar[n] ? lembarApi(s, s.lembar[n]) : null),
        getSheets: () => s.urutan.filter((n) => s.lembar[n]).map((n) => lembarApi(s, s.lembar[n])),
        insertSheet: (n) => { s.lembar[n] = { nama: n, data: [], teks: {}, maks: 1000 }; s.urutan.push(n); return lembarApi(s, s.lembar[n]); },
        setSpreadsheetTimeZone: () => api
      };
      return api;
    }

    // ---- Drive ----
    const iter = (arr) => { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; };
    function folderApi(f) {
      return {
        getId: () => f.id, getName: () => f.name, getUrl: () => 'https://drive.google.com/drive/folders/' + f.id, isTrashed: () => !!f.trashed, setTrashed: (t) => { f.trashed = !!t; },
        getFoldersByName: (n) => iter(Object.values(dunia.folders).filter((x) => x.parentId === f.id && x.name === n && !x.trashed).map(folderApi)),
        createFolder: (n) => buatFolder(n, f.id),
        createFile: (b) => {
          const id = idBaru(dunia, 'F');
          dunia.files[id] = { id, name: b.getName() || 'berkas', bytes: keI8(keU8(b.getBytes())), type: b.getContentType() || 'application/octet-stream', viewType: b._lihat || '', parentId: f.id, sharing: 'PRIVATE', created: Date.now(), trashed: false };
          return fileApi(dunia.files[id]);
        },
        getFiles: () => iter(Object.values(dunia.files).filter((x) => x.parentId === f.id && !x.trashed).map(fileApi))
      };
    }
    function buatFolder(n, parentId) { const id = idBaru(dunia, 'D'); dunia.folders[id] = { id, name: n, parentId, trashed: false }; return folderApi(dunia.folders[id]); }
    function fileApi(x) {
      return {
        getId: () => x.id, getName: () => x.name, isTrashed: () => !!x.trashed,
        moveTo: (folder) => { x.parentId = folder.getId(); return fileApi(x); },
        setSharing: (a) => { x.sharing = a; },
        getBlob: () => blob(x.bytes, x.type, x.name),
        makeCopy: (name, folder) => { const id = idBaru(dunia, 'F'); dunia.files[id] = Object.assign({}, x, { id, name, parentId: folder.getId(), created: Date.now(), bytes: new Int8Array(0) }); return fileApi(dunia.files[id]); },
        setTrashed: (t) => { x.trashed = !!t; }, getDateCreated: () => new Date(x.created)
      };
    }
    function blob(bytes, type, name) {
      const u8 = keU8(bytes || []);
      const b = {
        getBytes: () => keI8(u8), getContentType: () => type, getName: () => name, getDataAsString: () => dec.decode(u8),
        setName: (n) => { name = n; return b; },
        // Konversi HTML → PDF tidak tersedia di browser: isi HTML disimpan apa adanya dan ditampilkan sebagai halaman.
        getAs: (t) => { const hasil = blob(u8, t, String(name || 'berkas').replace(/\.[^.]+$/, '') + '.pdf'); hasil._lihat = type === 'text/html' ? 'text/html' : ''; return hasil; }
      };
      return b;
    }

    // ---- Cache & Properties ----
    const cache = {
      get: (k) => { const e = dunia.cache[k]; if (!e || e.exp < Date.now()) return null; return e.v; },
      put: (k, v, ttl) => { if (String(v).length > 100000) throw new Error('Argument too large: value'); dunia.cache[k] = { v: String(v), exp: Date.now() + (ttl || 600) * 1000 }; },
      getAll: (keys) => { const o = {}; keys.forEach((k) => { const v = cache.get(k); if (v !== null) o[k] = v; }); return o; },
      putAll: (m, ttl) => { Object.keys(m).forEach((k) => cache.put(k, m[k], ttl)); },
      remove: (k) => { delete dunia.cache[k]; }
    };
    const props = {
      getProperties: () => Object.assign({}, dunia.props),
      getProperty: (k) => (k in dunia.props ? dunia.props[k] : null),
      setProperty: (k, v) => { dunia.props[k] = String(v); return props; },
      setProperties: (o) => { Object.keys(o).forEach((k) => { dunia.props[k] = String(o[k]); }); return props; },
      deleteProperty: (k) => { delete dunia.props[k]; return props; }
    };
    const pemicu = (fn) => {
      const t = { fn };
      const c = { timeBased: () => c, everyMinutes: () => c, everyDays: () => c, atHour: () => c, onWeekDay: () => c, create: () => { dunia.triggers.push(t); return { getHandlerFunction: () => fn }; } };
      return c;
    };

    return {
      SpreadsheetApp: {
        openById: (id) => { if (!dunia.ss[id]) throw new Error('Spreadsheet tidak ditemukan (demo hanya punya satu database).'); return ssApi(dunia.ss[id]); },
        create: (nama) => {
          const id = idBaru(dunia, 'S');
          dunia.ss[id] = { id, nama, urutan: [], lembar: {} };
          const api = ssApi(dunia.ss[id]); api.insertSheet('Sheet1');
          dunia.files[id] = { id, name: nama, bytes: new Int8Array(0), type: 'sheet', parentId: null, sharing: 'PRIVATE', created: Date.now(), trashed: false };
          return api;
        }
      },
      DriveApp: {
        createFolder: (n) => buatFolder(n, null),
        getFolderById: (id) => { if (!dunia.folders[id]) throw new Error('Folder tidak ditemukan'); return folderApi(dunia.folders[id]); },
        getFileById: (id) => { if (!dunia.files[id]) throw new Error('Berkas tidak ditemukan'); return fileApi(dunia.files[id]); },
        getStorageUsed: () => Object.values(dunia.files).reduce((a, f) => a + (f.trashed ? 0 : (f.bytes ? f.bytes.length : 0)), 0),
        getStorageLimit: () => 15 * 1024 * 1024 * 1024,
        Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' }, Permission: { VIEW: 'VIEW' }
      },
      CacheService: { getScriptCache: () => cache },
      PropertiesService: { getScriptProperties: () => props },
      LockService: {
        getScriptLock: () => ({
          tryLock: () => { if (pegangLock) throw new Error('Lock bersarang'); pegangLock = true; return true; },
          waitLock: () => { pegangLock = true; },
          releaseLock: () => { pegangLock = false; }
        })
      },
      Utilities: {
        getUuid: uuid,
        DigestAlgorithm: { SHA_256: 'sha256', MD5: 'md5' }, Charset: { UTF_8: 'utf8' },
        computeDigest: (alg, v) => keBertanda(alg === 'md5' ? md5(keU8(v)) : sha256(keU8(v))),
        computeHmacSha256Signature: (v, k) => keBertanda(hmacSha256(keU8(k), keU8(v))),
        base64Encode: (v) => b64Enc(keU8(v)),
        base64EncodeWebSafe: (v) => b64Enc(keU8(v)).replace(/\+/g, '-').replace(/\//g, '_'),
        base64Decode: (s) => keI8(b64Dec(s)),
        base64DecodeWebSafe: (s) => { let t = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (t.length % 4) t += '='; return keI8(b64Dec(t)); },
        newBlob: (v, type, name) => blob(typeof v === 'string' ? enc.encode(v) : v, type, name),
        formatDate, sleep: () => {}
      },
      ContentService: { createTextOutput: (s) => ({ _c: s, setMimeType() { return this; }, getContent() { return this._c; } }), MimeType: { JSON: 'json' } },
      UrlFetchApp: { fetch: () => ({ getResponseCode: () => 400, getContentText: () => '{"error":"tidak tersedia di demo"}' }) },
      Session: { getEffectiveUser: () => ({ getEmail: () => 'pemilik.demo@example.com' }) },
      ScriptApp: {
        getProjectTriggers: () => dunia.triggers.map((t) => ({ getHandlerFunction: () => t.fn, _t: t })),
        deleteTrigger: (h) => { dunia.triggers = dunia.triggers.filter((t) => t !== h._t); },
        newTrigger: pemicu, WeekDay: { SUNDAY: 'SUNDAY' }
      },
      Logger: { log: (s) => catat.push(String(s)) },
      console: { log: (...a) => catat.push(a.join(' ')), info: (...a) => catat.push(a.join(' ')), warn: (...a) => catat.push('PERINGATAN ' + a.join(' ')), error: (...a) => catat.push('GALAT ' + a.join(' ')) }
    };
  }

  /** Server: setiap panggilan = satu eksekusi baru Kode.gs (variabel global direset seperti di Apps Script). */
  function buatServer(dunia, pabrik) {
    function exec(fn, arg) {
      const catat = [];
      const gas = pabrik(buatLayanan(dunia, catat));
      if (typeof gas[fn] !== 'function') throw new Error('Fungsi ' + fn + ' tidak ada');
      return { hasil: gas[fn](arg), log: catat };
    }
    return {
      exec,
      post: (body) => JSON.parse(exec('doPost', { postData: { contents: body } }).hasil.getContent()),
      get: (params) => JSON.parse(exec('doGet', { parameter: params || {} }).hasil.getContent())
    };
  }

  root.PLDemoInti = { sha256, hmacSha256, md5, keU8, b64Enc, b64Dec, formatDate, duniaBaru, kemasDunia, bukaDunia, buatServer };

  // ==================================================================
  // Bagian browser: memuat dunia, mencegat fetch/XHR, GPS simulasi
  // ==================================================================
  if (typeof window === 'undefined' || !window.document || root !== window) return;

  const KUNCI_DUNIA = 'physicslearn_demo_dunia_v2';                // v2: akun demo.guru / demo.siswa1 / demo.siswa2
  const KUNCI_GPS = 'physicslearn_demo_gps';
  const URL_SERVER = 'https://script.google.com/macros/s/PhysicsLearnDemoLokal/exec';
  const LAB = { lat: -6.2, lng: 106.8166 };                       // titik "Lab Fisika (Demo)" pada data demo
  const simpanLokal = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };
  const bacaLokal = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const hapusLokal = (k) => { try { localStorage.removeItem(k); } catch (e) { /* abaikan */ } };

  let dunia = null, tundaSimpan = null;
  function simpanSekarang() {
    tundaSimpan = null;
    if (!dunia) return false;
    let ok = simpanLokal(KUNCI_DUNIA, kemasDunia(dunia, 1500000));
    if (!ok) ok = simpanLokal(KUNCI_DUNIA, kemasDunia(dunia, 0));     // penyimpanan penuh: simpan tanpa isi berkas
    return ok;
  }
  function jadwalkanSimpan() { if (!tundaSimpan) tundaSimpan = setTimeout(simpanSekarang, 250); }
  window.addEventListener('pagehide', () => { if (tundaSimpan) { clearTimeout(tundaSimpan); simpanSekarang(); } });

  // Data dari versi lama (akun guru.demo) dibuang sekali, beserta sesi masuk lamanya.
  if (bacaLokal('physicslearn_demo_dunia_v1') !== null) {
    hapusLokal('physicslearn_demo_dunia_v1');
    try { Object.keys(localStorage).filter((k) => /^(pl_|pl:|pld_|pld:)/.test(k)).forEach(hapusLokal); } catch (e) { /* abaikan */ }
  }
  try { const t = bacaLokal(KUNCI_DUNIA); if (t) dunia = bukaDunia(t); } catch (e) { dunia = null; }
  const pabrik = window.__PL_GAS_PABRIK;
  let server;
  if (!dunia || !dunia.props.SPREADSHEET_ID) {
    dunia = duniaBaru();
    server = buatServer(dunia, pabrik);
    server.exec('demoLokalSiapkan_');
    simpanSekarang();
  } else server = buatServer(dunia, pabrik);

  // ---- URL berkas Drive → URL lokal (blob/data) ----
  const urlLokal = {};
  function urlBerkas(id, gambarKecil) {
    const f = dunia.files[id];
    if (!f || f.trashed || !f.bytes || !f.bytes.length) return '';
    const tipe = f.viewType || f.type || 'application/octet-stream';
    if (gambarKecil && !/^image\//.test(tipe)) return '';
    if (/^image\//.test(tipe) && f.bytes.length < 400000) return 'data:' + tipe + ';base64,' + b64Enc(keU8(f.bytes));
    if (!urlLokal[id]) urlLokal[id] = URL.createObjectURL(new Blob([keU8(f.bytes)], { type: tipe }));
    return urlLokal[id];
  }
  const POLA_DRIVE = /https:\/\/drive\.google\.com\/(thumbnail\?id=|file\/d\/|uc\?export=download&id=)([A-Za-z0-9_-]+)[^"'\s\\)]*/g;
  const lokalkan = (teks) => String(teks).replace(POLA_DRIVE, (m, jenis, id) => urlBerkas(id, jenis === 'thumbnail?id=') || (jenis === 'thumbnail?id=' ? '' : m));
  window.PLDemoLokalkan = lokalkan;

  /** Satu permintaan API seperti di server sungguhan, plus jeda kecil agar terasa wajar. */
  function layani(metode, url, body) {
    let json;
    try {
      if (metode === 'GET') {
        const q = {}; new URL(url).searchParams.forEach((v, k) => { q[k] = v; });
        json = server.get(q);
      } else json = server.post(body || '{}');
    } catch (e) {
      json = { success: false, message: 'Galat server demo: ' + (e && e.message ? e.message : e) };
    }
    jadwalkanSimpan();
    let teks = lokalkan(JSON.stringify(json));
    if (window.PL_DEMO_TANPA_IFRAME) {
      // Halaman ini tidak boleh menyematkan situs lain: tampilkan tautan simulasi, bukan bingkai.
      teks = teks.replace(/"embed_url":"(https:\/\/(?!drive\.google\.com)[^"]*)"/g, '"embed_url":""');
    }
    return teks;
  }
  const tunda = (ms) => new Promise((r) => setTimeout(r, ms));
  const cocok = (u) => typeof u === 'string' && u.indexOf(URL_SERVER) === 0;

  const fetchAsli = window.fetch ? window.fetch.bind(window) : null;
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (!cocok(url)) return fetchAsli(input, init);
    const metode = ((init && init.method) || 'GET').toUpperCase();
    const body = init && typeof init.body === 'string' ? init.body : '';
    await tunda(90 + Math.random() * 140);
    if (init && init.signal && init.signal.aborted) throw new DOMException('Dibatalkan', 'AbortError');
    return new Response(layani(metode, url, body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  const XHRAsli = window.XMLHttpRequest;
  function XHRDemo() { this._asli = null; this.upload = { onprogress: null }; this.readyState = 0; this.status = 0; this.responseText = ''; this.timeout = 0; this._h = {}; }
  XHRDemo.prototype.open = function (m, u) {
    this._m = String(m).toUpperCase(); this._u = u;
    if (!cocok(u)) { this._asli = new XHRAsli(); const self = this; ['onload', 'onerror', 'ontimeout'].forEach((ev) => { self._asli[ev] = (e) => { self.status = self._asli.status; self.responseText = self._asli.responseText; if (self[ev]) self[ev](e); }; }); this._asli.open.apply(this._asli, arguments); }
    this.readyState = 1;
  };
  XHRDemo.prototype.setRequestHeader = function (k, v) { if (this._asli) this._asli.setRequestHeader(k, v); };
  XHRDemo.prototype.abort = function () { if (this._asli) this._asli.abort(); this._batal = true; };
  XHRDemo.prototype.send = function (body) {
    if (this._asli) { this._asli.timeout = this.timeout; if (this.upload.onprogress) this._asli.upload.onprogress = this.upload.onprogress; return this._asli.send(body); }
    const self = this, total = (body && body.length) || 1;
    let langkah = 0;
    const jalan = () => {
      if (self._batal) return;
      langkah++;
      if (self.upload.onprogress) self.upload.onprogress({ lengthComputable: true, loaded: Math.min(total, Math.round(total * langkah / 6)), total });
      if (langkah < 6) return setTimeout(jalan, 110);
      self.responseText = layani(self._m, self._u, body);
      self.status = 200; self.readyState = 4;
      if (self.onload) self.onload({});
    };
    setTimeout(jalan, 80);
  };
  window.XMLHttpRequest = XHRDemo;

  // ---- GPS simulasi: lokasi asli tidak dibaca sama sekali ----
  const modeGps = () => (bacaLokal(KUNCI_GPS) === 'luar' ? 'luar' : 'lab');
  function posisi() {
    const j = () => (Math.random() - 0.5) * 0.00008;
    const luar = modeGps() === 'luar';
    return { coords: { latitude: LAB.lat + (luar ? 0.0036 : 0) + j(), longitude: LAB.lng + j(), accuracy: Math.round(8 + Math.random() * 7), altitude: null, altitudeAccuracy: null, heading: null, speed: null }, timestamp: Date.now() };
  }
  const gpsPalsu = {
    getCurrentPosition: (ok) => { setTimeout(() => ok(posisi()), 450); },
    watchPosition: (ok) => { const id = setInterval(() => ok(posisi()), 3000); setTimeout(() => ok(posisi()), 300); return id; },
    clearWatch: (id) => clearInterval(id)
  };
  try { Object.defineProperty(navigator, 'geolocation', { value: gpsPalsu, configurable: true }); } catch (e) { /* abaikan */ }

  // ---- Gambar/bingkai yang dibangun langsung dari ID Drive di tampilan ----
  function rapikan(el) {
    ['src', 'href'].forEach((a) => {
      const v = el.getAttribute && el.getAttribute(a);
      if (v && v.indexOf('drive.google.com') > -1) { const baru = lokalkan(v); if (baru !== v) el.setAttribute(a, baru); }
    });
  }
  new MutationObserver((daftar) => {
    daftar.forEach((m) => {
      if (m.type === 'attributes') rapikan(m.target);
      m.addedNodes && m.addedNodes.forEach((n) => { if (n.nodeType === 1) { rapikan(n); n.querySelectorAll && n.querySelectorAll('img,iframe,a,link').forEach(rapikan); } });
    });
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'href'] });

  window.PLDemo = {
    URL_SERVER,
    gps: { mode: modeGps, atur: (m) => simpanLokal(KUNCI_GPS, m === 'luar' ? 'luar' : 'lab') },
    /** Hapus semua data demo di browser ini lalu muat ulang dengan data contoh baru. */
    aturUlang: () => {
      if (tundaSimpan) clearTimeout(tundaSimpan);
      tundaSimpan = null;
      try { Object.keys(localStorage).filter((k) => /^(pl_|pl:|pld_|pld:|physicslearn_demo_dunia)/.test(k)).forEach(hapusLokal); } catch (e) { /* abaikan */ }
      try { Object.keys(sessionStorage).filter((k) => /^(pl_|pld_)/.test(k)).forEach((k) => sessionStorage.removeItem(k)); } catch (e) { /* abaikan */ }
      dunia = null;
      location.hash = '#/masuk';
      location.reload();
    },
    tersimpan: () => bacaLokal(KUNCI_DUNIA) !== null
  };
})(typeof window !== 'undefined' ? window : globalThis);

/* =====================================================================
 * Panel "Akun & data demo" — tab "DEMO" di tepi layar.
 * Masuk cepat (guru/siswa), simulasi lokasi GPS, saran yang bisa dicoba,
 * dan atur ulang data. Memakai App/API/UI dari aplikasi asli.
 * ===================================================================== */
function pasangPanelDemo() {
  'use strict';
  if (!window.PLDemo || !window.App || !window.API || document.querySelector('.demo-tab')) return;
  const esc = (s) => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ik = (n) => (window.ikon ? window.ikon(n) : '');

  const SARAN = {
    guru: [
      ['radar', 'Sesi & Absensi', 'Buka sesi di "Lab Fisika (Demo)". Lokasi GPS disimulasikan.', '#/g/sesi'],
      ['timer', 'Koreksi uraian', 'Ujian → Ulangan Harian 1 → nilai jawaban uraian.', '#/g/ujian'],
      ['clipboard', 'Nilai tugas', 'Laporan Praktikum Archimedes punya jawaban yang menunggu nilai.', '#/g/tugas'],
      ['barChart', 'Laporan', 'Grafik dan rekap nilai per kelas.', '#/g/laporan'],
      ['star', 'Tema warna', 'Ganti warna aplikasi: hanya berlaku di browser Anda.', '#/g/pengaturan?tab=tema']
    ],
    siswa: [
      ['checkCircle', 'Absen Hadir', 'Muncul di beranda setelah guru membuka sesi.', '#/beranda'],
      ['timer', 'Latihan', 'Kerjakan "Latihan Gelombang & Optik".', '#/ujian'],
      ['upload', 'Unggah tugas', 'LKPD 3 – Teori Kinetik Gas belum dikumpulkan.', '#/tugas'],
      ['user', 'Rapor', 'Nilai, kehadiran, dan progres di Profil.', '#/profil']
    ]
  };

  const tab = document.createElement('button');
  tab.type = 'button'; tab.className = 'demo-tab'; tab.setAttribute('aria-controls', 'demo-laci'); tab.setAttribute('aria-expanded', 'false');
  tab.innerHTML = '<span>DEMO</span>';
  const laci = document.createElement('aside');
  laci.id = 'demo-laci'; laci.className = 'demo-laci'; laci.setAttribute('aria-label', 'Panel demo'); laci.hidden = true;
  const tirai = document.createElement('div');
  tirai.className = 'demo-tirai'; tirai.hidden = true;
  document.body.appendChild(tirai); document.body.appendChild(laci); document.body.appendChild(tab);

  let yakinReset = false;
  function akunDemo() { return (window.App.cfg && window.App.cfg.demo && window.App.cfg.demo.akun) || []; }
  function sandiDemo() { const d = window.App.cfg && window.App.cfg.demo; return (d && d.sandi) || ((akunDemo()[0] || {}).password) || 'demo1234'; }
  function render() {
    const me = window.App.me, akun = akunDemo(), gps = window.PLDemo.gps.mode();
    const peran = me ? me.peran : '';
    laci.innerHTML =
      '<div class="demo-kepala"><div><span class="pill pill-warn">Mode demo</span><h2>Akun &amp; data demo</h2></div><button type="button" class="btn-ikon" data-tutup aria-label="Tutup panel demo">' + ik('x') + '</button></div>' +
      '<p class="demo-info">Semua data di sini contoh dan <b>tersimpan hanya di browser ini</b>. Tidak terhubung ke server Google atau data sekolah mana pun.</p>' +
      '<section class="demo-blok"><h3 class="label-caps">Akun demo · klik untuk masuk</h3>' +
      '<p class="demo-kecil">Semua akun memakai sandi <code class="mono">' + esc(sandiDemo()) + '</code>.</p>' +
      (me ? '<p class="demo-kecil">Sedang masuk sebagai <b>' + esc(me.nama) + '</b> (' + esc(me.peran) + ').</p>' : '') +
      (akun.length ? akun.map((a, i) => '<button type="button" class="demo-akun' + (me && me.username === a.username ? ' aktif' : '') + '" data-akun="' + i + '"><span class="ikon-bulat">' + ik(a.peran === 'guru' ? 'school' : 'user') + '</span>' +
        '<span class="demo-akun-isi"><b>' + esc(a.label) + '</b><small class="mono">' + esc(a.username) + ' · ' + esc(a.password) + '</small></span>' + ik('right') + '</button>').join('')
        : '<p class="demo-kecil">Memuat akun demo…</p>') + '</section>' +
      '<section class="demo-blok"><h3 class="label-caps">Lokasi GPS (simulasi)</h3>' +
      '<div class="demo-segmen" role="radiogroup" aria-label="Lokasi GPS simulasi">' +
      '<button type="button" role="radio" aria-checked="' + (gps === 'lab') + '" data-gps="lab"' + (gps === 'lab' ? ' class="aktif"' : '') + '>' + ik('pin') + 'Di lab</button>' +
      '<button type="button" role="radio" aria-checked="' + (gps === 'luar') + '" data-gps="luar"' + (gps === 'luar' ? ' class="aktif"' : '') + '>' + ik('radar') + 'Di luar (±400 m)</button></div>' +
      '<p class="demo-kecil">Pilih "Di luar" untuk melihat sesi atau absen ditolak karena di luar radius.</p></section>' +
      (peran ? '<section class="demo-blok"><h3 class="label-caps">Coba ini</h3><ul class="demo-saran">' + SARAN[peran].map((s) => '<li><a href="' + s[3] + '" data-saran>' + ik(s[0]) + '<span><b>' + esc(s[1]) + '</b><small>' + esc(s[2]) + '</small></span></a></li>').join('') + '</ul></section>' : '') +
      '<section class="demo-blok"><h3 class="label-caps">Data demo</h3>' +
      (yakinReset
        ? '<p class="demo-kecil">Semua perubahan Anda di demo ini akan hilang dan data contoh dimuat ulang.</p><div class="demo-baris"><button type="button" class="btn btn-ghost btn-kecil" data-batal>Batal</button><button type="button" class="btn btn-primary btn-kecil" data-reset-ya>Ya, atur ulang</button></div>'
        : '<button type="button" class="btn btn-ghost btn-kecil btn-penuh" data-reset>' + ik('refresh') + 'Atur ulang data demo</button>') +
      (window.PLDemo.tersimpan() ? '' : '<p class="demo-kecil">Browser ini tidak mengizinkan penyimpanan, jadi data demo kembali seperti semula setiap halaman dimuat ulang.</p>') +
      '</section>';
  }
  function buka() { yakinReset = false; render(); laci.hidden = false; tirai.hidden = false; tab.setAttribute('aria-expanded', 'true'); requestAnimationFrame(() => laci.classList.add('terbuka')); const t = laci.querySelector('[data-tutup]'); if (t) t.focus(); }
  function tutup() { laci.classList.remove('terbuka'); tab.setAttribute('aria-expanded', 'false'); tirai.hidden = true; setTimeout(() => { laci.hidden = true; }, 200); }

  async function masukSebagai(a) {
    const API = window.API, App = window.App;
    API.cache.bersihkan(false);
    API.sesi.token = '';
    try { localStorage.removeItem(window.PL_NS + 'me'); } catch (e) { /* abaikan */ }
    App.me = null;
    const r = await API.call('auth.login', { username: a.username, password: a.password });
    if (r.success) { tutup(); await App.setelahMasuk(r.data); }
    else if (window.UI) window.UI.toast(r.message || 'Gagal masuk.', 'error');
  }

  tab.addEventListener('click', () => (laci.hidden ? buka() : tutup()));
  tirai.addEventListener('click', tutup);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !laci.hidden) { tutup(); tab.focus(); } });
  laci.addEventListener('click', async (e) => {
    const t = e.target.closest('button, a');
    if (!t) return;
    if (t.matches('[data-tutup]')) return tutup();
    if (t.matches('[data-akun]')) { t.disabled = true; await masukSebagai(akunDemo()[Number(t.dataset.akun)]); t.disabled = false; return; }
    if (t.matches('[data-gps]')) { window.PLDemo.gps.atur(t.dataset.gps); render(); if (window.UI) window.UI.toast(t.dataset.gps === 'luar' ? 'GPS disimulasikan ±400 m dari lab.' : 'GPS disimulasikan di dalam lab.', 'info'); return; }
    if (t.matches('[data-saran]')) return tutup();
    if (t.matches('[data-reset]')) { yakinReset = true; return render(); }
    if (t.matches('[data-batal]')) { yakinReset = false; return render(); }
    if (t.matches('[data-reset-ya]')) { t.disabled = true; window.PLDemo.aturUlang(); }
  });
  window.addEventListener('hashchange', () => { if (!laci.hidden) render(); });
}
// Panel dipasang setelah semua skrip aplikasi dimuat (App, API, UI sudah ada).
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pasangPanelDemo);
else pasangPanelDemo();
