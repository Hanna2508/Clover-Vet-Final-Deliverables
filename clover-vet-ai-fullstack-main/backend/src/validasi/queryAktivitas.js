import { z } from 'zod';
import { tanggalAda } from './skemaBooking.js';

// Parameter yang dikirim kosong ("") dianggap tidak dikirim
const opsionalQuery = (skema) =>
  z.preprocess((v) => (v === '' ? undefined : v), skema.optional());

const BATAS_PER_HALAMAN = 100;
const skemaTanggal = z.string().refine(tanggalAda, 'Tanggal tidak valid (format YYYY-MM-DD)');

const skema = z
  .object({
    pengguna_id: opsionalQuery(z.coerce.number().int('Harus bilangan bulat').min(1, 'Minimal 1')),
    aksi: opsionalQuery(
      z.string().trim().toLowerCase().regex(/^[a-z_.]+$/, 'Hanya huruf kecil, _ dan .').max(50, 'Maksimal 50 karakter'),
    ),
    tanggal_dari: opsionalQuery(skemaTanggal),
    tanggal_sampai: opsionalQuery(skemaTanggal),
    halaman: opsionalQuery(z.coerce.number().int('Harus bilangan bulat').min(1, 'Minimal 1')),
    per_halaman: opsionalQuery(
      z.coerce.number().int('Harus bilangan bulat').min(1, 'Minimal 1')
        .max(BATAS_PER_HALAMAN, `Maksimal ${BATAS_PER_HALAMAN}`),
    ),
  })
  .superRefine((d, ctx) => {
    if (d.tanggal_dari && d.tanggal_sampai && d.tanggal_dari > d.tanggal_sampai) {
      ctx.addIssue({
        code: 'custom',
        path: ['tanggal_sampai'],
        message: 'Tidak boleh lebih awal dari tanggal_dari',
      });
    }
  });

// Mengembalikan { ok: true, data } (dengan nilai bawaan terisi) atau { ok: false, galat }
export function validasiQueryAktivitas(query) {
  const hasil = skema.safeParse(query ?? {});
  if (!hasil.success) {
    return {
      ok: false,
      galat: hasil.error.issues.map((i) => ({
        field: i.path.join('.'),
        pesan: i.code === 'invalid_type' ? 'Format salah' : i.message,
      })),
    };
  }
  const d = hasil.data;
  return { ok: true, data: { ...d, halaman: d.halaman ?? 1, per_halaman: d.per_halaman ?? 20 } };
}
