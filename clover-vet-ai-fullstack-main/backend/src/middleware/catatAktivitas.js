import { simpanAktivitas } from '../services/aktivitas.js';

const METODE_UBAH = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

// Nama aksi yang mudah dibaca, dikunci "METODE /jalur/lengkap/:param".
// Aksi yang belum terdaftar di sini tetap tercatat memakai kuncinya sendiri.
export const LABEL_AKSI = {
  'POST /api/booking': 'booking.buat',
  'PATCH /api/booking/:booking_id': 'booking.ubah',
  'PATCH /api/booking/:booking_id/status': 'booking.ubah_status',
  'PATCH /api/booking/:booking_id/jadwal': 'booking.ubah_jadwal',

  'POST /api/pasien': 'pasien.buat',
  'PATCH /api/pasien/:id': 'pasien.ubah',
  'DELETE /api/pasien/:id': 'pasien.hapus',

  'POST /api/rekam-medis': 'rekam_medis.buat',
  'PATCH /api/rekam-medis/:no_rm': 'rekam_medis.ubah',
  'POST /api/rekam-medis/:no_rm/finalisasi': 'rekam_medis.finalisasi',

  'POST /api/tagihan': 'tagihan.buat',
  'POST /api/tagihan/:no_tagihan/revisi': 'tagihan.revisi',
  'POST /api/tagihan/:no_tagihan/pembayaran': 'tagihan.bayar',
  'PATCH /api/tagihan/:no_tagihan/diskon': 'tagihan.diskon',

  'PATCH /api/chat/:room_id/chatbot': 'chat.toggle_chatbot',
  'POST /api/chat/:room_id/pesan': 'chat.balas',

  'POST /api/layanan': 'layanan.buat',
  'PATCH /api/layanan/:id': 'layanan.ubah',
  'DELETE /api/layanan/:id': 'layanan.hapus',
  'POST /api/kategori-layanan': 'kategori_layanan.buat',
  'PATCH /api/kategori-layanan/:id': 'kategori_layanan.ubah',
  'DELETE /api/kategori-layanan/:id': 'kategori_layanan.hapus',
  'POST /api/barang': 'barang.buat',
  'PATCH /api/barang/:id': 'barang.ubah',
  'DELETE /api/barang/:id': 'barang.hapus',

  'POST /api/karyawan': 'karyawan.buat',
  'PATCH /api/karyawan/:id': 'karyawan.ubah',

  'POST /api/pengguna': 'pengguna.buat',
  'PATCH /api/pengguna/:id': 'pengguna.ubah',
  'PUT /api/pengguna/:id/kata-sandi': 'pengguna.reset_kata_sandi',
  'POST /api/auth/ganti-kata-sandi': 'pengguna.ganti_kata_sandi',

  'POST /api/gaji/finalisasi': 'gaji.finalisasi',
  'PUT /api/gaji/penyesuaian': 'gaji.penyesuaian',
  'PUT /api/gaji/pengaturan': 'gaji.pengaturan',
  'POST /api/lembur': 'gaji.catat_lembur',
  'DELETE /api/lembur/:id': 'gaji.hapus_lembur',
  'PUT /api/rating-gmaps': 'gaji.rating_gmaps',
};

// Kalau jalurnya tidak punya parameter (mis. POST /booking), nomor objek diambil dari respons
const KUNCI_ID_RESPONS = ['booking_id', 'no_tagihan', 'no_rm', 'id'];

// Mengembalikan { penggunaId, aksi, objek } kalau permintaan ini perlu dicatat, kalau tidak null.
// Dicatat hanya: aksi ubah data (bukan GET), oleh pengguna yang sudah login, dan berhasil (bukan 4xx/5xx).
export function bentukAktivitas(req, res, badanRespons) {
  if (!METODE_UBAH.has(req.method)) return null;
  if (!req.pengguna?.id) return null;
  if (res.statusCode >= 400) return null;
  const pola = req.route?.path;
  if (!pola) return null;

  const kunci = `${req.method} ${req.baseUrl ?? ''}${pola}`;
  const aksi = (LABEL_AKSI[kunci] ?? kunci).slice(0, 100);

  const dariJalur = Object.values(req.params ?? {})[0];
  const dariRespons = badanRespons && typeof badanRespons === 'object'
    ? KUNCI_ID_RESPONS.map((k) => badanRespons[k]).find((v) => v !== undefined && v !== null)
    : undefined;
  const objek = dariJalur ?? dariRespons;

  return {
    penggunaId: Number(req.pengguna.id),
    aksi,
    objek: objek === undefined || objek === null ? null : String(objek).slice(0, 100),
  };
}

// Dibuat lewat pabrik supaya tes bisa memakai fungsi simpan palsu (tanpa database)
export function buatPencatat(simpan = simpanAktivitas) {
  return (req, res, next) => {
    let badan;
    if (METODE_UBAH.has(req.method) && typeof res.json === 'function') {
      const jsonAsli = res.json.bind(res);
      res.json = (b) => { badan = b; return jsonAsli(b); };
    }
    // Dicatat setelah respons terkirim: gagal mencatat tidak boleh mengganggu pengguna
    res.on('finish', () => {
      const catatan = bentukAktivitas(req, res, badan);
      if (!catatan) return;
      Promise.resolve()
        .then(() => simpan(catatan))
        .catch((err) => console.error(`Log aktivitas gagal disimpan: ${err.message}`));
    });
    next();
  };
}

export const catatAktivitas = buatPencatat();
