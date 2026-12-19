import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ekstrakPesanMasuk, terimaPesan, kirimWhatsAppBawaan, ekstrakGambarMasuk, terimaGambar, PESAN_OTOMATIS,
} from './webhookEvolution.js';

const payload = (ubah = {}) => ({
  event: 'messages.upsert',
  instance: 'clovervet',
  data: {
    key: { remoteJid: '6281234567890@s.whatsapp.net', fromMe: false, id: 'ID1' },
    pushName: 'Budi',
    message: { conversation: 'halo kak' },
    ...ubah,
  },
});

test('ekstrak: pesan teks biasa', () => {
  assert.deepEqual(ekstrakPesanMasuk(payload()), {
    roomId: '6281234567890@s.whatsapp.net', nama: 'Budi', nomorPengirim: '6281234567890', idPesan: 'ID1', teks: 'halo kak',
  });
});

test('ekstrak: nama event huruf besar dan teks panjang (extendedTextMessage)', () => {
  const p = payload({ message: { extendedTextMessage: { text: '  mau grooming  ' } } });
  p.event = 'MESSAGES_UPSERT';
  assert.equal(ekstrakPesanMasuk(p).teks, 'mau grooming');
});

test('ekstrak: alamat @lid tidak punya nomor HP', () => {
  const p = payload();
  p.data.key.remoteJid = '123456789@lid';
  const hasil = ekstrakPesanMasuk(p);
  assert.equal(hasil.roomId, '123456789@lid');
  assert.equal(hasil.nomorPengirim, null);
});

test('ekstrak: diabaikan untuk pesan sendiri, grup, status, non-teks, dan event lain', () => {
  assert.equal(ekstrakPesanMasuk(payload({ key: { remoteJid: '628@s.whatsapp.net', fromMe: true, id: 'X' } })), null);
  assert.equal(ekstrakPesanMasuk(payload({ key: { remoteJid: '120363@g.us', fromMe: false, id: 'X' } })), null);
  assert.equal(ekstrakPesanMasuk(payload({ key: { remoteJid: 'status@broadcast', fromMe: false, id: 'X' } })), null);
  assert.equal(ekstrakPesanMasuk(payload({ message: { imageMessage: {} } })), null);
  assert.equal(ekstrakPesanMasuk(payload({ message: { conversation: '   ' } })), null);
  assert.equal(ekstrakPesanMasuk({ ...payload(), event: 'connection.update' }), null);
  assert.equal(ekstrakPesanMasuk(null), null);
});

// ---------- Alur lengkap dengan dependensi palsu ----------
function buatDep(ubah = {}) {
  const catatan = { dikirim: [], dicatat: [], panggilanChatbot: [], handover: [], darurat: [], state: [] };
  const d = {
    debounceMs: 15,
    tidur: async () => {}, // lewati jeda baca antar-bubble supaya tes cepat
    catatPesan: async (x) => { catatan.dicatat.push(x); },
    ambilStateChatbot: async () => ({ chatbot_aktif: true, state_chatbot: { lama: true } }),
    simpanStateChatbot: async (_r, s) => { catatan.state.push(s); },
    serahkanKeAdmin: async (r, alasan, draft) => { catatan.handover.push({ r, alasan, draft }); },
    tandaiDarurat: async (r) => { catatan.darurat.push(r); },
    kirimTeksWhatsApp: async (r, teks, opsi) => { catatan.dikirim.push({ r, teks, opsi }); },
    balasChatbot: async (x) => {
      catatan.panggilanChatbot.push(x);
      return { tersedia: true, reply: 'Hai', bubbles: ['Halo kak 🐾', 'Mau booking apa?'], state: { baru: true }, events: [] };
    },
    ...ubah,
  };
  return { d, catatan };
}
const pesan = (room, id, teks) => ({ roomId: room, nama: 'Budi', nomorPengirim: '628111', idPesan: id, teks });
const tunggu = (ms = 120) => new Promise((r) => setTimeout(r, ms));

