import test from 'node:test';
import assert from 'node:assert/strict';
import { hitungPajak, statusDariPembayaran, tentukanKeterangan } from './pembayaran.js';

test('pajak: debit Mandiri 0,15%, debit bank lain 1%, metode lain 0', () => {
  assert.equal(hitungPajak(100000, 'debit_mandiri'), 150);
  assert.equal(hitungPajak(100000, 'debit_lain'), 1000);
  assert.equal(hitungPajak(100000, 'cash'), 0);
  assert.equal(hitungPajak(100000, 'kartu_kredit'), 0);
  assert.equal(hitungPajak(333, 'debit_mandiri'), 0); // 0,4995 dibulatkan
  assert.equal(hitungPajak(1000, 'debit_mandiri'), 2); // 1,5 dibulatkan ke atas
});

test('status dari pembayaran: sama dengan aturan FE', () => {
  assert.equal(statusDariPembayaran(100, 0), 'menunggu_pembayaran');
  assert.equal(statusDariPembayaran(100, 40), 'deposit');
  assert.equal(statusDariPembayaran(100, 40, true), 'lunas_bersyarat');
  assert.equal(statusDariPembayaran(100, 100, true), 'dibayar');
  assert.equal(statusDariPembayaran(100, 100), 'dibayar');
  assert.equal(statusDariPembayaran(0, 0), 'dibayar'); // diskon penuh
});

test('keterangan pembayaran: sama dengan tebakKeterangan di FE', () => {
  const dasar = { status: 'menunggu_pembayaran', sisa: 100, banyakBayar: 0, jumlah: 100, bersyarat: false };
  assert.equal(tentukanKeterangan(dasar), 'lunas');
  assert.equal(tentukanKeterangan({ ...dasar, status: 'deposit', sisa: 60, banyakBayar: 1, jumlah: 60 }), 'pelunasan');
  assert.equal(tentukanKeterangan({ ...dasar, jumlah: 40 }), 'dp');
  assert.equal(tentukanKeterangan({ ...dasar, jumlah: 40, bersyarat: true }), 'lunas_bersyarat');
  assert.equal(tentukanKeterangan({ ...dasar, status: 'lunas_bersyarat', sisa: 60, banyakBayar: 1, jumlah: 60 }), 'penyelesaian_lunas_bersyarat');
  assert.equal(tentukanKeterangan({ ...dasar, status: 'lunas_bersyarat', sisa: 60, banyakBayar: 1, jumlah: 10 }), 'penyelesaian_lunas_bersyarat');
});
