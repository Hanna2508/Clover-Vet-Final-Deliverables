import { z } from 'zod';
import { JABATAN_KARYAWAN } from './inputTagihan.js';
import { tanggalAda } from './skemaBooking.js';
import { PERAN } from '../config/skemaGaji.js';

const idPositif = z.number().int('Harus bilangan bulat').positive('Harus lebih dari 0')
  .max(32767, 'Terlalu besar'); // kolom id dokter bertipe SMALLINT
const jabatan = z.string().refine(
  (v) => JABATAN_KARYAWAN.includes(v),
  `Harus salah satu dari: ${JABATAN_KARYAWAN.join(', ')}`,
);
const nama = z.string().trim().min(1, 'Wajib diisi').max(100, 'Maksimal 100 karakter');
const gajiPokok = z.number().int('Harus bilangan bulat (rupiah)')
  .min(0, 'Tidak boleh negatif').max(1_000_000_000, 'Terlalu besar');
const tanggal = z.string().refine(tanggalAda, 'Tanggal tidak valid (format YYYY-MM-DD)');

// Field gaji per orang dan kontak
const rupiah = z.number().int('Harus bilangan bulat (rupiah)').min(0, 'Tidak boleh negatif').max(1_000_000_000, 'Terlalu besar');
const nilaiFee = z.number().min(0, 'Tidak boleh negatif');
const persenFee = nilaiFee.max(100, 'Maksimal 100');
const skemaFee = z.strictObject({
  tindakan_persen: persenFee, operasi_persen: persenFee, ranap_persen: persenFee,
  manajemen_persen: persenFee, investasi_persen: persenFee,
  grooming: nilaiFee, cukur: nilaiFee, reservasi: nilaiFee, rating: nilaiFee, khusus_nominal: nilaiFee,
}).partial();
const fieldTambahan = {
  // dirapikan dulu (spasi, huruf besar); "" dianggap kosong
  email: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim().toLowerCase() || null : v),
    z.email('Email tidak valid').max(100).nullish(),
  ),
  no_hp: z.string().trim().regex(/^08[0-9]{8,11}$/, 'Nomor HP tidak valid (08xxx)').nullish(),
  peran_tambahan: z.array(z.enum(PERAN, `Harus salah satu dari: ${PERAN.join(', ')}`)).optional(),
  uang_mesh: rupiah.optional(),
  lembur_per_jam: rupiah.optional(),
  fee: skemaFee.optional(),
};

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

// Hanya jabatan dokter yang terhubung ke tabel dokter, dan dokter wajib terhubung
// (laporan gaji dokter dihitung dari tagihan dengan dokter_id itu)
export function cekJabatanDokter(jabatanAkhir, dokterIdAkhir) {
  if (jabatanAkhir === 'dokter' && dokterIdAkhir == null) {
    return { field: 'dokter_id', pesan: 'Wajib diisi untuk jabatan dokter' };
  }
  if (jabatanAkhir !== 'dokter' && dokterIdAkhir != null) {
    return { field: 'dokter_id', pesan: 'Hanya untuk jabatan dokter' };
  }
  return null;
}

const skemaBuat = z.object({
  nama,
  jabatan,
  dokter_id: idPositif.nullish(),
  gaji_pokok: gajiPokok.default(0),
  tanggal_masuk: tanggal.nullish(), // kosong = hari ini (WIB)
  ...fieldTambahan,
});

export function validasiBuatKaryawan(body) {
  const hasil = jalankan(skemaBuat, body);
  if (!hasil.ok) return hasil;
  // Jabatan dokter boleh tanpa dokter_id: baris di tabel dokter dibuat otomatis oleh service.
  // Kalau dokter_id dikirim, hanya jabatan dokter yang boleh memakainya.
  const masalah = hasil.data.dokter_id == null
    ? null
    : cekJabatanDokter(hasil.data.jabatan, hasil.data.dokter_id);
  if (masalah) return { ok: false, galat: [masalah] };
  return {
    ok: true,
    data: {
      ...hasil.data,
      dokter_id: hasil.data.dokter_id ?? null,
      tanggal_masuk: hasil.data.tanggal_masuk ?? null,
    },
  };
}

const skemaUbah = z.object({
  nama: nama.optional(),
  jabatan: jabatan.optional(),
  dokter_id: idPositif.nullish(),
  gaji_pokok: gajiPokok.optional(),
  aktif: z.boolean('Harus true atau false').optional(),
  tanggal_masuk: tanggal.optional(),
  tanggal_keluar: tanggal.nullish(),
  ...fieldTambahan,
});

const FIELD_UBAH = ['nama', 'jabatan', 'dokter_id', 'gaji_pokok', 'aktif', 'tanggal_masuk', 'tanggal_keluar', ...Object.keys(fieldTambahan)];

// Hanya field yang dikirim yang diubah. Aturan jabatan dokter dan tanggal diperiksa di service,
// karena butuh data yang sedang tersimpan.
export function validasiUbahKaryawan(body) {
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