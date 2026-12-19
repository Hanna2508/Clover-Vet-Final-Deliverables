import { z } from 'zod';
import { daftarNilai } from '../config/aturan.js';
import { skemaBooking, tanggalAda } from './skemaBooking.js';
import { normalisasiKodeLayananBooking } from '../utils/layananBooking.js';

const kosongJadiNull = (v) => (typeof v === 'string' && v.trim() === '' ? null : v);

const salahSatu = (daftar) =>
  z.string().refine((v) => daftar.includes(v), `Harus salah satu dari: ${daftar.join(', ')}`);

const idDokter = z.number().int('Harus bilangan bulat').positive('Harus lebih dari 0');

function daftarGalat(error) {
  return error.issues.map((i) => ({
    field: i.path.join('.') || 'body',
    pesan: i.code === 'invalid_type' ? 'Wajib diisi atau tipe data salah' : i.message,
  }));
}

// ---------- Admin membuat booking ----------
export const SALURAN_ADMIN = ['admin_whatsapp'];
const STATUS_AWAL = ['menunggu', 'dikonfirmasi'];

const skemaTambahanAdmin = z.object({
  saluran: salahSatu(SALURAN_ADMIN),
  status_booking: z.preprocess(kosongJadiNull, salahSatu(STATUS_AWAL).nullish()),
  dokter_id: idDokter.nullish(),
  idempotency_key: z.preprocess(
    kosongJadiNull,
    z.string().trim().max(64, 'Maksimal 64 karakter').nullish(),
  ),
});

// Data booking memakai skema yang sama dengan chatbot (nama field DS), ditambah field khusus admin
export function validasiBookingAdmin(body) {
  const sumber = body && typeof body === 'object' ? body : {};
  const daftar = [];

  const utama = skemaBooking.safeParse(sumber);
  if (!utama.success) daftar.push(...daftarGalat(utama.error));
  const tambahan = skemaTambahanAdmin.safeParse(sumber);
  if (!tambahan.success) daftar.push(...daftarGalat(tambahan.error));
  if (daftar.length > 0) return { ok: false, galat: daftar };

  const t = tambahan.data;
  return {
    ok: true,
    data: {
      ...utama.data,
      saluran: t.saluran,
      status_booking: t.status_booking ?? 'menunggu',
      dokter_id: t.dokter_id ?? null,
      idempotency_key: t.idempotency_key ?? null,
    },
  };
}

// ---------- Ubah dokter dan catatan ----------
const skemaUbahBooking = z
  .object({
    dokter_id: idDokter.nullable().optional(), // null = hapus dokter
    notes: z.preprocess(
      kosongJadiNull,
      z.string().trim().max(200, 'Maksimal 200 karakter').nullable().optional(),
    ),
  })
  .superRefine((d, ctx) => {
    if (d.dokter_id === undefined && d.notes === undefined) {
      ctx.addIssue({ code: 'custom', path: [], message: 'Isi minimal satu field: dokter_id atau notes' });
    }
  });

export function validasiUbahBooking(body) {
  const hasil = skemaUbahBooking.safeParse(body && typeof body === 'object' ? body : {});
  return hasil.success
    ? { ok: true, data: hasil.data }
    : { ok: false, galat: daftarGalat(hasil.error) };
}

// ---------- Jadwal ulang ----------
// Tanggal, jam, layanan, dan dokter diganti sekaligus. dokter_id: tidak dikirim = tidak diubah, null = hapus dokter.
const skemaJadwalBooking = z.object({
  keperluan: z.string().trim().toLowerCase().regex(/^[a-z_]+$/, 'Kode layanan tidak valid'),
  tanggal_kedatangan: z.string().refine(tanggalAda, 'Tanggal tidak valid (format YYYY-MM-DD)'),
  jam_kedatangan: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Jam tidak valid (format HH:MM)'),
  dokter_id: idDokter.nullable().optional(),
});

export function validasiJadwalBooking(body) {
  const hasil = skemaJadwalBooking.safeParse(body && typeof body === 'object' ? body : {});
  return hasil.success
    ? {
      ok: true,
      data: {
        ...hasil.data,
        keperluan: normalisasiKodeLayananBooking(hasil.data.keperluan),
      },
    }
    : { ok: false, galat: daftarGalat(hasil.error) };
}

// ---------- Ubah status ----------
const skemaUbahStatus = z.object({ status_booking: salahSatu(daftarNilai.statusBooking) });

export function validasiUbahStatus(body) {
  const hasil = skemaUbahStatus.safeParse(body && typeof body === 'object' ? body : {});
  return hasil.success
    ? { ok: true, data: hasil.data }
    : { ok: false, galat: daftarGalat(hasil.error) };
}