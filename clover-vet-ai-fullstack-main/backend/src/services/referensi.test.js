import test from 'node:test';
import assert from 'node:assert/strict';
import { dataReferensi } from './referensi.js';

test('referensi memuat pilihan dropdown utama', () => {
  const r = dataReferensi();
  assert.deepEqual(r.jenis_hewan, ['Kucing', 'Anjing', 'Kelinci', 'Hamster', 'Lainnya']);
  assert.deepEqual(r.jenis_kelamin, ['Jantan', 'Betina']);
  assert.equal(r.ras_per_jenis, undefined); // ras diisi bebas, tidak ada daftar
});

test('referensi memuat aturan perpindahan status dan saluran admin', () => {
  const r = dataReferensi();
  assert.deepEqual(r.perpindahan_status.menunggu, ['dikonfirmasi', 'dibatalkan']);
  assert.deepEqual(r.perpindahan_status.selesai, []);
  assert.deepEqual(r.saluran_admin, ['admin_whatsapp']);
});

test('referensi memuat daftar slot', () => {
  const r = dataReferensi();
  assert.equal(r.slot.length, 23);
  assert.equal(r.slot[0], '09:00');
  assert.equal(r.slot.at(-1), '20:00');
  assert.equal(r.durasi_slot_menit, 30);
});