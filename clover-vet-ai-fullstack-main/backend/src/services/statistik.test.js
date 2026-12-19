import test from 'node:test';
import assert from 'node:assert/strict';
import { saringKeuangan } from './statistik.js';

const ringkasan = {
  tanggal: '2026-12-14',
  booking_hari_ini: { total: 3 },
  antrean_hari_ini: [],
  pasien: { total: 10, baru_bulan_ini: 1 },
  tagihan_menunggu_pembayaran: { jumlah: 2, total: 150000 },
  pendapatan_bulan_ini: 5000000,
};

test('dashboard: superadmin, dokter, admin melihat angka keuangan', () => {
  for (const peran of ['superadmin', 'dokter', 'admin']) {
    const hasil = saringKeuangan(ringkasan, peran);
    assert.equal(hasil.pendapatan_bulan_ini, 5000000, peran);
    assert.ok(hasil.tagihan_menunggu_pembayaran, peran);
  }
});

test('dashboard: paramedis_groomer dan peran tak dikenal tidak melihat angka keuangan', () => {
  for (const peran of ['paramedis_groomer', 'peran_baru', undefined]) {
    const hasil = saringKeuangan(ringkasan, peran);
    assert.equal('pendapatan_bulan_ini' in hasil, false, String(peran));
    assert.equal('tagihan_menunggu_pembayaran' in hasil, false, String(peran));
    assert.deepEqual(hasil.booking_hari_ini, { total: 3 });
    assert.deepEqual(hasil.pasien, { total: 10, baru_bulan_ini: 1 });
  }
});