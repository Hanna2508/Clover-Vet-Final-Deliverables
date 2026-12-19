import { Router } from 'express';
import { aksesOperasional } from '../middleware/autentikasi.js';
import { bungkusAsync } from '../utils/bungkusAsync.js';
import { galat } from '../utils/galat.js';
import { POLA_NO_TAGIHAN } from '../utils/noTagihan.js';
import {
  validasiQueryDaftarTagihan, validasiBuatTagihan,
  validasiQueryBarang, validasiQueryKaryawan, validasiCatatPembayaran, validasiUbahDiskon,
  validasiRevisiTagihan,
} from '../validasi/inputTagihan.js';
import {
  daftarTagihan, detailTagihan, buatTagihan, daftarBarang, daftarKaryawan,
  catatPembayaran, ubahDiskonTagihan, revisiTagihan,
} from '../services/tagihan.js';

const router = Router();

// Format nomor yang tidak mungkin ada langsung dijawab 404, tanpa menyentuh database
function ambilNoTagihan(req) {
  const no = req.params.no_tagihan.toUpperCase();
  if (!POLA_NO_TAGIHAN.test(no)) throw galat.tidakDitemukan('Tagihan tidak ditemukan');
  return no;
}

router.get('/tagihan', aksesOperasional, bungkusAsync(async (req, res) => {
  const validasi = validasiQueryDaftarTagihan(req.query);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.json(await daftarTagihan(validasi.data));
}));

router.post('/tagihan', aksesOperasional, bungkusAsync(async (req, res) => {
  const validasi = validasiBuatTagihan(req.body);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.status(201).json(await buatTagihan(validasi.data, req.pengguna.id));
}));

router.get('/tagihan/:no_tagihan', aksesOperasional, bungkusAsync(async (req, res) => {
  res.json(await detailTagihan(ambilNoTagihan(req)));
}));

// Hanya untuk melunasi sisa (status 'dibayar'); tagihan lunas (final) tidak bisa diubah
// Revisi: invoice tidak diedit di tempat. Ganti dokter dan seluruh item selama belum lunas;
// nomor invoice tetap, revisi_ke naik, kondisi sebelumnya masuk riwayat_revisi.
router.post('/tagihan/:no_tagihan/revisi', aksesOperasional, bungkusAsync(async (req, res) => {
  const no = ambilNoTagihan(req);
  const validasi = validasiRevisiTagihan(req.body);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.status(201).json(await revisiTagihan(no, validasi.data, req.pengguna.id));
}));

// Catat DP, pelunasan, atau lunas bersyarat
router.post('/tagihan/:no_tagihan/pembayaran', aksesOperasional, bungkusAsync(async (req, res) => {
  const no = ambilNoTagihan(req);
  const validasi = validasiCatatPembayaran(req.body);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.status(201).json(await catatPembayaran(no, validasi.data, req.pengguna.id));
}));

// Atur diskon per item (selama belum final); tercatat sebagai revisi
router.patch('/tagihan/:no_tagihan/diskon', aksesOperasional, bungkusAsync(async (req, res) => {
  const no = ambilNoTagihan(req);
  const validasi = validasiUbahDiskon(req.body);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.json(await ubahDiskonTagihan(no, validasi.data.items, req.pengguna.id, validasi.data.alasan));
}));

// Dropdown untuk form tagihan
router.get('/barang', aksesOperasional, bungkusAsync(async (req, res) => {
  const validasi = validasiQueryBarang(req.query);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.json(await daftarBarang(validasi.data));
}));

router.get('/karyawan', aksesOperasional, bungkusAsync(async (req, res) => {
  const validasi = validasiQueryKaryawan(req.query);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.json(await daftarKaryawan(validasi.data));
}));

export default router;