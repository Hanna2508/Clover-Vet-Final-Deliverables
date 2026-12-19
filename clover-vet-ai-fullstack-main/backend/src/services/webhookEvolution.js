// Jembatan WhatsApp -> chatbot: menerima pesan dari webhook Evolution, menggabungkan pesan
// beruntun, memanggil chatbot, lalu mengirim balasan per bubble dan menindaklanjuti events.
import { POLA_ROOM_ID } from '../validasi/inputChat.js';
import { balasChatbot } from './chatbot.js';
import {
  catatPesan, ambilStateChatbot, simpanStateChatbot, serahkanKeAdmin, tandaiDarurat,
} from './chat.js';
import { kirimTeksWhatsApp, ambilMediaWhatsApp } from './evolution.js';
import { simpanMedia } from './media.js';

// Pesan otomatis ke pelanggan. Sengaja netral: tidak menyebut admin, chatbot, atau AI, karena pelanggan
// tidak boleh tahu sedang berbicara dengan siapa (pengalihan chatbot ke admin tidak diumumkan).
export const PESAN_OTOMATIS = {
  chatbotGagal: 'Mohon tunggu sebentar ya kak, pesan kakak sudah kami terima dan segera kami balas di chat ini 🙏',
  fotoDiterima: 'Fotonya sudah kami terima ya kak 🙏 Kami segera membalas di chat ini.',
  fotoGagal: 'Maaf kak, fotonya belum berhasil masuk. Boleh dikirim ulang ya kak 🙏 Kami tetap segera membalas di chat ini.',
};
const PESAN_CHATBOT_GAGAL = PESAN_OTOMATIS.chatbotGagal;
const PESAN_FOTO_DITERIMA = PESAN_OTOMATIS.fotoDiterima;
const PESAN_FOTO_GAGAL = PESAN_OTOMATIS.fotoGagal;
const CATATAN_FOTO_GAGAL = '[Pelanggan mengirim foto, tetapi fotonya gagal disimpan. Lihat langsung di WhatsApp.]';
const BATAS_TEKS = 4000;

const tidurNyata = (ms) => new Promise((selesai) => { setTimeout(selesai, ms); });

// Jeda sebelum bubble berikutnya muncul, supaya pelanggan sempat membaca bubble sebelumnya
// (mis. rekap data) sebelum pertanyaan lanjutan ("sudah benar?") datang. Makin panjang bubble
// sebelumnya, makin lama jedanya. Ditambah indikator "mengetik" milik bubble berikutnya (tundaMs).
//   WEBHOOK_JEDA_BUBBLE_MS       jeda dasar (bawaan 1500). Isi 0 untuk mematikan jeda.
//   WEBHOOK_JEDA_BUBBLE_MAKS_MS  batas atas jeda (bawaan 6000)
export function hitungJedaBacaMs(bubbleSebelumnya) {
  const dasar = Number(process.env.WEBHOOK_JEDA_BUBBLE_MS || 1500);
  const maks = Number(process.env.WEBHOOK_JEDA_BUBBLE_MAKS_MS || 6000);
  if (!(dasar > 0)) return 0;
  return Math.min(maks, dasar + String(bubbleSebelumnya).length * 10);
}

// WEBHOOK_SIMULASI=1 hanya untuk uji tanpa Evolution: bubble tidak dikirim ke WhatsApp,
// tapi tetap tercatat di riwayat chat. JANGAN dipakai di produksi.
// Jeda "mengetik" tetap ditunggu supaya simulasi terasa seperti WhatsApp sungguhan.
export function kirimWhatsAppBawaan(roomId, teks, opsi) {
  if (process.env.WEBHOOK_SIMULASI === '1') return tidurNyata(opsi?.tundaMs ?? 0);
  return kirimTeksWhatsApp(roomId, teks, opsi);
}

const bawaan = {
  balasChatbot, catatPesan, ambilStateChatbot, simpanStateChatbot,
  serahkanKeAdmin, tandaiDarurat, kirimTeksWhatsApp: kirimWhatsAppBawaan,
  ambilMedia: ambilMediaWhatsApp, simpanMedia,
  get debounceMs() { return Number(process.env.WEBHOOK_DEBOUNCE_MS) || 8000; },
};



