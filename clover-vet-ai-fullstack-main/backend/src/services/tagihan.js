import { pool } from '../db/pool.js';
import { galat } from '../utils/galat.js';
import { normalisasiNoHp } from '../utils/normalisasi.js';
import { cekDokter } from './booking.js';
import { escapeLike } from './bookingAdmin.js';
import { hitungPajak, tentukanKeterangan } from '../config/pembayaran.js';
import { hitungPotongan, KATEGORI_BARANG, KATEGORI_LAYANAN_BAWAAN, kunciItem } from '../config/itemTagihan.js';

const SUMBER = `
  FROM tagihan t
  JOIN pemilik p ON p.id = t.pemilik_id
  JOIN hewan h   ON h.id = t.hewan_id
  LEFT JOIN dokter d ON d.id = t.dokter_id`;

// ::text dan ::float8 supaya tanggal kembali sebagai teks dan rupiah sebagai angka
// (kolom BIGINT dari pg kembali sebagai teks kalau tidak diubah)
const KOLOM_TAGIHAN = `
  t.no_tagihan, t.booking_id, t.total::float8 AS total, t.status_tagihan,
  t.tanggal_tagihan::text AS tanggal_tagihan, t.revisi_ke::int AS revisi_ke,
  COALESCE((SELECT SUM(pb.jumlah) FROM pembayaran pb WHERE pb.no_tagihan = t.no_tagihan), 0)::float8 AS total_dibayar,
  h.nama_hewan, p.nama_owner, p.no_hp, d.id AS dokter_id, d.nama AS dokter_nama`;

const keBentukTagihan = (r) => ({
  no_tagihan: r.no_tagihan,
  booking_id: r.booking_id,
  nama_hewan: r.nama_hewan,
  nama_owner: r.nama_owner,
  no_hp: r.no_hp,
  total: r.total,
  total_dibayar: r.total_dibayar,
  sisa_tagihan: r.total - r.total_dibayar,
  status_tagihan: r.status_tagihan,
  final: r.status_tagihan === 'dibayar',
  tanggal_tagihan: r.tanggal_tagihan,
  revisi_ke: r.revisi_ke,
  dokter: r.dokter_id ? { id: r.dokter_id, nama: r.dokter_nama } : null,
});

// Semua nilai lewat parameter ($1, $2, ...), bukan digabung ke SQL
function bangunFilter(f) {
  const kondisi = [];
  const nilai = [];
  const param = (v) => { nilai.push(v); return `$${nilai.length}`; };

  if (f.status_tagihan) kondisi.push(`t.status_tagihan = ${param(f.status_tagihan)}`);
  if (f.q) {
    const pola = param(`%${escapeLike(f.q)}%`);
    const atau = [
      `t.no_tagihan ILIKE ${pola}`,
      `h.nama_hewan ILIKE ${pola}`,
      `p.nama_owner ILIKE ${pola}`,
      `p.no_hp ILIKE ${pola}`,
      `d.nama ILIKE ${pola}`,
    ];
    const noHp = normalisasiNoHp(f.q);
    if (noHp) atau.push(`p.no_hp = ${param(noHp)}`);
    kondisi.push(`(${atau.join(' OR ')})`);
  }
  return { where: kondisi.length > 0 ? `WHERE ${kondisi.join(' AND ')}` : '', nilai };
}

// Ringkasan kartu di atas daftar tagihan. Selalu dihitung dari SEMUA tagihan (tidak ikut filter status
// atau pencarian), sama seperti kartu di FE. Satu query: pembayaran dijumlahkan per tagihan dulu.
//   uang_masuk          = jumlah semua pembayaran yang tercatat
//   jumlah_deposit      = banyak tagihan berstatus 'deposit'; total_deposit = uang yang sudah masuk di tagihan itu
//   total_belum_dibayar = sisa dari semua tagihan yang belum lunas (lunas bersyarat masih dihitung)
export async function ringkasanTagihan() {
  const { rows: [r] } = await pool.query(
    `SELECT COUNT(*)::int AS jumlah_tagihan,
            COALESCE(SUM(COALESCE(b.dibayar, 0)), 0)::float8 AS uang_masuk,
            (COUNT(*) FILTER (WHERE t.status_tagihan = 'deposit'))::int AS jumlah_deposit,
            COALESCE(SUM(COALESCE(b.dibayar, 0)) FILTER (WHERE t.status_tagihan = 'deposit'), 0)::float8 AS total_deposit,
            COALESCE(SUM(t.total - COALESCE(b.dibayar, 0)) FILTER (WHERE t.status_tagihan <> 'dibayar'), 0)::float8
              AS total_belum_dibayar
       FROM tagihan t
       LEFT JOIN (SELECT no_tagihan, SUM(jumlah) AS dibayar FROM pembayaran GROUP BY no_tagihan) b
              ON b.no_tagihan = t.no_tagihan`,
  );
  return r;
}

