import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { pool } from '../src/db/pool.js';
import { kodeKategoriGajiDS } from '../src/config/kategoriGajiDS.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FILE_JSON = path.join(__dirname, '..', 'data', 'layanan_harga.json');

const FILE_META = path.join(__dirname, '..', 'data', 'layanan_meta.json');
const kunci = (x) => `${x.kategori}|${x.nama}|${[...x.spesies].sort().join('|')}`;

// Barang untuk tagihan (tabel barang) diambil dari katalog DS: semua kategori berawalan "barang_".
// Jenisnya: barang_obat -> obat, barang_makanan -> makanan, kategori barang lain (misal kateter) -> alat.
const JENIS_BARANG_DS = { barang_obat: 'obat', barang_makanan: 'makanan' };

function gabung(...teks) {
  const hasil = teks.filter(Boolean).join(' ');
  return hasil || null;
}

function ratakan(json) {
  const baris = [];

  for (const s of json.services) {
    const catatanKategori = gabung(s.benefit, s.notes);

    if (Array.isArray(s.items)) {
      for (const it of s.items) {
        const adaPromo = it.promo_price != null;
        const harga = it.price ?? it.promo_price ?? it.price_per_km ?? null;

        let nama = it.name || s.name;
        if (it.distance) nama = it.price_per_km != null ? `${s.name} (${it.distance}, tambahan per km)` : `${s.name} (${it.distance})`;

        baris.push({
          kategori: s.category,
          nama,
          spesies: s.species,
          harga,
          harga_normal: adaPromo ? it.regular_price ?? null : null,
          satuan: it.price_per_km != null ? 'per km' : s.price_unit || null,
          keterangan_promo: adaPromo ? s.promotion_condition || null : null,
          catatan: gabung(
            it.price_label,
            it.price_as_printed ? `Tertulis di katalog: ${it.price_as_printed}.` : null,
            it.notes,
            catatanKategori
          ),
          status: harga == null ? 'perlu_konfirmasi' : 'aktif',
        });
      }
    } else {
      // layanan tanpa items (harga langsung di level layanan)
      baris.push({
        kategori: s.category,
        nama: s.name,
        spesies: s.species,
        harga: s.price ?? null,
        harga_normal: s.website_regular_price ?? null,
        satuan: s.price_unit || null,
        keterangan_promo: s.promotion?.condition || null,
        catatan: gabung(s.description, catatanKategori),
        status: s.price == null ? 'perlu_konfirmasi' : 'aktif',
      });
    }
  }


  // Buang duplikat: harga steril "katalog normal" sudah ada sebagai harga_normal
  // pada kategori sterilisasi, dan kateter kucing (barang) sudah ada di kategori sendiri.
  return baris.filter(
    (b) =>
      !b.nama.includes('(harga katalog normal)') &&
      !(b.kategori === 'tindakan_bedah' && b.nama === 'Kateter urin kucing')
  );
}

async function jalankan() {
  const teks = fs.readFileSync(FILE_JSON, 'utf8').replace(/^\uFEFF/, '').trim();
  if (!teks) {
    console.error('data/layanan_harga.json masih kosong. Isi dengan JSON dari DS, lalu jalankan lagi.');
    process.exitCode = 1;
    await pool.end();
    return;
  }
  const json = JSON.parse(teks);
  const baris = ratakan(json);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Gabungkan service_id, show_price, dan status dari layanan_meta.json
    const meta = JSON.parse(fs.readFileSync(FILE_META, 'utf8').replace(/^\uFEFF/, ''));
    const petaMeta = new Map(meta.map((m) => [kunci(m), m]));
    for (const b of baris) {
      const m = petaMeta.get(kunci(b));
      if (!m) throw new Error(`Tidak ada di layanan_meta.json: ${b.kategori} | ${b.nama}`);
      b.service_id = m.service_id;
      b.show_price = m.show_price;
      b.status = m.status;
    }

    // Upsert menurut service_id (bukan TRUNCATE): id baris tetap, jadi tagihan yang sudah memakai layanan DS
    // tidak putus. Kategori gaji (kategori_id) diisi dari config/kategoriGajiDS.js.
    for (const b of baris) {
      await client.query(
        `INSERT INTO harga_layanan
           (service_id, kategori, nama, spesies, harga, harga_normal, satuan, keterangan_promo, catatan, status, show_price,
            kategori_id, aktif)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
                 (SELECT id FROM kategori_layanan WHERE kode = $12), TRUE)
         ON CONFLICT (service_id) DO UPDATE SET
           kategori = EXCLUDED.kategori, nama = EXCLUDED.nama, spesies = EXCLUDED.spesies,
           harga = CASE WHEN harga_layanan.harga_manual THEN harga_layanan.harga ELSE EXCLUDED.harga END,
           harga_normal = EXCLUDED.harga_normal, satuan = EXCLUDED.satuan,
           keterangan_promo = EXCLUDED.keterangan_promo, catatan = EXCLUDED.catatan,
           status = CASE WHEN harga_layanan.harga_manual THEN harga_layanan.status ELSE EXCLUDED.status END,
           show_price = EXCLUDED.show_price, kategori_id = EXCLUDED.kategori_id, aktif = TRUE,
           diperbarui_pada = now()`,
        [b.service_id, b.kategori, b.nama, b.spesies, b.harga, b.harga_normal, b.satuan, b.keterangan_promo, b.catatan,
          b.status, b.show_price, kodeKategoriGajiDS(b.kategori, b.nama)]
      );
    }
    // Layanan yang sudah tidak ada di JSON DS dinonaktifkan, tidak dihapus (riwayat tagihan harus utuh)
    await client.query(
      'UPDATE harga_layanan SET aktif = FALSE, diperbarui_pada = now() WHERE service_id <> ALL($1::text[]) AND aktif',
      [baris.map((b) => b.service_id)]
    );

    // Samakan master barang dengan katalog DS (tambah/ubah saja, barang buatan admin tidak dihapus).
    // Harga dan status aktif ikut DS; barang berstatus perlu_konfirmasi dinonaktifkan sampai DS mengonfirmasi.
    let jumlahBarang = 0;
    for (const b of baris) {
      if (!b.kategori.startsWith('barang_') || b.harga == null) continue;
      await client.query(
        `INSERT INTO barang (nama, jenis, harga, aktif) VALUES ($1, $2, $3, $4)
         ON CONFLICT (nama, jenis) DO UPDATE SET harga = EXCLUDED.harga, aktif = EXCLUDED.aktif`,
        [b.nama, JENIS_BARANG_DS[b.kategori] ?? 'alat', b.harga, b.status === 'aktif']
      );
      jumlahBarang += 1;
    }

    await client.query('COMMIT');
    const perluKonfirmasi = baris.filter((b) => b.status === 'perlu_konfirmasi').length;
    console.log(`Selesai: ${baris.length} baris masuk (${perluKonfirmasi} perlu konfirmasi), ${jumlahBarang} barang disinkronkan ke master barang.`);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Gagal seed, dibatalkan:', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

jalankan();