import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validasiQueryDaftarTagihan, validasiBuatTagihan,
  validasiQueryBarang, validasiQueryKaryawan, validasiCatatPembayaran, validasiUbahDiskon,
  validasiRevisiTagihan,
} from './inputTagihan.js';

const itemLayanan = { tipe: 'layanan', layanan_id: 1 };
const itemObat = { tipe: 'obat', barang_id: 2, jumlah: 2 };

test('daftar tagihan: tanpa parameter memakai nilai bawaan dan semua status', () => {
  const hasil = validasiQueryDaftarTagihan({});
  assert.equal(hasil.ok, true);
  assert.equal(hasil.data.halaman, 1);
  assert.equal(hasil.data.per_halaman, 20);
  assert.equal(hasil.data.status_tagihan, undefined);
});

test('daftar tagihan: status salah dan per_halaman terlalu besar ditolak', () => {
  const hasil = validasiQueryDaftarTagihan({ status_tagihan: 'lunas', per_halaman: '500' });
  assert.equal(hasil.ok, false);
  assert.deepEqual(hasil.galat.map((g) => g.field).sort(), ['per_halaman', 'status_tagihan']);
});

test('buat tagihan: lewat hewan_id, jumlah bawaan 1', () => {
  const hasil = validasiBuatTagihan({ hewan_id: 5, dokter_id: 1, items: [itemLayanan, itemObat] });
  assert.equal(hasil.ok, true);
  assert.equal(hasil.data.items[0].jumlah, 1);
  assert.equal(hasil.data.items[1].jumlah, 2);
});

test('buat tagihan: lewat booking_id, huruf kecil dinormalkan', () => {
  const hasil = validasiBuatTagihan({ booking_id: 'cvb-0007', items: [itemLayanan] });
  assert.equal(hasil.ok, true);
  assert.equal(hasil.data.booking_id, 'CVB-0007');
});

test('buat tagihan: booking_id dan hewan_id sama-sama kosong atau sama-sama diisi ditolak', () => {
  assert.equal(validasiBuatTagihan({ items: [itemLayanan] }).ok, false);
  assert.equal(
    validasiBuatTagihan({ booking_id: 'CVB-0007', hewan_id: 5, items: [itemLayanan] }).ok,
    false,
  );
});

test('buat tagihan: item tanpa id yang sesuai tipenya ditolak', () => {
  const hasil = validasiBuatTagihan({
    hewan_id: 5,
    items: [{ tipe: 'layanan' }, { tipe: 'obat', layanan_id: 1 }],
  });
  assert.equal(hasil.ok, false);
  const fields = hasil.galat.map((g) => g.field);
  assert.ok(fields.includes('items.0.layanan_id'));
  assert.ok(fields.includes('items.1.barang_id'));
});

test('buat tagihan: items kosong, jumlah 0, dan tipe salah ditolak', () => {
  assert.equal(validasiBuatTagihan({ hewan_id: 5, items: [] }).ok, false);
  assert.equal(validasiBuatTagihan({ hewan_id: 5, items: [{ ...itemLayanan, jumlah: 0 }] }).ok, false);
  assert.equal(validasiBuatTagihan({ hewan_id: 5, items: [{ tipe: 'mainan', barang_id: 1 }] }).ok, false);
});

test('buat tagihan: item makanan diterima lewat barang_id', () => {
  const hasil = validasiBuatTagihan({ hewan_id: 5, items: [{ tipe: 'makanan', barang_id: 1 }] });
  assert.equal(hasil.ok, true);
});

test('dropdown barang: filter jenis makanan diterima', () => {
  assert.equal(validasiQueryBarang({ jenis: 'makanan' }).ok, true);
});

test('buat tagihan: body bukan objek ditolak tanpa error', () => {
  assert.equal(validasiBuatTagihan(null).ok, false);
  assert.equal(validasiBuatTagihan('teks').ok, false);
});

test('dropdown barang dan karyawan: aktif menjadi boolean, filter salah ditolak', () => {
  assert.equal(validasiQueryBarang({ aktif: 'true', jenis: 'obat' }).data.aktif, true);
  assert.equal(validasiQueryBarang({}).data.aktif, undefined);
  assert.equal(validasiQueryBarang({ jenis: 'mainan' }).ok, false);
  assert.equal(validasiQueryKaryawan({ jabatan: 'groomer', aktif: 'false' }).data.aktif, false);
  assert.equal(validasiQueryKaryawan({ jabatan: 'satpam' }).ok, false);
});
test('catat pembayaran: metode bawaan cash (seperti FE), selain 6 pilihan ditolak', () => {
  assert.equal(validasiCatatPembayaran({ jumlah: 50000 }).data.metode, 'cash');
  assert.equal(validasiCatatPembayaran({ jumlah: 50000, metode: 'ovo' }).ok, false);
  const hasil = validasiCatatPembayaran({ jumlah: 50000, metode: 'debit_mandiri' });
  assert.equal(hasil.ok, true);
  assert.deepEqual(hasil.data, { jumlah: 50000, metode: 'debit_mandiri', bersyarat: false, catatan: null });
});

