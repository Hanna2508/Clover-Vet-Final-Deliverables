import { aturanBooking } from '../config/aturan.js';

export const jamKeMenit = (jam) => {
  const [j, m] = jam.split(':').map(Number);
  return j * 60 + m;
};

export const menitKeJam = (menit) =>
  `${String(Math.floor(menit / 60)).padStart(2, '0')}:${String(menit % 60).padStart(2, '0')}`;

// Tanggal hari ini di WIB (format YYYY-MM-DD), apa pun zona waktu server
export function tanggalHariIni(sekarang = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: aturanBooking.zonaWaktu }).format(sekarang);
}

export function tambahHari(tanggal, jumlah) {
  const [t, b, h] = tanggal.split('-').map(Number);
  return new Date(Date.UTC(t, b - 1, h + jumlah)).toISOString().slice(0, 10);
}

// Waktu mulai slot sebagai objek Date. WIB selalu UTC+7 (tanpa jam musim panas).
export function waktuSlot(tanggal, jam) {
  return new Date(`${tanggal}T${jam}:00+07:00`);
}