// ---------- Membaca payload Evolution (event messages.upsert) ----------
// Bagian yang sama untuk teks dan gambar: hanya pesan dari pelanggan di chat pribadi yang diterima.
// Mengembalikan null untuk pesan kita sendiri, grup, status, dan event lain.
function bacaPesanPelanggan(body) {
  const event = String(body?.event ?? '').toLowerCase().replace(/_/g, '.');
  if (event !== 'messages.upsert') return null;

  const d = Array.isArray(body.data) ? body.data[0] : body.data;
  const key = d?.key;
  if (!key || key.fromMe || !key.remoteJid || !key.id) return null;

  const jid = String(key.remoteJid);
  if (!/@(s\.whatsapp\.net|lid)$/.test(jid) || !POLA_ROOM_ID.test(jid)) return null;

  return {
    d,
    identitas: {
      roomId: jid,
      nama: d.pushName ? String(d.pushName).slice(0, 100) : null,
      // Alamat @lid tidak memuat nomor HP, jadi chatbot akan menanyakan nomornya
      nomorPengirim: jid.endsWith('@s.whatsapp.net') ? jid.split('@')[0].split(':')[0] : null,
      idPesan: String(key.id).slice(0, 64),
    },
  };
}

// Pesan teks. Mengembalikan null untuk pesan non-teks (gambar, stiker, dll.).
export function ekstrakPesanMasuk(body) {
  const baca = bacaPesanPelanggan(body);
  if (!baca) return null;

  const m = baca.d.message ?? {};
  const teks = m.conversation ?? m.extendedTextMessage?.text;
  if (typeof teks !== 'string' || !teks.trim()) return null;

  return { ...baca.identitas, teks: teks.trim().slice(0, BATAS_TEKS) };
}

// Pesan gambar. base64 terisi hanya kalau Evolution menyertakan gambarnya di payload;
// kalau tidak, gambar diambil lewat ID pesan.
export function ekstrakGambarMasuk(body) {
  const baca = bacaPesanPelanggan(body);
  if (!baca) return null;

  const m = baca.d.message ?? {};
  if (!m.imageMessage) return null;

  const base64 = [m.base64, baca.d.base64].find((v) => typeof v === 'string' && v !== '') ?? null;
  const keterangan = typeof m.imageMessage.caption === 'string' && m.imageMessage.caption.trim()
    ? m.imageMessage.caption.trim().slice(0, BATAS_TEKS)
    : null;

  return { ...baca.identitas, keterangan, base64 };
}

// ---------- Antrean per room ----------
const antrean = new Map();        // room_id -> pesan yang sedang menunggu digabung
const rantai = new Map();         // room_id -> proses terakhir (satu room diproses satu per satu)
const idSudahDilihat = new Set(); // mencegah pesan yang sama diproses dua kali (Evolution kadang mengulang)

function sudahDilihat(id) {
  if (idSudahDilihat.has(id)) return true;
  idSudahDilihat.add(id);
  if (idSudahDilihat.size > 2000) idSudahDilihat.delete(idSudahDilihat.values().next().value);
  return false;
}

export async function terimaPesan(pesan, d = bawaan) {
  if (sudahDilihat(pesan.idPesan)) return;

  // Pesan pelanggan langsung dicatat supaya admin melihatnya, walau chatbot belum membalas.
  // serahkan_otomatis: false, karena yang memutuskan handover adalah chatbot (lewat event).
  await d.catatPesan({
    room_id: pesan.roomId, nama_kontak: pesan.nama, saluran: 'whatsapp',
    pengirim: 'pelanggan', jenis: 'teks', isi: pesan.teks, serahkan_otomatis: false,
  });

  // Pesan beruntun digabung: tunggu pelanggan berhenti mengetik sebelum chatbot dipanggil
  let a = antrean.get(pesan.roomId);
  if (!a) {
    a = { teks: [], timer: null };
    antrean.set(pesan.roomId, a);
  }
  a.teks.push(pesan.teks);
  a.idPesan = pesan.idPesan; // idempotensi memakai ID pesan terakhir
  a.nomorPengirim = pesan.nomorPengirim;
  clearTimeout(a.timer);
  a.timer = setTimeout(() => {
    antrean.delete(pesan.roomId);
    jalankanBerurutan(pesan.roomId, a, d);
  }, d.debounceMs);
}

