// Memeriksa seluruh jalur data sistem dan mencetak laporan ✔ / ⚠ / ✘:
//   Konfigurasi → Database → Backend → Model klasifikasi (AE-1) → Frontend (CORS) → Alur data
// Backend HARUS sudah berjalan (npm run dev, atau di Docker). Data uji dihapus lagi di akhir.
//
// Jalankan:  npm run cek:integrasi
// Opsional di .env (supaya pemeriksaan sisi dashboard ikut berjalan):
//   CEK_NAMA_PENGGUNA=...   CEK_KATA_SANDI=...   (akun admin atau superadmin yang sudah ada)
//   CEK_BASE_URL=http://localhost:3000            (kalau backend tidak di localhost:PORT)
//   CEK_FRONTEND_ORIGIN=http://localhost:5173     (kalau CORS_ORIGIN tidak diisi)
import 'dotenv/config';
import { pool } from '../src/db/pool.js';
import { klasifikasiIntent } from '../src/services/intent.js';

const BASE = (process.env.CEK_BASE_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, '');
const KUNCI = process.env.SERVICE_KEY;
const AWALAN = 'cek-integrasi';
const stempel = Date.now();
const laporan = [];
let kelompok = '';

const mulai = (nama) => { kelompok = nama; console.log(`\n${nama}`); };
function catat(status, nama, info = '') {
  laporan.push({ kelompok, status, nama });
  const tanda = { ok: '  ✔', peringatan: '  ⚠', gagal: '  ✘' }[status];
  console.log(`${tanda} ${nama}${info ? `  (${info})` : ''}`);
}
const ok = (nama, info) => catat('ok', nama, info);
const peringatan = (nama, info) => catat('peringatan', nama, info);
const gagal = (nama, info) => catat('gagal', nama, info);
const periksa = (kondisi, nama, info) => (kondisi ? ok(nama, info) : gagal(nama, info));

async function api(metode, jalur, { body, token, header } = {}) {
  try {
    const res = await fetch(`${BASE}${jalur}`, {
      method: metode,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...header,
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10_000),
    });
    const teks = await res.text();
    let data = null;
    try { data = teks ? JSON.parse(teks) : null; } catch { data = teks; }
    return { status: res.status, data, header: res.headers };
  } catch (err) {
    return { status: 0, data: null, galat: err.message };
  }
}
const layanan = { header: { 'X-Service-Key': KUNCI } };

// ---------------------------------------------------------------- 1. Konfigurasi
async function cekKonfigurasi() {
  mulai('1. Konfigurasi (.env)');
  const wajib = ['DB_HOST', 'DB_PORT', 'DB_USER', 'DB_PASSWORD', 'DB_NAME', 'JWT_RAHASIA', 'SERVICE_KEY'];
  const kosong = wajib.filter((n) => !process.env[n]);
  periksa(kosong.length === 0, 'Variabel wajib terisi', kosong.length ? `kosong: ${kosong.join(', ')}` : '');
  if (process.env.JWT_RAHASIA && process.env.JWT_RAHASIA.length < 32) peringatan('JWT_RAHASIA kurang panjang', 'disarankan ≥ 32 karakter');
  if (process.env.INTENT_API_URL) ok('INTENT_API_URL (model klasifikasi) diatur', process.env.INTENT_API_URL);
  else peringatan('INTENT_API_URL belum diatur', 'intent tidak akan diklasifikasi');
  if (process.env.CORS_ORIGIN) ok('CORS_ORIGIN diatur', process.env.CORS_ORIGIN);
  else peringatan('CORS_ORIGIN kosong', process.env.NODE_ENV === 'production' ? 'PRODUCTION: semua browser ditolak' : 'mode pengembangan: semua asal diizinkan');
  if (!process.env.MEDIA_BASE_URL) peringatan('MEDIA_BASE_URL belum diatur', 'bawaan /media dipakai untuk url_media');
}

// ---------------------------------------------------------------- 2. Database
const TABEL = ['pemilik', 'hewan', 'layanan', 'dokter', 'pengguna', 'booking', 'karyawan', 'barang', 'tagihan',
  'tagihan_item', 'percakapan', 'pesan', 'sesi_percakapan', 'lembur', 'rating_gmaps', 'rekam_medis'];
const KOLOM = [['pesan', 'intent'], ['pesan', 'intent_skor'], ['pesan', 'intent_diterima'], ['pesan', 'analisis_gambar'],
  ['pengguna', 'karyawan_id'], ['layanan', 'harga'], ['percakapan', 'chatbot_aktif']];