test('catat pembayaran: jumlah harus bulat positif', () => {
  assert.equal(validasiCatatPembayaran({ jumlah: 0, metode: 'cash' }).ok, false);
  assert.equal(validasiCatatPembayaran({ jumlah: 1000.5, metode: 'cash' }).ok, false);
});

test('catat pembayaran: lunas bersyarat wajib punya syarat, maksimal 120 karakter', () => {
  const tanpa = validasiCatatPembayaran({ jumlah: 50000, metode: 'cash', bersyarat: true });
  assert.equal(tanpa.ok, false);
  assert.equal(tanpa.galat[0].field, 'catatan');
  assert.equal(validasiCatatPembayaran({ jumlah: 50000, metode: 'cash', bersyarat: true, catatan: '   ' }).ok, false);
  assert.equal(validasiCatatPembayaran({ jumlah: 50000, metode: 'cash', bersyarat: true, catatan: 'x'.repeat(121) }).ok, false);
  const ok = validasiCatatPembayaran({ jumlah: 50000, metode: 'cash', bersyarat: true, catatan: ' Sisa dibayar saat kontrol ' });
  assert.equal(ok.ok, true);
  assert.equal(ok.data.catatan, 'Sisa dibayar saat kontrol');
});

test('daftar tagihan: filter status mengenal lunas_bersyarat dan dibayar', () => {
  assert.equal(validasiQueryDaftarTagihan({ status_tagihan: 'lunas_bersyarat' }).ok, true);
  assert.equal(validasiQueryDaftarTagihan({ status_tagihan: 'dibayar' }).ok, true);
  assert.equal(validasiQueryDaftarTagihan({ status_tagihan: 'sudah_dibayar' }).ok, false);
});

test('item tagihan: diskon persen 0-100, rupiah bulat, tipe bawaan Rp, tipe lain ditolak', () => {
  const item = (ekstra) => validasiBuatTagihan({ hewan_id: 5, items: [{ ...itemLayanan, ...ekstra }] });
  assert.equal(item({}).data.items[0].diskon_tipe, 'Rp');
  assert.equal(item({ diskon: 10, diskon_tipe: '%' }).ok, true);
  assert.equal(item({ diskon: 7.5, diskon_tipe: '%' }).ok, true);
  assert.equal(item({ diskon: 100, diskon_tipe: '%' }).ok, true);
  assert.equal(item({ diskon: 101, diskon_tipe: '%' }).ok, false);
  assert.equal(item({ diskon: 7.555, diskon_tipe: '%' }).ok, false);
  assert.equal(item({ diskon: -1, diskon_tipe: '%' }).ok, false);
  assert.equal(item({ diskon: 5000, diskon_tipe: 'Rp' }).ok, true);
  assert.equal(item({ diskon: 1.5, diskon_tipe: 'Rp' }).ok, false);
  assert.equal(item({ diskon: 5, diskon_tipe: 'persen' }).ok, false);
});

test('item tagihan: harga_satuan manual opsional, bulat dan tidak negatif', () => {
  const item = (ekstra) => validasiBuatTagihan({ hewan_id: 5, items: [{ ...itemLayanan, ...ekstra }] });
  assert.equal(item({}).data.items[0].harga_satuan, undefined);
  assert.equal(item({ harga_satuan: 90000 }).data.items[0].harga_satuan, 90000);
  assert.equal(item({ harga_satuan: 0 }).ok, true);
  assert.equal(item({ harga_satuan: -1 }).ok, false);
  assert.equal(item({ harga_satuan: 100.5 }).ok, false);
});

test('ubah diskon: tipe bawaan Rp, persen dibatasi 100, alasan opsional, galat menunjuk baris yang salah', () => {
  assert.equal(validasiUbahDiskon({ items: [{ item_id: 1, diskon: 5 }], alasan: 'Keringanan' }).data.alasan, 'Keringanan');
  assert.equal(validasiUbahDiskon({ items: [{ item_id: 1, diskon: 5 }] }).data.alasan, null);
  assert.equal(validasiUbahDiskon({ items: [{ item_id: 1, diskon: 5000 }] }).data.items[0].diskon_tipe, 'Rp');
  assert.equal(validasiUbahDiskon({ items: [{ item_id: 1, diskon: 50, diskon_tipe: '%' }] }).ok, true);
  const salah = validasiUbahDiskon({ items: [{ item_id: 1, diskon: 5 }, { item_id: 2, diskon: 120, diskon_tipe: '%' }] });
  assert.equal(salah.ok, false);
  assert.equal(salah.galat[0].field, 'items.1.diskon');
});

