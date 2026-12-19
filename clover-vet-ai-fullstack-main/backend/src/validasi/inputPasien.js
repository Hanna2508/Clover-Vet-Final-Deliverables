import { z } from 'zod';
import { daftarNilai } from '../config/aturan.js';
import { tanggalHariIni } from '../utils/waktu.js';
import { normalisasiNoHp, cocokkanKategori, bakukanTeks } from '../utils/normalisasi.js';

// Teks kosong ("" atau spasi saja) dianggap tidak diisi (null)
const kosongJadiNull = (v) => (typeof v === 'string' && v.trim() === '' ? null : v);
const opsional = (skema) => z.preprocess(kosongJadiNull, skema.nullish());
const opsionalQuery = (skema) =>
  z.preprocess((v) => (v === '' ? undefined : v), skema.optional());

const teksWajib = (maks) =>
  z.string().trim().min(1, 'Wajib diisi').max(maks, `Maksimal ${maks} karakter`);
const teksOpsional = (maks) =>
  opsional(z.string().trim().max(maks, `Maksimal ${maks} karakter`));

const namaOwner = teksWajib(100).regex(/^[\p{L}][\p{L}\s.'’-]*$/u, 'Hanya boleh huruf, spasi, titik, apostrof, dan tanda hubung');
const noHp = z.string().refine((v) => normalisasiNoHp(v) !== null, 'Nomor HP tidak valid');
const jenisHewan = teksWajib(50);
const jenisKelamin = opsional(
  z.string().refine((v) => cocokkanKategori(v, daftarNilai.jenisKelamin) !== null, 'Harus Jantan atau Betina'),
);

function daftarGalat(error) {
  return error.issues.map((i) => ({
    field: i.path.join('.') || 'body',
    pesan: i.code === 'invalid_type' ? 'Wajib diisi atau tipe data salah' : i.message,
  }));
}

const tanggalLahir = opsional(
  z.iso.date('Tanggal tidak valid (format YYYY-MM-DD)')
    .refine((v) => v <= tanggalHariIni(new Date()), 'Tidak boleh di masa depan'),
);
const beratKg = opsional(
  z.number('Harus berupa angka').positive('Harus lebih dari 0').max(999.99, 'Maksimal 999,99'),
);

// ---------- Tambah pasien ----------
const skemaBuat = z.object({
  nama_owner: namaOwner,
  no_hp: noHp,
  alamat: teksOpsional(300),
  nama_hewan: teksWajib(50),
  jenis_hewan: jenisHewan,
  ras_hewan: teksOpsional(50),
  jenis_kelamin: jenisKelamin,
  warna_bulu: teksOpsional(50),
  email: opsional(z.email().max(100, 'Maksimal 100 karakter')),
  steril: z.boolean().default(false),
  tanggal_lahir: tanggalLahir,
  berat_kg: beratKg,
  vaksin: z.boolean().default(false),
  alergi: teksOpsional(300),
});

// Mengembalikan { ok: true, data } (nilai sudah baku) atau { ok: false, galat }
export function validasiBuatPasien(body) {
  const hasil = skemaBuat.safeParse(body && typeof body === 'object' ? body : {});
  if (!hasil.success) return { ok: false, galat: daftarGalat(hasil.error) };

  const d = hasil.data;

  return {
    ok: true,
    data: {
      nama_owner: d.nama_owner,
      no_hp: normalisasiNoHp(d.no_hp),
      alamat: d.alamat ?? null,
      nama_hewan: d.nama_hewan,
      jenis_hewan: bakukanTeks(d.jenis_hewan, daftarNilai.jenisHewan),
      ras_hewan: d.ras_hewan ? bakukanTeks(d.ras_hewan) : null,
      jenis_kelamin: d.jenis_kelamin ? cocokkanKategori(d.jenis_kelamin, daftarNilai.jenisKelamin) : null,
      warna_bulu: d.warna_bulu ?? null,
      email: d.email ? d.email.toLowerCase() : null,
      steril: d.steril,
      tanggal_lahir: d.tanggal_lahir ?? null,
      berat_kg: d.berat_kg ?? null,
      vaksin: d.vaksin,
      alergi: d.alergi ?? null,
    },
  };
}

// ---------- Ubah pasien ----------
// Hanya field yang dikirim yang diubah. null (atau teks kosong) mengosongkan field yang
// boleh kosong; field wajib tidak boleh dikosongkan.
const skemaUbah = z.object({
  nama_owner: namaOwner.optional(),
  no_hp: noHp.optional(),
  alamat: teksOpsional(300),
  nama_hewan: teksWajib(50).optional(),
  jenis_hewan: jenisHewan.optional(),
  ras_hewan: teksOpsional(50),
  jenis_kelamin: jenisKelamin,
  warna_bulu: teksOpsional(50),
  email: opsional(z.email().max(100, 'Maksimal 100 karakter')),
  steril: z.boolean().optional(),
  tanggal_lahir: tanggalLahir,
  berat_kg: beratKg,
  vaksin: z.boolean().optional(),
  alergi: teksOpsional(300),
});

export const FIELD_PASIEN = [
  'nama_owner', 'no_hp', 'alamat', 'nama_hewan', 'jenis_hewan', 'ras_hewan', 'jenis_kelamin', 'warna_bulu', "email", 'steril',
  'tanggal_lahir', 'berat_kg', 'vaksin', 'alergi',
];

export function validasiUbahPasien(body) {
  const sumber = body && typeof body === 'object' ? body : {};
  const hasil = skemaUbah.safeParse(sumber);
  if (!hasil.success) return { ok: false, galat: daftarGalat(hasil.error) };

  const dikirim = FIELD_PASIEN.filter((f) => Object.hasOwn(sumber, f));
  if (dikirim.length === 0) {
    return { ok: false, galat: [{ field: 'body', pesan: 'Kirim minimal satu field yang diubah' }] };
  }
  // Field wajib tidak boleh null
  const wajib = ['nama_owner', 'no_hp', 'nama_hewan', 'jenis_hewan'];
  const kosong = wajib.filter((f) => dikirim.includes(f) && hasil.data[f] == null);
  if (kosong.length > 0) {
    return { ok: false, galat: kosong.map((f) => ({ field: f, pesan: 'Wajib diisi' })) };
  }

  const d = hasil.data;
  const data = {};
  for (const f of dikirim) {
    if (f === 'no_hp') data.no_hp = normalisasiNoHp(d.no_hp);
    else if (f === 'email') data.email = d.email?.toLowerCase() ?? null;
    else if (f === 'jenis_hewan') data.jenis_hewan = bakukanTeks(d.jenis_hewan, daftarNilai.jenisHewan);
    else if (f === 'ras_hewan') data.ras_hewan = d.ras_hewan ? bakukanTeks(d.ras_hewan) : null;
    else if (f === 'jenis_kelamin') {
      data.jenis_kelamin = d.jenis_kelamin ? cocokkanKategori(d.jenis_kelamin, daftarNilai.jenisKelamin) : null;
    } else data[f] = d[f] ?? null;
  }
  return { ok: true, data };
}

// ---------- Daftar pasien (query) ----------
const BATAS_PER_HALAMAN = 100;
const skemaQuery = z.object({
  q: opsionalQuery(z.string().trim().max(100, 'Maksimal 100 karakter')),
  jenis_hewan: opsionalQuery(z.string().trim().max(50, 'Maksimal 50 karakter')),
  steril: opsionalQuery(
    z.string().refine(
      (v) => v === 'true' || v === 'false',
      'Harus true atau false',
    ),
  ),
  halaman: opsionalQuery(z.coerce.number().int('Harus bilangan bulat').min(1, 'Minimal 1')),
  per_halaman: opsionalQuery(
    z.coerce.number().int('Harus bilangan bulat').min(1, 'Minimal 1')
      .max(BATAS_PER_HALAMAN, `Maksimal ${BATAS_PER_HALAMAN}`),
  ),
});

export function validasiQueryPasien(query) {
  const hasil = skemaQuery.safeParse(query ?? {});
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
      q: d.q,
      jenis_hewan: d.jenis_hewan ? bakukanTeks(d.jenis_hewan, daftarNilai.jenisHewan) : undefined,
      steril: d.steril === undefined ? undefined : d.steril === 'true',
      halaman: d.halaman ?? 1,
      per_halaman: d.per_halaman ?? 20,
    },
  };
}
