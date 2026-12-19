import { z } from 'zod';

export const PENGIRIM = ['pelanggan', 'chatbot', 'admin'];
export const JENIS_PESAN = ['teks', 'gambar'];
export const SALURAN_CHAT = ['whatsapp', 'web'];

// room_id ditentukan AE (mis. nomor WhatsApp atau remoteJid); huruf, angka, dan . _ @ : + -
export const POLA_ROOM_ID = /^[A-Za-z0-9._@:+-]{1,100}$/;

const opsionalQuery = (skema) =>
  z.preprocess((v) => (v === '' ? undefined : v), skema.optional());
const salahSatu = (daftar) =>
  z.string().refine((v) => daftar.includes(v), `Harus salah satu dari: ${daftar.join(', ')}`);
const roomId = z.string().regex(POLA_ROOM_ID, 'room_id tidak valid (huruf, angka, . _ @ : + - , maksimal 100)');

function jalankan(skema, data, pesanTipe, ubah = (d) => d) {
  const hasil = skema.safeParse(data && typeof data === 'object' ? data : {});
  return hasil.success
    ? { ok: true, data: ubah(hasil.data) }
    : {
      ok: false,
      galat: hasil.error.issues.map((i) => ({
        field: i.path.join('.') || 'body',
        pesan: i.code === 'invalid_type' ? pesanTipe : i.message,
      })),
    };
}

// ---------- Dashboard: daftar room ----------
const skemaQueryDaftar = z.object({
  q: opsionalQuery(z.string().trim().max(100, 'Maksimal 100 karakter')),
  chatbot_aktif: opsionalQuery(salahSatu(['true', 'false'])),
  halaman: opsionalQuery(z.coerce.number().int('Harus bilangan bulat').min(1, 'Minimal 1')),
  per_halaman: opsionalQuery(z.coerce.number().int('Harus bilangan bulat').min(1, 'Minimal 1').max(100, 'Maksimal 100')),
});

export const validasiQueryDaftarChat = (query) =>
  jalankan(skemaQueryDaftar, query, 'Format salah', (d) => ({
    q: d.q,
    chatbot_aktif: d.chatbot_aktif === undefined ? undefined : d.chatbot_aktif === 'true',
    halaman: d.halaman ?? 1,
    per_halaman: d.per_halaman ?? 20,
  }));

// ---------- Dashboard: riwayat satu room ----------
// sebelum = id pesan; hanya pesan yang lebih lama dari itu yang diambil (untuk "muat lebih lama")
const skemaQueryPesan = z.object({
  sebelum: opsionalQuery(z.coerce.number().int('Harus bilangan bulat').min(1, 'Minimal 1')),
  batas: opsionalQuery(z.coerce.number().int('Harus bilangan bulat').min(1, 'Minimal 1').max(100, 'Maksimal 100')),
});

export const validasiQueryPesan = (query) =>
  jalankan(skemaQueryPesan, query, 'Format salah', (d) => ({
    sebelum: d.sebelum,
    batas: d.batas ?? 50,
  }));

// ---------- Dashboard: toggle chatbot per room ----------
export const validasiToggleChatbot = (body) =>
  jalankan(z.object({ aktif: z.boolean('Harus true atau false') }), body, 'Wajib diisi (true atau false)');

// ---------- Chatbot (AE) mencatat satu pesan ----------
export const POLA_PATH_MEDIA = /^(?!.*\.\.)[A-Za-z0-9][A-Za-z0-9_\-./]*$/;

// Alamat lengkap hanya diterima kalau https dan berasal dari host R2_PUBLIC_URL.
// Selain itu ditolak, karena nilainya dipakai dashboard untuk menampilkan gambar.
export function urlMediaDiizinkan(nilai) {
  const pangkal = process.env.R2_PUBLIC_URL;
  if (!pangkal || nilai.includes('..')) return false;
  try {
    const u = new URL(nilai);
    const izin = new URL(pangkal);
    const awalan = `${izin.pathname.replace(/\/+$/, '')}/`;
    return u.protocol === 'https:'
      && u.host === izin.host
      && !u.username && !u.password
      && u.pathname.startsWith(awalan);
  } catch {
    return false;
  }
}

const skemaPesanMasuk = z
  .object({
    room_id: roomId,
    nama_kontak: z.string().trim().min(1).max(100, 'Maksimal 100 karakter').nullish(),
    saluran: salahSatu(SALURAN_CHAT).default('whatsapp'),
    pengirim: salahSatu(PENGIRIM),
    jenis: salahSatu(JENIS_PESAN).default('teks'),
    isi: z.string().max(4000, 'Maksimal 4000 karakter').nullish(),
    // Dua bentuk yang diterima:
    // - path relatif ke file lokal, mis. media/9f3a1c.jpg (tanpa "..", tanpa garis miring di depan)
    // - alamat https lengkap dari R2, hanya kalau hostnya sama dengan R2_PUBLIC_URL
    path_media: z.string().trim().max(300, 'Maksimal 300 karakter')
      .refine(
        (v) => POLA_PATH_MEDIA.test(v) || urlMediaDiizinkan(v),
        'Path tidak valid (relatif tanpa "..", atau alamat https dari R2_PUBLIC_URL)',
      ).nullish(),
    // Hasil analisis foto dari chatbot, disimpan di baris pesan gambar yang sama
    analisis_gambar: z.string().trim().min(1).max(4000, 'Maksimal 4000 karakter').nullish(),
  })
  .superRefine((d, ctx) => {
    const adaIsi = typeof d.isi === 'string' && d.isi.trim() !== '';
    if (d.jenis === 'teks' && !adaIsi) {
      ctx.addIssue({ code: 'custom', path: ['isi'], message: 'Wajib diisi untuk pesan teks' });
    }
    if (d.jenis === 'gambar' && d.path_media == null) {
      ctx.addIssue({ code: 'custom', path: ['path_media'], message: 'Wajib diisi untuk pesan gambar' });
    }
    if (d.analisis_gambar != null && d.jenis !== 'gambar') {
      ctx.addIssue({ code: 'custom', path: ['analisis_gambar'], message: 'Hanya untuk pesan gambar' });
    }
  });

export const validasiPesanMasuk = (body) =>
  jalankan(skemaPesanMasuk, body, 'Wajib diisi atau tipe data salah');

// ---------- Dashboard: staf mengirim pesan ----------
export const validasiKirimPesan = (body) =>
  jalankan(
    z.object({ isi: z.string().trim().min(1, 'Wajib diisi').max(4000, 'Maksimal 4000 karakter') }),
    body,
    'Wajib diisi',
  );
