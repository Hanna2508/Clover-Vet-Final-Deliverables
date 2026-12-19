import { timingSafeEqual } from 'node:crypto';
import { galat, GalatAplikasi } from '../utils/galat.js';

// Perbandingan dengan waktu tetap, supaya kunci tidak bisa ditebak lewat selisih waktu respons
function samaPersis(a, b) {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

export function kunciLayanan(req, res, next) {
  const kunciServer = process.env.SERVICE_KEY;
  if (!kunciServer) {
    // Server salah konfigurasi: tolak semuanya, jangan pernah menerima kunci kosong
    return next(new GalatAplikasi(500, 'KESALAHAN_SERVER', 'Kunci layanan belum dikonfigurasi di server'));
  }
  const kunciRequest = req.get('X-Service-Key');
  if (!kunciRequest || !samaPersis(kunciRequest, kunciServer)) {
    return next(galat.kunciLayananSalah());
  }
  next();
}