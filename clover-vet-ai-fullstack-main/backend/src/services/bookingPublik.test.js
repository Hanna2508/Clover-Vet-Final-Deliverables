import test from 'node:test';
import assert from 'node:assert/strict';
import { buatKonfirmasiWhatsApp } from './bookingPublik.js';

const booking = {
  booking_id: 'CVB-0012', nama_owner: 'Rani Wijaya', nama_hewan: 'Pico',
  layanan_nama: 'Vaksinasi', tanggal_kedatangan: '2026-11-27', jam_kedatangan: '10:00',
};

test('tautan WhatsApp: nomor dinormalkan ke 62, pesan memuat kode booking dan tanggal Indonesia', () => {
  process.env.NOMOR_WA_KLINIK = '0812-3456-0000';
  const hasil = buatKonfirmasiWhatsApp(booking);
  assert.equal(hasil.nomor, '6281234560000');
  assert.match(hasil.pesan, /CVB-0012/);
  assert.match(hasil.pesan, /27 November 2026/);
  assert.ok(hasil.tautan.startsWith('https://wa.me/6281234560000?text='));
  assert.equal(decodeURIComponent(hasil.tautan.split('text=')[1]), hasil.pesan);
});

test('tautan WhatsApp: nomor sudah berawalan 62 atau +62 dipakai apa adanya', () => {
  process.env.NOMOR_WA_KLINIK = '+62 812 3456 0000';
  assert.equal(buatKonfirmasiWhatsApp(booking).nomor, '6281234560000');
});

test('tautan WhatsApp: null kalau NOMOR_WA_KLINIK belum diatur', () => {
  delete process.env.NOMOR_WA_KLINIK;
  assert.equal(buatKonfirmasiWhatsApp(booking), null);
});