async function cekDatabase() {
  mulai('2. Database (PostgreSQL)');
  try {
    const { rows: [v] } = await pool.query('SELECT current_database() AS db, split_part(version(), \' \', 2) AS versi');
    ok('Terhubung', `${v.db}, PostgreSQL ${v.versi}`);
  } catch (err) {
    gagal('Tidak bisa terhubung ke database', err.message);
    return false;
  }
  const { rows: tabel } = await pool.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`);
  const ada = new Set(tabel.map((t) => t.table_name));
  const hilang = TABEL.filter((t) => !ada.has(t));
  periksa(hilang.length === 0, `Semua ${TABEL.length} tabel ada`, hilang.length ? `HILANG: ${hilang.join(', ')}` : '');
  const { rows: kol } = await pool.query(`SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'`);
  const adaKol = new Set(kol.map((k) => `${k.table_name}.${k.column_name}`));
  const kolHilang = KOLOM.filter(([t, k]) => !adaKol.has(`${t}.${k}`)).map(([t, k]) => `${t}.${k}`);
  periksa(kolHilang.length === 0, 'Kolom penting ada (intent, analisis_gambar, karyawan_id, ...)', kolHilang.length ? `HILANG: ${kolHilang.join(', ')}` : '');
  const { rows: [h] } = await pool.query(`SELECT
      (SELECT count(*)::int FROM dokter WHERE aktif) AS dokter,
      (SELECT count(*)::int FROM layanan WHERE aktif) AS layanan,
      (SELECT count(*)::int FROM pengguna WHERE aktif AND peran = 'superadmin') AS superadmin`).catch(() => ({ rows: [{}] }));
  periksa(h.dokter > 0, 'Ada dokter aktif', `${h.dokter ?? 0}`);
  periksa(h.layanan > 0, 'Ada layanan aktif', `${h.layanan ?? 0}`);
  if (!(h.superadmin > 0)) peringatan('Belum ada akun superadmin', 'buat dengan: npm run buat-pengguna');
  return true;
}

// ---------------------------------------------------------------- 3. Backend
async function cekBackend() {
  mulai(`3. Backend (${BASE})`);
  const h = await api('GET', '/health');
  if (h.status === 0) { gagal('Backend tidak bisa dihubungi', `${h.galat}. Sudah dijalankan? (npm run dev)`); return false; }
  periksa(h.status === 200 && h.data?.database === 'terhubung', '/health: server hidup dan terhubung ke database');
  const tanpa = await api('GET', '/api/pasien');
  periksa(tanpa.status === 401, 'Endpoint dashboard menolak akses tanpa login', `HTTP ${tanpa.status}`);
  const salah = await api('POST', '/api/chatbot/pesan', { body: {}, header: { 'X-Service-Key': 'salah' } });
  periksa(salah.status === 401, 'Endpoint chatbot menolak kunci layanan yang salah', `HTTP ${salah.status}`);
  return true;
}

// ---------------------------------------------------------------- 4. Model klasifikasi
async function cekModel() {
  mulai('4. Model klasifikasi intent (AE-1)');
  if (!process.env.INTENT_API_URL) { peringatan('Dilewati', 'INTENT_API_URL belum diatur'); return; }
  const t0 = Date.now();
  const sapa = await klasifikasiIntent('halo kak');
  const ms = Date.now() - t0;
  if (!sapa.tersedia) { gagal('Model tidak bisa dihubungi', sapa.alasan); return; }
  ok('Model menjawab', `${ms} ms`);
  periksa(typeof sapa.intent === 'string' && typeof sapa.skor === 'number' && typeof sapa.diterima === 'boolean',
    'Bentuk jawaban sesuai kontrak (intent, top_score, accepted)', `intent="${sapa.intent}", skor=${sapa.skor}`);
  if (ms > 1500) peringatan('Model lambat', `${ms} ms; batas waktu backend ${process.env.INTENT_TIMEOUT_MS || 3000} ms`);
  const admin = await klasifikasiIntent('saya mau bicara dengan admin');
  if (admin.tersedia && admin.intent === 'minta_admin' && admin.diterima) ok('"mau bicara dengan admin" dikenali sebagai minta_admin');
  else peringatan('"mau bicara dengan admin" tidak menjadi minta_admin', admin.tersedia ? `intent="${admin.intent}", diterima=${admin.diterima}` : admin.alasan);
}

