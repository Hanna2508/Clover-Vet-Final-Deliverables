import { z } from 'zod';
import { skemaBooking, tanggalAda } from './skemaBooking.js';

function daftarGalat(error) {
  return error.issues.map((i) => ({
    field: i.path.join('.') || 'body',
    pesan: i.code === 'invalid_type' ? 'Wajib diisi atau tipe data salah' : i.message,
  }));
}

// Form website membuat satu kunci acak setiap kali form dibuka (mis. crypto.randomUUID()),
// sehingga klik ganda atau kirim ulang tidak membuat booking ganda.
const skemaKunci = z.object({
  idempotency_key: z.string().trim()
    .regex(/^[A-Za-z0-9_-]{8,64}$/, '8 sampai 64 karakter: huruf, angka, strip, atau garis bawah'),
});

// Data booking memakai skema yang sama dengan chatbot dan admin (nama field DS). Field khusus
// admin (saluran, status_booking, dokter_id) tidak dibaca dari kiriman: selalu form_website,
// menunggu, tanpa dokter.
export function validasiBookingPublik(body) {
  const sumber = body && typeof body === 'object' ? body : {};
  const daftar = [];

  const utama = skemaBooking.safeParse(sumber);
  if (!utama.success) daftar.push(...daftarGalat(utama.error));
  const kunci = skemaKunci.safeParse(sumber);
  if (!kunci.success) daftar.push(...daftarGalat(kunci.error));
  if (daftar.length > 0) return { ok: false, galat: daftar };

  return {
    ok: true,
    data: {
      ...utama.data,
      saluran: 'form_website',
      status_booking: 'menunggu',
      dokter_id: null,
      idempotency_key: kunci.data.idempotency_key,
    },
  };
}

const skemaQueryKetersediaan = z.object({
  keperluan: z.string().trim().toLowerCase().regex(/^[a-z_]+$/, 'Kode layanan tidak valid'),
  tanggal: z.string().refine(tanggalAda, 'Tanggal tidak valid (format YYYY-MM-DD)'),
});

export function validasiQueryKetersediaanPublik(query) {
  const hasil = skemaQueryKetersediaan.safeParse(query && typeof query === 'object' ? query : {});
  return hasil.success
    ? { ok: true, data: hasil.data }
    : {
      ok: false,
      galat: hasil.error.issues.map((i) => ({
        field: i.path.join('.'),
        pesan: i.code === 'invalid_type' ? 'Wajib diisi' : i.message,
      })),
    };
}
