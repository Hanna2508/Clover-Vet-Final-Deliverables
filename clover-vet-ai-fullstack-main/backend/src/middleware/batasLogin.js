import { rateLimit } from 'express-rate-limit';

// Membatasi percobaan login per alamat IP supaya kata sandi tidak bisa ditebak berulang-ulang.
// Percobaan yang berhasil tidak dihitung. Batasnya bisa diatur lewat .env.
//
// PENTING: di belakang reverse proxy / Cloudflare Tunnel, atur TRUST_PROXY di .env
// (lihat app.js). Kalau tidak, semua pengguna terlihat berasal dari IP proxy yang sama
// dan satu orang yang salah sandi bisa mengunci semua orang.
export const batasLogin = rateLimit({
  windowMs: (Number(process.env.LOGIN_JENDELA_MENIT) || 15) * 60 * 1000,
  limit: Number(process.env.LOGIN_MAKS_PERCOBAAN) || 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      error: {
        kode: 'TERLALU_BANYAK_PERCOBAAN',
        pesan: 'Terlalu banyak percobaan login. Coba lagi beberapa menit lagi.',
        detail: {},
      },
    });
  },
});
