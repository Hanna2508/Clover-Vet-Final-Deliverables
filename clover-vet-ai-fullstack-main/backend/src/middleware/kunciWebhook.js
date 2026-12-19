import { timingSafeEqual } from 'node:crypto';
import { GalatAplikasi } from '../utils/galat.js';

function samaPersis(a, b) {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

// Melindungi webhook Evolution: hanya permintaan yang membawa rahasia yang benar yang diterima.
// Rahasia dikirim lewat header "x-webhook-rahasia" (atur di konfigurasi webhook Evolution, bagian headers).
// Lewat query "?rahasia=" tidak lagi diterima secara bawaan, karena alamat lengkap (termasuk query) bisa
// tercatat di log proxy/tunnel. Selama Evolution belum diatur memakai header, isi EVOLUTION_WEBHOOK_IZINKAN_QUERY=1
// di .env sebagai jalan sementara, lalu hapus setelah header berjalan.
export function kunciWebhook(req, res, next) {
  const rahasiaServer = process.env.EVOLUTION_WEBHOOK_RAHASIA;
  if (!rahasiaServer) {
    return next(new GalatAplikasi(500, 'KESALAHAN_SERVER', 'Rahasia webhook belum dikonfigurasi di server'));
  }
  const izinkanQuery = process.env.EVOLUTION_WEBHOOK_IZINKAN_QUERY === '1';
  const dikirim = req.get('x-webhook-rahasia') ?? (izinkanQuery ? req.query?.rahasia : undefined);
  if (typeof dikirim !== 'string' || !samaPersis(dikirim, rahasiaServer)) {
    return next(new GalatAplikasi(401, 'KUNCI_LAYANAN_SALAH', 'Rahasia webhook salah atau tidak ada'));
  }
  next();
}
