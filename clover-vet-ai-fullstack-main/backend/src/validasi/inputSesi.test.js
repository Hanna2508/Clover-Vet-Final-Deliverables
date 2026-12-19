import test from 'node:test';
import assert from 'node:assert/strict';
import { validasiDataSesi, validasiKirimanSesi, validasiBookingDariSesi } from './inputSesi.js';

const namaField = (hasil) => hasil.galat.map((g) => g.field);

test('data sebagian: hanya field yang dikirim, teks dirapikan', () => {
  const hasil = validasiDataSesi({ nama_hewan: '  Milo ' });
  assert.equal(hasil.ok, true);
  assert.deepEqual(hasil.data, { nama_hewan: 'Milo' });
});

test('data dibakukan: no HP dan jenis hewan', () => {
  const hasil = validasiDataSesi({ no_hp: '+62 812-9999-0000', jenis_hewan: 'kucing', jenis_kelamin: 'jantan' });
  assert.equal(hasil.ok, true);
  assert.equal(hasil.data.no_hp, '081299990000');
  assert.equal(hasil.data.jenis_hewan, 'Kucing');
  assert.equal(hasil.data.jenis_kelamin, 'Jantan');
});

test('jenis hewan bebas: nilai di luar daftar tetap diterima apa adanya', () => {
  const hasil = validasiDataSesi({ jenis_hewan: 'ular' });
  assert.equal(hasil.ok, true);
  assert.equal(hasil.data.jenis_hewan, 'ular');
});

test('jenis kelamin di luar Jantan/Betina ditolak saat itu juga', () => {
  const hasil = validasiDataSesi({ jenis_kelamin: 'campur' });
  assert.equal(hasil.ok, false);
  assert.deepEqual(namaField(hasil), ['jenis_kelamin']);
});

test('field yang tidak dikenal ditolak, bukan dibuang diam-diam', () => {
  const hasil = validasiDataSesi({ foo: 1, nama_hewan: 'Milo' });
  assert.equal(hasil.ok, false);
  assert.deepEqual(namaField(hasil), ['foo']);
});

test('bukan objek ditolak tanpa error', () => {
  for (const salah of [null, undefined, 'x', 5, []]) {
    assert.equal(validasiDataSesi(salah).ok, false);
  }
});

test('field wajib tidak bisa dikosongkan, field opsional bisa dihapus dengan null', () => {
  assert.equal(validasiDataSesi({ nama_owner: null }).ok, false);
  assert.equal(validasiDataSesi({ nama_owner: '   ' }).ok, false);
  const hasil = validasiDataSesi({ ras_hewan: null });
  assert.equal(hasil.ok, true);
  assert.equal(hasil.data.ras_hewan, null);
});

test('ras bebas: ras apa pun diterima untuk jenis hewan apa pun', () => {
  assert.equal(validasiDataSesi({ ras_hewan: 'Persia' }, { jenis_hewan: 'Kucing' }).ok, true);
  assert.equal(validasiDataSesi({ jenis_hewan: 'Kelinci' }, { jenis_hewan: 'Kucing', ras_hewan: 'Persia' }).ok, true);
});

test('sterilisasi untuk hamster ditolak memakai jenis hewan yang sudah tersimpan', () => {
  const hasil = validasiDataSesi({ keperluan: 'sterilisasi' }, { jenis_hewan: 'Hamster' });
  assert.equal(hasil.ok, false);
});

test('kiriman: data, field_ditanya, dan tahap lolos', () => {
  const hasil = validasiKirimanSesi({ data: { nama_owner: 'Andi' }, field_ditanya: 'nama_hewan', tahap: 'mengumpulkan_data' });
  assert.equal(hasil.ok, true);
  assert.equal(hasil.fieldDitanya, 'nama_hewan');
  assert.equal(hasil.tahap, 'mengumpulkan_data');
});

test('kiriman: tanpa data diterima (hanya mengubah tahap), body kosong juga', () => {
  const hasil = validasiKirimanSesi({ tahap: 'tanya_harga' });
  assert.equal(hasil.ok, true);
  assert.deepEqual(hasil.data, {});
  assert.equal(validasiKirimanSesi({}).ok, true);
});

