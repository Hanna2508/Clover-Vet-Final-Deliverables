import test from 'node:test';
import assert from 'node:assert/strict';
import { validasiBookingPublik, validasiQueryKetersediaanPublik } from './inputPublik.js';
import { tanggalHariIni, tambahHari } from '../utils/waktu.js';

const tanggal = tambahHari(tanggalHariIni(), 3);
const dasar = {
  idempotency_key: 'web-1234abcd',
  nama_owner: 'Rani Wijaya',
  no_hp: '+62 813-0000-0001',
  nama_hewan: 'Pico',
  jenis_hewan: 'kucing',
  keperluan: 'vaksinasi',
  tanggal_kedatangan: tanggal,
  jam_kedatangan: '10:00',
};

test('booking publik: data benar dibakukan dan diberi saluran form_website', () => {
  const hasil = validasiBookingPublik(dasar);
  assert.equal(hasil.ok, true, JSON.stringify(hasil.galat));
  assert.equal(hasil.data.saluran, 'form_website');
  assert.equal(hasil.data.status_booking, 'menunggu');
  assert.equal(hasil.data.dokter_id, null);
  assert.equal(hasil.data.no_hp, '081300000001');
  assert.equal(hasil.data.jenis_hewan, 'Kucing');
});

test('booking publik: saluran, status, dan dokter dari kiriman diabaikan', () => {
  const hasil = validasiBookingPublik({
    ...dasar, saluran: 'admin_whatsapp', status_booking: 'dikonfirmasi', dokter_id: 1,
  });
  assert.equal(hasil.ok, true);
  assert.equal(hasil.data.saluran, 'form_website');
  assert.equal(hasil.data.status_booking, 'menunggu');
  assert.equal(hasil.data.dokter_id, null);
});

test('booking publik: idempotency_key wajib dan berformat aman', () => {
  for (const key of [undefined, '', 'pendek', 'ada spasi di sini', 'x'.repeat(65), 'a/b/c/d/e/f']) {
    const hasil = validasiBookingPublik({ ...dasar, idempotency_key: key });
    assert.equal(hasil.ok, false, `key ${JSON.stringify(key)} harusnya ditolak`);
    assert.ok(hasil.galat.some((g) => g.field === 'idempotency_key'));
  }
});

test('booking publik: semua kesalahan dilaporkan sekaligus', () => {
  const hasil = validasiBookingPublik({ idempotency_key: 'x' });
  assert.equal(hasil.ok, false);
  const field = hasil.galat.map((g) => g.field);
  assert.ok(field.includes('idempotency_key'));
  assert.ok(field.includes('nama_owner'));
});

test('booking publik: body kosong atau bukan objek tidak melempar error', () => {
  assert.equal(validasiBookingPublik(undefined).ok, false);
  assert.equal(validasiBookingPublik('teks').ok, false);
});

test('ketersediaan publik: keperluan dibakukan, tanggal harus valid', () => {
  const hasil = validasiQueryKetersediaanPublik({ keperluan: 'Vaksinasi', tanggal });
  assert.equal(hasil.ok, true);
  assert.equal(hasil.data.keperluan, 'vaksinasi');
  assert.equal(validasiQueryKetersediaanPublik({ keperluan: 'vaksinasi', tanggal: '2026-02-30' }).ok, false);
  assert.equal(validasiQueryKetersediaanPublik({}).ok, false);
});
