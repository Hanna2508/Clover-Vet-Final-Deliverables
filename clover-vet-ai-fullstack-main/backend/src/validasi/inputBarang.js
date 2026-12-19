import { z } from 'zod';
import { JENIS_BARANG } from './inputTagihan.js';

const nama = z.string().trim().min(1, 'Wajib diisi').max(100, 'Maksimal 100 karakter');
const jenis = z.string().refine(
  (v) => JENIS_BARANG.includes(v),
  `Harus salah satu dari: ${JENIS_BARANG.join(', ')}`,
);
const harga = z.number('Wajib diisi atau tipe data salah')
  .int('Harus bilangan bulat (rupiah)')
  .min(0, 'Tidak boleh negatif')
  .max(1_000_000_000, 'Terlalu besar');

function jalankan(skema, data) {
  const hasil = skema.safeParse(data && typeof data === 'object' ? data : {});
  return hasil.success
    ? { ok: true, data: hasil.data }
    : {
      ok: false,
      galat: hasil.error.issues.map((i) => ({
        field: i.path.join('.') || 'body',
        pesan: i.code === 'invalid_type' ? 'Wajib diisi atau tipe data salah' : i.message,
      })),
    };
}

// ---------- Tambah barang ----------
const skemaBuat = z.object({
  nama,
  jenis,
  harga,
  aktif: z.boolean('Harus true atau false').default(true),
});

export function validasiBuatBarang(body) {
  return jalankan(skemaBuat, body);
}

// ---------- Ubah barang ----------
// jenis tidak bisa diubah: dipakai tagihan_item sebagai tipe item.
const skemaUbah = z.object({
  nama: nama.optional(),
  harga: harga.optional(),
  aktif: z.boolean('Harus true atau false').optional(),
});
const FIELD_UBAH = ['nama', 'harga', 'aktif'];

export function validasiUbahBarang(body) {
  const sumber = body && typeof body === 'object' ? body : {};
  if (Object.hasOwn(sumber, 'jenis')) {
    return { ok: false, galat: [{ field: 'jenis', pesan: 'Jenis barang tidak bisa diubah' }] };
  }
  const hasil = jalankan(skemaUbah, sumber);
  if (!hasil.ok) return hasil;
  const dikirim = FIELD_UBAH.filter((f) => Object.hasOwn(sumber, f));
  if (dikirim.length === 0) {
    return { ok: false, galat: [{ field: 'body', pesan: 'Kirim minimal satu field yang diubah' }] };
  }
  const data = {};
  for (const f of dikirim) data[f] = hasil.data[f];
  return { ok: true, data };
}