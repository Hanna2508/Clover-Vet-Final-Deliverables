import test from 'node:test';
import assert from 'node:assert/strict';
import { nomorDariRoom, hitungKurang, bentukSesi, sesiKeNamaChatbot, FIELD_WAJIB } from './sesi.js';

test('nomorDariRoom: remoteJid WhatsApp, nomor polos, dan penanda perangkat', () => {
  assert.equal(nomorDariRoom('6281234567890@s.whatsapp.net'), '081234567890');
  assert.equal(nomorDariRoom('6281234567890:12@s.whatsapp.net'), '081234567890');
  assert.equal(nomorDariRoom('6281234567890'), '081234567890');
});

test('nomorDariRoom: ID @lid dan room bukan nomor tidak dianggap nomor HP', () => {
  assert.equal(nomorDariRoom('628123456789012@lid'), null);
  assert.equal(nomorDariRoom('coba-sesi@s.whatsapp.net'), null);
  assert.equal(nomorDariRoom('room-web-01'), null);
});

test('hitungKurang: urutan mengikuti FIELD_WAJIB, spasi dan null dianggap kosong', () => {
  assert.deepEqual(hitungKurang({}), FIELD_WAJIB);
  assert.deepEqual(
    hitungKurang({ nama_owner: 'Andi', no_hp: '  ', nama_hewan: null, jenis_hewan: 'Kucing' }),
    ['no_hp', 'alamat', 'nama_hewan', 'ras_hewan', 'jenis_kelamin', 'umur', 'warna_bulu',
      'keperluan', 'tanggal_kedatangan', 'jam_kedatangan'],
  );
});

const baris = (room, data) => ({
  id: 1, room_id: room, status: 'aktif', tahap: 'mengumpulkan_data', tahap_sebelumnya: null,
  field_ditanya: null, data, diperbarui_pada: null, kedaluwarsa_pada: null,
});

test('bentukSesi: no_hp diisi dari nomor room, jadi tidak ikut dalam field_kurang', () => {
  const sesi = bentukSesi(baris('6281299990000@s.whatsapp.net', { nama_owner: 'Andi' }));
  assert.equal(sesi.data.no_hp, '081299990000');
  assert.equal(sesi.field_kurang.includes('no_hp'), false);
  assert.equal(sesi.field_berikutnya, 'alamat');
  assert.equal(sesi.siap_diselesaikan, false);
});

test('bentukSesi: room @lid tidak punya nomor, jadi no_hp harus ditanyakan', () => {
  const sesi = bentukSesi(baris('628123456789012@lid', { nama_owner: 'Andi' }));
  assert.equal(sesi.field_berikutnya, 'no_hp');
});

test('bentukSesi: no_hp yang diberikan pelanggan menang atas nomor dari room', () => {
  const sesi = bentukSesi(baris('6281299990000@s.whatsapp.net', { no_hp: '081311112222' }));
  assert.equal(sesi.data.no_hp, '081311112222');
});

test('bentukSesi: siap diselesaikan kalau semua field wajib terisi, field_berikutnya null', () => {
  const sesi = bentukSesi(baris('6281299990000@s.whatsapp.net', {
    nama_owner: 'Andi', alamat: 'Jl. Mawar No. 1, Depok',
    nama_hewan: 'Milo', jenis_hewan: 'Kucing', ras_hewan: 'Persia',
    jenis_kelamin: 'Jantan', umur: '2 tahun', warna_bulu: 'Putih',
    keperluan: 'vaksinasi', tanggal_kedatangan: '2026-12-01', jam_kedatangan: '10:00',
  }));
  assert.equal(sesi.siap_diselesaikan, true);
  assert.deepEqual(sesi.field_kurang, []);
  assert.equal(sesi.field_berikutnya, null);
});

test('bentukSesi: data asli dari database tidak diubah', () => {
  const asli = { nama_owner: 'Andi' };
  bentukSesi(baris('6281299990000@s.whatsapp.net', asli));
  assert.deepEqual(asli, { nama_owner: 'Andi' });
});
test('sesiKeNamaChatbot: data, field_ditanya, field_kurang, field_berikutnya memakai nama AE', () => {
  const sesi = bentukSesi({
    id: 1, room_id: 'room-web-01', status: 'aktif', tahap: 'mengumpulkan_data', tahap_sebelumnya: null,
    field_ditanya: 'warna_bulu', data: { nama_owner: 'Aisyah', alamat: 'Jl. Melati 5', jenis_kelamin: 'Betina' },
    diperbarui_pada: null, kedaluwarsa_pada: null,
  });
  const ae = sesiKeNamaChatbot(sesi);
  assert.deepEqual(ae.data, { owner_name: 'Aisyah', owner_address: 'Jl. Melati 5', pet_gender: 'Betina' });
  assert.equal(ae.field_ditanya, 'pet_color');
  assert.equal(ae.field_berikutnya, 'owner_phone');
  assert.ok(ae.field_kurang.includes('pet_color') && !ae.field_kurang.includes('warna_bulu'));
  assert.equal(sesiKeNamaChatbot(null), null);
});
