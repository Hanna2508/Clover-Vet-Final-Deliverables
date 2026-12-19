import test from 'node:test';
import assert from 'node:assert/strict';
import { cekJadwal, jamDalamOperasional, mulaiSlot } from './ketersediaan.js';

const sekarang = new Date('2026-12-10T03:00:00Z'); // 10 Des 2026, 10:00 WIB
const bidang = (masalah) => masalah.map((m) => m.field);

test('jadwal valid: tidak ada masalah', () => {
  assert.deepEqual(cekJadwal({ tanggal: '2026-12-12', jam: '14:00', sekarang }), []);
});

test('jam boleh menit berapa pun di dalam jam operasional', () => {
  for (const jam of ['09:00', '14:15', '14:47', '20:29']) {
    assert.deepEqual(cekJadwal({ tanggal: '2026-12-12', jam, sekarang }), []);
  }
});

test('jam di luar jam operasional ditolak', () => {
  for (const jam of ['08:59', '20:30', '21:00', '23:59']) {
    assert.deepEqual(bidang(cekJadwal({ tanggal: '2026-12-12', jam, sekarang })), ['jam_kedatangan']);
  }
});

test('tanggal sudah lewat atau lebih dari 14 hari', () => {
  assert.deepEqual(bidang(cekJadwal({ tanggal: '2026-12-09', jam: '14:00', sekarang })), ['tanggal_kedatangan']);
  assert.deepEqual(bidang(cekJadwal({ tanggal: '2026-12-25', jam: '14:00', sekarang })), ['tanggal_kedatangan']);
});

test('hari ini: kurang dari 2 jam lagi ditolak, 2 jam atau lebih boleh', () => {
  assert.deepEqual(bidang(cekJadwal({ tanggal: '2026-12-10', jam: '11:59', sekarang })), ['jam_kedatangan']);
  assert.deepEqual(cekJadwal({ tanggal: '2026-12-10', jam: '12:00', sekarang }), []);
  assert.deepEqual(cekJadwal({ tanggal: '2026-12-10', jam: '12:01', sekarang }), []);
});

test('admin boleh melewati batas waktu', () => {
  const opsi = { sekarang, lewatiBatasWaktu: true };
  assert.deepEqual(cekJadwal({ tanggal: '2026-12-10', jam: '10:30', ...opsi }), []);
  assert.deepEqual(cekJadwal({ tanggal: '2027-02-01', jam: '10:30', ...opsi }), []);
});

test('jam operasional dan jam awal slot', () => {
  assert.equal(jamDalamOperasional('20:29'), true);
  assert.equal(jamDalamOperasional('20:30'), false);
  assert.equal(mulaiSlot('09:00'), '09:00');
  assert.equal(mulaiSlot('14:12'), '14:00');
  assert.equal(mulaiSlot('14:30'), '14:30');
  assert.equal(mulaiSlot('20:29'), '20:00');
});