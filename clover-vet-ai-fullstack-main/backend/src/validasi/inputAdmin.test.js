import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validasiBookingAdmin, validasiUbahBooking, validasiUbahStatus, validasiJadwalBooking,
} from './inputAdmin.js';

const dasar = {
  nama_owner: 'Rina Sari',
  no_hp: '+62 812-3456-7890',
  nama_hewan: 'Mochi',
  jenis_hewan: 'kucing',
  keperluan: 'vaksinasi',
  tanggal_kedatangan: '2026-12-12',
  jam_kedatangan: '10:30',
  saluran: 'admin_whatsapp',
};
const bidang = (hasil) => hasil.galat.map((g) => g.field).sort();

test('booking admin valid: data dinormalkan dan nilai bawaan terisi', () => {
  const hasil = validasiBookingAdmin(dasar);
  assert.equal(hasil.ok, true);
  assert.equal(hasil.data.no_hp, '081234567890');
  assert.equal(hasil.data.jenis_hewan, 'Kucing');
  assert.equal(hasil.data.status_booking, 'menunggu');
  assert.equal(hasil.data.dokter_id, null);
  assert.equal(hasil.data.idempotency_key, null);
});

test('status awal boleh ditentukan admin (menunggu atau dikonfirmasi)', () => {
  const hasil = validasiBookingAdmin({ ...dasar, status_booking: 'dikonfirmasi' });
  assert.equal(hasil.data.status_booking, 'dikonfirmasi');
});

test('saluran selain jalur admin ditolak', () => {
  const hasil = validasiBookingAdmin({ ...dasar, saluran: 'chatbot_whatsapp' });
  assert.deepEqual(bidang(hasil), ['saluran']);
});

test('status awal selesai atau dibatalkan ditolak', () => {
  const hasil = validasiBookingAdmin({ ...dasar, status_booking: 'selesai' });
  assert.deepEqual(bidang(hasil), ['status_booking']);
});

test('dokter_id harus bilangan bulat positif', () => {
  assert.deepEqual(bidang(validasiBookingAdmin({ ...dasar, dokter_id: 'dua' })), ['dokter_id']);
  assert.deepEqual(bidang(validasiBookingAdmin({ ...dasar, dokter_id: 0 })), ['dokter_id']);
});

test('field wajib kosong dilaporkan semua', () => {
  assert.deepEqual(bidang(validasiBookingAdmin({})), [
    'jam_kedatangan', 'jenis_hewan', 'keperluan', 'nama_hewan',
    'nama_owner', 'no_hp', 'saluran', 'tanggal_kedatangan',
  ]);
});

test('ubah booking: tanpa field apa pun ditolak', () => {
  assert.deepEqual(bidang(validasiUbahBooking({})), ['body']);
});

test('ubah booking: dokter_id null menghapus dokter, notes kosong menjadi null', () => {
  const hasil = validasiUbahBooking({ dokter_id: null, notes: '' });
  assert.equal(hasil.ok, true);
  assert.equal(hasil.data.dokter_id, null);
  assert.equal(hasil.data.notes, null);
});

test('ubah booking: dokter_id 0 ditolak', () => {
  assert.deepEqual(bidang(validasiUbahBooking({ dokter_id: 0 })), ['dokter_id']);
});

test('ubah status: hanya empat status yang dikenal', () => {
  assert.deepEqual(bidang(validasiUbahStatus({ status_booking: 'terserah' })), ['status_booking']);
  assert.equal(validasiUbahStatus({ status_booking: 'selesai' }).ok, true);
});

test('jadwal ulang: semua field wajib, dokter_id boleh null atau tidak dikirim', () => {
  const dasarJadwal = { keperluan: 'Grooming', tanggal_kedatangan: '2026-12-12', jam_kedatangan: '10:30' };
  const ok = validasiJadwalBooking(dasarJadwal);
  assert.equal(ok.ok, true);
  assert.equal(ok.data.keperluan, 'grooming');
  assert.equal(validasiJadwalBooking({ ...dasarJadwal, keperluan: 'cukur' }).data.keperluan, 'grooming');
  assert.equal(ok.data.dokter_id, undefined);
  assert.equal(validasiJadwalBooking({ ...dasarJadwal, dokter_id: null }).data.dokter_id, null);
  assert.equal(validasiJadwalBooking({ ...dasarJadwal, dokter_id: 2 }).data.dokter_id, 2);
  assert.equal(validasiJadwalBooking({ ...dasarJadwal, dokter_id: 0 }).ok, false);
  assert.equal(validasiJadwalBooking({ ...dasarJadwal, jam_kedatangan: '25:00' }).ok, false);
  assert.equal(validasiJadwalBooking({ ...dasarJadwal, tanggal_kedatangan: '2026-02-30' }).ok, false);
  assert.equal(validasiJadwalBooking({ tanggal_kedatangan: '2026-12-12' }).ok, false);
  assert.equal(validasiJadwalBooking(null).ok, false);
});