test('buat tagihan: bayar_awal bawaan 0, metode bawaan cash, metode tidak dikenal ditolak', () => {
  const buat = (ekstra) => validasiBuatTagihan({ hewan_id: 5, items: [itemLayanan], ...ekstra });
  assert.equal(buat({}).data.bayar_awal, 0);
  assert.equal(buat({ bayar_awal: 50000 }).data.metode_bayar_awal, 'cash');
  assert.equal(buat({ bayar_awal: 50000, metode_bayar_awal: 'qris' }).data.metode_bayar_awal, 'qris');
  assert.equal(buat({ bayar_awal: 50000, metode_bayar_awal: 'ovo' }).ok, false);
  assert.equal(buat({ bayar_awal: -1 }).ok, false);
  assert.equal(buat({ bayar_awal: 1000.5 }).ok, false);
});

test('revisi tagihan: dokter opsional, item minimal 1, alasan maksimal 200, aturan item sama', () => {
  assert.equal(validasiRevisiTagihan({ items: [itemLayanan] }).ok, true);
  const hasil = validasiRevisiTagihan({ dokter_id: 2, items: [itemLayanan], alasan: '  Tambah obat  ' });
  assert.deepEqual([hasil.data.dokter_id, hasil.data.alasan], [2, 'Tambah obat']);
  assert.equal(validasiRevisiTagihan({ items: [itemLayanan] }).data.alasan, null);
  assert.equal(validasiRevisiTagihan({ items: [itemLayanan], alasan: '   ' }).data.alasan, null);
  assert.equal(validasiRevisiTagihan({ items: [itemLayanan], alasan: 'x'.repeat(201) }).ok, false);
  assert.equal(validasiRevisiTagihan({ items: [] }).ok, false);
  assert.equal(validasiRevisiTagihan({ dokter_id: 0, items: [itemLayanan] }).ok, false);
  assert.equal(validasiRevisiTagihan({ items: [{ ...itemLayanan, diskon: 101, diskon_tipe: '%' }] }).ok, false);
});

test('item sama digabung di buat tagihan dan revisi; yang tidak bisa digabung ditolak di baris yang tepat', () => {
  const dua = [{ ...itemLayanan, jumlah: 2 }, { ...itemLayanan, jumlah: 3 }];
  const buat = validasiBuatTagihan({ hewan_id: 5, items: dua });
  assert.deepEqual(buat.data.items.map((i) => i.jumlah), [5]);
  assert.deepEqual(validasiRevisiTagihan({ items: dua }).data.items.map((i) => i.jumlah), [5]);

  const beda = validasiBuatTagihan({ hewan_id: 5, items: [itemLayanan, { ...itemLayanan, diskon: 10, diskon_tipe: '%' }] });
  assert.equal(beda.ok, false);
  assert.equal(beda.galat[0].field, 'items.1.layanan_id');

  const pelaksana = validasiBuatTagihan({ hewan_id: 5, items: [{ ...itemLayanan, karyawan_id: 1 }, { ...itemLayanan, karyawan_id: 2 }] });
  assert.deepEqual(pelaksana.data.items.map((i) => i.karyawan_id), [1, 2]);
});

test('item layanan boleh dari katalog DS (harga_layanan_id), tapi hanya salah satu dari dua id', () => {
  const ok = validasiBuatTagihan({ hewan_id: 1, items: [{ tipe: 'layanan', harga_layanan_id: 7 }] });
  assert.equal(ok.ok, true);
  assert.equal(ok.data.items[0].harga_layanan_id, 7);

  const keduanya = validasiBuatTagihan({ hewan_id: 1, items: [{ tipe: 'layanan', layanan_id: 1, harga_layanan_id: 7 }] });
  assert.equal(keduanya.ok, false);
  assert.ok(keduanya.galat.some((g) => g.field === 'items.0.harga_layanan_id'));

  const barang = validasiBuatTagihan({ hewan_id: 1, items: [{ tipe: 'obat', barang_id: 2, harga_layanan_id: 7 }] });
  assert.equal(barang.ok, false);
  assert.ok(barang.galat.some((g) => g.field === 'items.0.harga_layanan_id'));
});
