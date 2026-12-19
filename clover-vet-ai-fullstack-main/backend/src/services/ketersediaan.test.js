import test from 'node:test';
import assert from 'node:assert/strict';
import { buatDaftarSlot, cekRentangTanggal, hitungSlot } from './ketersediaan.js';
import { tanggalHariIni, tambahHari } from '../utils/waktu.js';

// 10 Des 2026 pukul 10:00 WIB (= 03:00 UTC)
const sekarang = new Date('2026-12-10T03:00:00Z');
const cari = (slots, jam) => slots.find((s) => s.time === jam);

test('daftar slot: 09:00 sampai 20:00 tiap 30 menit', () => {
  const daftar = buatDaftarSlot();
  assert.equal(daftar[0], '09:00');
  assert.equal(daftar.at(-1), '20:00');
  assert.equal(daftar.length, 23);
});

test('tanggal hari ini dihitung dalam WIB', () => {
  // 20:00 UTC tanggal 10 = 03:00 WIB tanggal 11
  assert.equal(tanggalHariIni(new Date('2026-12-10T20:00:00Z')), '2026-12-11');
  assert.equal(tambahHari('2026-12-30', 3), '2027-01-02');
});

test('rentang tanggal: kemarin ditolak, hari ini sampai 14 hari ke depan boleh', () => {
  assert.equal(cekRentangTanggal('2026-12-09', sekarang), 'Tanggal sudah lewat');
  assert.equal(cekRentangTanggal('2026-12-10', sekarang), null);
  assert.equal(cekRentangTanggal('2026-12-24', sekarang), null);
  assert.match(cekRentangTanggal('2026-12-25', sekarang), /Maksimal 14 hari/);
});

test('slot yang sudah terisi ditandai tidak tersedia', () => {
  const slots = hitungSlot({ tanggal: '2026-12-12', terisi: { '10:30': 1 }, sekarang });
  assert.equal(cari(slots, '10:30').available, false);
  assert.equal(cari(slots, '10:00').available, true);
  assert.equal(cari(slots, '11:00').available, true);
});

test('layanan tanpa jalur: kapasitas tidak dicek', () => {
  const slots = hitungSlot({
    tanggal: '2026-12-12', terisi: { '10:30': 5 }, tanpaKapasitas: true, sekarang,
  });
  assert.equal(cari(slots, '10:30').available, true);
});

test('hari ini: slot kurang dari 2 jam dari sekarang tidak tersedia', () => {
  // sekarang 10:00 WIB, jadi slot paling awal 12:00
  const slots = hitungSlot({ tanggal: '2026-12-10', sekarang });
  assert.equal(cari(slots, '09:00').available, false);
  assert.equal(cari(slots, '11:30').available, false);
  assert.equal(cari(slots, '12:00').available, true);
  assert.equal(cari(slots, '20:00').available, true);
});