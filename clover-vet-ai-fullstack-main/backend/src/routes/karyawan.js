import { Router } from 'express';
import { verifikasiToken, wajibPeran } from '../middleware/autentikasi.js';
import { bungkusAsync } from '../utils/bungkusAsync.js';
import { galat } from '../utils/galat.js';
import { validasiBuatKaryawan, validasiUbahKaryawan } from '../validasi/inputKaryawan.js';
import { detailKaryawan, buatKaryawan, ubahKaryawan, ringkasanKaryawan, daftarKaryawanLengkap } from '../services/karyawan.js';

const router = Router();

// Tambah/ubah hanya superadmin (memuat gaji). Dipasang per route (bukan router.use)
// supaya route lain di /api tidak ikut terkunci. Daftar karyawan untuk dropdown
// (GET /api/karyawan, tanpa gaji) ada di routes/tagihan.js dan terbuka untuk admin.
const hanyaSuperadmin = [verifikasiToken, wajibPeran('superadmin')];

// Dokter boleh melihat daftar karyawan (mengikuti menu di FE), tapi tanpa data gaji
const bolehLihat = [verifikasiToken, wajibPeran('superadmin', 'dokter')];

function tanpaGaji(karyawan, peran) {
  if (peran === 'superadmin') return karyawan;
  const { gaji_pokok: _g, uang_mesh: _u, lembur_per_jam: _l, fee: _f, ...aman } = karyawan;
  return aman;
}

function ambilId(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || id > 32767) throw galat.tidakDitemukan('Karyawan tidak ditemukan');
  return id;
}

router.post('/karyawan', hanyaSuperadmin, bungkusAsync(async (req, res) => {
  const validasi = validasiBuatKaryawan(req.body);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.status(201).json(await buatKaryawan(validasi.data));
}));

// Ringkasan karyawan (tanpa gaji)
router.get('/karyawan/ringkasan', bolehLihat, bungkusAsync(async (req, res) => {
  res.json(await ringkasanKaryawan(req.query.bulan || undefined));
}));

router.get('/karyawan/lengkap', bolehLihat, bungkusAsync(async (req, res) => {
  const { data } = await daftarKaryawanLengkap();
  res.json({ data: data.map((k) => tanpaGaji(k, req.pengguna.peran)) });
}));

router.get('/karyawan/:id', bolehLihat, bungkusAsync(async (req, res) => {
  res.json(tanpaGaji(await detailKaryawan(ambilId(req)), req.pengguna.peran));
}));

router.patch('/karyawan/:id', hanyaSuperadmin, bungkusAsync(async (req, res) => {
  const id = ambilId(req);
  const validasi = validasiUbahKaryawan(req.body);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.json(await ubahKaryawan(id, validasi.data));
}));

export default router;
