import { z } from 'zod';
import { METODE_BAYAR } from '../config/pembayaran.js';
import { TIPE_DISKON, gabungItemSama } from '../config/itemTagihan.js';
export const STATUS_TAGIHAN = ['menunggu_pembayaran', 'deposit', 'lunas_bersyarat', 'dibayar'];
export const TIPE_ITEM = ['layanan', 'obat', 'alat', 'makanan'];
export const JENIS_BARANG = ['obat', 'alat', 'makanan'];
export const JABATAN_KARYAWAN = ['dokter', 'paramedis', 'groomer', 'frontliner', 'paramedis_groomer', 'finance_marketing', 'lainnya'];

// Parameter yang dikirim kosong ("") dianggap tidak dikirim
const opsionalQuery = (skema) =>
  z.preprocess((v) => (v === '' ? undefined : v), skema.optional());

const salahSatu = (daftar) =>
  z.string().refine((v) => daftar.includes(v), `Harus salah satu dari: ${daftar.join(', ')}`);

const idPositif = z.number().int('Harus bilangan bulat').positive('Harus lebih dari 0');

function daftarGalat(error, pesanTipe) {
  return error.issues.map((i) => ({
    field: i.path.join('.') || 'body',
    pesan: i.code === 'invalid_type' ? pesanTipe : i.message,
  }));
}

function jalankan(skema, data, pesanTipe, ubah = (d) => d) {
  const hasil = skema.safeParse(data && typeof data === 'object' ? data : {});
  return hasil.success
    ? { ok: true, data: ubah(hasil.data) }
    : { ok: false, galat: daftarGalat(hasil.error, pesanTipe) };
}

// ---------- Daftar tagihan (query) ----------
const BATAS_PER_HALAMAN = 100;

const skemaQueryDaftar = z.object({
  status_tagihan: opsionalQuery(salahSatu(STATUS_TAGIHAN)),
  q: opsionalQuery(z.string().trim().max(100, 'Maksimal 100 karakter')),
  halaman: opsionalQuery(z.coerce.number().int('Harus bilangan bulat').min(1, 'Minimal 1')),
  per_halaman: opsionalQuery(
    z.coerce.number().int('Harus bilangan bulat').min(1, 'Minimal 1')
      .max(BATAS_PER_HALAMAN, `Maksimal ${BATAS_PER_HALAMAN}`),
  ),
});

// status_tagihan tidak dikirim = semua status
export function validasiQueryDaftarTagihan(query) {
  return jalankan(skemaQueryDaftar, query, 'Format salah', (d) => ({
    ...d,
    halaman: d.halaman ?? 1,
    per_halaman: d.per_halaman ?? 20,
  }));
}

// ---------- Membuat tagihan ----------
// Diskon: tipe '%' = 0 sampai 100 (maksimal 2 desimal); tipe 'Rp' = rupiah bulat.
// Batas terhadap harga item dicek di service karena butuh harga.
function cekDiskon(d, ctx, awal = []) {
  if (d.diskon_tipe === '%') {
    if (d.diskon > 100) {
      ctx.addIssue({ code: 'custom', path: [...awal, 'diskon'], message: 'Diskon persen maksimal 100' });
    } else if (Math.abs(d.diskon * 100 - Math.round(d.diskon * 100)) > 1e-9) {
      ctx.addIssue({ code: 'custom', path: [...awal, 'diskon'], message: 'Maksimal 2 angka desimal' });
    }
  } else if (!Number.isInteger(d.diskon)) {
    ctx.addIssue({ code: 'custom', path: [...awal, 'diskon'], message: 'Diskon rupiah harus bilangan bulat' });
  }
}

// Item yang sama digabung (lihat gabungItemSama); yang tidak bisa digabung ditandai sebagai galat
function cekItemSama(items, ctx) {
  for (const k of gabungItemSama(items).konflik) {
    ctx.addIssue({ code: 'custom', path: ['items', k.indeks, k.kolom], message: k.pesan });
  }
}

