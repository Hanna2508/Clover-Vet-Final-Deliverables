import { z } from 'zod';

export const PERAN_PENGGUNA = ['superadmin', 'dokter', 'admin', 'paramedis_groomer'];

const idPositif = z.number().int('Harus bilangan bulat').positive('Harus lebih dari 0')
  .max(32767, 'Terlalu besar'); // kolom id karyawan bertipe SMALLINT

const namaPengguna = z.string().trim()
  .min(3, 'Minimal 3 karakter')
  .max(50, 'Maksimal 50 karakter')
  .regex(/^[A-Za-z0-9._-]+$/, 'Hanya huruf, angka, titik, garis bawah, dan strip');

// bcrypt hanya membaca 72 byte pertama, jadi kata sandi lebih panjang ditolak
// (bukan dipotong diam-diam)
const kataSandi = z.string()
  .min(8, 'Minimal 8 karakter')
  .refine((v) => Buffer.byteLength(v) <= 72, 'Terlalu panjang (maksimal 72 byte)');

const peran = z.string().refine(
  (v) => PERAN_PENGGUNA.includes(v),
  `Harus salah satu dari: ${PERAN_PENGGUNA.join(', ')}`,
);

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

const skemaBuat = z.object({
  nama_pengguna: namaPengguna,
  kata_sandi: kataSandi,
  peran,
  karyawan_id: idPositif.nullish(),
});

export function validasiBuatPengguna(body) {
  const hasil = jalankan(skemaBuat, body);
  if (!hasil.ok) return hasil;
  return { ok: true, data: { ...hasil.data, karyawan_id: hasil.data.karyawan_id ?? null } };
}

const skemaUbah = z.object({
  peran: peran.optional(),
  aktif: z.boolean('Harus true atau false').optional(),
  karyawan_id: idPositif.nullish(),
});

const FIELD_UBAH = ['peran', 'aktif', 'karyawan_id'];

// Hanya field yang dikirim yang diubah. karyawan_id: null melepas akun dari karyawan.
export function validasiUbahPengguna(body) {
  const sumber = body && typeof body === 'object' ? body : {};
  const hasil = jalankan(skemaUbah, sumber);
  if (!hasil.ok) return hasil;
  const dikirim = FIELD_UBAH.filter((f) => Object.hasOwn(sumber, f));
  if (dikirim.length === 0) {
    return { ok: false, galat: [{ field: 'body', pesan: 'Kirim minimal satu field yang diubah' }] };
  }
  const data = {};
  for (const f of dikirim) data[f] = hasil.data[f] ?? null;
  return { ok: true, data };
}

// Superadmin mengatur ulang kata sandi orang lain
export function validasiResetKataSandi(body) {
  return jalankan(z.object({ kata_sandi: kataSandi }), body);
}

// Pengguna mengganti kata sandinya sendiri
export function validasiGantiKataSandi(body) {
  const hasil = jalankan(z.object({
    kata_sandi_lama: z.string().min(1, 'Wajib diisi').max(200, 'Maksimal 200 karakter'),
    kata_sandi_baru: kataSandi,
  }), body);
  if (!hasil.ok) return hasil;
  if (hasil.data.kata_sandi_baru === hasil.data.kata_sandi_lama) {
    return { ok: false, galat: [{ field: 'kata_sandi_baru', pesan: 'Harus berbeda dari kata sandi lama' }] };
  }
  return hasil;
}

// Filter daftar: ?aktif=true|false &peran=admin
export function validasiQueryPengguna(query) {
  const hasil = jalankan(z.object({
    aktif: z.enum(['true', 'false'], 'Harus true atau false').optional(),
    peran: peran.optional(),
  }), query);
  if (!hasil.ok) return hasil;
  return {
    ok: true,
    data: {
      aktif: hasil.data.aktif === undefined ? undefined : hasil.data.aktif === 'true',
      peran: hasil.data.peran,
    },
  };
}
