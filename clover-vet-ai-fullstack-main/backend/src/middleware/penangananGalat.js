import { GalatAplikasi } from '../utils/galat.js';

// Dipasang setelah semua route: alamat yang tidak ada
export function rutTidakAda(req, res, next) {
  next(new GalatAplikasi(404, 'TIDAK_DITEMUKAN', 'Endpoint tidak ditemukan'));
}

// Semua error berakhir di sini dan keluar dalam format yang sama.
// Express mengenali penangan error dari jumlah parameternya (harus 4).
export function penangananGalat(err, req, res, next) { // eslint-disable-line no-unused-vars
  if (err instanceof GalatAplikasi) {
    return res.status(err.status).json({
      error: { kode: err.kode, pesan: err.message, detail: err.detail },
    });
  }
  // Body JSON rusak (dari express.json)
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: { kode: 'PERMINTAAN_TIDAK_VALID', pesan: 'Body bukan JSON yang valid', detail: {} },
    });
  }
  // Error tak terduga: catat seperlunya (tanpa isi request dan tanpa detail database,
  // karena bisa memuat data pribadi), dan jangan bocorkan ke klien
  console.error('Galat tak terduga:', err.name, err.message);
  return res.status(500).json({
    error: { kode: 'KESALAHAN_SERVER', pesan: 'Terjadi kesalahan pada server', detail: {} },
  });
}