// f = keluaran validasiQueryDaftarTagihan
export async function daftarTagihan(f) {
  const { where, nilai } = bangunFilter(f);
  const offset = (f.halaman - 1) * f.per_halaman;

  const [hitung, daftar, ringkasan] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total ${SUMBER} ${where}`, nilai),
    pool.query(
      `SELECT ${KOLOM_TAGIHAN} ${SUMBER} ${where}
        ORDER BY t.dibuat_pada DESC, t.no_tagihan DESC
        LIMIT $${nilai.length + 1} OFFSET $${nilai.length + 2}`,
      [...nilai, f.per_halaman, offset],
    ),
    ringkasanTagihan(),
  ]);

  return {
    data: daftar.rows.map(keBentukTagihan),
    halaman: f.halaman,
    per_halaman: f.per_halaman,
    total: hitung.rows[0].total, // jumlah hasil sesuai filter (untuk paginasi)
    ringkasan,
  };
}

export async function detailTagihan(noTagihan) {
  const { rows } = await pool.query(
    `SELECT ${KOLOM_TAGIHAN}, t.dibayar_pada, t.dibuat_pada, t.diperbarui_pada,
            u.nama_pengguna AS dibuat_oleh_nama
       ${SUMBER}
       LEFT JOIN pengguna u ON u.id = t.dibuat_oleh
      WHERE t.no_tagihan = $1`,
    [noTagihan],
  );
  if (rows.length === 0) throw galat.tidakDitemukan('Tagihan tidak ditemukan');

  const [item, bayar, revisi] = await Promise.all([
    pool.query(
      `SELECT ti.id::int AS id, ti.tipe, ti.nama_item, ti.jumlah,
              ti.harga_satuan::float8 AS harga_satuan, ti.subtotal::float8 AS subtotal,
              ti.layanan_id::int AS layanan_id, ti.harga_layanan_id::int AS harga_layanan_id, ti.barang_id::int AS barang_id, ti.gelombang::int AS gelombang,
              ti.kategori, ti.diskon_tipe, ti.diskon_nilai::float8 AS diskon_nilai,
              ti.diskon::float8 AS diskon, (ti.subtotal - ti.diskon)::float8 AS subtotal_bersih,
              k.id AS karyawan_id, k.nama AS karyawan_nama
         FROM tagihan_item ti
         LEFT JOIN karyawan k ON k.id = ti.karyawan_id
        WHERE ti.no_tagihan = $1
        ORDER BY ti.id`,
      [noTagihan],
    ),
    pool.query(
      `SELECT pb.id::int AS id, pb.jumlah::float8 AS jumlah, pb.keterangan, pb.metode,
              pb.pajak::float8 AS pajak, pb.catatan,
              pb.dibayar_pada, u.nama_pengguna AS dicatat_oleh
         FROM pembayaran pb
         LEFT JOIN pengguna u ON u.id = pb.dicatat_oleh
        WHERE pb.no_tagihan = $1
        ORDER BY pb.id`,
      [noTagihan],
    ),
    pool.query(
      `SELECT r.revisi_ke::int AS revisi_ke, r.alasan, r.total_sebelum::float8 AS total_sebelum,
              r.total_sesudah::float8 AS total_sesudah, r.item_sebelum, r.direvisi_pada,
              r.dokter_sebelum::int AS dokter_sebelum_id, d.nama AS dokter_sebelum_nama,
              u.nama_pengguna AS direvisi_oleh
         FROM tagihan_revisi r
         LEFT JOIN dokter d ON d.id = r.dokter_sebelum
         LEFT JOIN pengguna u ON u.id = r.direvisi_oleh
        WHERE r.no_tagihan = $1
        ORDER BY r.revisi_ke`,
      [noTagihan],
    ),
  ]);

  return {
    ...keBentukTagihan(rows[0]),
    subtotal_kotor: item.rows.reduce((j, i) => j + i.subtotal, 0),
    total_diskon: item.rows.reduce((j, i) => j + i.diskon, 0),
    total_pajak: bayar.rows.reduce((j, b) => j + b.pajak, 0),
    dibayar_pada: rows[0].dibayar_pada,
    dibuat_oleh: rows[0].dibuat_oleh_nama,
    dibuat_pada: rows[0].dibuat_pada,
    diperbarui_pada: rows[0].diperbarui_pada,
    items: item.rows.map((i) => ({
      id: i.id,
      tipe: i.tipe,
      layanan_id: i.layanan_id,
      harga_layanan_id: i.harga_layanan_id,
      barang_id: i.barang_id,
      nama_item: i.nama_item,
      kategori: i.kategori,
      gelombang: i.gelombang,
      jumlah: i.jumlah,
      harga_satuan: i.harga_satuan,
      subtotal: i.subtotal,
      diskon_tipe: i.diskon_tipe,
      diskon_nilai: i.diskon_nilai,
      diskon: i.diskon, // potongan dalam rupiah
      subtotal_bersih: i.subtotal_bersih,
      pelaksana: i.karyawan_id ? { id: i.karyawan_id, nama: i.karyawan_nama } : null,
    })),
    pembayaran: bayar.rows,
    riwayat_revisi: revisi.rows.map((r) => ({
      revisi_ke: r.revisi_ke,
      alasan: r.alasan,
      direvisi_oleh: r.direvisi_oleh,
      direvisi_pada: r.direvisi_pada,
      total_sebelum: r.total_sebelum,
      total_sesudah: r.total_sesudah,
      dokter_sebelum: r.dokter_sebelum_id ? { id: r.dokter_sebelum_id, nama: r.dokter_sebelum_nama } : null,
      item_sebelum: r.item_sebelum,
    })),
  };
}

// Pasien dari booking_id (sekaligus ikut dokter booking), atau dari hewan_id
async function cariPasien(klien, data) {
  if (data.booking_id) {
    const { rows } = await klien.query(
      'SELECT pemilik_id, hewan_id, dokter_id, status_booking FROM booking WHERE booking_id = $1',
      [data.booking_id],
    );
    if (rows.length === 0) {
      throw galat.dataTidakValid([{ field: 'booking_id', pesan: 'Booking tidak ditemukan' }]);
    }
    if (rows[0].status_booking === 'dibatalkan') {
      throw galat.dataTidakValid([{ field: 'booking_id', pesan: 'Booking sudah dibatalkan' }]);
    }
    const { rows: sudahAda } = await klien.query(
      'SELECT no_tagihan FROM tagihan WHERE booking_id = $1', [data.booking_id],
    );
    if (sudahAda.length > 0) {
      throw galat.dataTidakValid([{ field: 'booking_id', pesan: `Booking ini sudah punya tagihan (${sudahAda[0].no_tagihan})` }]);
    }
    return { ...rows[0], booking_id: data.booking_id };
  }
  const { rows } = await klien.query('SELECT pemilik_id FROM hewan WHERE id = $1', [data.hewan_id]);
  if (rows.length === 0) {
    throw galat.dataTidakValid([{ field: 'hewan_id', pesan: 'Hewan tidak ditemukan' }]);
  }
  return { pemilik_id: rows[0].pemilik_id, hewan_id: data.hewan_id, dokter_id: null, booking_id: null };
}

// Nama dan kategori diambil dari database. Harga: kalau FE mengirim harga_satuan (harga manual)
// dipakai itu, kalau tidak dipakai harga katalog. Potongan rupiah dihitung di sini.
// lama = baris item yang sama di tagihan ini (saat edit): nama, kategori, dan harga lamanya dipertahankan,
// jadi item yang sudah ada tidak gagal hanya karena layanannya sekarang nonaktif.
async function lengkapiItem(klien, item, indeks, lama = null) {
  const kolomId = item.tipe !== 'layanan' ? 'barang_id' : (item.layanan_id != null ? 'layanan_id' : 'harga_layanan_id');
  let nama; let kategori; let harga;
  if (lama) {
    nama = lama.nama_item;
    kategori = lama.kategori;
    harga = item.harga_satuan ?? lama.harga_satuan;
  } else {
    let rows;
    if (item.tipe === 'layanan' && item.harga_layanan_id != null) {
      // Katalog DS: harga hanya dipakai kalau DS sudah menyatakan aktif (bukan perlu_konfirmasi)
      ({ rows } = await klien.query(
        `SELECT hl.nama, CASE WHEN hl.status = 'aktif' THEN hl.harga END AS harga, k.nama AS kategori
           FROM harga_layanan hl LEFT JOIN kategori_layanan k ON k.id = hl.kategori_id
          WHERE hl.id = $1 AND hl.aktif`,
        [item.harga_layanan_id],
      ));
    } else {
      ({ rows } = item.tipe === 'layanan'
        ? await klien.query(
          `SELECT l.nama, l.harga, k.nama AS kategori
             FROM layanan l LEFT JOIN kategori_layanan k ON k.id = l.kategori_id
            WHERE l.id = $1 AND l.aktif`,
          [item.layanan_id],
        )
        : await klien.query(
          'SELECT nama, harga FROM barang WHERE id = $1 AND jenis = $2 AND aktif',
          [item.barang_id, item.tipe],
        ));
    }
    if (rows.length === 0) {
      throw galat.dataTidakValid([{ field: `items.${indeks}.${kolomId}`, pesan: 'Item tidak ditemukan atau tidak aktif' }]);
    }
    nama = rows[0].nama;
    kategori = item.tipe === 'layanan' ? (rows[0].kategori ?? KATEGORI_LAYANAN_BAWAAN) : KATEGORI_BARANG[item.tipe];
    harga = item.harga_satuan ?? (rows[0].harga === null ? null : Number(rows[0].harga));
    if (harga === null) {
      throw galat.dataTidakValid([{ field: `items.${indeks}.${kolomId}`, pesan: `Harga "${nama}" belum tersedia (belum diisi atau menunggu konfirmasi DS). Isi harga_satuan secara manual` }]);
    }
  }
  if (item.karyawan_id != null) {
    const pelaksana = await klien.query('SELECT 1 FROM karyawan WHERE id = $1 AND aktif', [item.karyawan_id]);
    if (pelaksana.rows.length === 0) {
      throw galat.dataTidakValid([{ field: `items.${indeks}.karyawan_id`, pesan: 'Karyawan tidak ditemukan atau tidak aktif' }]);
    }
  }
  const diskonTipe = item.diskon_tipe ?? 'Rp';
  const diskonNilai = item.diskon ?? 0;
  if (diskonTipe === 'Rp' && diskonNilai > harga * item.jumlah) {
    throw galat.dataTidakValid([{ field: `items.${indeks}.diskon`, pesan: 'Diskon tidak boleh melebihi harga item' }]);
  }
  return {
    ...item,
    nama_item: nama,
    kategori,
    harga_satuan: harga,
    diskon_tipe: diskonTipe,
    diskon_nilai: diskonNilai,
    diskon: hitungPotongan({ harga, jumlah: item.jumlah, diskonTipe, diskonNilai }),
  };
}

const totalItem = (baris) => baris.reduce((j, b) => j + b.harga_satuan * b.jumlah - b.diskon, 0);

async function sisipItem(klien, noTagihan, b) {
  await klien.query(
    `INSERT INTO tagihan_item
       (no_tagihan, tipe, layanan_id, harga_layanan_id, barang_id, karyawan_id, nama_item, kategori, jumlah,
        harga_satuan, diskon_tipe, diskon_nilai, diskon, gelombang)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
    [noTagihan, b.tipe, b.layanan_id ?? null, b.harga_layanan_id ?? null, b.barang_id ?? null, b.karyawan_id ?? null,
      b.nama_item, b.kategori, b.jumlah, b.harga_satuan, b.diskon_tipe, b.diskon_nilai, b.diskon, b.gelombang ?? 1],
  );
}

