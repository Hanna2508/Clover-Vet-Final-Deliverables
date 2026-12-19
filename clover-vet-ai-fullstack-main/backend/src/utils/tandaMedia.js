// Link foto pelanggan bertanda tangan dan kedaluwarsa. <img src> tidak bisa mengirim header
// Authorization, jadi izinnya dibawa di URL: hanya API yang sudah login yang membagikan link ini.
import { createHmac, timingSafeEqual } from 'node:crypto';

const JAM = 3600;

const hitung = (nama, exp) => createHmac('sha256', `media:${process.env.JWT_RAHASIA}`)
  .update(`${nama}:${exp}`)
  .digest('base64url');

// Berlaku 1 sampai 2 jam. Dibulatkan per jam supaya URL tidak berubah di setiap refresh dashboard.
export function tandaMedia(nama, sekarang = Date.now()) {
  const exp = (Math.floor(sekarang / 1000 / JAM) + 2) * JAM;
  return `exp=${exp}&sig=${hitung(nama, exp)}`;
}

export function tandaMediaSah(nama, exp, sig, sekarang = Date.now()) {
  if (typeof exp !== 'string' || typeof sig !== 'string') return false;
  if (!/^\d+$/.test(exp) || Number(exp) * 1000 <= sekarang) return false;
  const benar = Buffer.from(hitung(nama, exp));
  const diberi = Buffer.from(sig);
  return benar.length === diberi.length && timingSafeEqual(benar, diberi);
}
