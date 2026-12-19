import { Router } from 'express';
import { z } from 'zod';
import { aksesOperasional, verifikasiToken, wajibPeran } from '../middleware/autentikasi.js';
import { bungkusAsync } from '../utils/bungkusAsync.js';
import { galat } from '../utils/galat.js';
import { daftarKatalogLayanan, ubahKatalogLayanan } from '../services/katalogLayanan.js';

const router = Router();

// Parameter yang dikirim kosong ("") dianggap tidak dikirim
const opsional = (skema) => z.preprocess((v) => (v === '' ? undefined : v), skema.optional());

const skemaQuery = z.object({
  kategori: opsional(z.string().trim().toLowerCase().regex(/^[a-z0-9_]+$/, 'Hanya huruf kecil, angka, dan _').max(50)),
  spesies: opsional(z.string().trim().toLowerCase().max(30)),
  q: opsional(z.string().trim().max(100, 'Maksimal 100 karakter')),
  aktif: opsional(z.enum(['true', 'false'], 'Harus true atau false')),
});

// Dropdown layanan untuk form tagihan: pakai id hasilnya sebagai harga_layanan_id di item tagihan.
// Query opsional: ?kategori=grooming &spesies=kucing &q=vaksin &aktif=true
router.get('/katalog-layanan', aksesOperasional, bungkusAsync(async (req, res) => {
  const hasil = skemaQuery.safeParse(req.query ?? {});
  if (!hasil.success) {
    throw galat.dataTidakValid(hasil.error.issues.map((i) => ({
      field: i.path.join('.') || 'query',
      pesan: i.code === 'invalid_type' ? 'Format salah' : i.message,
    })));
  }
  const d = hasil.data;
  res.json(await daftarKatalogLayanan({
    kategori: d.kategori, spesies: d.spesies, q: d.q, aktif: d.aktif === undefined ? true : d.aktif === 'true',
  }));
}));

const skemaUbah = z.object({
  harga: z.number().int('Harus bilangan bulat (rupiah)').min(0, 'Tidak boleh negatif').max(1_000_000_000, 'Terlalu besar').nullable().optional(),
  aktif: z.boolean('Harus true atau false').optional(),
  kategori_id: z.number().int('Harus bilangan bulat').positive('Harus lebih dari 0').max(32767, 'Terlalu besar').nullable().optional(),
}).strict();

// Ubah harga / aktif / kategori gaji layanan katalog. Hanya superadmin (harga menentukan tagihan dan jawaban chatbot).
router.patch('/katalog-layanan/:id', verifikasiToken, wajibPeran('superadmin'), bungkusAsync(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) throw galat.tidakDitemukan('Layanan katalog tidak ditemukan');
  const hasil = skemaUbah.safeParse(req.body && typeof req.body === 'object' ? req.body : {});
  if (!hasil.success) {
    throw galat.dataTidakValid(hasil.error.issues.map((i) => ({
      field: i.path.join('.') || 'body',
      pesan: i.code === 'invalid_type' ? 'Wajib diisi atau tipe data salah' : i.message,
    })));
  }
  const d = hasil.data;
  if (Object.keys(d).length === 0) {
    throw galat.dataTidakValid([{ field: 'body', pesan: 'Kirim minimal satu field yang diubah' }]);
  }
  res.json(await ubahKatalogLayanan(id, d));
}));

export default router;
