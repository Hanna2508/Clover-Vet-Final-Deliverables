import { z } from 'zod';
import { tanggalAda } from './skemaBooking.js';
import { POLA_NO_TAGIHAN } from '../utils/noTagihan.js';

// Parameter yang dikirim kosong ("") dianggap tidak dikirim
const opsionalQuery = (skema) =>
  z.preprocess((v) => (v === '' ? undefined : v), skema.optional());
const kosongJadiNull = (v) => (typeof v === 'string' && v.trim() === '' ? null : v);

const idPositif = z.number().int('Harus bilangan bulat').positive('Harus lebih dari 0')
  .max(2_147_483_647, 'Terlalu besar');
const idDokter = idPositif.max(32767, 'Terlalu besar'); // kolom id dokter bertipe SMALLINT
const noTagihan = z.string().trim().toUpperCase().regex(POLA_NO_TAGIHAN, 'Format no_tagihan tidak valid');
const teksKlinis = (nama) =>
  z.string().trim().min(1, 'Wajib diisi').max(2000, `${nama}: maksimal 2000 karakter`);

// Boleh YYYY-MM-DD (dianggap 00:00) atau YYYY-MM-DDTHH:mm. Tanpa offset dianggap WIB.
const POLA_WAKTU = /^\d{4}-\d{2}-\d{2}(T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/;
const keWib = (v) => {
  if (v.length === 10) return `${v}T00:00:00+07:00`;
  return /(Z|[+-]\d{2}:\d{2})$/.test(v) ? v : `${v}+07:00`;
};
const tanggalRM = z.string()
  .refine((v) => POLA_WAKTU.test(v) && tanggalAda(v.slice(0, 10)),
    'Tanggal tidak valid (format YYYY-MM-DD atau YYYY-MM-DDTHH:mm)')
  .transform(keWib)
  // toleransi 5 menit untuk selisih jam perangkat
  .refine((v) => Date.parse(v) <= Date.now() + 5 * 60_000, 'Tanggal tidak boleh di masa depan');

function jalankan(skema, data, pesanTipe) {
  const hasil = skema.safeParse(data && typeof data === 'object' ? data : {});
  return hasil.success
    ? { ok: true, data: hasil.data }
    : {
      ok: false,
      galat: hasil.error.issues.map((i) => ({
        field: i.path.join('.') || 'body',
        pesan: i.code === 'invalid_type' ? pesanTipe : i.message,
      })),
    };
}

const STATUS_RM = ['Selesai', 'Kontrol Ulang', 'Rawat Inap'];
const KATEGORI_RM = ['Pemeriksaan Umum', 'Vaksinasi', 'Tindakan / Bedah'];

// Tindakan & resep. Dikirim saat ubah = mengganti seluruh daftar.
const itemRM = z.object({
  nama: z.string().trim().min(1, 'Wajib diisi').max(100, 'Maksimal 100 karakter'),
  dosis: z.string().trim().max(200, 'Maksimal 200 karakter').default(''),
  biaya: z.number('Harus berupa angka').int('Harus bilangan bulat (rupiah)')
    .min(0, 'Tidak boleh negatif').max(1_000_000_000, 'Terlalu besar').default(0),
});

// Semua boleh kosong, supaya permintaan lama (tanpa field ini) tetap diterima
const teksOpsional = z.preprocess(kosongJadiNull, z.string().trim().max(2000, 'Maksimal 2000 karakter').nullish());
const angka = () => z.number('Harus berupa angka');
const fieldKlinis = {
  items: z.array(itemRM, 'Harus berupa daftar').max(50, 'Maksimal 50 item').optional(),
  keluhan: teksOpsional,
  pemeriksaan: teksOpsional,
  berat_kg: angka().positive('Harus lebih dari 0').max(999.99, 'Maksimal 999,99').nullish(),
  suhu_c: angka().min(30, 'Minimal 30').max(45, 'Maksimal 45').nullish(),
  status: z.enum(STATUS_RM, `Harus salah satu dari: ${STATUS_RM.join(', ')}`).optional(),
  kategori: z.preprocess(kosongJadiNull, z.enum(KATEGORI_RM, `Harus salah satu dari: ${KATEGORI_RM.join(', ')}`).nullish()),
  kontrol_berikutnya: z.preprocess(kosongJadiNull,
    z.string().refine(tanggalAda, 'Tanggal tidak valid (format YYYY-MM-DD)').nullish()),
};

// ---------- Tambah rekam medis ----------
// Pasien ditentukan lewat booking_id ATAU hewan_id. Dengan booking_id, dokter ikut booking
// kalau dokter_id tidak diisi.
const skemaBuat = z
  .object({
    booking_id: z.string().trim().toUpperCase()
      .regex(/^CVB-[0-9]{4,}$/, 'Format booking_id tidak valid').nullish(),
    hewan_id: idPositif.nullish(),
    dokter_id: idDokter.nullish(),
    no_tagihan: z.preprocess(kosongJadiNull, noTagihan.nullish()),
    tanggal: tanggalRM.nullish(), // kosong = hari ini (WIB)
    diagnosa: teksKlinis('Diagnosa'),
    perawatan: teksKlinis('Perawatan'),
    ...fieldKlinis,
  })
  .superRefine((d, ctx) => {
    if ((d.booking_id == null) === (d.hewan_id == null)) {
      ctx.addIssue({ code: 'custom', path: ['booking_id'], message: 'Isi salah satu: booking_id atau hewan_id' });
    }
  });

export const validasiBuatRekamMedis = (body) =>
  jalankan(skemaBuat, body, 'Wajib diisi atau tipe data salah');

// ---------- Ubah rekam medis ----------
// Pasien dan booking tidak bisa dipindah. null mengosongkan dokter_id dan no_tagihan.
const skemaUbah = z.object({
  dokter_id: idDokter.nullish(),
  no_tagihan: z.preprocess(kosongJadiNull, noTagihan.nullish()),
  tanggal: tanggalRM.optional(),
  diagnosa: teksKlinis('Diagnosa').optional(),
  perawatan: teksKlinis('Perawatan').optional(),
  ...fieldKlinis,
});

export function validasiUbahRekamMedis(body) {
  const sumber = body && typeof body === 'object' ? body : {};
  // Rekam medis menempel pada satu pasien; salah pasien = buat rekam medis baru
  const terkunci = ['hewan_id', 'booking_id'].filter((f) => Object.hasOwn(sumber, f));
  if (terkunci.length > 0) {
    return { ok: false, galat: terkunci.map((f) => ({ field: f, pesan: 'Tidak bisa diubah setelah rekam medis dibuat' })) };
  }
  const hasil = jalankan(skemaUbah, sumber, 'Wajib diisi atau tipe data salah');
  if (!hasil.ok) return hasil;

  const dikirim = ['dokter_id', 'no_tagihan', 'tanggal', 'diagnosa', 'perawatan', ...Object.keys(fieldKlinis)]
    .filter((f) => Object.hasOwn(sumber, f));
  if (dikirim.length === 0) {
    return { ok: false, galat: [{ field: 'body', pesan: 'Kirim minimal satu field yang diubah' }] };
  }
  const data = {};
  for (const f of dikirim) data[f] = hasil.data[f] ?? null;
  const kosong = ['tanggal', 'diagnosa', 'perawatan'].filter((f) => dikirim.includes(f) && data[f] === null);
  if (kosong.length > 0) {
    return { ok: false, galat: kosong.map((f) => ({ field: f, pesan: 'Wajib diisi' })) };
  }
  return { ok: true, data };
}

// ---------- Daftar rekam medis (query) ----------
const BATAS_PER_HALAMAN = 100;
const skemaTanggalQuery = z.string().refine(tanggalAda, 'Tanggal tidak valid (format YYYY-MM-DD)');

const skemaQuery = z
  .object({
    q: opsionalQuery(z.string().trim().max(100, 'Maksimal 100 karakter')),
    hewan_id: opsionalQuery(z.coerce.number().int('Harus bilangan bulat').positive('Harus lebih dari 0')),
    tanggal_dari: opsionalQuery(skemaTanggalQuery),
    tanggal_sampai: opsionalQuery(skemaTanggalQuery),
    halaman: opsionalQuery(z.coerce.number().int('Harus bilangan bulat').min(1, 'Minimal 1')),
    per_halaman: opsionalQuery(
      z.coerce.number().int('Harus bilangan bulat').min(1, 'Minimal 1')
        .max(BATAS_PER_HALAMAN, `Maksimal ${BATAS_PER_HALAMAN}`),
    ),
  })
  .superRefine((d, ctx) => {
    if (d.tanggal_dari && d.tanggal_sampai && d.tanggal_dari > d.tanggal_sampai) {
      ctx.addIssue({ code: 'custom', path: ['tanggal_sampai'], message: 'Tidak boleh lebih awal dari tanggal_dari' });
    }
  });

export function validasiQueryRekamMedis(query) {
  const hasil = jalankan(skemaQuery, query ?? {}, 'Format salah');
  if (!hasil.ok) return hasil;
  const d = hasil.data;
  return { ok: true, data: { ...d, halaman: d.halaman ?? 1, per_halaman: d.per_halaman ?? 20 } };
}
