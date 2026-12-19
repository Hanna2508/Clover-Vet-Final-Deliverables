import test from 'node:test';
import assert from 'node:assert/strict';
import {
  POLA_ROOM_ID, validasiQueryDaftarChat, validasiQueryPesan,
  validasiToggleChatbot, validasiPesanMasuk,
} from './inputChat.js';

test('room_id: nomor WA dan remoteJid lolos, karakter berbahaya ditolak', () => {
  assert.ok(POLA_ROOM_ID.test('6281234567890'));
  assert.ok(POLA_ROOM_ID.test('6281234567890@s.whatsapp.net'));
  assert.ok(!POLA_ROOM_ID.test('62 812'));
  assert.ok(!POLA_ROOM_ID.test("a'; DROP TABLE pesan;--"));
  assert.ok(!POLA_ROOM_ID.test('a/b'));
  assert.ok(!POLA_ROOM_ID.test(''));
});

test('daftar chat: nilai bawaan dan filter chatbot_aktif menjadi boolean', () => {
  const kosong = validasiQueryDaftarChat({});
  assert.equal(kosong.data.halaman, 1);
  assert.equal(kosong.data.per_halaman, 20);
  assert.equal(kosong.data.chatbot_aktif, undefined);
  assert.equal(validasiQueryDaftarChat({ chatbot_aktif: 'false' }).data.chatbot_aktif, false);
  assert.equal(validasiQueryDaftarChat({ chatbot_aktif: 'mati' }).ok, false);
  assert.equal(validasiQueryDaftarChat({ per_halaman: '500' }).ok, false);
});

test('riwayat pesan: batas bawaan 50, sebelum harus angka positif', () => {
  assert.equal(validasiQueryPesan({}).data.batas, 50);
  assert.equal(validasiQueryPesan({ sebelum: '120', batas: '30' }).data.sebelum, 120);
  assert.equal(validasiQueryPesan({ sebelum: '0' }).ok, false);
  assert.equal(validasiQueryPesan({ batas: '1000' }).ok, false);
});

test('toggle chatbot: hanya boolean sungguhan', () => {
  assert.equal(validasiToggleChatbot({ aktif: false }).ok, true);
  assert.equal(validasiToggleChatbot({ aktif: 'false' }).ok, false);
  assert.equal(validasiToggleChatbot({}).ok, false);
  assert.equal(validasiToggleChatbot(null).ok, false);
});

test('pesan masuk: teks lengkap lolos dengan nilai bawaan', () => {
  const hasil = validasiPesanMasuk({ room_id: '6281234567890', pengirim: 'pelanggan', isi: 'Halo' });
  assert.equal(hasil.ok, true);
  assert.equal(hasil.data.jenis, 'teks');
  assert.equal(hasil.data.saluran, 'whatsapp');
});

test('pesan masuk: teks kosong, gambar tanpa path, dan pengirim salah ditolak', () => {
  assert.equal(validasiPesanMasuk({ room_id: 'r1', pengirim: 'pelanggan', isi: '   ' }).ok, false);
  assert.equal(validasiPesanMasuk({ room_id: 'r1', pengirim: 'pelanggan', jenis: 'gambar' }).ok, false);
  assert.equal(validasiPesanMasuk({ room_id: 'r1', pengirim: 'pelanggan', jenis: 'gambar', path_media: 'media/a.jpg' }).ok, true);
  assert.equal(validasiPesanMasuk({ room_id: 'r1', pengirim: 'dokter', isi: 'x' }).ok, false);
  assert.equal(validasiPesanMasuk({ pengirim: 'admin', isi: 'x' }).ok, false);
});