import { Router } from 'express';
import { kunciWebhook } from '../middleware/kunciWebhook.js';
import {
  ekstrakPesanMasuk, terimaPesan, ekstrakGambarMasuk, terimaGambar,
} from '../services/webhookEvolution.js';

const router = Router();

// Evolution API memanggil alamat ini untuk setiap pesan WhatsApp masuk.
// Jawab 200 secepatnya supaya Evolution tidak mengulang kiriman; pemrosesan jalan di latar belakang.
router.post('/webhook/evolution', kunciWebhook, (req, res) => {
  res.json({ diterima: true });

  const instance = process.env.EVOLUTION_INSTANCE;
  if (instance && req.body?.instance && req.body.instance !== instance) return;

  // Jangan catat isi pesan pelanggan, cukup jenis errornya
  const lapor = (err) => console.error(`Webhook Evolution gagal memproses pesan: ${err.name}${err.code ? ` (${err.code})` : ''}`);

  const pesan = ekstrakPesanMasuk(req.body);
  if (pesan) {
    terimaPesan(pesan).catch(lapor);
    return;
  }
  const gambar = ekstrakGambarMasuk(req.body);
  if (gambar) terimaGambar(gambar).catch(lapor);
});

export default router;