test('pesan beruntun digabung jadi satu panggilan; bubble dikirim berurutan dan dicatat', async () => {
  const { d, catatan } = buatDep();
  await terimaPesan(pesan('r1@lid', 'A1', 'halo'), d);
  await terimaPesan(pesan('r1@lid', 'A2', 'mau grooming'), d);
  await tunggu();

  assert.equal(catatan.panggilanChatbot.length, 1);
  const p = catatan.panggilanChatbot[0];
  assert.equal(p.teks, 'halo\nmau grooming');
  assert.equal(p.idPesan, 'A2');
  assert.deepEqual(p.state, { lama: true });
  assert.deepEqual(catatan.state, [{ baru: true }]);
  assert.deepEqual(catatan.dikirim.map((x) => x.teks), ['Halo kak 🐾', 'Mau booking apa?']);
  assert.ok(catatan.dikirim.every((x) => x.opsi.tundaMs >= 1000 && x.opsi.tundaMs <= 5000));
  // 2 pesan pelanggan + 2 bubble chatbot tercatat; pesan pelanggan tidak memicu auto-handover
  assert.equal(catatan.dicatat.filter((x) => x.pengirim === 'pelanggan').length, 2);
  assert.ok(catatan.dicatat.filter((x) => x.pengirim === 'pelanggan').every((x) => x.serahkan_otomatis === false));
  assert.equal(catatan.dicatat.filter((x) => x.pengirim === 'chatbot').length, 2);
});

test('pesan yang sama (kiriman ulang Evolution) hanya diproses sekali', async () => {
  const { d, catatan } = buatDep();
  await terimaPesan(pesan('r2@lid', 'B1', 'halo'), d);
  await terimaPesan(pesan('r2@lid', 'B1', 'halo'), d);
  await tunggu();
  assert.equal(catatan.panggilanChatbot.length, 1);
  assert.equal(catatan.dicatat.filter((x) => x.pengirim === 'pelanggan').length, 1);
});

test('chatbot nonaktif untuk room: pesan dicatat tapi chatbot tidak dipanggil', async () => {
  const { d, catatan } = buatDep({ ambilStateChatbot: async () => ({ chatbot_aktif: false, state_chatbot: null }) });
  await terimaPesan(pesan('r3@lid', 'C1', 'halo'), d);
  await tunggu();
  assert.equal(catatan.dicatat.length, 1);
  assert.equal(catatan.panggilanChatbot.length, 0);
  assert.equal(catatan.dikirim.length, 0);
});

test('chatbot tidak tersedia: serahkan ke admin, kirim pesan penenang, state lama tidak ditimpa', async () => {
  const { d, catatan } = buatDep({ balasChatbot: async () => ({ tersedia: false, alasan: 'timeout' }) });
  await terimaPesan(pesan('r4@lid', 'D1', 'halo'), d);
  await tunggu();
  assert.deepEqual(catatan.handover.map((h) => h.alasan), ['chatbot_tidak_tersedia']);
  assert.equal(catatan.state.length, 0);
  assert.equal(catatan.dikirim.length, 1);
  assert.equal(catatan.dikirim[0].teks, PESAN_OTOMATIS.chatbotGagal);
});

test('event handover dan emergency ditindaklanjuti sebelum bubble dikirim', async () => {
  const urutan = [];
  const { d, catatan } = buatDep({
    serahkanKeAdmin: async (r, alasan, draft) => { urutan.push('handover'); catatan.handover.push({ alasan, draft }); },
    tandaiDarurat: async () => { urutan.push('darurat'); },
    kirimTeksWhatsApp: async () => { urutan.push('kirim'); },
    balasChatbot: async () => ({
      tersedia: true, reply: 'x', bubbles: ['Segera bawa ke klinik ya kak'], state: {},
      events: [
        { type: 'emergency' },
        { type: 'handover', reason: 'darurat', booking_draft: { nama_hewan: 'Mochi' } },
      ],
    }),
  });
  await terimaPesan(pesan('r5@lid', 'E1', 'kucingku kejang'), d);
  await tunggu();
  assert.deepEqual(urutan, ['darurat', 'handover', 'kirim']);
  assert.deepEqual(catatan.handover[0], { alasan: 'darurat', draft: { nama_hewan: 'Mochi' } });
});

