import { z } from 'zod';

const idKategori = z.number().int('Harus bilangan bulat').positive('Harus lebih dari 0')
  .max(32767, 'Terlalu besar'); // kolom id bertipe SMALLINT
const kode = z.string().trim()
  .min(1, 'Wajib diisi').max(30, 'Maksimal 30 karakter')
  .regex(/^[a-z0-9_]+$/, 'Hanya huruf kecil, angka, dan garis bawah (_)');
const nama = z.string().trim().min(1, 'Wajib diisi').max(50, 'Maksimal 50 karakter');
const jalur = z.enum(['medis', 'grooming'], 'Harus medis atau grooming');
const harga = z.number().int('Harus bilangan bulat (rupiah)')
  .min(0, 'Tidak boleh negatif').max(1_000_000_000, 'Terlalu besar');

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

// Hanya field yang dikirim yang diubah. Field yang dikirim null berarti dikosongkan.
function validasiUbah(skema, fieldUbah, body) {
  const sumber = body && typeof body === 'object' ? body : {};
  const hasil = jalankan(skema, sumber);
  if (!hasil.ok) return hasil;
  const dikirim = fieldUbah.filter((f) => Object.hasOwn(sumber, f));
  if (dikirim.length === 0) {
    return { ok: false, galat: [{ field: 'body', pesan: 'Kirim minimal satu field yang diubah' }] };
  }
  const data = {};
  for (const f of dikirim) data[f] = hasil.data[f] ?? null;
  return { ok: true, data };
}

// ---------- Layanan ----------
const skemaBuatLayanan = z.object({
  kode,
  nama,
  jalur: jalur.nullish(), // kosong = tanpa jalur (kapasitas slot tidak dicek)
  harga: harga.nullish(), // kosong = belum ditentukan (belum bisa masuk tagihan)
  aktif: z.boolean('Harus true atau false').default(true),
  bisa_dibooking: z.boolean('Harus true atau false').default(true),
  kategori_id: idKategori.nullish(),
});

export function validasiBuatLayanan(body) {
  const hasil = jalankan(skemaBuatLayanan, body);
  if (!hasil.ok) return hasil;
  const d = hasil.data;
  return {
    ok: true,
    data: {
      kode: d.kode,
      nama: d.nama,
      jalur: d.jalur ?? null,
      harga: d.harga ?? null,
      aktif: d.aktif,
      bisa_dibooking: d.bisa_dibooking,
      kategori_id: d.kategori_id ?? null,
    },
  };
}

// kode tidak bisa diubah: dipakai chatbot dan form booking sebagai identitas layanan
const skemaUbahLayanan = z.object({
  nama: nama.optional(),
  jalur: jalur.nullish(),
  harga: harga.nullish(),
  aktif: z.boolean('Harus true atau false').optional(),
  bisa_dibooking: z.boolean('Harus true atau false').optional(),
  kategori_id: idKategori.nullish(),
});
const FIELD_UBAH_LAYANAN = ['nama', 'jalur', 'harga', 'aktif', 'bisa_dibooking', 'kategori_id'];

export function validasiUbahLayanan(body) {
  if (body && typeof body === 'object' && Object.hasOwn(body, 'kode')) {
    return { ok: false, galat: [{ field: 'kode', pesan: 'Kode layanan tidak bisa diubah' }] };
  }
  const hasil = validasiUbah(skemaUbahLayanan, FIELD_UBAH_LAYANAN, body);
  const kosong = hasil.ok && ['nama', 'aktif', 'bisa_dibooking'].find((f) => hasil.data[f] === null);
  if (kosong) return { ok: false, galat: [{ field: kosong, pesan: 'Tidak boleh dikosongkan' }] };
  return hasil;
}

// ---------- Kategori layanan ----------
const skemaBuatKategori = z.object({ kode, nama });

export function validasiBuatKategori(body) {
  return jalankan(skemaBuatKategori, body);
}

// Hanya nama yang bisa diubah; kode tetap karena skema gaji memakainya
const skemaUbahKategori = z.object({ nama });

export function validasiUbahKategori(body) {
  if (body && typeof body === 'object' && Object.hasOwn(body, 'kode')) {
    return { ok: false, galat: [{ field: 'kode', pesan: 'Kode kategori tidak bisa diubah' }] };
  }
  return jalankan(skemaUbahKategori, body);
}