import 'dotenv/config';
import app from './app.js';
import { pool } from './db/pool.js';
import { tutupSemuaKedaluwarsa } from './services/sesi.js';
import { serahkanYangBelumDibalas } from './services/chat.js';
import { evolutionDikonfigurasi } from './services/evolution.js';

// Gagal cepat kalau konfigurasi wajib belum diisi, daripada baru error saat ada request
const WAJIB = ['DB_HOST', 'DB_PORT', 'DB_USER', 'DB_PASSWORD', 'DB_NAME', 'JWT_RAHASIA', 'SERVICE_KEY'];
const kosong = WAJIB.filter((nama) => !process.env[nama]);
if (kosong.length > 0) {
  console.error(`Konfigurasi .env belum lengkap, belum diisi: ${kosong.join(', ')}`);
  process.exit(1);
}
if (process.env.JWT_RAHASIA.length < 32) {
  console.warn('PERINGATAN: JWT_RAHASIA kurang dari 32 karakter, sebaiknya dibuat lebih panjang dan acak');
}
if (!evolutionDikonfigurasi()) {
  console.warn('PERINGATAN: EVOLUTION_* belum diisi, balasan staf dari dashboard tidak akan terkirim ke WhatsApp');
}

const port = process.env.PORT || 3000;
// Dijalankan sekali saat menyala. Gagal (mis. database belum siap) tidak menghentikan server.
serahkanYangBelumDibalas(new Date())
  .then((jumlah) => { if (jumlah > 0) console.log(`${jumlah} chat belum dibalas diserahkan ke admin`); })
  .catch((err) => console.error('Pengecekan chat belum dibalas gagal:', err.message));

const server = app.listen(port, () => console.log(`Server jalan di http://localhost:${port}`));

// Sesi booking yang tidak disentuh lebih dari masa aktifnya ditutup berkala. Tanpa ini sesi
// lama hanya ikut tertutup saat room-nya dibaca lagi, dan sisanya menumpuk berstatus aktif.
const SAPU_SESI_MS = 10 * 60 * 1000;
const sapuSesi = setInterval(() => {
  tutupSemuaKedaluwarsa()
    .then((jumlah) => { if (jumlah > 0) console.log(`${jumlah} sesi percakapan kedaluwarsa ditutup`); })
    .catch((err) => console.error('Pembersih sesi gagal:', err.message));
}, SAPU_SESI_MS);
sapuSesi.unref();

// Berhenti dengan rapi (Docker mengirim SIGTERM saat container dihentikan):
// selesaikan request yang sedang berjalan, lalu tutup koneksi database.
let sedangBerhenti = false;
async function berhenti(sinyal) {
  if (sedangBerhenti) return;
  sedangBerhenti = true;
  clearInterval(sapuSesi);  
  console.log(`${sinyal} diterima, server berhenti...`);
  const paksa = setTimeout(() => process.exit(1), 10_000);
  paksa.unref();
  server.close(async () => {
    await pool.end().catch(() => {});
    process.exit(0);
  });
}
process.on('SIGTERM', () => berhenti('SIGTERM'));
process.on('SIGINT', () => berhenti('SIGINT'));