// Foto isi tagihan SEBELUM direvisi (dokter, total, semua item). Panggil sebelum ada yang diubah.
async function fotoSebelumRevisi(klien, noTagihan) {
  const { rows: [r] } = await klien.query(
    `SELECT t.dokter_id, t.total::float8 AS total,
            (SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.id), '[]'::jsonb)
               FROM (SELECT id, tipe, layanan_id, harga_layanan_id, barang_id, karyawan_id, nama_item, kategori, jumlah,
                            harga_satuan, diskon_tipe, diskon_nilai, diskon, gelombang
                       FROM tagihan_item WHERE no_tagihan = t.no_tagihan) x) AS items
       FROM tagihan t WHERE t.no_tagihan = $1`,
    [noTagihan],
  );
  return r;
}

// Mencatat revisi: nomor revisi naik satu dan foto sebelumnya masuk riwayat.
// Panggil SETELAH total tagihan yang baru tersimpan (total_sesudah diambil dari tagihan).
async function simpanRevisi(klien, noTagihan, foto, { alasan, penggunaId }) {
  const { rows: [t] } = await klien.query(
    'UPDATE tagihan SET revisi_ke = revisi_ke + 1 WHERE no_tagihan = $1 RETURNING revisi_ke, total::float8 AS total',
    [noTagihan],
  );
  await klien.query(
    `INSERT INTO tagihan_revisi
       (no_tagihan, revisi_ke, alasan, dokter_sebelum, total_sebelum, total_sesudah, item_sebelum, direvisi_oleh)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
    [noTagihan, t.revisi_ke, alasan ?? null, foto.dokter_id, foto.total, t.total,
      JSON.stringify(foto.items), penggunaId ?? null],
  );
}

// Nomor tagihan INV-YYYYMMDD-001 (urutan per hari, tanggal WIB). Urutan ikut dibatalkan kalau
// transaksi gagal, jadi tidak ada nomor yang terlewat. Panggil sedekat mungkin dengan INSERT tagihan.
async function buatNomorTagihan(klien) {
  const { rows: [r] } = await klien.query(
    `WITH hari AS (SELECT (now() AT TIME ZONE 'Asia/Jakarta')::date AS tanggal),
          urut AS (
            INSERT INTO nomor_tagihan_harian (tanggal, terakhir)
            SELECT tanggal, 1 FROM hari
            ON CONFLICT (tanggal) DO UPDATE SET terakhir = nomor_tagihan_harian.terakhir + 1
            RETURNING tanggal, terakhir)
     SELECT tanggal::text AS tanggal,
            'INV-' || to_char(tanggal, 'YYYYMMDD') || '-' || lpad(terakhir::text, 3, '0') AS no_tagihan
       FROM urut`,
  );
  return r;
}

// Menghitung ulang status dan waktu lunas dari pembayaran (satu-satunya tempat status diubah).
// Aturan sama dengan FE: lunas bersyarat bertahan sampai sisa benar-benar dilunasi.
async function terapkanStatus(klien, noTagihan) {
  await klien.query(
    `UPDATE tagihan t
        SET status_tagihan = CASE
              WHEN t.total <= 0 OR b.dibayar >= t.total THEN 'dibayar'
              WHEN b.ada_bersyarat THEN 'lunas_bersyarat'
              WHEN b.dibayar <= 0 THEN 'menunggu_pembayaran'
              ELSE 'deposit' END,
            dibayar_pada = CASE
              WHEN t.total <= 0 OR b.dibayar >= t.total THEN COALESCE(t.dibayar_pada, now())
              ELSE NULL END,
            diperbarui_pada = now()
       FROM (SELECT COALESCE(SUM(jumlah), 0) AS dibayar,
                    COALESCE(bool_or(keterangan = 'lunas_bersyarat'), false) AS ada_bersyarat
               FROM pembayaran WHERE no_tagihan = $1) b
      WHERE t.no_tagihan = $1`,
    [noTagihan],
  );
}

// Mengunci baris tagihan dan menolak kalau sudah final
async function kunciTagihanBelumFinal(klien, noTagihan) {
  const { rows } = await klien.query(
    `SELECT t.total::float8 AS total, t.status_tagihan,
            COALESCE((SELECT SUM(jumlah) FROM pembayaran WHERE no_tagihan = t.no_tagihan), 0)::float8 AS dibayar,
            (SELECT COUNT(*) FROM pembayaran WHERE no_tagihan = t.no_tagihan)::int AS banyak_bayar
       FROM tagihan t WHERE t.no_tagihan = $1 FOR UPDATE`,
    [noTagihan],
  );
  if (rows.length === 0) throw galat.tidakDitemukan('Tagihan tidak ditemukan');
  if (rows[0].status_tagihan === 'dibayar') {
    throw galat.sudahFinal('Tagihan sudah lunas (final) dan tidak bisa diubah');
  }
  return rows[0];
}

// Menyimpan satu pembayaran. t = hasil kunciTagihanBelumFinal (kondisi SEBELUM pembayaran ini).
// Keterangan dan pajak dihitung di sini, bukan dari kiriman FE.
async function sisipPembayaran(klien, noTagihan, t, { jumlah, metode, bersyarat = false, catatan = null }, penggunaId) {
  const sisa = t.total - t.dibayar;
  if (jumlah > sisa) {
    throw galat.dataTidakValid([{ field: 'jumlah', pesan: `Melebihi sisa tagihan (Rp ${sisa})` }]);
  }
  if (bersyarat && jumlah >= sisa) {
    throw galat.dataTidakValid([{ field: 'bersyarat', pesan: 'Lunas bersyarat hanya untuk pembayaran yang belum melunasi sisa' }]);
  }
  if (bersyarat && t.status_tagihan === 'lunas_bersyarat') {
    throw galat.dataTidakValid([{ field: 'bersyarat', pesan: 'Tagihan ini sudah berstatus lunas bersyarat' }]);
  }
  const keterangan = tentukanKeterangan({
    status: t.status_tagihan, sisa, banyakBayar: t.banyak_bayar, jumlah, bersyarat,
  });
  await klien.query(
    `INSERT INTO pembayaran (no_tagihan, jumlah, keterangan, metode, pajak, catatan, dicatat_oleh)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [noTagihan, jumlah, keterangan, metode, hitungPajak(jumlah, metode), catatan, penggunaId ?? null],
  );
}

