import { z } from 'zod';

import { daftarNilai } from '../config/aturan.js';
import { normalisasiNoHp, cocokkanKategori, bakukanTeks } from '../utils/normalisasi.js';
import {
  skemaFieldBooking, skemaBooking, aturanAntarField, saluranChatbot, petaChatbot, petaBalik,
} from './skemaBooking.js';

// Field yang boleh disimpan di sesi = field skema booking (satu sumber, tidak ditulis dobel)
const FIELD_DIKENAL = Object.keys(skemaFieldBooking.shape);
const skemaSebagian = skemaFieldBooking.partial();

// Chatbot (AE) memakai nama field sendiri (owner_address, pet_gender, pet_color, dst.), sama seperti
// POST /api/bookings. Di sini keduanya diterima; disimpan dengan nama DS. Kalau satu kiriman memuat
// nama AE dan nama DS untuk field yang sama, nama DS yang dipakai.
export function keNamaDS(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { data, dipetakan: new Set() };
  const hasil = {};
  const dipetakan = new Set();
  for (const [k, v] of Object.entries(data)) {
    const ds = Object.hasOwn(petaChatbot, k) ? petaChatbot[k] : k;
    if (ds !== k) dipetakan.add(ds);
    if (ds !== k && Object.hasOwn(data, ds)) continue;
    hasil[ds] = v;
  }
  return { data: hasil, dipetakan };
}

// Galat dikembalikan dengan nama yang dipakai pengirim
const namaUntukPengirim = (galat, dipetakan) => galat.map((g) => (dipetakan.has(g.field) ? { ...g, field: petaBalik[g.field] } : g));

const formatIsu = (isu) => {
  if (isu.code === 'unrecognized_keys') {
    return { field: isu.keys.join(', '), pesan: 'Field tidak dikenal' };
  }
  return {
    field: isu.path.join('.') || 'body',
    pesan: isu.code === 'invalid_type' ? 'Wajib diisi atau tipe data salah' : isu.message,
  };
};

// Memeriksa data yang baru dikirim chatbot (boleh sebagian) terhadap aturan booking.
// dataLama = data sesi yang sudah tersimpan, dipakai untuk aturan antar-field
// (mis. ras harus cocok dengan jenis hewan yang sudah diberikan sebelumnya).
// Mengembalikan { ok: true, data } atau { ok: false, galat: [{ field, pesan }] }
export function validasiDataSesi(dataMasuk, dataLama = {}) {
  if (!dataMasuk || typeof dataMasuk !== 'object' || Array.isArray(dataMasuk)) {
    return { ok: false, galat: [{ field: 'data', pesan: 'Wajib berupa objek' }] };
  }
  const { data: dataBaru, dipetakan } = keNamaDS(dataMasuk);
  const hasilDS = validasiDataSesiDS(dataBaru, dataLama);
  return hasilDS.ok ? hasilDS : { ok: false, galat: namaUntukPengirim(hasilDS.galat, dipetakan) };
}

function validasiDataSesiDS(dataBaru, dataLama) {

  const galat = [];
  const asing = Object.keys(dataBaru).filter((k) => !FIELD_DIKENAL.includes(k));
  for (const nama of asing) galat.push({ field: nama, pesan: 'Field tidak dikenal' });

  const dikenal = Object.fromEntries(Object.entries(dataBaru).filter(([k]) => FIELD_DIKENAL.includes(k)));
  const hasil = skemaSebagian.safeParse(dikenal);
  if (!hasil.success) galat.push(...hasil.error.issues.map(formatIsu));
  if (galat.length > 0) return { ok: false, galat };

  // Aturan antar-field dijalankan pada gabungan data lama dan baru
  const gabungan = { ...dataLama, ...hasil.data };
  const isuAntar = [];
  aturanAntarField(gabungan, { addIssue: (isu) => isuAntar.push(isu) });
  if (isuAntar.length > 0) return { ok: false, galat: isuAntar.map(formatIsu) };

  // Disimpan dalam bentuk baku supaya data di sesi rapi
  const data = { ...hasil.data };
  if (typeof data.no_hp === 'string') data.no_hp = normalisasiNoHp(data.no_hp);
  if (typeof data.jenis_hewan === 'string') data.jenis_hewan = bakukanTeks(data.jenis_hewan, daftarNilai.jenisHewan);
  if (typeof data.jenis_kelamin === 'string') data.jenis_kelamin = cocokkanKategori(data.jenis_kelamin, daftarNilai.jenisKelamin);
  return { ok: true, data };
}

// Bungkus kiriman chatbot: { data, field_ditanya, tahap }
const skemaKiriman = z.object({
  data: z.unknown().optional(),
  // nama DS maupun nama AE; disimpan sebagai nama DS
  field_ditanya: z.preprocess(
    (v) => (typeof v === 'string' && Object.hasOwn(petaChatbot, v) ? petaChatbot[v] : v),
    z.enum(FIELD_DIKENAL, { error: 'Harus salah satu nama field booking' }),
  ).nullish(),
  tahap: z.string().regex(/^[a-z_]{1,30}$/, 'Tahap hanya huruf kecil dan garis bawah, maksimal 30 karakter').optional(),
}).strict();

// Memeriksa seluruh kiriman PATCH sesi. dataLama = data sesi yang sudah tersimpan.
export function validasiKirimanSesi(body, dataLama = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, galat: [{ field: 'body', pesan: 'Wajib berupa objek' }] };
  }
  const kiriman = skemaKiriman.safeParse(body);
  if (!kiriman.success) return { ok: false, galat: kiriman.error.issues.map(formatIsu) };

  const isi = validasiDataSesi(kiriman.data.data ?? {}, dataLama);
  if (!isi.ok) return isi;
  return {
    ok: true,
    data: isi.data,
    fieldDitanya: kiriman.data.field_ditanya ?? undefined,
    tahap: kiriman.data.tahap,
  };
}

// Memeriksa seluruh data sesi sebagai booking utuh sebelum disimpan.
// idempotency_key diturunkan dari id sesi, jadi menyelesaikan sesi yang sama dua kali
// mengembalikan booking yang sama, bukan booking ganda.
export function validasiBookingDariSesi(sesi, channel = 'whatsapp') {
  if (typeof channel !== 'string' || !Object.hasOwn(saluranChatbot, channel)) {
    return { ok: false, galat: [{ field: 'channel', pesan: 'Harus whatsapp' }] };
  }
  const hasil = skemaBooking.safeParse(sesi.data);
  if (!hasil.success) return { ok: false, galat: hasil.error.issues.map(formatIsu) };
  return {
    ok: true,
    data: { ...hasil.data, idempotency_key: `sesi-${sesi.id}`, saluran: saluranChatbot[channel] },
  };
}