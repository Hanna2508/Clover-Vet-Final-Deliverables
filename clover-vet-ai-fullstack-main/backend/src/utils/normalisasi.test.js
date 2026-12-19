import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalisasiNoHp, normalisasiUmur, cocokkanKategori,
} from './normalisasi.js';

test('no HP: format +62, 62, spasi, dan tanda hubung dinormalkan ke 08', () => {
  assert.equal(normalisasiNoHp('+62 812-3456-7890'), '081234567890');
  assert.equal(normalisasiNoHp('6281234567890'), '081234567890');
  assert.equal(normalisasiNoHp('081234567890'), '081234567890');
});

test('no HP: nomor tidak valid ditolak', () => {
  assert.equal(normalisasiNoHp('0812'), null); // terlalu pendek
  assert.equal(normalisasiNoHp('0812abc34567'), null); // memuat huruf
  assert.equal(normalisasiNoHp('0712345678901'), null); // tidak berawalan 08
  assert.equal(normalisasiNoHp(null), null);
});

test('umur: di bawah 12 bulan dalam bulan, selebihnya tahun dibulatkan ke bawah', () => {
  assert.deepEqual(normalisasiUmur('8 bulan'), { umur: '8 bulan', umurBulan: 8 });
  assert.deepEqual(normalisasiUmur('18 bulan'), { umur: '1 tahun', umurBulan: 18 });
  assert.deepEqual(normalisasiUmur('2 tahun'), { umur: '2 tahun', umurBulan: 24 });
});

test('umur: format salah atau nol ditolak', () => {
  assert.equal(normalisasiUmur('0 bulan'), null);
  assert.equal(normalisasiUmur('dua tahun'), null);
  assert.equal(normalisasiUmur(undefined), null);
});

test('kategori: tidak peka huruf besar-kecil, hasil memakai penulisan baku', () => {
  assert.equal(cocokkanKategori('kucing', ['Kucing', 'Anjing']), 'Kucing');
  assert.equal(cocokkanKategori('  ANJING ', ['Kucing', 'Anjing']), 'Anjing');
  assert.equal(cocokkanKategori('burung', ['Kucing', 'Anjing']), null);
});