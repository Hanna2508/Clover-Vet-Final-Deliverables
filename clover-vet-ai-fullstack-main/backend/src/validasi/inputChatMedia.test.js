import test from 'node:test';
import assert from 'node:assert/strict';
import { validasiPesanMasuk } from './inputChat.js';
import { urlMedia } from '../services/chat.js';

const gambar = { room_id: '6281234567890@s.whatsapp.net', pengirim: 'pelanggan', jenis: 'gambar' };

test('pesan gambar: path relatif biasa diterima, termasuk analisis foto', () => {
  const hasil = validasiPesanMasuk({
    ...gambar, path_media: 'media/9f3a1c7e.jpg', analisis_gambar: 'Kucing dengan luka kecil di kaki depan',
  });
  assert.equal(hasil.ok, true, JSON.stringify(hasil.galat));
  assert.equal(hasil.data.analisis_gambar, 'Kucing dengan luka kecil di kaki depan');
});

test('pesan gambar: path berbahaya ditolak', () => {
  const jahat = [
    '../../etc/passwd', 'media/../rahasia.jpg', '/etc/passwd', 'https://jahat.example/x.jpg',
    'javascript:alert(1)', '\\\\server\\share', 'media/a b.jpg', 'media/<x>.jpg',
  ];
  for (const path of jahat) {
    const hasil = validasiPesanMasuk({ ...gambar, path_media: path });
    assert.equal(hasil.ok, false, `${path} harusnya ditolak`);
    assert.equal(hasil.galat[0].field, 'path_media');
  }
});

test('pesan gambar: tanpa path_media tetap ditolak', () => {
  assert.equal(validasiPesanMasuk(gambar).ok, false);
});

test('analisis_gambar hanya untuk pesan gambar', () => {
  const hasil = validasiPesanMasuk({
    room_id: gambar.room_id, pengirim: 'pelanggan', jenis: 'teks', isi: 'halo', analisis_gambar: 'x',
  });
  assert.equal(hasil.ok, false);
  assert.equal(hasil.galat[0].field, 'analisis_gambar');
});

test('urlMedia: path dengan atau tanpa awalan media/, pangkal dengan atau tanpa garis miring', () => {
  assert.equal(urlMedia('media/abc.jpg', '/media').split('?')[0], '/media/abc.jpg');
  assert.equal(urlMedia('abc.jpg', '/media/').split('?')[0], '/media/abc.jpg');
  assert.equal(urlMedia('media/abc.jpg', 'https://api.clovervet.example/media').split('?')[0], 'https://api.clovervet.example/media/abc.jpg');
  assert.equal(urlMedia(null, '/media'), null);
});

test('pesan gambar: alamat https hanya diterima dari host R2_PUBLIC_URL', () => {
  const asli = process.env.R2_PUBLIC_URL;
  process.env.R2_PUBLIC_URL = 'https://pub-abc123.r2.dev';
  try {
    const ok = validasiPesanMasuk({ ...gambar, path_media: 'https://pub-abc123.r2.dev/media/9f3a1c7e.jpg' });
    assert.equal(ok.ok, true, JSON.stringify(ok.galat));

    const jahat = [
      'https://jahat.example/x.jpg',
      'http://pub-abc123.r2.dev/x.jpg',
      'https://pub-abc123.r2.dev/../x.jpg',
      'https://pub-abc123.r2.dev.jahat.example/x.jpg',
      'https://user:pw@pub-abc123.r2.dev/x.jpg',
    ];
    for (const path of jahat) {
      assert.equal(validasiPesanMasuk({ ...gambar, path_media: path }).ok, false, `${path} harusnya ditolak`);
    }
  } finally {
    if (asli === undefined) delete process.env.R2_PUBLIC_URL;
    else process.env.R2_PUBLIC_URL = asli;
  }
});

test('urlMedia: alamat https penuh dikembalikan apa adanya', () => {
  assert.equal(
    urlMedia('https://pub-abc123.r2.dev/media/a.jpg', '/media'),
    'https://pub-abc123.r2.dev/media/a.jpg',
  );
});
