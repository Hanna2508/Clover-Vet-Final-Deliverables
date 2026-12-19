import test from 'node:test';
import assert from 'node:assert/strict';
import { hitungLaporan, infoPeriode, tarifLembur } from './hitungGaji.js';

const orang = (id, jabatan, lain = {}) => ({
  id, nama: `K${id}`, jabatan, dokter_id: null, gaji_pokok: 1000000, uang_mesh: 0,
  lembur_per_jam: 20000, peran_tambahan: [], fee: {}, ...lain,
});
const hitung = (karyawan, { tagihan = [], isian = [], laba = 0, dana = 0 } = {}) => hitungLaporan({
  periode: infoPeriode('2026-11'),
  pengaturan: { laba_bersih: laba, dana_pengembangan: dana },
  karyawan, tagihan, penyesuaian: new Map(isian),
});

test('periode 26 sampai 25, dibayar tanggal 1 dan 15 bulan berikutnya', () => {
  const p = infoPeriode('2026-01');
  assert.deepEqual([p.awal, p.akhir, p.tanggal_bayar_1, p.tanggal_bayar_15],
    ['2025-12-26', '2026-01-25', '2026-02-01', '2026-02-15']);
});

test('admin: lembur, reservasi, rating, bonus, potongan', () => {
  const { karyawan: [k] } = hitung([orang(1, 'frontliner')], {
    isian: [[1, { jam_lembur: 2, jumlah_reservasi: 3, jumlah_rating: 1, bonus: 50000, potongan: 10000 }]],
  });
  assert.equal(k.total_tanggal_1, 1000000 + 40000 + 50000 - 10000);
  assert.equal(k.total_tanggal_15, 15000 + 5000);
});

test('manajemen dan dividen investor', () => {
  const { karyawan: [k] } = hitung(
    [orang(1, 'dokter', { peran_tambahan: ['manajemen', 'investor'], fee: { investasi_persen: 60 } })],
    { laba: 10000000, dana: 500000 },
  );
  assert.equal(k.tanggal15.find((x) => x.label === 'Fee Manajemen').jumlah, 500000);
  assert.equal(k.tanggal1.find((x) => x.label === 'Dividen Investor').jumlah, 5400000);
});

// ---------- Perbaikan hasil review gaji ----------
const tagihanGrooming = (item) => ({
  no_tagihan: 'INV-1', dokter_id: null, pasien: 'Mochi',
  items: [item],
  riwayat_bayar: [{ jumlah: item.subtotal, pajak: 0, tanggal: '2026-11-10' }],
});

test('fee tindakan dan operasi bawaan 5% dan 10%', () => {
  const tagihan = [{
    no_tagihan: 'INV-1', dokter_id: 7, pasien: 'Mochi',
    items: [
      { nama: 'Pemeriksaan', kategori: 'Tindakan', qty: 1, gelombang: 1, subtotal: 200000, karyawan_id: null },
      { nama: 'Operasi', kategori: 'Operasi', qty: 1, gelombang: 1, subtotal: 1000000, karyawan_id: null },
    ],
    riwayat_bayar: [{ jumlah: 1200000, pajak: 0, tanggal: '2026-11-10' }],
  }];
  const { karyawan: [k] } = hitung([orang(1, 'dokter', { dokter_id: 7 })], { tagihan });
  assert.equal(k.tanggal15.find((x) => x.label === 'Fee Tindakan').jumlah, 10000);
  assert.equal(k.tanggal15.find((x) => x.label === 'Fee Operasi').jumlah, 100000);
});

test('tarif lembur kosong: paramedis 13000; dokter, groomer, frontliner gapok / 360', () => {
  const tanpaTarif = { lembur_per_jam: 0, gaji_pokok: 3600000 };
  assert.equal(tarifLembur({ ...tanpaTarif, peran: ['paramedis'] }), 13000);
  assert.equal(tarifLembur({ ...tanpaTarif, peran: ['dokter'] }), 10000);
  assert.equal(tarifLembur({ ...tanpaTarif, peran: ['groomer'] }), 10000);
  assert.equal(tarifLembur({ ...tanpaTarif, peran: ['admin'] }), 10000);
  assert.equal(tarifLembur({ ...tanpaTarif, peran: ['finance'] }), 0);
  assert.equal(tarifLembur({ ...tanpaTarif, lembur_per_jam: 25000, peran: ['paramedis'] }), 25000);

  const { karyawan: [k] } = hitung([orang(1, 'paramedis', { lembur_per_jam: 0 })], { isian: [[1, { jam_lembur: 2 }]] });
  assert.equal(k.tanggal1.find((x) => x.label === 'Uang Lembur').jumlah, 26000);
});

