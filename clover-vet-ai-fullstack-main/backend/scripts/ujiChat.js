// Alat uji percakapan: berpura-pura jadi pelanggan WhatsApp tanpa Evolution.
// Mengirim pesan ke webhook backend, lalu menampilkan balasan chatbot dari database.
//
// Syarat: backend dan chatbot (server.py) sedang jalan, dan di .env backend ada
//   WEBHOOK_SIMULASI=1  (bubble tidak dikirim ke WhatsApp, tapi tetap tercatat)
//   WEBHOOK_DEBOUNCE_MS=1500  (opsional, supaya tidak menunggu 8 detik per pesan)
//
// Pakai:  npm run uji:chat            (nomor palsu acak)
//         npm run uji:chat -- --lid   (alamat @lid: nomor HP tidak diketahui chatbot)
// Perintah di dalam: :status  (keadaan room + 3 booking terakhir), :baru  (percakapan baru), :keluar
import readline from 'node:readline';
import { pool } from '../src/db/pool.js';

const port = process.env.PORT || 3000;
const rahasia = process.env.EVOLUTION_WEBHOOK_RAHASIA;
const pakaiLid = process.argv.includes('--lid');
const debounce = Number(process.env.WEBHOOK_DEBOUNCE_MS) || 8000;

if (!rahasia) {
  console.error('EVOLUTION_WEBHOOK_RAHASIA belum diisi di .env');
  process.exit(1);
}

let nomor;
let roomId;
let urutan = 0;
function mulaiBaru() {
  nomor = `62899${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`;
  roomId = pakaiLid ? `${nomor}@lid` : `${nomor}@s.whatsapp.net`;
  urutan = 0;
  console.log(`\n--- Percakapan baru: ${roomId} ---`);
}

const tidur = (ms) => new Promise((r) => setTimeout(r, ms));

async function keadaan() {
  const r = await pool.query(
    'SELECT chatbot_aktif, alasan_handover, darurat, draft_booking FROM percakapan WHERE room_id = $1',
    [roomId],
  );
  return r.rows[0] ?? null;
}

function barisStatus(k) {
  if (!k) return '[room belum ada]';
  return `[chatbot_aktif=${k.chatbot_aktif} | handover=${k.alasan_handover ?? '-'} | darurat=${k.darurat}]`;
}

async function kirim(teks) {
  urutan += 1;
  const { rows } = await pool.query('SELECT COALESCE(MAX(id), 0)::int AS id FROM pesan WHERE room_id = $1', [roomId]);
  const idTerakhir = rows[0].id;

  const res = await fetch(`http://127.0.0.1:${port}/api/webhook/evolution`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-webhook-rahasia': rahasia },
    body: JSON.stringify({
      event: 'messages.upsert',
      data: {
        key: { remoteJid: roomId, fromMe: false, id: `UJI-${Date.now()}-${urutan}` },
        pushName: 'Uji Chat',
        message: { conversation: teks },
      },
    }),
  });
  if (!res.ok) {
    console.log(`Webhook menolak: HTTP ${res.status} ${await res.text()}`);
    return;
  }

  // Pastikan pesan pelanggan benar-benar tercatat di database ini (maksimal 8 detik)
  let tercatat = false;
  for (let i = 0; i < 16 && !tercatat; i += 1) {
    await tidur(500);
    const c = await pool.query(
      "SELECT 1 FROM pesan WHERE room_id = $1 AND pengirim = 'pelanggan' AND id > $2 LIMIT 1",
      [roomId, idTerakhir],
    );
    tercatat = c.rows.length > 0;
  }
  if (!tercatat) {
    console.log('  Webhook menjawab 200, tapi pesan TIDAK tercatat di database ini.');
    console.log('  Lihat terminal backend: cari baris "Webhook Evolution gagal memproses pesan".');
    return;
  }

  // Tunggu balasan: berhenti setelah bubble terakhir tidak bertambah selama 2,5 detik
  const batas = Date.now() + debounce + 30000;
  let tercetak = idTerakhir;
  let terakhirBaru = 0;
  while (Date.now() < batas) {
    await tidur(500);
    const baru = await pool.query(
      "SELECT id, isi FROM pesan WHERE room_id = $1 AND pengirim = 'chatbot' AND id > $2 ORDER BY id",
      [roomId, tercetak],
    );
    for (const b of baru.rows) {
      console.log(`  Clovie: ${b.isi}`);
      tercetak = b.id;
      terakhirBaru = Date.now();
    }
    if (terakhirBaru && Date.now() - terakhirBaru > 2500) break;
  }
  if (!terakhirBaru) console.log('  (tidak ada balasan; kalau ini tak terduga, lihat terminal backend dan chatbot)');
  console.log(`  ${barisStatus(await keadaan())}`);
}

async function status() {
  const k = await keadaan();
  console.log(`  ${barisStatus(k)}`);
  if (k?.draft_booking) console.log('  draft_booking:', JSON.stringify(k.draft_booking));
  const b = await pool.query(
    `SELECT b.booking_id, b.status_booking, b.saluran, b.tanggal_kedatangan::text AS tanggal,
            b.jam_kedatangan::text AS jam, l.kode AS layanan, b.notes
       FROM booking b JOIN layanan l ON l.id = b.layanan_id
      ORDER BY b.dibuat_pada DESC LIMIT 3`,
  );
  console.log('  3 booking terakhir (semua room):');
  for (const x of b.rows) console.log(`   ${x.booking_id} | ${x.status_booking} | ${x.saluran} | ${x.tanggal} ${x.jam} | ${x.layanan}${x.notes ? ` | ${x.notes}` : ''}`);
}

async function main() {
  const db = await pool.query('SELECT current_database() AS db');
  console.log(`Database: ${db.rows[0].db} | Webhook: http://127.0.0.1:${port} | Debounce: ${debounce} ms`);
  console.log('Ketik pesan pelanggan lalu Enter. Perintah: :status  :baru  :keluar');
  mulaiBaru();

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: 'Kamu: ' });
  rl.prompt();
  for await (const baris of rl) {
    const teks = baris.trim();
    if (teks === ':keluar') break;
    if (teks === ':baru') mulaiBaru();
    else if (teks === ':status') await status();
    else if (teks) await kirim(teks);
    rl.prompt();
  }
  await pool.end();
}

main().catch(async (err) => {
  console.error(`Gagal: ${err.message}`);
  await pool.end().catch(() => {});
  process.exit(1);
});