import { pool } from '../db/pool.js';
import { galat } from '../utils/galat.js';
import { tandaMedia } from '../utils/tandaMedia.js';
import { escapeLike } from './bookingAdmin.js';
import { klasifikasiIntent } from './intent.js';
import { kirimTeksWhatsApp } from './evolution.js';
// Intent yang membuat chatbot berhenti dan percakapan diserahkan ke admin
const INTENT_SERAHKAN_ADMIN = 'minta_admin';

// Alamat route media (milik FastAPI/AE) yang bisa dijangkau browser, tanpa garis miring di akhir.
// Contoh: MEDIA_BASE_URL=https://api.clovervet.example/media. Bawaan: /media (satu domain lewat reverse proxy).
export function urlMedia(pathMedia, pangkal = process.env.MEDIA_BASE_URL || '/media') {
  if (!pathMedia) return null;
  if (/^https:\/\//.test(pathMedia)) return pathMedia;
  const nama = pathMedia.replace(/^media\//, '');
  return `${pangkal.replace(/\/+$/, '')}/${nama}?${tandaMedia(nama)}`;
}

// ---------- Dashboard ----------
function bangunFilter(f) {
  const kondisi = [];
  const nilai = [];
  if (f.chatbot_aktif !== undefined) {
    nilai.push(f.chatbot_aktif);
    kondisi.push(`p.chatbot_aktif = $${nilai.length}`);
  }
  if (f.q) {
    nilai.push(`%${escapeLike(f.q)}%`);
    kondisi.push(`(p.nama_kontak ILIKE $${nilai.length} OR p.room_id ILIKE $${nilai.length})`);
  }
  return { where: kondisi.length > 0 ? `WHERE ${kondisi.join(' AND ')}` : '', nilai };
}

// f = keluaran validasiQueryDaftarChat
export async function daftarChat(f) {
  const { where, nilai } = bangunFilter(f);
  const offset = (f.halaman - 1) * f.per_halaman;

  const [hitung, daftar] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM percakapan p ${where}`, nilai),
    pool.query(
      `SELECT p.room_id, p.nama_kontak, p.saluran, p.chatbot_aktif, p.alasan_handover, p.darurat, p.pesan_terakhir_pada,
              m.pengirim AS pesan_pengirim, m.jenis AS pesan_jenis, m.isi AS pesan_isi
         FROM percakapan p
         LEFT JOIN LATERAL (
           SELECT pengirim, jenis, isi FROM pesan WHERE room_id = p.room_id ORDER BY id DESC LIMIT 1
         ) m ON TRUE
         ${where}
        ORDER BY p.pesan_terakhir_pada DESC, p.room_id
        LIMIT $${nilai.length + 1} OFFSET $${nilai.length + 2}`,
      [...nilai, f.per_halaman, offset],
    ),
  ]);

  return {
    data: daftar.rows.map((r) => ({
      room_id: r.room_id,
      nama_kontak: r.nama_kontak,
      saluran: r.saluran,
      chatbot_aktif: r.chatbot_aktif,
      alasan_handover: r.alasan_handover,
      darurat: r.darurat,
      pesan_terakhir_pada: r.pesan_terakhir_pada,
      pesan_terakhir: r.pesan_pengirim
        ? { pengirim: r.pesan_pengirim, jenis: r.pesan_jenis, isi: r.pesan_isi }
        : null,
    })),
    halaman: f.halaman,
    per_halaman: f.per_halaman,
    total: hitung.rows[0].total,
  };
}

// Pengirim pesan: peran (pelanggan, ai, atau peran staf) dan namanya
function bentukPengirim(r, namaKontak) {
  if (r.pengirim === 'chatbot') return { peran: 'ai', nama: 'Chatbot AI' };
  if (r.pengirim === 'admin') return { peran: r.pengguna_peran ?? 'admin', nama: r.pengguna_nama ?? null };
  return { peran: 'pelanggan', nama: namaKontak ?? null };
}

// Pesan diurutkan dari lama ke baru. Untuk memuat yang lebih lama, kirim
// sebelum = sebelum_berikutnya dari respons sebelumnya.
export async function riwayatPesan(roomId, { sebelum, batas }) {
  const room = await pool.query(
    'SELECT room_id, nama_kontak, saluran, chatbot_aktif, alasan_handover, darurat, draft_booking FROM percakapan WHERE room_id = $1',
    [roomId],
  );
  if (room.rows.length === 0) throw galat.tidakDitemukan('Percakapan tidak ditemukan');

  const { rows } = await pool.query(
    `SELECT m.id::int AS id, m.pengirim, m.jenis, m.isi, m.path_media, m.analisis_gambar,
            m.intent, m.intent_skor, m.intent_diterima, m.dibuat_pada,
            u.peran AS pengguna_peran, COALESCE(kr.nama, u.nama_pengguna) AS pengguna_nama
       FROM pesan m
       LEFT JOIN pengguna u  ON u.id = m.pengguna_id
       LEFT JOIN karyawan kr ON kr.id = u.karyawan_id
      WHERE m.room_id = $1 AND ($2::int IS NULL OR m.id < $2::int)
      ORDER BY m.id DESC
      LIMIT $3`,
    [roomId, sebelum ?? null, batas + 1],
  );
  const adaLagi = rows.length > batas;
  const pesan = rows.slice(0, batas).reverse().map(({ pengguna_peran: peran, pengguna_nama: nama, ...r }) => ({
    ...r,
    url_media: urlMedia(r.path_media),
    dikirim_oleh: bentukPengirim({ ...r, pengguna_peran: peran, pengguna_nama: nama }, room.rows[0].nama_kontak),
  }));

  return {
    ...room.rows[0],
    pesan,
    ada_lagi: adaLagi,
    sebelum_berikutnya: adaLagi ? pesan[0].id : null,
  };
}

export async function ubahChatbot(roomId, aktif) {
  const { rows } = await pool.query(
    `WITH lama AS (
       SELECT room_id, chatbot_aktif FROM percakapan WHERE room_id = $1 FOR UPDATE
     )
     UPDATE percakapan p SET chatbot_aktif = $2
       FROM lama
      WHERE p.room_id = lama.room_id
     RETURNING p.room_id, p.chatbot_aktif, lama.chatbot_aktif AS sebelumnya`,
    [roomId, aktif],
  );
  if (rows.length === 0) throw galat.tidakDitemukan('Percakapan tidak ditemukan');
  const { sebelumnya, ...hasil } = rows[0];

  // Chatbot dinyalakan lagi setelah dimatikan (mis. percakapan diambil alih admin): booking
  // setengah jadi yang lama tidak dilanjutkan, supaya chatbot tidak menanyakan data yang basi
  if (aktif && !sebelumnya) {
    await pool.query(
      `UPDATE sesi_percakapan SET status = 'dibatalkan', diperbarui_pada = now()
        WHERE room_id = $1 AND status = 'aktif'`,
        [roomId],
    );
    await pool.query(
      `UPDATE percakapan
          SET state_chatbot = CASE WHEN state_chatbot IS NULL THEN NULL
                                   ELSE jsonb_set(state_chatbot, '{handover}', 'false') END,
              alasan_handover = NULL, darurat = FALSE, draft_booking = NULL
        WHERE room_id = $1`,
      [roomId],
    );
  }
  return hasil;
}

// ---------- Chatbot (AE) ----------
// Room yang belum pernah tercatat dianggap chatbot aktif (bawaan)
export async function statusChatbot(roomId) {
  const { rows } = await pool.query(
    'SELECT room_id, chatbot_aktif FROM percakapan WHERE room_id = $1',
    [roomId],
  );
  return rows.length > 0 ? rows[0] : { room_id: roomId, chatbot_aktif: true };
}

// Mencatat satu pesan; room dibuat otomatis kalau belum ada. Jawabannya memuat
// chatbot_aktif, jadi AE tahu langsung perlu membalas atau tidak.
// Untuk pesan teks dari pelanggan, intent dihitung AE-1 dan disimpan bersama pesan.
// Kalau AE-1 tidak tersedia, pesan tetap tersimpan dan intent-nya kosong.
// Untuk pesan gambar, analisis_gambar (hasil analisis foto dari chatbot) disimpan di baris yang sama.
export async function catatPesan(d) {
  let hasilIntent = { tersedia: false };
  if (d.pengirim === 'pelanggan' && d.jenis === 'teks') {
    hasilIntent = await klasifikasiIntent(d.isi);
  }

  const { rows } = await pool.query(
    `WITH ruang AS (
       INSERT INTO percakapan (room_id, nama_kontak, saluran)
       VALUES ($1, $2, $3)
       ON CONFLICT (room_id) DO UPDATE SET
         nama_kontak = COALESCE(EXCLUDED.nama_kontak, percakapan.nama_kontak),
         pesan_terakhir_pada = now()
       RETURNING chatbot_aktif
     )
     INSERT INTO pesan (room_id, pengirim, jenis, isi, path_media, analisis_gambar, intent, intent_skor, intent_diterima)
     VALUES ($1, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING id::int AS id, room_id, (SELECT chatbot_aktif FROM ruang) AS chatbot_aktif`,
    [
      d.room_id, d.nama_kontak ?? null, d.saluran, d.pengirim, d.jenis,
      d.isi ?? null, d.path_media ?? null, d.analisis_gambar ?? null,
      hasilIntent.tersedia ? hasilIntent.intent : null,
      hasilIntent.tersedia ? hasilIntent.skor : null,
      hasilIntent.tersedia ? hasilIntent.diterima : null,
    ],
  );

  const hasil = {
    ...rows[0],
    intent: hasilIntent.tersedia
      ? { nama: hasilIntent.intent, skor: hasilIntent.skor, diterima: hasilIntent.diterima }
      : null,
    alihkan_ke_admin: false,
  };

  // Hanya berlaku kalau chatbot masih aktif; WHERE chatbot_aktif = true membuat
  // penyerahan terjadi sekali saja, bukan setiap pelanggan mengulang permintaannya
  // Jalur webhook mematikan ini (serahkan_otomatis: false): chatbot sendiri yang memutuskan handover
  // lewat event, sehingga alasan dan booking_draft ikut tersimpan.
  if (d.serahkan_otomatis !== false
      && hasilIntent.tersedia && hasilIntent.diterima && hasilIntent.intent === INTENT_SERAHKAN_ADMIN) {
    const ubah = await pool.query(
      'UPDATE percakapan SET chatbot_aktif = false WHERE room_id = $1 AND chatbot_aktif = true',
      [d.room_id],
    );
    if (ubah.rowCount > 0) {
      hasil.chatbot_aktif = false;
      hasil.alihkan_ke_admin = true;
    }
  }

  return hasil;
}

// Pesan dari staf lewat dashboard; nama staf tercatat lewat pengguna_id
export async function kirimPesanAdmin(roomId, isi, penggunaId) {
  // Pastikan room-nya ada dulu, supaya tidak ada pesan terkirim ke room yang tidak dikenal
  const ruang = await pool.query('SELECT saluran FROM percakapan WHERE room_id = $1', [roomId]);
  if (ruang.rows.length === 0) throw galat.tidakDitemukan('Percakapan tidak ditemukan');

  // Kirim ke WhatsApp dulu. Kalau gagal, error 502 dilempar dan pesan TIDAK disimpan,
  // jadi riwayat chat tidak menampilkan pesan yang sebenarnya tidak sampai ke pelanggan.
  if (ruang.rows[0].saluran === 'whatsapp' && process.env.WEBHOOK_SIMULASI !== '1') {
    await kirimTeksWhatsApp(roomId, isi);
  }

  const { rows } = await pool.query(
    `WITH ruang AS (
       UPDATE percakapan SET pesan_terakhir_pada = now() WHERE room_id = $1 RETURNING room_id
     )
     INSERT INTO pesan (room_id, pengirim, jenis, isi, pengguna_id)
     SELECT room_id, 'admin', 'teks', $2, $3 FROM ruang
     RETURNING id`,
    [roomId, isi, penggunaId ?? null],
  );
  if (rows.length === 0) throw galat.tidakDitemukan('Percakapan tidak ditemukan');
  return (await riwayatPesan(roomId, { batas: 1 })).pesan[0];
}

// ---------- Hasil dari chatbot (AE-2) ----------
// Simpan state percakapan apa adanya; backend tidak perlu membaca isinya.
export async function simpanStateChatbot(roomId, state) {
  if (state == null) return;
  await pool.query(
    'UPDATE percakapan SET state_chatbot = $2::jsonb WHERE room_id = $1',
    [roomId, JSON.stringify(state)],
  );
}

// Event handover dari chatbot: matikan chatbot untuk room ini dan simpan alasan serta
// data booking yang sudah terkumpul, supaya admin tidak perlu bertanya ulang.
// Alasan "darurat" memberi penanda darurat yang bertahan sampai admin menyalakan bot lagi.
export async function serahkanKeAdmin(roomId, alasan, draftBooking = null) {
  const alasanAman = String(alasan ?? 'tidak_dipahami').slice(0, 40);
  await pool.query(
    `UPDATE percakapan
        SET chatbot_aktif = FALSE,
            alasan_handover = $2,
            darurat = darurat OR $3::boolean,
            draft_booking = COALESCE($4::jsonb, draft_booking)
      WHERE room_id = $1`,
    [roomId, alasanAman, alasanAman === 'darurat', draftBooking == null ? null : JSON.stringify(draftBooking)],
  );
}

// Antrean WhatsApp ada di memori, jadi hilang saat restart. Chat 24 jam terakhir
// yang belum dibalas chatbot diserahkan ke admin.
export async function serahkanYangBelumDibalas(sebelum = new Date()) {
  const { rowCount } = await pool.query(
    `UPDATE percakapan p
        SET chatbot_aktif = FALSE, alasan_handover = 'server_restart'
      WHERE p.chatbot_aktif
        AND (SELECT m.pengirim = 'pelanggan' AND m.dibuat_pada < $1
                    AND m.dibuat_pada > $1::timestamptz - interval '24 hours'
               FROM pesan m WHERE m.room_id = p.room_id ORDER BY m.id DESC LIMIT 1)`,
    [sebelum],
  );
  return rowCount;
}

// Event emergency: tandai darurat tanpa menunggu event handover
export async function tandaiDarurat(roomId) {
  await pool.query('UPDATE percakapan SET darurat = TRUE WHERE room_id = $1', [roomId]);
}

// Status dan state percakapan untuk webhook. Room yang belum ada dianggap percakapan baru.
export async function ambilStateChatbot(roomId) {
  const { rows } = await pool.query(
    'SELECT chatbot_aktif, state_chatbot FROM percakapan WHERE room_id = $1',
    [roomId],
  );
  return rows.length > 0 ? rows[0] : { chatbot_aktif: true, state_chatbot: null };
}
