import test from 'node:test';
import assert from 'node:assert/strict';
import { hitungPotongan, gabungItemSama } from './itemTagihan.js';

const dasar = { harga: 150000, jumlah: 2 };

test('potongan persen dihitung dari harga kotor dan dibulatkan', () => {
  assert.equal(hitungPotongan({ ...dasar, diskonTipe: '%', diskonNilai: 10 }), 30000);
  assert.equal(hitungPotongan({ harga: 33333, jumlah: 1, diskonTipe: '%', diskonNilai: 7.5 }), 2500);
  assert.equal(hitungPotongan({ ...dasar, diskonTipe: '%', diskonNilai: 100 }), 300000);
});

test('potongan rupiah dipakai apa adanya, dibatasi harga kotor', () => {
  assert.equal(hitungPotongan({ ...dasar, diskonTipe: 'Rp', diskonNilai: 5000 }), 5000);
  assert.equal(hitungPotongan({ ...dasar, diskonTipe: 'Rp', diskonNilai: 999999 }), 300000);
});

test('tanpa diskon atau nilai tidak valid menghasilkan 0', () => {
  assert.equal(hitungPotongan({ ...dasar, diskonTipe: '%', diskonNilai: 0 }), 0);
  assert.equal(hitungPotongan({ ...dasar, diskonTipe: 'Rp', diskonNilai: -5 }), 0);
  assert.equal(hitungPotongan({ ...dasar, diskonTipe: 'Rp' }), 0);
});

const baris = (ekstra) => ({ tipe: 'layanan', layanan_id: 1, jumlah: 1, diskon: 0, diskon_tipe: 'Rp', ...ekstra });

test('gabung item: item yang sama dijumlahkan jadi satu baris, urutan pertama dipertahankan', () => {
  const { items, konflik } = gabungItemSama([
    baris({ jumlah: 2 }), baris({ layanan_id: 2 }), baris({ jumlah: 3 }),
  ]);
  assert.equal(konflik.length, 0);
  assert.deepEqual(items.map((i) => [i.layanan_id, i.jumlah]), [[1, 5], [2, 1]]);
});

test('gabung item: layanan dan barang beda tipe tidak tercampur walau id sama', () => {
  const { items } = gabungItemSama([baris(), { tipe: 'obat', barang_id: 1, jumlah: 1, diskon: 0, diskon_tipe: 'Rp' }]);
  assert.equal(items.length, 2);
});

test('gabung item: pelaksana berbeda tetap baris terpisah', () => {
  const { items, konflik } = gabungItemSama([baris({ karyawan_id: 1 }), baris({ karyawan_id: 2 }), baris({ karyawan_id: 1 })]);
  assert.equal(konflik.length, 0);
  assert.deepEqual(items.map((i) => [i.karyawan_id, i.jumlah]), [[1, 2], [2, 1]]);
});

test('gabung item: harga atau diskon berbeda dilaporkan sebagai konflik di baris yang tepat', () => {
  assert.equal(gabungItemSama([baris(), baris({ diskon: 10, diskon_tipe: '%' })]).konflik[0].indeks, 1);
  assert.equal(gabungItemSama([baris({ harga_satuan: 5000 }), baris()]).konflik.length, 1);
  assert.equal(gabungItemSama([baris({ harga_satuan: 5000 }), baris({ harga_satuan: 5000 })]).konflik.length, 0);
});

test('gabung item: jumlah gabungan tidak boleh melebihi 999', () => {
  assert.equal(gabungItemSama([baris({ jumlah: 600 }), baris({ jumlah: 400 })]).konflik.length, 1);
  assert.equal(gabungItemSama([baris({ jumlah: 600 }), baris({ jumlah: 399 })]).konflik.length, 0);
});

test('layanan DS (harga_layanan_id) dan layanan lama dengan id sama tidak digabung', () => {
  const { items, konflik } = gabungItemSama([
    { tipe: 'layanan', layanan_id: 3, jumlah: 1, diskon: 0, diskon_tipe: 'Rp' },
    { tipe: 'layanan', harga_layanan_id: 3, jumlah: 1, diskon: 0, diskon_tipe: 'Rp' },
    { tipe: 'layanan', harga_layanan_id: 3, jumlah: 2, diskon: 0, diskon_tipe: 'Rp' },
  ]);
  assert.equal(konflik.length, 0);
  assert.deepEqual(items.map((i) => [i.layanan_id ?? null, i.harga_layanan_id ?? null, i.jumlah]), [[3, null, 1], [null, 3, 3]]);
});
