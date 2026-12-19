import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validasiBuatPengguna, validasiUbahPengguna, validasiResetKataSandi,
  validasiGantiKataSandi, validasiQueryPengguna,
} from './inputPengguna.js';

const dasar = { nama_pengguna: 'rina.tes', kata_sandi: 'sandi-rina-123', peran: 'admin' };

test('buat pengguna: data benar diterima, karyawan_id bawaan null', () => {
  const hasil = validasiBuatPengguna(dasar);
  assert.equal(hasil.ok, true);
  assert.equal(hasil.data.karyawan_id, null);
  assert.equal(validasiBuatPengguna({ ...dasar, karyawan_id: 3 }).data.karyawan_id, 3);
});

test('buat pengguna: peran harus salah satu dari tiga peran', () => {
  for (const peran of ['superadmin', 'dokter', 'admin', 'paramedis_groomer']) {
    assert.equal(validasiBuatPengguna({ ...dasar, peran }).ok, true, peran);
  }
  assert.equal(validasiBuatPengguna({ ...dasar, peran: 'paramedis' }).ok, false);
  assert.equal(validasiBuatPengguna({ ...dasar, peran: 'groomer' }).ok, false);
  assert.equal(validasiBuatPengguna({ ...dasar, peran: undefined }).ok, false);
});

test('buat pengguna: nama pengguna hanya huruf, angka, titik, garis bawah, strip', () => {
  assert.equal(validasiBuatPengguna({ ...dasar, nama_pengguna: 'ab' }).ok, false);
  assert.equal(validasiBuatPengguna({ ...dasar, nama_pengguna: 'rina tes' }).ok, false);
  assert.equal(validasiBuatPengguna({ ...dasar, nama_pengguna: "rina'; DROP" }).ok, false);
  assert.equal(validasiBuatPengguna({ ...dasar, nama_pengguna: 'Rina_Tes-1' }).ok, true);
  assert.equal(validasiBuatPengguna({ ...dasar, nama_pengguna: 'a'.repeat(51) }).ok, false);
});

test('buat pengguna: kata sandi minimal 8 karakter dan maksimal 72 byte', () => {
  assert.equal(validasiBuatPengguna({ ...dasar, kata_sandi: '1234567' }).ok, false);
  assert.equal(validasiBuatPengguna({ ...dasar, kata_sandi: '12345678' }).ok, true);
  assert.equal(validasiBuatPengguna({ ...dasar, kata_sandi: 'a'.repeat(72) }).ok, true);
  assert.equal(validasiBuatPengguna({ ...dasar, kata_sandi: 'a'.repeat(73) }).ok, false);
  assert.equal(validasiBuatPengguna({ ...dasar, kata_sandi: 'é'.repeat(37) }).ok, false); // 74 byte
});

test('buat pengguna: karyawan_id harus bilangan bulat positif', () => {
  assert.equal(validasiBuatPengguna({ ...dasar, karyawan_id: 0 }).ok, false);
  assert.equal(validasiBuatPengguna({ ...dasar, karyawan_id: 1.5 }).ok, false);
  assert.equal(validasiBuatPengguna({ ...dasar, karyawan_id: '3' }).ok, false);
});

test('ubah pengguna: hanya field yang dikirim, karyawan_id null melepas karyawan', () => {
  assert.deepEqual(validasiUbahPengguna({ aktif: false }).data, { aktif: false });
  assert.deepEqual(validasiUbahPengguna({ peran: 'dokter' }).data, { peran: 'dokter' });
  assert.deepEqual(validasiUbahPengguna({ karyawan_id: null }).data, { karyawan_id: null });
});

test('ubah pengguna: kosong, aktif bukan boolean, peran salah ditolak', () => {
  assert.equal(validasiUbahPengguna({}).ok, false);
  assert.equal(validasiUbahPengguna({ aktif: 'false' }).ok, false);
  assert.equal(validasiUbahPengguna({ peran: 'groomer' }).ok, false);
  assert.equal(validasiUbahPengguna({ nama_pengguna: 'baru' }).ok, false); // field lain diabaikan, jadi kosong
});

test('reset kata sandi: minimal 8 karakter', () => {
  assert.equal(validasiResetKataSandi({ kata_sandi: 'pendek' }).ok, false);
  assert.equal(validasiResetKataSandi({ kata_sandi: 'cukup-panjang' }).ok, true);
  assert.equal(validasiResetKataSandi({}).ok, false);
});

test('ganti kata sandi: baru wajib berbeda dari lama', () => {
  assert.equal(validasiGantiKataSandi({ kata_sandi_lama: 'lama-12345', kata_sandi_baru: 'baru-12345' }).ok, true);
  assert.equal(validasiGantiKataSandi({ kata_sandi_lama: 'sama-12345', kata_sandi_baru: 'sama-12345' }).ok, false);
  assert.equal(validasiGantiKataSandi({ kata_sandi_lama: 'lama-12345', kata_sandi_baru: 'pendek' }).ok, false);
  assert.equal(validasiGantiKataSandi({ kata_sandi_baru: 'baru-12345' }).ok, false);
});

test('query daftar pengguna: aktif jadi boolean, peran divalidasi', () => {
  assert.deepEqual(validasiQueryPengguna({}).data, { aktif: undefined, peran: undefined });
  assert.equal(validasiQueryPengguna({ aktif: 'true' }).data.aktif, true);
  assert.equal(validasiQueryPengguna({ aktif: 'false' }).data.aktif, false);
  assert.equal(validasiQueryPengguna({ aktif: 'mungkin' }).ok, false);
  assert.equal(validasiQueryPengguna({ peran: 'admin' }).data.peran, 'admin');
  assert.equal(validasiQueryPengguna({ peran: 'groomer' }).ok, false);
});