test('reply null (bot diam): tidak ada yang dikirim', async () => {
  const { d, catatan } = buatDep({
    balasChatbot: async () => ({ tersedia: true, reply: null, bubbles: [], state: {}, events: [{ type: 'forward_to_admin' }] }),
  });
  await terimaPesan(pesan('r6@lid', 'F1', 'halo'), d);
  await tunggu();
  assert.equal(catatan.dikirim.length, 0);
  assert.equal(catatan.handover.length, 0);
});

test('gagal kirim WhatsApp: berhenti dan serahkan ke admin', async () => {
  const { d, catatan } = buatDep({ kirimTeksWhatsApp: async () => { throw new Error('502'); } });
  await terimaPesan(pesan('r7@lid', 'G1', 'halo'), d);
  await tunggu();
  assert.deepEqual(catatan.handover.map((h) => h.alasan), ['gagal_kirim_whatsapp']);
  assert.equal(catatan.dicatat.filter((x) => x.pengirim === 'chatbot').length, 0);
});

test('satu room diproses satu per satu: batch kedua menunggu batch pertama selesai', async () => {
  let berjalan = 0; let puncak = 0;
  const { d, catatan } = buatDep({
    balasChatbot: async (x) => {
      berjalan += 1; puncak = Math.max(puncak, berjalan);
      await tunggu(60);
      berjalan -= 1;
      catatan.panggilanChatbot.push(x);
      return { tersedia: true, reply: 'x', bubbles: [], state: {}, events: [] };
    },
  });
  await terimaPesan(pesan('r8@lid', 'H1', 'pertama'), d);
  await tunggu(30);            // batch pertama mulai diproses
  await terimaPesan(pesan('r8@lid', 'H2', 'kedua'), d);
  await tunggu(250);
  assert.equal(catatan.panggilanChatbot.length, 2);
  assert.equal(puncak, 1);
});

test('mode simulasi: tidak mengirim ke WhatsApp; tanpa simulasi dan tanpa Evolution tetap gagal', async () => {
  const env = { ...process.env };
  try {
    delete process.env.EVOLUTION_API_URL;
    process.env.WEBHOOK_SIMULASI = '1';
    await kirimWhatsAppBawaan('62812@s.whatsapp.net', 'halo'); // tidak melempar error
    delete process.env.WEBHOOK_SIMULASI;
    await assert.rejects(() => kirimWhatsAppBawaan('62812@s.whatsapp.net', 'halo'));
  } finally {
    process.env = env;
  }
});

// ---------- Foto dari pelanggan ----------
const gambar = (ubah = {}) => payload({ message: { imageMessage: { mimetype: 'image/jpeg', caption: ' ini lukanya ' }, ...ubah } });

test('ekstrak gambar: caption dibersihkan, base64 kosong bila tidak ada di payload', () => {
  assert.deepEqual(ekstrakGambarMasuk(gambar()), {
    roomId: '6281234567890@s.whatsapp.net', nama: 'Budi', nomorPengirim: '6281234567890', idPesan: 'ID1',
    keterangan: 'ini lukanya', base64: null,
  });
  assert.equal(ekstrakGambarMasuk(gambar({ base64: 'QUJD' })).base64, 'QUJD');
  assert.equal(ekstrakGambarMasuk(payload({ message: { imageMessage: {} } })).keterangan, null);
});

test('ekstrak gambar: null untuk teks, pesan sendiri, dan grup; teks tidak dianggap gambar', () => {
  assert.equal(ekstrakGambarMasuk(payload()), null);
  assert.equal(ekstrakGambarMasuk(payload({ key: { remoteJid: '628@s.whatsapp.net', fromMe: true, id: 'X' }, message: { imageMessage: {} } })), null);
  assert.equal(ekstrakGambarMasuk(payload({ key: { remoteJid: '120363@g.us', fromMe: false, id: 'X' }, message: { imageMessage: {} } })), null);
  assert.equal(ekstrakPesanMasuk(gambar()), null, 'ekstrakPesanMasuk tetap mengabaikan gambar');
});