test('fee grooming dan cukur per pelaksana, tidak dibagi rata', () => {
  const tagihan = [
    tagihanGrooming({ nama: 'Grooming', kategori: 'Grooming', qty: 3, gelombang: 1, subtotal: 300000, karyawan_id: 1 }),
    { ...tagihanGrooming({ nama: 'Grooming', kategori: 'Grooming', qty: 1, gelombang: 1, subtotal: 100000, karyawan_id: 2 }), no_tagihan: 'INV-2' },
    { ...tagihanGrooming({ nama: 'Cukur', kategori: 'Cukur', qty: 2, gelombang: 1, subtotal: 100000, karyawan_id: 2 }), no_tagihan: 'INV-3' },
    { ...tagihanGrooming({ nama: 'Grooming', kategori: 'Grooming', qty: 4, gelombang: 1, subtotal: 400000, karyawan_id: null }), no_tagihan: 'INV-4' },
  ];
  const hasil = hitung([orang(1, 'groomer'), orang(2, 'groomer')], { tagihan });
  const [a, b] = hasil.karyawan;
  assert.equal(a.tanggal15.find((x) => x.label === 'Fee Grooming').jumlah, 3 * 5000);
  assert.equal(a.tanggal15.find((x) => x.label === 'Fee Cukur').jumlah, 0);
  assert.equal(b.tanggal15.find((x) => x.label === 'Fee Grooming').jumlah, 1 * 5000);
  assert.equal(b.tanggal15.find((x) => x.label === 'Fee Cukur').jumlah, 2 * 7500);
  assert.deepEqual(hasil.ringkasan.tanpa_pelaksana, { grooming: 4, cukur: 0 });
});

test('finance: gaji pokok saja dan masuk total; khusus tidak masuk total', () => {
  const hasil = hitung([
    orang(1, 'finance_marketing', { gaji_pokok: 4000000 }),
    orang(2, 'lainnya', { gaji_pokok: 5000000, peran_tambahan: ['khusus'], fee: { khusus_nominal: 1000000 } }),
  ]);
  const [finance, khusus] = hasil.karyawan;
  assert.deepEqual(finance.peran, ['finance']);
  assert.equal(finance.tanggal15.length, 0);
  assert.equal(finance.total, 4000000);
  assert.equal(finance.tidak_masuk_laporan, false);
  assert.equal(khusus.tidak_masuk_laporan, true);
  assert.equal(hasil.ringkasan.total_gaji, 4000000);
  assert.equal(hasil.ringkasan.total_khusus, 6000000);
});

test('antar jemput tidak ikut omzet tindakan dokter', () => {
  const tagihan = [{
    no_tagihan: 'INV-9', dokter_id: 7, pasien: 'Mochi',
    items: [
      { nama: 'Antar-jemput hewan (>3 km)', kategori: 'Antar Jemput', qty: 1, gelombang: 1, subtotal: 100000, karyawan_id: null },
      { nama: 'Pemeriksaan', kategori: 'Tindakan', qty: 1, gelombang: 1, subtotal: 200000, karyawan_id: null },
    ],
    riwayat_bayar: [{ jumlah: 300000, pajak: 0, tanggal: '2026-11-10' }],
  }];
  const { karyawan: [k] } = hitung([orang(1, 'dokter', { dokter_id: 7 })], { tagihan });
  assert.equal(k.tanggal15.find((x) => x.label === 'Fee Tindakan').jumlah, 10000); // 5% x 200.000, bukan 300.000
});

test('lembur dari gapok dibulatkan sekali di total, bukan per jam', () => {
  // 3.500.000 / 360 = 9.722,22 per jam; 7 jam = 68.055,56 -> 68.056 (bukan 9.722 x 7 = 68.054)
  const { karyawan: [k] } = hitung([orang(1, 'dokter', { dokter_id: 7, lembur_per_jam: 0, gaji_pokok: 3500000 })], {
    isian: [[1, { jam_lembur: 7 }]],
  });
  assert.equal(k.tanggal1.find((x) => x.label === 'Uang Lembur').jumlah, 68056);
});

test('obat dokter ikut omzet fee tindakan; pakan dan alat tidak', () => {
  const tagihan = [{
    no_tagihan: 'INV-10', dokter_id: 7, pasien: 'Mochi',
    items: [
      { nama: 'Pemeriksaan', kategori: 'Tindakan', qty: 1, gelombang: 1, subtotal: 200000, karyawan_id: null },
      { nama: 'Antibiotik', kategori: 'Obat', qty: 1, gelombang: 1, subtotal: 100000, karyawan_id: null },
      { nama: 'Pakan', kategori: 'Pakan', qty: 1, gelombang: 1, subtotal: 50000, karyawan_id: null },
      { nama: 'Kalung', kategori: 'Alat Hewan', qty: 1, gelombang: 1, subtotal: 50000, karyawan_id: null },
    ],
    riwayat_bayar: [{ jumlah: 400000, pajak: 0, tanggal: '2026-11-10' }],
  }];
  const { karyawan: [k] } = hitung([orang(1, 'dokter', { dokter_id: 7 })], { tagihan });
  assert.equal(k.tanggal15.find((x) => x.label === 'Fee Tindakan').jumlah, 15000); // 5% x (200.000 + 100.000)
});
