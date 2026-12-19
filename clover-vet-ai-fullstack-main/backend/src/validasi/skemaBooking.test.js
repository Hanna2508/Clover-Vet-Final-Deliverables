import test from 'node:test';
import assert from 'node:assert/strict';
import { validasiBookingChatbot } from './skemaBooking.js';

const dasar = {
  idempotency_key: 'wa-3EB0C431D5A1',
  channel: 'whatsapp',
  owner_name: 'Rina',
  owner_phone: '6281234567890',
  pet_name: 'Mochi',
  pet_species: 'kucing',
  pet_breed: null,
  pet_age: '18 bulan',
  service: 'vaksinasi',
  date: '2026-12-12',
  time: '10:30',
  notes: '',
};

const bidangGalat = (hasil) => hasil.galat.map((g) => g.field).sort();

test('data valid dinormalkan', () => {
  const hasil = validasiBookingChatbot(dasar);
  assert.equal(hasil.ok, true);
  assert.equal(hasil.data.no_hp, '081234567890');
  assert.equal(hasil.data.jenis_hewan, 'Kucing');
  assert.equal(hasil.data.umur, '1 tahun');
  assert.equal(hasil.data.umur_bulan, 18);
  assert.equal(hasil.data.notes, null);
  assert.equal(hasil.data.saluran, 'chatbot_whatsapp');
});

test('semua field wajib kosong dilaporkan dengan nama field AE', () => {
  const hasil = validasiBookingChatbot({});
  assert.equal(hasil.ok, false);
  assert.deepEqual(bidangGalat(hasil), [
    'channel', 'date', 'idempotency_key', 'owner_name', 'owner_phone',
    'pet_name', 'pet_species', 'service', 'time',
  ]);
});

test('nomor HP tidak valid', () => {
  const hasil = validasiBookingChatbot({ ...dasar, owner_phone: '0812' });
  assert.deepEqual(bidangGalat(hasil), ['owner_phone']);
});

test('nama berisi angka ditolak', () => {
  const hasil = validasiBookingChatbot({ ...dasar, owner_name: 'Rina123' });
  assert.deepEqual(bidangGalat(hasil), ['owner_name']);
});

test('tanggal yang tidak ada di kalender ditolak', () => {
  const hasil = validasiBookingChatbot({ ...dasar, date: '2026-11-31' });
  assert.deepEqual(bidangGalat(hasil), ['date']);
});

test('jam tidak valid ditolak', () => {
  const hasil = validasiBookingChatbot({ ...dasar, time: '25:30' });
  assert.deepEqual(bidangGalat(hasil), ['time']);
});

test('ras bebas: ras apa pun diterima', () => {
  const hasil = validasiBookingChatbot({ ...dasar, pet_breed: 'Golden Retriever' });
  assert.equal(hasil.ok, true);
  assert.equal(hasil.data.ras_hewan, 'Golden Retriever');
});

test('sterilisasi untuk kelinci ditolak', () => {
  const hasil = validasiBookingChatbot({ ...dasar, pet_species: 'kelinci', service: 'sterilisasi' });
  assert.deepEqual(bidangGalat(hasil), ['service']);
});

test('format umur salah ditolak', () => {
  const hasil = validasiBookingChatbot({ ...dasar, pet_age: 'dua tahun' });
  assert.deepEqual(bidangGalat(hasil), ['pet_age']);
});

test('channel tidak dikenal ditolak', () => {
  const hasil = validasiBookingChatbot({ ...dasar, channel: 'telegram' });
  assert.deepEqual(bidangGalat(hasil), ['channel']);
});