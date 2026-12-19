import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { pool } from './db/pool.js';
import rutChatbot from './routes/chatbot.js';
import rutWebhook from './routes/webhook.js';
import { kunciWebhook } from './middleware/kunciWebhook.js';
import { rutTidakAda, penangananGalat } from './middleware/penangananGalat.js';
import rutAuth from './routes/auth.js';
import rutBooking from './routes/booking.js';
import rutReferensi from './routes/referensi.js';
import rutTagihan from './routes/tagihan.js';
import rutGaji from './routes/gaji.js';
import rutChat from './routes/chat.js';
import rutPasien from './routes/pasien.js';
import rutRekamMedis from './routes/rekamMedis.js';
import rutStatistik from './routes/statistik.js';
import rutKaryawan from './routes/karyawan.js';
import rutPengguna from './routes/pengguna.js';
import rutMedia from './routes/media.js';
import rutLayanan from './routes/layanan.js';
import rutBarang from './routes/barang.js';
import rutKatalogLayanan from './routes/katalogLayanan.js';
import rutHargaLayanan from './routes/hargaLayanan.js';
import rutAktivitas from './routes/aktivitas.js';
import { catatAktivitas } from './middleware/catatAktivitas.js';
import { batasStaf, batasKunciSalah } from './middleware/batasUmum.js';

const app = express();

app.set('trust proxy', 1);

// Di belakang reverse proxy / Cloudflare Tunnel, isi TRUST_PROXY di .env dengan jumlah
// proxy di depan backend (misalnya 1). Supaya alamat IP pengunjung terbaca benar
// (dipakai pembatas percobaan login). Kosongkan kalau backend diakses langsung.
if (process.env.TRUST_PROXY) {
  const nilai = process.env.TRUST_PROXY;
  app.set('trust proxy', /^\d+$/.test(nilai) ? Number(nilai) : nilai);
}

app.use(helmet());

// CORS hanya berlaku untuk browser. Chatbot (server ke server) tidak terpengaruh.
// CORS_ORIGIN = daftar alamat website yang boleh, dipisah koma, mis.
//   CORS_ORIGIN=https://clovervet.example,http://localhost:5173
// Kalau kosong: terbuka untuk semua saat pengembangan, tertutup saat NODE_ENV=production.
const asalDiizinkan = (process.env.CORS_ORIGIN || '').split(',').map((a) => a.trim()).filter(Boolean);
if (asalDiizinkan.length > 0) {
  app.use(cors({ origin: asalDiizinkan }));
} else if (process.env.NODE_ENV === 'production') {
  app.use(cors({ origin: false }));
} else {
  app.use(cors());
}
// Pembatas permintaan untuk seluruh /api (lihat middleware/batasUmum.js). Dipasang sebelum pembaca JSON
// supaya banjir permintaan ditolak sebelum body dibaca. Login punya pembatas sendiri (batasLogin).
app.use('/api', batasKunciSalah, batasStaf);

// Webhook Evolution membawa foto dalam bentuk base64 (bisa beberapa MB), jauh di atas batas JSON bawaan (100 KB).
// Rahasia diperiksa lebih dulu supaya hanya Evolution yang boleh mengirim body sebesar ini.
// Pembaca JSON umum di bawahnya melewati body yang sudah terbaca.
app.use('/api/webhook', kunciWebhook, express.json({ limit: process.env.WEBHOOK_BODY_LIMIT || '15mb' }));

app.use(express.json());

// Mencatat aksi ubah data oleh staf yang login (setelah respons terkirim), lihat middleware/catatAktivitas.js
app.use('/api', catatAktivitas);

app.get('/health', async (req, res) => {
  try {
    const result = await pool.query('SELECT NOW() AS waktu');
    res.json({ status: 'ok', database: 'terhubung', waktu: result.rows[0].waktu });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ status: 'error', database: 'tidak terhubung' });
  }
});

app.get('/', (req, res) => {
  res.json({ message: 'API jalan' });
});

app.use('/api', rutChatbot);
app.use('/api', rutWebhook);
app.use('/api', rutAuth);
app.use('/api', rutBooking);
app.use('/api', rutReferensi);
app.use('/api', rutLayanan);
app.use('/api', rutBarang);
app.use('/api', rutKatalogLayanan);
app.use('/api', rutHargaLayanan);
app.use('/api', rutTagihan);
app.use('/api', rutGaji);
app.use('/api', rutChat);
app.use('/api', rutPasien);
app.use('/api', rutRekamMedis);
app.use('/api', rutStatistik);
app.use('/api', rutKaryawan);
app.use('/api', rutPengguna);
app.use('/api', rutAktivitas);
app.use(rutMedia); // foto pelanggan untuk dashboard: GET /media/:nama (di luar /api)

// Harus paling bawah
app.use(rutTidakAda);
app.use(penangananGalat);

export default app;