// data = keluaran validasiBuatTagihan; penggunaId = req.pengguna.id
// bayar_awal + metode_bayar_awal (opsional) mencatat pembayaran pertama di transaksi yang sama:
// kurang dari total = DP, sama dengan total = langsung lunas.
export async function buatTagihan(data, penggunaId) {
  await cekDokter(data.dokter_id);

  const klien = await pool.connect();
  let noTagihan;
  try {
    await klien.query('BEGIN');
    const pasien = await cariPasien(klien, data);

    const dokterId = data.dokter_id ?? pasien.dokter_id;
    if (dokterId == null) {
      throw galat.dataTidakValid([{ field: 'dokter_id', pesan: 'Dokter wajib diisi' }]);
    }    
    const baris = [];
    for (const [indeks, item] of data.items.entries()) {
      baris.push(await lengkapiItem(klien, item, indeks));
    }
    const total = totalItem(baris);
    const bayarAwal = data.bayar_awal ?? 0;
    if (bayarAwal > total) {
      throw galat.dataTidakValid([{ field: 'bayar_awal', pesan: `Melebihi total tagihan (Rp ${total})` }]);
    }

    const nomor = await buatNomorTagihan(klien);
    noTagihan = nomor.no_tagihan;
    await klien.query(
      `INSERT INTO tagihan (no_tagihan, tanggal_tagihan, booking_id, pemilik_id, hewan_id, dokter_id, total, dibuat_oleh)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [noTagihan, nomor.tanggal, pasien.booking_id, pasien.pemilik_id, pasien.hewan_id,
        dokterId, total, penggunaId ?? null],
    );
    for (const b of baris) await sisipItem(klien, noTagihan, b);
    if (bayarAwal > 0) {
      const kosong = { total, status_tagihan: 'menunggu_pembayaran', dibayar: 0, banyak_bayar: 0 };
      await sisipPembayaran(klien, noTagihan, kosong, { jumlah: bayarAwal, metode: data.metode_bayar_awal }, penggunaId);
    }
    await terapkanStatus(klien, noTagihan);
    await klien.query('COMMIT');
  } catch (err) {
    await klien.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    klien.release();
  }
  return detailTagihan(noTagihan);
}

// Revisi tagihan: invoice tidak diedit di tempat. Dokter dan seluruh item diganti, nomor invoice tetap,
// revisi_ke naik satu, dan kondisi sebelumnya tersimpan di riwayat. Aturan sama dengan FE:
// total baru tidak boleh lebih kecil dari yang sudah dibayar; item baru yang ditambah setelah ada
// pembayaran masuk gelombang berikutnya; status dihitung ulang (bisa menjadi lunas kalau total turun).
// Tagihan yang sudah lunas (final) tidak bisa direvisi.
// Dokter hanya dicek (harus aktif) kalau benar-benar diganti. FE selalu mengirim dokter_id, jadi dokter
// yang sama dengan di tagihan dibiarkan, supaya invoice dari dokter yang sudah nonaktif tetap bisa direvisi.
export async function revisiTagihan(noTagihan, data, penggunaId) {
  const klien = await pool.connect();
  try {
    await klien.query('BEGIN');
    const t = await kunciTagihanBelumFinal(klien, noTagihan);
    const foto = await fotoSebelumRevisi(klien, noTagihan);
    if (data.dokter_id != null && data.dokter_id !== foto.dokter_id) await cekDokter(data.dokter_id);

    const { rows: lama } = await klien.query(
      `SELECT tipe, layanan_id, harga_layanan_id, barang_id, nama_item, kategori, harga_satuan::float8 AS harga_satuan, gelombang
         FROM tagihan_item WHERE no_tagihan = $1 ORDER BY id`,
      [noTagihan],
    );
    const antrean = new Map();
    for (const l of lama) {
      const kunci = kunciItem(l);
      antrean.set(kunci, [...(antrean.get(kunci) ?? []), l]);
    }
    const gelombangBaru = t.banyak_bayar > 0 ? Math.max(1, ...lama.map((l) => l.gelombang)) + 1 : 1;

    const baris = [];
    for (const [indeks, item] of data.items.entries()) {
      const kunci = kunciItem(item);
      const cocok = antrean.get(kunci)?.shift() ?? null;
      const lengkap = await lengkapiItem(klien, item, indeks, cocok);
      baris.push({ ...lengkap, gelombang: cocok ? cocok.gelombang : gelombangBaru });
    }

    const total = totalItem(baris);
    if (total < t.dibayar) {
      throw galat.dataTidakValid([{
        field: 'items',
        pesan: `Total baru (Rp ${total}) lebih kecil dari yang sudah dibayar (Rp ${t.dibayar})`,
      }]);
    }

    await klien.query('DELETE FROM tagihan_item WHERE no_tagihan = $1', [noTagihan]);
    for (const b of baris) await sisipItem(klien, noTagihan, b);
    await klien.query(
      'UPDATE tagihan SET total = $2, dokter_id = COALESCE($3, dokter_id), diperbarui_pada = now() WHERE no_tagihan = $1',
      [noTagihan, total, data.dokter_id ?? null],
    );
    await simpanRevisi(klien, noTagihan, foto, { alasan: data.alasan, penggunaId });
    await terapkanStatus(klien, noTagihan);
    await klien.query('COMMIT');
  } catch (err) {
    await klien.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    klien.release();
  }
  return detailTagihan(noTagihan);
}

// Mencatat satu pembayaran: DP, pelunasan, atau lunas bersyarat
export async function catatPembayaran(noTagihan, data, penggunaId) {
  const klien = await pool.connect();
  try {
    await klien.query('BEGIN');
    const t = await kunciTagihanBelumFinal(klien, noTagihan);
    await sisipPembayaran(klien, noTagihan, t, data, penggunaId);
    await terapkanStatus(klien, noTagihan);
    await klien.query('COMMIT');
  } catch (err) {
    await klien.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    klien.release();
  }
  return detailTagihan(noTagihan);
}

// daftar = [{ item_id, diskon, diskon_tipe }]. Diskon per baris item, persen atau rupiah; total tagihan dihitung ulang.
// Mengatur diskon juga mengubah isi invoice, jadi tercatat sebagai revisi (alasan opsional).
export async function ubahDiskonTagihan(noTagihan, daftar, penggunaId, alasan = null) {
  const klien = await pool.connect();
  try {
    await klien.query('BEGIN');
    const t = await kunciTagihanBelumFinal(klien, noTagihan);
    const foto = await fotoSebelumRevisi(klien, noTagihan);

    for (const [indeks, d] of daftar.entries()) {
      const { rows } = await klien.query(
        'SELECT jumlah, harga_satuan::float8 AS harga FROM tagihan_item WHERE id = $1 AND no_tagihan = $2',
        [d.item_id, noTagihan],
      );
      if (rows.length === 0) {
        throw galat.dataTidakValid([{ field: `items.${indeks}.item_id`, pesan: 'Item tidak ada di tagihan ini' }]);
      }
      if (d.diskon_tipe === 'Rp' && d.diskon > rows[0].jumlah * rows[0].harga) {
        throw galat.dataTidakValid([{ field: `items.${indeks}.diskon`, pesan: 'Diskon tidak boleh melebihi harga item' }]);
      }
      const potongan = hitungPotongan({
        harga: rows[0].harga, jumlah: rows[0].jumlah, diskonTipe: d.diskon_tipe, diskonNilai: d.diskon,
      });
      await klien.query(
        'UPDATE tagihan_item SET diskon = $1, diskon_tipe = $2, diskon_nilai = $3 WHERE id = $4',
        [potongan, d.diskon_tipe, d.diskon, d.item_id],
      );
    }

    const { rows: [baru] } = await klien.query(
      `UPDATE tagihan
          SET total = (SELECT COALESCE(SUM(subtotal - diskon), 0) FROM tagihan_item WHERE no_tagihan = $1),
              diperbarui_pada = now()
        WHERE no_tagihan = $1
        RETURNING total::float8 AS total`,
      [noTagihan],
    );
    if (t.dibayar > baru.total) {
      throw galat.dataTidakValid([{
        field: 'items',
        pesan: `Total setelah diskon (Rp ${baru.total}) lebih kecil dari yang sudah dibayar (Rp ${t.dibayar})`,
      }]);
    }
    await simpanRevisi(klien, noTagihan, foto, { alasan, penggunaId });
    await terapkanStatus(klien, noTagihan);
    await klien.query('COMMIT');
  } catch (err) {
    await klien.query('ROLLBACK').catch(() => {});
    throw err;
  } finally { 
    klien.release();
  }
  return detailTagihan(noTagihan);
}

// ---------- Dropdown form tagihan ----------
export async function daftarBarang({ aktif, jenis } = {}) {
  const kondisi = [];
  const nilai = [];
  if (aktif !== undefined) { nilai.push(aktif); kondisi.push(`aktif = $${nilai.length}`); }
  if (jenis !== undefined) { nilai.push(jenis); kondisi.push(`jenis = $${nilai.length}`); }
  const where = kondisi.length > 0 ? `WHERE ${kondisi.join(' AND ')}` : '';
  const { rows } = await pool.query(
    `SELECT id, nama, jenis, harga::float8 AS harga, aktif FROM barang ${where} ORDER BY nama`,
    nilai,
  );
  return { data: rows };
}

export async function daftarKaryawan({ aktif, jabatan } = {}) {
  const kondisi = [];
  const nilai = [];
  if (aktif !== undefined) { nilai.push(aktif); kondisi.push(`aktif = $${nilai.length}`); }
  if (jabatan !== undefined) { nilai.push(jabatan); kondisi.push(`jabatan = $${nilai.length}`); }
  const where = kondisi.length > 0 ? `WHERE ${kondisi.join(' AND ')}` : '';
  const { rows } = await pool.query(
    `SELECT id, nama, jabatan, dokter_id, aktif, tanggal_masuk::text AS tanggal_masuk, tanggal_keluar::text AS tanggal_keluar FROM karyawan ${where} ORDER BY nama`,
    nilai,
  );
  return { data: rows };
}