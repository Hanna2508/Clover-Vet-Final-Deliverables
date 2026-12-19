import { Router } from 'express';
import { bacaMedia } from '../services/media.js';
import { bungkusAsync } from '../utils/bungkusAsync.js';
import { galat } from '../utils/galat.js';
import { tandaMediaSah } from '../utils/tandaMedia.js';

const router = Router();

// GET /media/:nama
// Foto dari pelanggan untuk dashboard. Dipakai langsung di <img src>, jadi izinnya lewat
// tanda tangan di URL (?exp=&sig=) yang dibuat oleh API chat.
router.get('/media/:nama', bungkusAsync(async (req, res) => {
  const { exp, sig } = req.query;
  if (!tandaMediaSah(req.params.nama, exp, sig)) throw galat.aksesDitolak();
  const media = await bacaMedia(req.params.nama);
  if (!media) throw galat.tidakDitemukan('Media tidak ditemukan');

  // Tanpa ini, helmet membuat browser menolak gambar yang dimuat dari alamat frontend yang berbeda
  res.set('Cross-Origin-Resource-Policy', 'cross-origin');
  res.set('Cache-Control', 'private, max-age=3600');
  res.type(media.mime).send(media.buf);
}));

export default router;