function buatDepGambar(ubah = {}) {
  const catatan = { dicatat: [], handover: [], dikirim: [], disimpan: [], diambil: [] };
  const d = {
    catatPesan: async (x) => { catatan.dicatat.push(x); },
    ambilStateChatbot: async () => ({ chatbot_aktif: true, state_chatbot: null }),
    serahkanKeAdmin: async (r, alasan) => { catatan.handover.push({ r, alasan }); },
    kirimTeksWhatsApp: async (r, teks) => { catatan.dikirim.push({ r, teks }); },
    ambilMedia: async (id) => { catatan.diambil.push(id); return Buffer.from('isi'); },
    simpanMedia: async (buf) => { catatan.disimpan.push(buf.toString()); return 'media/abc.png'; },
    ...ubah,
  };
  return { d, catatan };
}

test('terima gambar: disimpan, dicatat dengan path_media, diserahkan ke admin, pelanggan dikabari', async () => {
  const { d, catatan } = buatDepGambar();
  await terimaGambar({ ...ekstrakGambarMasuk(gambar()), idPesan: 'FOTO1' }, d);
  assert.deepEqual(catatan.diambil, ['FOTO1'], 'tanpa base64 di payload, media diambil lewat ID pesan');
  assert.equal(catatan.dicatat[0].jenis, 'gambar');
  assert.equal(catatan.dicatat[0].path_media, 'media/abc.png');
  assert.equal(catatan.dicatat[0].isi, 'ini lukanya');
  assert.equal(catatan.dicatat[0].serahkan_otomatis, false);
  assert.deepEqual(catatan.handover, [{ r: '6281234567890@s.whatsapp.net', alasan: 'foto_diterima' }]);
  assert.equal(catatan.dikirim.length, 1);
  assert.equal(catatan.dikirim[0].teks, PESAN_OTOMATIS.fotoDiterima);
  assert.equal(catatan.dicatat[1].pengirim, 'chatbot');
});

test('terima gambar: base64 dari payload dipakai langsung tanpa memanggil Evolution', async () => {
  const { d, catatan } = buatDepGambar();
  await terimaGambar({ ...ekstrakGambarMasuk(gambar({ base64: Buffer.from('halo').toString('base64') })), idPesan: 'FOTO2' }, d);
  assert.deepEqual(catatan.diambil, []);
  assert.deepEqual(catatan.disimpan, ['halo']);
});

test('terima gambar: admin sudah memegang chat, foto hanya dicatat', async () => {
  const { d, catatan } = buatDepGambar({ ambilStateChatbot: async () => ({ chatbot_aktif: false, state_chatbot: null }) });
  await terimaGambar({ ...ekstrakGambarMasuk(gambar()), idPesan: 'FOTO3' }, d);
  assert.equal(catatan.dicatat.length, 1);
  assert.deepEqual(catatan.handover, []);
  assert.deepEqual(catatan.dikirim, []);
});

test('terima gambar: gagal disimpan, tetap dicatat sebagai teks dan diserahkan ke admin', async () => {
  const { d, catatan } = buatDepGambar({ ambilMedia: async () => { throw new Error('putus'); } });
  await terimaGambar({ ...ekstrakGambarMasuk(gambar()), idPesan: 'FOTO4' }, d);
  assert.equal(catatan.dicatat[0].jenis, 'teks');
  assert.match(catatan.dicatat[0].isi, /gagal disimpan/);
  assert.equal(catatan.dicatat[0].path_media, undefined);
  assert.equal(catatan.handover[0].alasan, 'foto_gagal_disimpan');
  assert.equal(catatan.dikirim[0].teks, PESAN_OTOMATIS.fotoGagal);
});

test('pesan otomatis ke pelanggan netral: tidak menyebut admin, chatbot, atau AI', () => {
  for (const [nama, teks] of Object.entries(PESAN_OTOMATIS)) {
    assert.doesNotMatch(teks, /admin|chat ?bot|\bbot\b|\bAI\b|otomatis|robot|asisten/i, `${nama} membuka siapa yang membalas`);
  }
});

test('terima gambar: ID pesan yang sama tidak diproses dua kali; gagal kirim konfirmasi tidak melempar error', async () => {
  const { d, catatan } = buatDepGambar({ kirimTeksWhatsApp: async () => { throw new Error('WA mati'); } });
  const g = { ...ekstrakGambarMasuk(gambar()), idPesan: 'FOTO5' };
  await terimaGambar(g, d);
  await terimaGambar(g, d);
  assert.equal(catatan.disimpan.length, 1);
  assert.equal(catatan.handover.length, 1);
});