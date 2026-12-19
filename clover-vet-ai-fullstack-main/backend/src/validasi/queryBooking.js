import { z } from 'zod';
import { daftarNilai } from '../config/aturan.js';
import { tanggalAda } from './skemaBooking.js';

// Parameter yang dikirim kosong ("") dianggap tidak dikirim
const opsionalQuery = (skema) =>
  z.preprocess((v) => (v === '' ? undefined : v), skema.optional());

const salahSatu = (daftar) =>
  z.string().refine((v) => daftar.includes(v), `Harus salah satu dari: ${daftar.join(', ')}`);

export const urutanTersedia = ['jadwal_desc', 'jadwal_asc', 'dibuat_desc'];
const BATAS_PER_HALAMAN = 100;

const skemaTanggal = z.string().refine(tanggalAda, 'Tanggal tidak valid (format YYYY-MM-DD)');

const skema = z
  .object({
    tanggal_dari: opsionalQuery(skemaTanggal),
    tanggal_sampai: opsionalQuery(skemaTanggal),
    status_booking: opsionalQuery(salahSatu(daftarNilai.statusBooking)),
    saluran: opsionalQuery(salahSatu(daftarNilai.saluran)),
    keperluan: opsionalQuery(
      z.string().trim().toLowerCase().regex(/^[a-z_]+$/, 'Kode layanan tidak valid'),
    ),
    q: opsionalQuery(z.string().trim().max(100, 'Maksimal 100 karakter')),
    halaman: opsionalQuery(z.coerce.number().int('Harus bilangan bulat').min(1, 'Minimal 1')),
    per_halaman: opsionalQuery(
      z.coerce.number().int('Harus bilangan bulat').min(1, 'Minimal 1')
        .max(BATAS_PER_HALAMAN, `Maksimal ${BATAS_PER_HALAMAN}`),
    ),
    urut: opsionalQuery(salahSatu(urutanTersedia)),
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
export function validasiQueryDaftarBooking(query) {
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
  return {
    ok: true,
    data: {
      ...d,
      halaman: d.halaman ?? 1,
      per_halaman: d.per_halaman ?? 20,
      urut: d.urut ?? 'jadwal_desc',
    },
  };
}