const skemaItem = z
  .object({
    tipe: salahSatu(TIPE_ITEM),
    layanan_id: idPositif.nullish(), // layanan dari tabel layanan (cara lama)
    harga_layanan_id: idPositif.nullish(), // layanan dari katalog DS (GET /api/katalog-layanan)
    barang_id: idPositif.nullish(),
    karyawan_id: idPositif.nullish(), // pelaksana, untuk komisi di laporan gaji
    jumlah: z.number().int('Harus bilangan bulat').min(1, 'Minimal 1').max(999, 'Maksimal 999').default(1),
    // harga_satuan kosong = pakai harga katalog; diisi = harga manual dari FE
    harga_satuan: z.number().int('Harus bilangan bulat').min(0, 'Tidak boleh negatif')
      .max(1_000_000_000_000, 'Terlalu besar').nullish(),
    diskon: z.number().min(0, 'Tidak boleh negatif').default(0),
    diskon_tipe: salahSatu(TIPE_DISKON).default('Rp'),
  })
  .superRefine((i, ctx) => {
    cekDiskon(i, ctx);
    if (i.tipe === 'layanan') {
      if (i.layanan_id == null && i.harga_layanan_id == null) {
        ctx.addIssue({ code: 'custom', path: ['layanan_id'], message: 'Wajib diisi untuk tipe layanan' });
      }
      if (i.layanan_id != null && i.harga_layanan_id != null) {
        ctx.addIssue({ code: 'custom', path: ['harga_layanan_id'], message: 'Isi salah satu saja: layanan_id atau harga_layanan_id' });
      }
      if (i.barang_id != null) {
        ctx.addIssue({ code: 'custom', path: ['barang_id'], message: 'Tidak boleh diisi untuk tipe layanan' });
      }
    } else {
      if (i.barang_id == null) {
        ctx.addIssue({ code: 'custom', path: ['barang_id'], message: 'Wajib diisi untuk tipe obat atau alat' });
      }
      if (i.layanan_id != null) {
        ctx.addIssue({ code: 'custom', path: ['layanan_id'], message: 'Tidak boleh diisi untuk tipe obat atau alat' });
      }
      if (i.harga_layanan_id != null) {
        ctx.addIssue({ code: 'custom', path: ['harga_layanan_id'], message: 'Tidak boleh diisi untuk tipe obat atau alat' });
      }
    }
  });

// Pasien ditentukan lewat booking_id ATAU hewan_id (pemilik diambil dari data hewan)
const skemaBuatTagihan = z
  .object({
    booking_id: z.string().trim().toUpperCase()
      .regex(/^CVB-[0-9]{4,}$/, 'Format booking_id tidak valid').nullish(),
    hewan_id: idPositif.nullish(),
    dokter_id: idPositif.nullish(), // kosong + ada booking = ikut dokter di booking
    items: z.array(skemaItem).min(1, 'Minimal 1 item').max(50, 'Maksimal 50 item'),
    // Pembayaran awal: 0 = belum bayar, kurang dari total = DP, sama dengan total = langsung lunas
    bayar_awal: z.number().int('Harus bilangan bulat').min(0, 'Tidak boleh negatif')
      .max(1_000_000_000_000, 'Terlalu besar').default(0),
    metode_bayar_awal: salahSatu(METODE_BAYAR).default('cash'), // seperti FE: tidak dikirim = cash
  })
  .superRefine((d, ctx) => {
    if ((d.booking_id == null) === (d.hewan_id == null)) {
      ctx.addIssue({ code: 'custom', path: ['booking_id'], message: 'Isi salah satu: booking_id atau hewan_id' });
    }
    cekItemSama(d.items, ctx);
  });

export function validasiBuatTagihan(body) {
  return jalankan(skemaBuatTagihan, body, 'Wajib diisi atau tipe data salah', (d) => ({
    ...d,
    items: gabungItemSama(d.items).items,
  }));
}

// ---------- Revisi tagihan ----------
// Invoice tidak diedit di tempat. Perubahan isi dicatat sebagai Revisi ke-N (nomor invoice tetap) dan
// kondisi sebelumnya tersimpan di riwayat. items menggantikan item lama; item lama dikenali dari
// tipe + layanan_id/harga_layanan_id/barang_id, dan kalau harga_satuan tidak dikirim, harga lamanya dipertahankan.
const alasanOpsional = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
  z.string().trim().max(200, 'Maksimal 200 karakter').nullish(),
);