// ---------------------------------------------------------------- 5. Frontend (CORS)
async function cekFrontend() {
  mulai('5. Frontend (CORS dan alamat)');
  const asal = (process.env.CORS_ORIGIN || process.env.CEK_FRONTEND_ORIGIN || '').split(',').map((a) => a.trim()).filter(Boolean);
  if (asal.length === 0) { peringatan('Dilewati', 'isi CORS_ORIGIN atau CEK_FRONTEND_ORIGIN dengan alamat frontend'); return; }
  for (const origin of asal) {
    const res = await fetch(`${BASE}/api/auth/masuk`, {
      method: 'OPTIONS',
      headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,authorization' },
    }).catch(() => null);
    const diizinkan = res?.headers.get('access-control-allow-origin');
    periksa(diizinkan === origin || diizinkan === '*', `Browser dari ${origin} diizinkan memanggil API`, diizinkan ?? 'tanpa header CORS');
  }
  const asing = await fetch(`${BASE}/api/auth/masuk`, {
    method: 'OPTIONS', headers: { Origin: 'https://situs-asing.example', 'Access-Control-Request-Method': 'POST' },
  }).catch(() => null);
  const bocor = asing?.headers.get('access-control-allow-origin');
  if (bocor === 'https://situs-asing.example' || bocor === '*') peringatan('Asal asing juga diizinkan', 'normal di mode pengembangan; di server isi CORS_ORIGIN');
  else ok('Asal yang tidak terdaftar ditolak');
}

// ---------------------------------------------------------------- 6. Alur data
const hariDepan = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(Date.now() + n * 86_400_000));

async function slotKosong(tanggal, jumlah) {
  const r = await api('GET', `/api/availability?service=vaksinasi&date=${tanggal}`, layanan);
  return (r.data?.slots ?? []).filter((s) => s.available).slice(0, jumlah).map((s) => s.time);
}

async function cekAlurData() {
  mulai('6. Alur data dari ujung ke ujung');
  const room = `${AWALAN}-${stempel}@s.whatsapp.net`;
  let token = null;
  if (process.env.CEK_NAMA_PENGGUNA && process.env.CEK_KATA_SANDI) {
    const l = await api('POST', '/api/auth/masuk', { body: { nama_pengguna: process.env.CEK_NAMA_PENGGUNA, kata_sandi: process.env.CEK_KATA_SANDI } });
    if (l.status === 200) { token = l.data.token; ok('Login dashboard berhasil', process.env.CEK_NAMA_PENGGUNA); } else gagal('Login dashboard gagal', `HTTP ${l.status}; periksa CEK_NAMA_PENGGUNA / CEK_KATA_SANDI`);
  } else peringatan('Sisi dashboard dilewati', 'isi CEK_NAMA_PENGGUNA dan CEK_KATA_SANDI di .env untuk memeriksanya');

  // a. WhatsApp → chatbot → backend → database (→ dashboard)
  const p = await api('POST', '/api/chatbot/pesan', { ...layanan, body: { room_id: room, nama_kontak: 'Cek Integrasi', pengirim: 'pelanggan', jenis: 'teks', isi: 'halo kak, mau tanya jadwal vaksin' } });
  periksa(p.status === 201, 'Chatbot → backend: pesan pelanggan tersimpan', `HTTP ${p.status}`);
  if (process.env.INTENT_API_URL) periksa(p.data?.intent != null, 'Pesan diklasifikasi model lalu intent-nya tersimpan', p.data?.intent ? `intent="${p.data.intent.nama}"` : 'intent kosong: model tidak menjawab');
  const s = await api('GET', `/api/chatbot/status/${encodeURIComponent(room)}`, layanan);
  periksa(s.status === 200 && s.data?.chatbot_aktif === true, 'Chatbot membaca status: chatbot aktif');
  const g = await api('POST', '/api/chatbot/pesan', { ...layanan, body: { room_id: room, pengirim: 'pelanggan', jenis: 'gambar', path_media: `media/${AWALAN}.jpg`, analisis_gambar: 'foto uji integrasi' } });
  periksa(g.status === 201, 'Pesan gambar (path dan analisis foto) tersimpan', `HTTP ${g.status}`);
  if (token) {
    const r = await api('GET', `/api/chat/${encodeURIComponent(room)}/pesan`, { token });
    const pesan = r.data?.pesan ?? [];
    periksa(r.status === 200 && pesan.some((x) => x.isi?.includes('jadwal vaksin')), 'Backend → dashboard: pesan muncul di riwayat chat', `${pesan.length} pesan`);
    periksa(pesan.some((x) => x.url_media?.endsWith(`${AWALAN}.jpg`)), 'Dashboard menerima url_media untuk gambar');
    const off = await api('PATCH', `/api/chat/${encodeURIComponent(room)}/chatbot`, { token, body: { aktif: false } });
    const st = await api('GET', `/api/chatbot/status/${encodeURIComponent(room)}`, layanan);
    periksa(off.status === 200 && st.data?.chatbot_aktif === false, 'Dashboard mematikan chatbot → chatbot melihat status mati');
  }

  // b. Booking dari chatbot → backend → dashboard
  const tanggal = hariDepan(13);
  const [slotA] = await slotKosong(tanggal, 2);
  if (!slotA) { peringatan('Alur booking dilewati', `tidak ada slot kosong pada ${tanggal}`); return room; }
  const b = await api('POST', '/api/bookings', {
    ...layanan,
    body: { idempotency_key: `${AWALAN}-${stempel}`, channel: 'whatsapp', owner_name: 'Cek Integrasi', owner_phone: '081200000000', pet_name: 'Cek Integrasi', pet_species: 'Kucing', service: 'vaksinasi', date: tanggal, time: slotA },
  });
  periksa(b.status === 201, 'Chatbot → backend: booking tersimpan', `HTTP ${b.status}${b.data?.booking_id ? `, ${b.data.booking_id}` : ''}`);
  const ulang = await api('POST', '/api/bookings', {
    ...layanan,
    body: { idempotency_key: `${AWALAN}-${stempel}`, channel: 'whatsapp', owner_name: 'Cek Integrasi', owner_phone: '081200000000', pet_name: 'Cek Integrasi', pet_species: 'Kucing', service: 'vaksinasi', date: tanggal, time: slotA },
  });
  periksa(ulang.status === 200 && ulang.data?.booking_id === b.data?.booking_id, 'Pengiriman ulang (idempotensi) tidak membuat booking ganda');
  if (token && b.data?.booking_id) {
    const d = await api('GET', `/api/booking/${b.data.booking_id}`, { token });
    periksa(d.status === 200 && d.data?.saluran === 'chatbot_whatsapp', 'Backend → dashboard: booking muncul dengan saluran chatbot', `HTTP ${d.status}`);
  }

  // c. Sesi percakapan (state alur booking)
  const roomSesi = `${AWALAN}-sesi-${stempel}@s.whatsapp.net`;
  const alamatSesi = `/api/chatbot/sesi/${encodeURIComponent(roomSesi)}`;
  await api('PATCH', alamatSesi, { ...layanan, body: { data: { nama_owner: 'Cek Integrasi' }, tahap: 'mengumpulkan_data' } });
  await api('PATCH', alamatSesi, { ...layanan, body: { tahap: 'tanya_umum' } });
  const sesi = await api('GET', alamatSesi, layanan);
  periksa(sesi.data?.sesi?.data?.nama_owner === 'Cek Integrasi' && sesi.data?.sesi?.tahap_sebelumnya === 'mengumpulkan_data',
    'Sesi percakapan: data draft bertahan saat pelanggan beralih topik');
  return room;
}

