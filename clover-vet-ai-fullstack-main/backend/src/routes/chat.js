import { Router } from 'express';
import { aksesOperasional } from '../middleware/autentikasi.js';
import { kunciLayanan } from '../middleware/kunciLayanan.js';
import { bungkusAsync } from '../utils/bungkusAsync.js';
import { galat } from '../utils/galat.js';
import {
  POLA_ROOM_ID, validasiQueryDaftarChat, validasiQueryPesan,
  validasiToggleChatbot, validasiPesanMasuk, validasiKirimPesan, 
} from '../validasi/inputChat.js';
import {
  daftarChat, riwayatPesan, ubahChatbot, statusChatbot, catatPesan, kirimPesanAdmin,
} from '../services/chat.js';

const router = Router();

// room_id yang bentuknya tidak mungkin ada langsung dijawab 404, tanpa menyentuh database
function ambilRoomId(req) {
  if (!POLA_ROOM_ID.test(req.params.room_id)) throw galat.tidakDitemukan('Percakapan tidak ditemukan');
  return req.params.room_id;
}

// ---------- Untuk dashboard (login admin) ----------
router.get('/chat', aksesOperasional, bungkusAsync(async (req, res) => {
  const validasi = validasiQueryDaftarChat(req.query);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.json(await daftarChat(validasi.data));
}));

router.get('/chat/:room_id/pesan', aksesOperasional, bungkusAsync(async (req, res) => {
  const roomId = ambilRoomId(req);
  const validasi = validasiQueryPesan(req.query);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.json(await riwayatPesan(roomId, validasi.data));
}));


// Staf membalas dari dashboard; nama staf tercatat di pesan
router.post('/chat/:room_id/pesan', aksesOperasional, bungkusAsync(async (req, res) => {
  const roomId = ambilRoomId(req);
  const validasi = validasiKirimPesan(req.body);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.status(201).json(await kirimPesanAdmin(roomId, validasi.data.isi, req.pengguna.id));
}));

router.patch('/chat/:room_id/chatbot', aksesOperasional, bungkusAsync(async (req, res) => {
  const roomId = ambilRoomId(req);
  const validasi = validasiToggleChatbot(req.body);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.json(await ubahChatbot(roomId, validasi.data.aktif));
}));

// ---------- Untuk chatbot / AE (X-Service-Key) ----------
router.get('/chatbot/status/:room_id', kunciLayanan, bungkusAsync(async (req, res) => {
  res.json(await statusChatbot(ambilRoomId(req)));
}));

router.post('/chatbot/pesan', kunciLayanan, bungkusAsync(async (req, res) => {
  const validasi = validasiPesanMasuk(req.body);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.status(201).json(await catatPesan(validasi.data));
}));

export default router;