test('kiriman: field_ditanya dan tahap yang salah, kunci asing, dan data bukan objek ditolak', () => {
  assert.deepEqual(namaField(validasiKirimanSesi({ field_ditanya: 'umur_hewan' })), ['field_ditanya']);
  assert.deepEqual(namaField(validasiKirimanSesi({ tahap: 'Tanya Harga!' })), ['tahap']);
  assert.equal(validasiKirimanSesi({ foo: 1 }).ok, false);
  assert.deepEqual(namaField(validasiKirimanSesi({ data: 'x' })), ['data']);
  assert.equal(validasiKirimanSesi([]).ok, false);
  assert.equal(validasiKirimanSesi(null).ok, false);
});

const dataLengkap = {
  nama_owner: 'Andi', no_hp: '081299990000', nama_hewan: 'Milo', jenis_hewan: 'Kucing',
  keperluan: 'vaksinasi', tanggal_kedatangan: '2026-12-01', jam_kedatangan: '10:00', umur: '8 bulan',
};

test('booking dari sesi: data baku, kunci idempotency dari id sesi, saluran whatsapp bawaan', () => {
  const hasil = validasiBookingDariSesi({ id: 7, data: dataLengkap });
  assert.equal(hasil.ok, true);
  assert.equal(hasil.data.idempotency_key, 'sesi-7');
  assert.equal(hasil.data.saluran, 'chatbot_whatsapp');
  assert.equal(hasil.data.umur_bulan, 8);
  assert.equal(hasil.data.notes, null);
});

test('booking dari sesi: channel web dan channel lain ditolak (hanya whatsapp)', () => {
  for (const salah of ['web', 'sms', 'constructor', 5, null]) {
    const hasil = validasiBookingDariSesi({ id: 7, data: dataLengkap }, salah);
    assert.equal(hasil.ok, false);
    assert.deepEqual(namaField(hasil), ['channel']);
  }
});

test('booking dari sesi: semua field wajib yang kurang dilaporkan sekaligus', () => {
  const hasil = validasiBookingDariSesi({ id: 7, data: { nama_owner: 'Andi', no_hp: '081299990000' } });
  assert.equal(hasil.ok, false);
  assert.deepEqual(namaField(hasil), ['nama_hewan', 'jenis_hewan', 'keperluan', 'tanggal_kedatangan', 'jam_kedatangan']);
});

test('booking dari sesi: tanggal yang tidak ada di kalender ditolak', () => {
  const hasil = validasiBookingDariSesi({ id: 7, data: { ...dataLengkap, tanggal_kedatangan: '2026-02-30' } });
  assert.equal(hasil.ok, false);
  assert.deepEqual(namaField(hasil), ['tanggal_kedatangan']);
});
test('nama field chatbot (AE) diterima dan disimpan dengan nama DS', () => {
  const hasil = validasiDataSesi({ owner_address: ' Jl. Melati 5 ', pet_gender: 'betina', pet_color: 'Putih' });
  assert.equal(hasil.ok, true);
  assert.deepEqual(hasil.data, { alamat: 'Jl. Melati 5', jenis_kelamin: 'Betina', warna_bulu: 'Putih' });
});

test('galat memakai nama yang dikirim pengirim (AE atau DS)', () => {
  const ae = validasiDataSesi({ pet_gender: 'campur' });
  assert.deepEqual(namaField(ae), ['pet_gender']);
  const ds = validasiDataSesi({ jenis_kelamin: 'campur' });
  assert.deepEqual(namaField(ds), ['jenis_kelamin']);
});

test('kiriman sesi: field_ditanya boleh memakai nama AE', () => {
  const hasil = validasiKirimanSesi({ data: { pet_color: 'Hitam' }, field_ditanya: 'owner_address' });
  assert.equal(hasil.ok, true);
  assert.equal(hasil.fieldDitanya, 'alamat');
  assert.deepEqual(hasil.data, { warna_bulu: 'Hitam' });
});