// ---------------------------------------------------------------- 7. Bersihkan data uji
async function bersihkan() {
  try {
    await pool.query(`DELETE FROM booking WHERE idempotency_key LIKE $1`, [`${AWALAN}-%`]);
    await pool.query(`DELETE FROM sesi_percakapan WHERE room_id LIKE $1`, [`${AWALAN}-%`]);
    await pool.query(`DELETE FROM percakapan WHERE room_id LIKE $1`, [`${AWALAN}-%`]);
    await pool.query(`DELETE FROM hewan h WHERE h.nama_hewan = 'Cek Integrasi'
      AND NOT EXISTS (SELECT 1 FROM booking WHERE hewan_id = h.id) AND NOT EXISTS (SELECT 1 FROM tagihan WHERE hewan_id = h.id)`);
    await pool.query(`DELETE FROM pemilik p WHERE p.nama_owner = 'Cek Integrasi' AND NOT EXISTS (SELECT 1 FROM hewan WHERE pemilik_id = p.id)`);
    console.log('\nData uji dihapus.');
  } catch (err) {
    console.log(`\n⚠ Data uji tidak sempat dibersihkan (${err.message}). Hapus manual: booking/percakapan berawalan "${AWALAN}".`);
  }
}

// ---------------------------------------------------------------- Jalankan
console.log('Pemeriksaan integrasi Clover Vet');
await cekKonfigurasi();
const dbOk = await cekDatabase();
const beOk = await cekBackend();
await cekModel();
await cekFrontend();
if (dbOk && beOk) { await cekAlurData(); await bersihkan(); } else console.log('\nAlur data dilewati karena database atau backend belum siap.');

const hitung = (s) => laporan.filter((l) => l.status === s).length;
console.log(`\n${'─'.repeat(52)}\nHasil: ${hitung('ok')} ✔ lulus   ${hitung('peringatan')} ⚠ peringatan   ${hitung('gagal')} ✘ gagal`);
if (hitung('gagal') > 0) {
  console.log('Yang gagal:'); for (const l of laporan.filter((x) => x.status === 'gagal')) console.log(`  ✘ [${l.kelompok.replace(/^\d+\. /, '')}] ${l.nama}`);
}
await pool.end();
process.exit(hitung('gagal') > 0 ? 1 : 0);