// Foto dari pelanggan: disimpan dan dicatat supaya admin bisa melihatnya.
// Chatbot belum bisa membaca gambar (kontrak /chatbot/balas hanya teks), jadi percakapan
// diserahkan ke admin supaya pelanggan tidak didiamkan. Kalau admin sudah memegang chat, cukup dicatat.
export async function terimaGambar(g, d = bawaan) {
  if (sudahDilihat(g.idPesan)) return;

  let path = null;
  try {
    const isi = g.base64 ? Buffer.from(g.base64, 'base64') : await d.ambilMedia(g.idPesan);
    path = await d.simpanMedia(isi);
  } catch (err) {
    // Jangan catat isi pesan pelanggan, cukup jenis errornya
    console.error(`Foto pelanggan gagal disimpan: ${err.kode ?? err.code ?? err.name}`);
  }

  await d.catatPesan(path
    ? {
      room_id: g.roomId, nama_kontak: g.nama, saluran: 'whatsapp', pengirim: 'pelanggan',
      jenis: 'gambar', isi: g.keterangan, path_media: path, serahkan_otomatis: false,
    }
    : {
      room_id: g.roomId, nama_kontak: g.nama, saluran: 'whatsapp', pengirim: 'pelanggan',
      jenis: 'teks', isi: CATATAN_FOTO_GAGAL, serahkan_otomatis: false,
    });

  const { chatbot_aktif: aktif } = await d.ambilStateChatbot(g.roomId);
  if (!aktif) return; // admin sudah memegang chat

  await d.serahkanKeAdmin(g.roomId, path ? 'foto_diterima' : 'foto_gagal_disimpan');
  const balasan = path ? PESAN_FOTO_DITERIMA : PESAN_FOTO_GAGAL;
  try {
    await d.kirimTeksWhatsApp(g.roomId, balasan);
    await d.catatPesan({
      room_id: g.roomId, saluran: 'whatsapp', pengirim: 'chatbot', jenis: 'teks', isi: balasan,
    });
  } catch (err) {
    // Percakapan sudah di tangan admin, cukup itu; alasan gagalnya dicatat supaya bisa dilacak
    console.error(`Konfirmasi foto gagal dikirim: ${err.kode ?? err.code ?? err.name}`);
  }
}

function jalankanBerurutan(roomId, a, d) {
  const sebelum = rantai.get(roomId) ?? Promise.resolve();
  const berikut = sebelum
    .then(() => prosesBatch(roomId, a, d))
    .catch((err) => console.error(`Pemrosesan chatbot gagal: ${err.name}${err.code ? ` (${err.code})` : ''}`))
    .finally(() => { if (rantai.get(roomId) === berikut) rantai.delete(roomId); });
  rantai.set(roomId, berikut);
}

async function chatbotGagal(roomId, alasan, d) {
  console.error(`Chatbot tidak tersedia: ${alasan}`);
  await d.serahkanKeAdmin(roomId, 'chatbot_tidak_tersedia');
  try {
    await d.kirimTeksWhatsApp(roomId, PESAN_CHATBOT_GAGAL);
    await d.catatPesan({
      room_id: roomId, saluran: 'whatsapp', pengirim: 'chatbot', jenis: 'teks', isi: PESAN_CHATBOT_GAGAL,
    });
  } catch {
    // Pesan penenang gagal terkirim; percakapan sudah di tangan admin, cukup itu
  }
}

async function prosesBatch(roomId, a, d) {
  const { chatbot_aktif: aktif, state_chatbot: state } = await d.ambilStateChatbot(roomId);
  if (!aktif) return; // sedang dipegang admin

  const hasil = await d.balasChatbot({
    roomId,
    teks: a.teks.join('\n').slice(0, BATAS_TEKS),
    saluran: 'whatsapp',
    nomorPengirim: a.nomorPengirim,
    idPesan: a.idPesan,
    state,
  });

  // State lama tidak ditimpa kalau chatbot gagal
  if (!hasil.tersedia) return chatbotGagal(roomId, hasil.alasan, d);

  await d.simpanStateChatbot(roomId, hasil.state);

  // Events diproses sebelum balasan dikirim, supaya tanda handover dan darurat langsung tersimpan
  for (const e of hasil.events) {
    if (e.type === 'handover') await d.serahkanKeAdmin(roomId, e.reason, e.booking_draft ?? null);
    else if (e.type === 'emergency') await d.tandaiDarurat(roomId);
    // forward_to_admin: pesan sudah tercatat, tidak ada yang dikirim
    // booking_created: sudah tersimpan lewat POST /api/bookings
  }

  const tidur = d.tidur ?? tidurNyata;
  let sebelumnya = null;
  for (const bubble of hasil.bubbles) {
    // Bubble pertama langsung; bubble berikutnya menunggu pelanggan selesai membaca bubble sebelumnya
    if (sebelumnya !== null) await tidur(hitungJedaBacaMs(sebelumnya));
    sebelumnya = bubble;
    try {
      // "delay" Evolution menampilkan indikator mengetik selama jeda itu
      await d.kirimTeksWhatsApp(roomId, bubble, { tundaMs: Math.min(5000, 1000 + bubble.length * 30) });
      await d.catatPesan({
        room_id: roomId, saluran: 'whatsapp', pengirim: 'chatbot', jenis: 'teks', isi: bubble,
      });
    } catch {
      await d.serahkanKeAdmin(roomId, 'gagal_kirim_whatsapp');
      return;
    }
  }
}