const skemaRevisiTagihan = z
  .object({
    dokter_id: idPositif.nullish(), // kosong = dokter tidak diubah
    items: z.array(skemaItem).min(1, 'Minimal 1 item').max(50, 'Maksimal 50 item'),
    alasan: alasanOpsional,
  })
  .superRefine((d, ctx) => cekItemSama(d.items, ctx));

export function validasiRevisiTagihan(body) {
  return jalankan(skemaRevisiTagihan, body, 'Wajib diisi atau tipe data salah', (d) => ({
    dokter_id: d.dokter_id ?? null,
    items: gabungItemSama(d.items).items,
    alasan: d.alasan ?? null,
  }));
}

// ---------- Ubah status ----------
// metode dipakai kalau status 'dibayar' membuat pelunasan otomatis (tidak dikirim = cash)
const skemaUbahStatus = z.object({
  status_tagihan: salahSatu(STATUS_TAGIHAN),
  metode: opsionalQuery(salahSatu(METODE_BAYAR)),
});

// ---------- Dropdown barang dan karyawan (query) ----------
const aktifQuery = opsionalQuery(salahSatu(['true', 'false']));
const keBoolean = (aktif) => (aktif === undefined ? undefined : aktif === 'true');

const skemaQueryBarang = z.object({ aktif: aktifQuery, jenis: opsionalQuery(salahSatu(JENIS_BARANG)) });
const skemaQueryKaryawan = z.object({ aktif: aktifQuery, jabatan: opsionalQuery(salahSatu(JABATAN_KARYAWAN)) });

export function validasiQueryBarang(query) {
  return jalankan(skemaQueryBarang, query, 'Format salah', (d) => ({ ...d, aktif: keBoolean(d.aktif) }));
}

export function validasiQueryKaryawan(query) {
  return jalankan(skemaQueryKaryawan, query, 'Format salah', (d) => ({ ...d, aktif: keBoolean(d.aktif) }));
}


// ---------- Catat pembayaran (DP, pelunasan, atau lunas bersyarat) ----------
// Keterangan (dp / pelunasan / lunas / ...) dan pajak ditentukan BE, bukan dikirim FE.
// bersyarat = true hanya boleh kalau pembayaran belum melunasi sisa (dicek di service).
const skemaPembayaran = z
  .object({
    jumlah: z.number().int('Harus bilangan bulat').positive('Harus lebih dari 0')
      .max(1_000_000_000_000, 'Terlalu besar'),
    metode: salahSatu(METODE_BAYAR).default('cash'), // seperti FE: tidak dikirim = cash
    bersyarat: z.boolean('Harus true atau false').default(false),
    catatan: z.preprocess(
      (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
      z.string().trim().max(120, 'Maksimal 120 karakter').nullish(),
    ),
  })
  .superRefine((d, ctx) => {
    if (d.bersyarat && !d.catatan) {
      ctx.addIssue({ code: 'custom', path: ['catatan'], message: 'Syarat wajib diisi untuk lunas bersyarat' });
    }
  });

export function validasiCatatPembayaran(body) {
  return jalankan(skemaPembayaran, body, 'Wajib diisi atau tipe data salah', (d) => ({
    jumlah: d.jumlah,
    metode: d.metode,
    bersyarat: d.bersyarat,
    catatan: d.catatan ?? null,
  }));
}

// ---------- Atur diskon per item ----------
const skemaUbahDiskon = z.object({
  items: z.array(z.object({
    item_id: idPositif,
    diskon: z.number().min(0, 'Tidak boleh negatif'),
    diskon_tipe: salahSatu(TIPE_DISKON).default('Rp'),
  })).min(1, 'Minimal 1 item').max(50, 'Maksimal 50 item'),
  alasan: alasanOpsional,
}).superRefine((d, ctx) => {
  d.items.forEach((item, i) => cekDiskon(item, ctx, ['items', i]));
});

export function validasiUbahDiskon(body) {
  return jalankan(skemaUbahDiskon, body, 'Wajib diisi atau tipe data salah', (d) => ({
    items: d.items,
    alasan: d.alasan ?? null,
  }));
}
