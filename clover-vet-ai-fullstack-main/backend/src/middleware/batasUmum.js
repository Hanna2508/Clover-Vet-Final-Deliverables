import { rateLimit } from 'express-rate-limit';

// Dua pembatas untuk seluruh /api (batasLogin tetap khusus login).
//
// 1. batasStaf   : lalu lintas dashboard (staf klinik). Sengaja longgar karena FE melakukan
//                  polling (chat tiap 2 detik, booking tiap 4 detik) dan beberapa staf bisa
//                  berbagi satu alamat IP. Fungsinya menahan banjir permintaan, bukan membatasi pemakaian biasa.
// 2. batasKunciSalah : jalur server-ke-server (chatbot dan webhook Evolution). Lalu lintas yang
//                  benar TIDAK pernah diblokir; hanya percobaan dengan kunci/rahasia salah (HTTP 401)
//                  yang dihitung, supaya kunci tidak bisa ditebak berulang-ulang.
//
// Dipasang dengan app.use('/api', ...), jadi req.path di sini tanpa awalan /api.
// Seperti batasLogin, di belakang proxy/tunnel atur TRUST_PROXY di .env supaya IP terbaca benar.

export function jalurServerKeServer(path) {
  return path.startsWith('/webhook/')
    || path.startsWith('/chatbot/')
    || path === '/bookings'
    || path === '/availability';
}

const galat429 = (pesan) => (req, res) => {
  res.status(429).json({
    error: { kode: 'TERLALU_BANYAK_PERMINTAAN', pesan, detail: {} },
  });
};

export const batasStaf = rateLimit({
  windowMs: 60 * 1000,
  limit: Number(process.env.API_MAKS_PER_MENIT) || 1200,
  skip: (req) => jalurServerKeServer(req.path),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: galat429('Terlalu banyak permintaan. Coba lagi sebentar lagi.'),
});

export const batasKunciSalah = rateLimit({
  windowMs: (Number(process.env.LOGIN_JENDELA_MENIT) || 15) * 60 * 1000,
  limit: Number(process.env.KUNCI_SALAH_MAKS_PERCOBAAN) || 30,
  skip: (req) => !jalurServerKeServer(req.path),
  // Hanya jawaban 401 (kunci/rahasia salah) yang dihitung sebagai percobaan gagal
  skipSuccessfulRequests: true,
  requestWasSuccessful: (req, res) => res.statusCode !== 401,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: galat429('Terlalu banyak percobaan dengan kunci yang salah. Coba lagi beberapa menit lagi.'),
});
