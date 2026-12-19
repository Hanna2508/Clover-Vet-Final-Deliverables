import { rateLimit } from 'express-rate-limit';

// Endpoint publik (form booking di website) tidak punya login atau kunci, jadi dijaga dengan
// batas per alamat IP. Batasnya bisa diatur lewat .env. Di belakang reverse proxy / Cloudflare
// Tunnel, TRUST_PROXY wajib diisi (lihat app.js) supaya IP pengunjung terbaca benar.
const tolak = (pesan) => (req, res) => {
  res.status(429).json({
    error: { kode: 'TERLALU_BANYAK_PERMINTAAN', pesan, detail: {} },
  });
};

const dasar = { standardHeaders: 'draft-7', legacyHeaders: false };

// Mengirim form booking
export const batasBookingPublik = rateLimit({
  ...dasar,
  windowMs: 60 * 60 * 1000,
  limit: Number(process.env.PUBLIK_BOOKING_MAKS_PER_JAM) || 10,
  handler: tolak('Terlalu banyak percobaan booking dari jaringan ini. Coba lagi nanti atau hubungi klinik lewat WhatsApp.'),
});

// Membaca pilihan form dan ketersediaan slot
export const batasBacaPublik = rateLimit({
  ...dasar,
  windowMs: 60 * 1000,
  limit: Number(process.env.PUBLIK_BACA_MAKS_PER_MENIT) || 60,
  handler: tolak('Terlalu banyak permintaan. Coba lagi sebentar lagi.'),
});
