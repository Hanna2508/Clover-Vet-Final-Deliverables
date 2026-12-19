// Tes integrasi: membuat database kosong dari schema.sql, lalu memanggil API sungguhan.
// Menangkap masalah yang tidak kelihatan di tes unit, misalnya kode memakai tabel atau
// kolom yang belum ada di schema.sql.
//
// Jalankan:  npm run tes:integrasi
// Syarat: PostgreSQL menyala, .env terisi, dan user database boleh membuat database (CREATEDB).
// Database sementara dibuat otomatis dan dihapus lagi di akhir; database aslimu tidak disentuh.
import 'dotenv/config';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import pg from 'pg';
import bcrypt from 'bcryptjs';

const namaDb = `clover_vet_tes_${Date.now()}`;
const konfigDb = {
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD,
};
const KUNCI_LAYANAN = 'kunci-layanan-tes-integrasi';

let admin; let db; let server; let pool; let basis;
let tokenSuper = ''; let tokenAdmin = '';

async function api(metode, jalur, { body, token, header } = {}) {
  const res = await fetch(`${basis}${jalur}`, {
    method: metode,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...header,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const teks = await res.text();
  return { status: res.status, data: teks ? JSON.parse(teks) : null };
}
const dengan = (token) => ({ token });

before(async () => {
  admin = new pg.Client({ ...konfigDb, database: 'postgres' });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${namaDb}`);

  db = new pg.Client({ ...konfigDb, database: namaDb });
  await db.connect();
  // Persis seperti orang yang menyiapkan database baru dari schema.sql
  await db.query(fs.readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));

  const hash = await bcrypt.hash('sandi-tes-123', 4);
  await db.query(
    `INSERT INTO pengguna (nama_pengguna, kata_sandi_hash, peran) VALUES ('super', $1, 'superadmin'), ('admin', $1, 'admin')`,
    [hash],
  );

  // pool.js membaca env saat diimpor, jadi arahkan ke database sementara SEBELUM mengimpor app
  process.env.DB_NAME = namaDb;
  process.env.JWT_RAHASIA = 'rahasia-tes-integrasi-yang-cukup-panjang';
  process.env.SERVICE_KEY = KUNCI_LAYANAN;
  ({ pool } = await import('../db/pool.js'));
  const { default: app } = await import('../app.js');
  await new Promise((selesai) => { server = app.listen(0, selesai); });
  basis = `http://localhost:${server.address().port}`;

  tokenSuper = (await api('POST', '/api/auth/masuk', { body: { nama_pengguna: 'super', kata_sandi: 'sandi-tes-123' } })).data.token;
  tokenAdmin = (await api('POST', '/api/auth/masuk', { body: { nama_pengguna: 'admin', kata_sandi: 'sandi-tes-123' } })).data.token;
});

after(async () => {
  await new Promise((selesai) => { if (server) server.close(selesai); else selesai(); });
  if (pool) await pool.end();
  if (db) await db.end();
  if (admin) {
    await admin.query(`DROP DATABASE IF EXISTS ${namaDb} WITH (FORCE)`);
    await admin.end();
  }
});

test('health dan login', async () => {
  assert.equal((await api('GET', '/health')).data.database, 'terhubung');
  const salah = await api('POST', '/api/auth/masuk', { body: { nama_pengguna: 'super', kata_sandi: 'salahsalah' } });
  assert.equal(salah.status, 401);
  assert.ok(tokenSuper && tokenAdmin);
});

test('layanan Grooming/Cukur: opsi tunggal, alias cukur masuk jalur grooming', async () => {
  const layanan = (await api('GET', '/api/layanan', dengan(tokenAdmin))).data.data;
  const grooming = layanan.find((item) => item.kode === 'grooming');
  const cukur = layanan.find((item) => item.kode === 'cukur');
  assert.equal(grooming.nama, 'Grooming/Cukur');
  assert.equal(grooming.jalur, 'grooming');
  assert.equal(cukur.aktif, false);
  assert.equal(cukur.bisa_dibooking, false);

  const katalogBooking = await api('GET', '/api/chatbot/layanan-booking', {
    header: { 'X-Service-Key': KUNCI_LAYANAN },
  });
  assert.equal(katalogBooking.status, 200);
  assert.ok(katalogBooking.data.data.some((item) => item.kode === 'grooming' && item.nama === 'Grooming/Cukur'));
  assert.ok(!katalogBooking.data.data.some((item) => item.kode === 'cukur'));

  const tanggal = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  const ketersediaan = await api('GET', `/api/availability?service=cukur&date=${tanggal}`, {
    header: { 'X-Service-Key': KUNCI_LAYANAN },
  });
  assert.equal(ketersediaan.status, 200, JSON.stringify(ketersediaan.data));
  assert.equal(ketersediaan.data.service, 'grooming');

  const booking = await api('POST', '/api/bookings', {
    header: { 'X-Service-Key': KUNCI_LAYANAN },
    body: {
      idempotency_key: 'grooming-cukur-alias-001', channel: 'whatsapp',
      owner_name: 'Pemilik Grooming Alias', owner_phone: '081299991234',
      pet_name: 'Cukur Alias', pet_species: 'Kucing', service: 'cukur',
      date: tanggal, time: '10:00',
    },
  });
  assert.equal(booking.status, 201, JSON.stringify(booking.data));
  const bookingTersimpan = await db.query(
    `SELECT l.kode, l.nama FROM booking b JOIN layanan l ON l.id = b.layanan_id WHERE b.booking_id = $1`,
    [booking.data.booking_id],
  );
  assert.deepEqual(bookingTersimpan.rows[0], { kode: 'grooming', nama: 'Grooming/Cukur' });

  const jadwalUlang = await api('PATCH', `/api/booking/${booking.data.booking_id}/jadwal`, {
    token: tokenAdmin,
    body: { keperluan: 'cukur', tanggal_kedatangan: tanggal, jam_kedatangan: '11:00' },
  });
  assert.equal(jadwalUlang.status, 200, JSON.stringify(jadwalUlang.data));
  assert.equal(jadwalUlang.data.keperluan.kode, 'grooming');
});

test('/auth/saya mengembalikan nama dan jabatan', async () => {
  const saya = await api('GET', '/api/auth/saya', dengan(tokenAdmin));
  assert.equal(saya.status, 200);
  assert.equal(saya.data.peran, 'admin');
  assert.equal(saya.data.nama, 'admin'); // akun tanpa karyawan: nama = nama_pengguna
  assert.equal(saya.data.jabatan, null);
});

test('semua endpoint daftar menjawab tanpa error server (database kosong)', async () => {
  const daftar = [
    '/api/booking', '/api/pasien', '/api/tagihan', '/api/chat',
    '/api/layanan', '/api/dokter', '/api/barang', '/api/karyawan', '/api/referensi',
    '/api/ringkasan', '/api/statistik/booking',
  ];
  for (const jalur of daftar) {
    const hasil = await api('GET', jalur, dengan(tokenAdmin));
    assert.equal(hasil.status, 200, `${jalur} menjawab ${hasil.status}: ${JSON.stringify(hasil.data)}`);
  }
  for (const jalur of ['/api/gaji?bulan=2026-11', '/api/lembur?bulan=2026-11', '/api/rating-gmaps?bulan=2026-11']) {
    const hasil = await api('GET', jalur, dengan(tokenSuper));
    assert.equal(hasil.status, 200, `${jalur} menjawab ${hasil.status}: ${JSON.stringify(hasil.data)}`);
  }

    // Rekam medis dan ringkasan karyawan tidak untuk admin
  assert.equal((await api('GET', '/api/rekam-medis', dengan(tokenAdmin))).status, 403);
  assert.equal((await api('GET', '/api/rekam-medis', dengan(tokenSuper))).status, 200);
  assert.equal((await api('GET', '/api/karyawan/ringkasan', dengan(tokenAdmin))).status, 403);
});

test('hak akses: data gaji dan karyawan hanya superadmin', async () => {
  for (const [metode, jalur] of [['GET', '/api/gaji?bulan=2026-11'], ['POST', '/api/lembur'], ['PUT', '/api/rating-gmaps'], ['POST', '/api/karyawan']]) {
    assert.equal((await api(metode, jalur, dengan(tokenAdmin))).status, 403, `${metode} ${jalur}`);
  }
  assert.equal((await api('GET', '/api/pasien')).status, 401);
});

test('alur gaji: karyawan, lembur, rating, tagihan dibayar, laporan dan detail', async () => {
  const dokter = (await api('GET', '/api/dokter', dengan(tokenAdmin))).data.data[0];
  const layananPeriksa = (await api('GET', '/api/layanan', dengan(tokenAdmin))).data.data.find((l) => l.kode === 'pemeriksaan_pengobatan');
  assert.ok(dokter && layananPeriksa, 'seed dokter dan layanan ada');
  const cukur = (await api('GET', '/api/layanan', dengan(tokenAdmin))).data.data.find((l) => l.kode === 'cukur');
  assert.ok(cukur, 'layanan cukur ada (dipakai skema gaji)');

  await db.query(`UPDATE layanan SET harga = 150000 WHERE kode = 'pemeriksaan_pengobatan'`);
  const kar = await api('POST', '/api/karyawan', { ...dengan(tokenSuper), body: { nama: 'Dokter Tes', jabatan: 'dokter', dokter_id: dokter.id, gaji_pokok: 5000000 } });
  assert.equal(kar.status, 201);
  const front = await api('POST', '/api/karyawan', { ...dengan(tokenSuper), body: { nama: 'Front Tes', jabatan: 'frontliner', gaji_pokok: 3000000 } });
  assert.equal(front.status, 201);

  const lembur = await api('POST', '/api/lembur', { ...dengan(tokenSuper), body: { karyawan_id: front.data.id, tanggal: '2026-11-05', jam: 4.5 } });
  assert.equal(lembur.status, 201);
  assert.equal((await api('POST', '/api/lembur', { ...dengan(tokenSuper), body: { karyawan_id: front.data.id, tanggal: '2026-11-05', jam: 2 } })).status, 200);
  assert.equal((await api('PUT', '/api/rating-gmaps', { ...dengan(tokenSuper), body: { karyawan_id: front.data.id, bulan: '2026-11', jumlah: 6 } })).status, 200);

  const pasien = await api('POST', '/api/pasien', { ...dengan(tokenAdmin), body: { nama_owner: 'Budi Santoso', no_hp: '081234567890', nama_hewan: 'Mochi', jenis_hewan: 'Kucing' } });
  assert.equal(pasien.status, 201);
  const tagihan = await api('POST', '/api/tagihan', {
    ...dengan(tokenAdmin),
    body: { hewan_id: pasien.data.id, dokter_id: dokter.id, items: [{ tipe: 'layanan', layanan_id: layananPeriksa.id, karyawan_id: kar.data.id }] },
  });
  assert.equal(tagihan.status, 201, JSON.stringify(tagihan.data));
  // Status tagihan hanya berubah lewat pembayaran (route PATCH /status sudah tidak dipakai)
  const lunasi = await api('POST', `/api/tagihan/${tagihan.data.no_tagihan}/pembayaran`, { ...dengan(tokenAdmin), body: { jumlah: tagihan.data.total, metode: 'cash' } });
  assert.equal(lunasi.status, 201, JSON.stringify(lunasi.data));
  assert.equal(lunasi.data.status_tagihan, 'dibayar');

  // Periode gaji 26 s.d. 25: pakai periode yang memuat hari ini
  const hari = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
  const d = new Date(`${hari.slice(0, 7)}-01T00:00:00Z`);
  if (Number(hari.slice(8)) >= 26) d.setUTCMonth(d.getUTCMonth() + 1);
  const bulan = d.toISOString().slice(0, 7);

  const ubah = await api('PATCH', `/api/karyawan/${kar.data.id}`, { ...dengan(tokenSuper), body: { fee: { tindakan_persen: 10 }, email: 'dokter@tes.id' } });
  assert.equal(ubah.status, 200, JSON.stringify(ubah.data));
  const lengkap = await api('GET', '/api/karyawan/lengkap', dengan(tokenSuper));
  assert.equal(lengkap.data.data.find((k) => k.id === kar.data.id).fee.tindakan_persen, 10);

  const kirim = (jalur, body) => api('PUT', jalur, { ...dengan(tokenSuper), body: { bulan, ...body } });
  assert.equal((await kirim('/api/gaji/penyesuaian', { karyawan_id: kar.data.id, bonus: 100000, potongan: 20000 })).status, 200);
  assert.equal((await kirim('/api/gaji/pengaturan', { laba_bersih: 1000000, dana_pengembangan: 0 })).status, 200);

  const laporan = await api('GET', `/api/gaji?bulan=${bulan}`, dengan(tokenSuper));
  assert.equal(laporan.status, 200, JSON.stringify(laporan.data));
  const baris = laporan.data.karyawan.find((k) => k.karyawan_id === kar.data.id);
  assert.equal(baris.total, 5000000 + 100000 + 15000 - 20000);
  assert.equal(laporan.data.ringkasan.uang_masuk, 150000);

  const detail = await api('GET', `/api/gaji/${kar.data.id}?bulan=${bulan}`, dengan(tokenSuper));
  assert.equal(detail.status, 200);
  assert.equal(detail.data.rincian_omzet[0].invoice_no, tagihan.data.no_tagihan);

  assert.equal((await api('POST', '/api/gaji/finalisasi', { ...dengan(tokenSuper), body: { bulan } })).status, 201);
  assert.equal((await kirim('/api/gaji/pengaturan', { laba_bersih: 1, dana_pengembangan: 0 })).status, 409);
  assert.equal((await api('GET', `/api/gaji?bulan=${bulan}`, dengan(tokenSuper))).data.pengaturan.final, true);

  assert.equal((await api('DELETE', `/api/lembur/${lembur.data.id}`, dengan(tokenSuper))).status, 204);
});

test('alur pembayaran tagihan: DP, lunas bersyarat, penyelesaian, pajak, final terkunci', async () => {
  const dokter = (await api('GET', '/api/dokter', dengan(tokenAdmin))).data.data[0];
  const layanan = (await api('GET', '/api/layanan', dengan(tokenAdmin))).data.data.find((l) => l.kode === 'pemeriksaan_pengobatan');
  await db.query(`UPDATE layanan SET harga = 150000 WHERE kode = 'pemeriksaan_pengobatan'`);
  const pasien = await api('POST', '/api/pasien', { ...dengan(tokenAdmin), body: { nama_owner: 'Rina Bayar', no_hp: '081355500001', nama_hewan: 'Bolu', jenis_hewan: 'Anjing' } });
  assert.equal(pasien.status, 201);
  const buat = (diskon = 0) => api('POST', '/api/tagihan', {
    ...dengan(tokenAdmin),
    body: { hewan_id: pasien.data.id, dokter_id: dokter.id, items: [{ tipe: 'layanan', layanan_id: layanan.id, jumlah: 2, diskon }] },
  });

  const t = await buat(); // total 300000
  assert.equal(t.status, 201, JSON.stringify(t.data));
  assert.equal(t.data.status_tagihan, 'menunggu_pembayaran');
  assert.equal(t.data.total, 300000);
  const no = t.data.no_tagihan;
  const bayar = (body) => api('POST', `/api/tagihan/${no}/pembayaran`, { ...dengan(tokenAdmin), body });

  assert.equal((await bayar({ jumlah: 1000, metode: 'ovo' })).status, 422, 'metode harus dari 6 pilihan');
  assert.equal((await bayar({ jumlah: 1000, metode: 'cash', bersyarat: true })).status, 422, 'syarat wajib');
  assert.equal((await bayar({ jumlah: 400000, metode: 'cash' })).status, 422, 'melebihi sisa');
  assert.equal((await bayar({ jumlah: 300000, metode: 'cash', bersyarat: true, catatan: 'x' })).status, 422, 'bersyarat tidak boleh melunasi');

  const dp = await bayar({ jumlah: 100000, metode: 'debit_mandiri' });
  assert.equal(dp.status, 201, JSON.stringify(dp.data));
  assert.equal(dp.data.status_tagihan, 'deposit');
  assert.equal(dp.data.pembayaran[0].keterangan, 'dp');
  assert.equal(dp.data.pembayaran[0].pajak, 150);
  assert.equal(dp.data.total_pajak, 150);
  assert.equal(dp.data.sisa_tagihan, 200000);

  const bersyarat = await bayar({ jumlah: 100000, metode: 'transfer', bersyarat: true, catatan: 'Sisa dibayar saat kontrol' });
  assert.equal(bersyarat.status, 201, JSON.stringify(bersyarat.data));
  assert.equal(bersyarat.data.status_tagihan, 'lunas_bersyarat');
  assert.equal(bersyarat.data.final, false);
  assert.equal(bersyarat.data.pembayaran[1].keterangan, 'lunas_bersyarat');
  assert.equal(bersyarat.data.pembayaran[1].catatan, 'Sisa dibayar saat kontrol');
  assert.equal((await bayar({ jumlah: 50000, metode: 'cash', bersyarat: true, catatan: 'lagi' })).status, 422, 'sudah lunas bersyarat');

  const filter = await api('GET', '/api/tagihan?status_tagihan=lunas_bersyarat', dengan(tokenAdmin));
  assert.ok(filter.data.data.some((x) => x.no_tagihan === no));
  assert.equal(filter.data.ringkasan.total_belum_dibayar >= 100000, true, 'lunas bersyarat masih dihitung belum dibayar');
  for (const k of ['jumlah_tagihan', 'uang_masuk', 'jumlah_deposit', 'total_deposit', 'total_belum_dibayar']) {
    assert.equal(typeof filter.data.ringkasan[k], 'number', `ringkasan.${k} berupa angka`);
  }
  assert.ok(filter.data.ringkasan.jumlah_tagihan >= filter.data.total, 'ringkasan dari semua tagihan, bukan hasil filter');
  assert.ok(filter.data.ringkasan.uang_masuk >= 200000, 'uang masuk memuat DP dan lunas bersyarat tagihan ini');

  // Pencarian ikut nama dokter
  const namaDokter = filter.data.data.find((x) => x.no_tagihan === no)?.dokter?.nama;
  if (namaDokter) {
    const cariDokter = await api('GET', `/api/tagihan?q=${encodeURIComponent(namaDokter)}`, dengan(tokenAdmin));
    assert.equal(cariDokter.status, 200);
    assert.ok(cariDokter.data.data.some((x) => x.no_tagihan === no), 'q mencocokkan nama dokter');
  }
  assert.equal((await api('GET', '/api/tagihan?status_tagihan=sudah_dibayar', dengan(tokenAdmin))).status, 422);

  const lunas = await bayar({ jumlah: 100000, metode: 'cash' });
  assert.equal(lunas.data.status_tagihan, 'dibayar');
  assert.equal(lunas.data.final, true);
  assert.equal(lunas.data.pembayaran[2].keterangan, 'penyelesaian_lunas_bersyarat');
  assert.ok(lunas.data.dibayar_pada);

  // Dashboard: pendapatan bulan ini memuat total tagihan lunas bulan ini (menurut tanggal tagihan)
  const dash = await api('GET', '/api/ringkasan', dengan(tokenAdmin));
  assert.equal(dash.status, 200);
  assert.ok(dash.data.pendapatan_bulan_ini >= 300000, 'tagihan lunas bulan ini masuk pendapatan');
  assert.equal(typeof dash.data.tagihan_menunggu_pembayaran.jumlah, 'number');
  assert.equal((await bayar({ jumlah: 1000, metode: 'cash' })).status, 409, 'final tidak bisa dibayar lagi');
  assert.equal((await api('PATCH', `/api/tagihan/${no}/diskon`, { ...dengan(tokenAdmin), body: { items: [{ item_id: lunas.data.items[0].id, diskon: 1000 }] } })).status, 409, 'final tidak bisa diubah');

  // PDF dibuat di FE, BE tidak menyediakannya lagi
  assert.equal((await api('GET', `/api/tagihan/${no}/pdf`, dengan(tokenAdmin))).status, 404);

  // Langsung lunas
  const langsung = await buat();
  const noL = langsung.data.no_tagihan;
  const l = await api('POST', `/api/tagihan/${noL}/pembayaran`, { ...dengan(tokenAdmin), body: { jumlah: 300000, metode: 'debit_lain' } });
  assert.equal(l.data.status_tagihan, 'dibayar');
  assert.equal(l.data.pembayaran[0].keterangan, 'lunas');
  assert.equal(l.data.pembayaran[0].pajak, 3000);

  // Melunasi sisa lewat pembayaran (satu-satunya jalan mengubah status; PATCH /status tidak ada lagi)
  const sisa = await buat();
  const noS = sisa.data.no_tagihan;
  await api('POST', `/api/tagihan/${noS}/pembayaran`, { ...dengan(tokenAdmin), body: { jumlah: 50000, metode: 'cash' } });
  const pelunasan = await api('POST', `/api/tagihan/${noS}/pembayaran`, { ...dengan(tokenAdmin), body: { jumlah: 250000, metode: 'qris' } });
  assert.equal(pelunasan.status, 201, JSON.stringify(pelunasan.data));
  assert.equal(pelunasan.data.status_tagihan, 'dibayar');
  assert.deepEqual(pelunasan.data.pembayaran.map((p) => [p.keterangan, p.metode, p.jumlah]), [['dp', 'cash', 50000], ['pelunasan', 'qris', 250000]]);
  assert.equal((await api('PATCH', `/api/tagihan/${noS}/status`, { ...dengan(tokenAdmin), body: { status_tagihan: 'dibayar' } })).status, 404, 'route status manual sudah dihapus');

  // Diskon penuh: total 0 langsung final seperti di FE
  const gratis = await buat(300000);
  assert.equal(gratis.data.total, 0);
  assert.equal(gratis.data.status_tagihan, 'dibayar');
  assert.equal(gratis.data.final, true);

  // Filter dropdown karyawan tidak lagi diabaikan
  assert.equal((await api('GET', '/api/karyawan?aktif=true', dengan(tokenAdmin))).status, 200);
});

test('item tagihan: diskon persen dan rupiah, harga manual, kategori, ubah diskon', async () => {
  const dokter = (await api('GET', '/api/dokter', dengan(tokenAdmin))).data.data[0];
  const daftarLayanan = (await api('GET', '/api/layanan', dengan(tokenAdmin))).data.data;
  const periksa = daftarLayanan.find((l) => l.kode === 'pemeriksaan_pengobatan');
  const cukur = daftarLayanan.find((l) => l.kode === 'cukur');
  await db.query(`UPDATE layanan SET harga = 150000 WHERE kode = 'pemeriksaan_pengobatan'`);
  await db.query(`UPDATE layanan SET harga = 80000, aktif = true WHERE kode = 'cukur'`);
  const { rows: [obat] } = await db.query(
    `INSERT INTO barang (nama, jenis, harga) VALUES ('Obat Cacing Tes', 'obat', 35000) RETURNING id`,
  );
  const pasien = await api('POST', '/api/pasien', { ...dengan(tokenAdmin), body: { nama_owner: 'Dewi Diskon', no_hp: '081355500002', nama_hewan: 'Oyen', jenis_hewan: 'Kucing' } });
  const kirim = (items) => api('POST', '/api/tagihan', { ...dengan(tokenAdmin), body: { hewan_id: pasien.data.id, dokter_id: dokter.id, items } });

  const t = await kirim([
    { tipe: 'layanan', layanan_id: periksa.id, jumlah: 2, diskon: 10, diskon_tipe: '%' },   // 300000 - 30000
    { tipe: 'obat', barang_id: obat.id, jumlah: 3, diskon: 5000, diskon_tipe: 'Rp' },       // 105000 - 5000
    { tipe: 'layanan', layanan_id: cukur.id, harga_satuan: 90000 },                          // harga manual, 90000
  ]);
  assert.equal(t.status, 201, JSON.stringify(t.data));
  assert.equal(t.data.subtotal_kotor, 495000);
  assert.equal(t.data.total_diskon, 35000);
  assert.equal(t.data.total, 460000);
  const [a, b, c] = t.data.items;
  assert.deepEqual([a.kategori, b.kategori, c.kategori], ['Tindakan', 'Obat', cukur.kategori_nama]);
  assert.deepEqual([a.diskon_tipe, a.diskon_nilai, a.diskon, a.subtotal_bersih], ['%', 10, 30000, 270000]);
  assert.deepEqual([b.diskon_tipe, b.diskon_nilai, b.diskon], ['Rp', 5000, 5000]);
  assert.equal(c.harga_satuan, 90000, 'harga manual dipakai, bukan harga katalog 80000');
  assert.equal(c.diskon_tipe, 'Rp'); // tipe bawaan

  const salah = [
    { diskon: 101, diskon_tipe: '%' },
    { diskon: 1.5, diskon_tipe: 'Rp' },
    { diskon: 400000, diskon_tipe: 'Rp' }, // melebihi harga item (2 x 150000)
    { diskon: 5, diskon_tipe: 'persen' },
    { harga_satuan: -1 },
  ];
  for (const ekstra of salah) {
    const hasil = await kirim([{ tipe: 'layanan', layanan_id: periksa.id, jumlah: 2, ...ekstra }]);
    assert.equal(hasil.status, 422, JSON.stringify(ekstra));
  }

  const no = t.data.no_tagihan;
  const patch = (items) => api('PATCH', `/api/tagihan/${no}/diskon`, { ...dengan(tokenAdmin), body: { items } });
  const ubah = await patch([{ item_id: a.id, diskon: 50, diskon_tipe: '%' }, { item_id: b.id, diskon: 7000 }]);
  assert.equal(ubah.status, 200, JSON.stringify(ubah.data));
  assert.equal(ubah.data.items[0].diskon, 150000);
  assert.equal(ubah.data.items[1].diskon_tipe, 'Rp'); // tipe bawaan
  assert.equal(ubah.data.total, 150000 + 98000 + 90000);
  assert.equal(ubah.data.revisi_ke, 1, 'atur diskon tercatat sebagai revisi');
  assert.deepEqual([ubah.data.riwayat_revisi[0].total_sebelum, ubah.data.riwayat_revisi[0].total_sesudah], [460000, 338000]);
  assert.equal((await patch([{ item_id: b.id, diskon: 999999 }])).status, 422);

  // Diskon yang membuat total lebih kecil dari yang sudah dibayar ditolak dan tidak mengubah apa pun
  const bayar = await api('POST', `/api/tagihan/${no}/pembayaran`, { ...dengan(tokenAdmin), body: { jumlah: 300000, metode: 'cash' } });
  assert.equal(bayar.status, 201, JSON.stringify(bayar.data));
  assert.equal((await patch([{ item_id: a.id, diskon: 100, diskon_tipe: '%' }])).status, 422);
  const akhir = await api('GET', `/api/tagihan/${no}`, dengan(tokenAdmin));
  assert.equal(akhir.data.total, 338000);
  assert.equal(akhir.data.items[0].diskon_nilai, 50);
  assert.equal(akhir.data.revisi_ke, 1, 'diskon yang ditolak tidak tercatat sebagai revisi');
});

const sebelumRevisi = (respon) => respon.data.revisi_ke;

test('tagihan: nomor INV per hari, pembayaran awal, revisi tagihan dan gelombang item', async () => {
  const dokters = (await api('GET', '/api/dokter', dengan(tokenAdmin))).data.data;
  const dokterA = dokters[0];
  const dokterB = dokters[1] ?? dokters[0];
  const daftarLayanan = (await api('GET', '/api/layanan', dengan(tokenAdmin))).data.data;
  const periksa = daftarLayanan.find((l) => l.kode === 'pemeriksaan_pengobatan');
  const cukur = daftarLayanan.find((l) => l.kode === 'cukur');
  await db.query(`UPDATE layanan SET harga = 150000 WHERE kode = 'pemeriksaan_pengobatan'`);
  await db.query(`UPDATE layanan SET harga = 80000, aktif = true WHERE kode = 'cukur'`);
  const { rows: [obat] } = await db.query(
    `INSERT INTO barang (nama, jenis, harga) VALUES ('Vitamin Tes', 'obat', 20000) RETURNING id`,
  );
  const pasien = await api('POST', '/api/pasien', { ...dengan(tokenAdmin), body: { nama_owner: 'Sari Edit', no_hp: '081355500003', nama_hewan: 'Pico', jenis_hewan: 'Kelinci' } });
  const kirim = (body) => api('POST', '/api/tagihan', { ...dengan(tokenAdmin), body: { hewan_id: pasien.data.id, dokter_id: dokterA.id, ...body } });
  const itemPeriksa = { tipe: 'layanan', layanan_id: periksa.id, jumlah: 2 }; // 300000

  // Nomor: INV-<tanggal WIB>-<urut>, berurutan, dan tidak ada nomor terlewat setelah transaksi gagal
  const hariIni = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()).replaceAll('-', '');
  const urut = (no) => Number(no.split('-')[2]);
  const t1 = await kirim({ items: [itemPeriksa] });
  assert.equal(t1.status, 201, JSON.stringify(t1.data));
  assert.match(t1.data.no_tagihan, new RegExp(`^INV-${hariIni}-\\d{3}$`));
  assert.equal(t1.data.status_tagihan, 'menunggu_pembayaran');
  assert.equal(t1.data.dokter.id, dokterA.id, 'dokter dari request tersimpan');
  assert.equal((await kirim({ items: [{ ...itemPeriksa, diskon: 999999 }] })).status, 422);
  const t2 = await kirim({ items: [itemPeriksa] });
  assert.equal(urut(t2.data.no_tagihan), urut(t1.data.no_tagihan) + 1);

  // Pembayaran awal
  const bawaan = await kirim({ items: [itemPeriksa], bayar_awal: 100000 }); // metode tidak dikirim = cash, seperti FE
  assert.equal(bawaan.status, 201, JSON.stringify(bawaan.data));
  assert.equal(bawaan.data.pembayaran[0].metode, 'cash');
  assert.equal((await kirim({ items: [itemPeriksa], bayar_awal: 300001, metode_bayar_awal: 'cash' })).status, 422, 'melebihi total');
  const dp = await kirim({ items: [itemPeriksa], bayar_awal: 100000, metode_bayar_awal: 'debit_mandiri' });
  assert.equal(dp.status, 201, JSON.stringify(dp.data));
  assert.equal(dp.data.status_tagihan, 'deposit');
  assert.equal(dp.data.sisa_tagihan, 200000);
  assert.deepEqual([dp.data.pembayaran[0].keterangan, dp.data.pembayaran[0].pajak], ['dp', 150]);
  const lunas = await kirim({ items: [itemPeriksa], bayar_awal: 300000, metode_bayar_awal: 'qris' });
  assert.equal(lunas.data.status_tagihan, 'dibayar');
  assert.equal(lunas.data.final, true);
  assert.equal(lunas.data.pembayaran[0].keterangan, 'lunas');
  assert.equal(urut(lunas.data.no_tagihan), urut(dp.data.no_tagihan) + 1, 'kegagalan tidak menghabiskan nomor');

  // Revisi: tagihan DP (sudah ada pembayaran). Nomor tetap, item lama dipertahankan, item baru masuk gelombang 2.
  const noDp = dp.data.no_tagihan;
  const ubah = (body, no = noDp) => api('POST', `/api/tagihan/${no}/revisi`, { ...dengan(tokenAdmin), body });
  assert.equal(sebelumRevisi(await api('GET', `/api/tagihan/${noDp}`, dengan(tokenAdmin))), 0, 'invoice asli = revisi ke-0');
  const sebelum = (await api('GET', `/api/tagihan/${noDp}`, dengan(tokenAdmin))).data;
  assert.deepEqual([sebelum.items[0].layanan_id, sebelum.items[0].gelombang], [periksa.id, 1]);
  const e1 = await ubah({
    dokter_id: dokterB.id,
    alasan: 'Tambah vitamin',
    items: [
      { tipe: 'layanan', layanan_id: periksa.id, jumlah: 2, diskon: 10, diskon_tipe: '%' }, // 270000
      { tipe: 'obat', barang_id: obat.id, jumlah: 2 },                                      // 40000
    ],
  });
  assert.equal(e1.status, 201, JSON.stringify(e1.data));
  assert.equal(e1.data.total, 310000);
  assert.equal(e1.data.dokter.id, dokterB.id);
  assert.deepEqual(e1.data.items.map((i) => [i.nama_item.length > 0, i.gelombang]), [[true, 1], [true, 2]]);
  assert.equal(e1.data.status_tagihan, 'deposit');
  assert.equal(e1.data.sisa_tagihan, 210000);
  assert.equal(e1.data.no_tagihan, noDp, 'nomor invoice tetap');
  assert.equal(e1.data.revisi_ke, 1);
  assert.equal(e1.data.riwayat_revisi.length, 1);
  const r1 = e1.data.riwayat_revisi[0];
  assert.deepEqual([r1.revisi_ke, r1.alasan, r1.total_sebelum, r1.total_sesudah], [1, 'Tambah vitamin', 300000, 310000]);
  assert.equal(r1.item_sebelum.length, 1);
  assert.equal(r1.item_sebelum[0].jumlah, 2);
  assert.equal(r1.dokter_sebelum.id, dokterA.id);
  assert.ok(r1.direvisi_oleh && r1.direvisi_pada);

  // Total baru lebih kecil dari yang sudah dibayar ditolak dan tidak mengubah apa pun
  const gagal = await ubah({ items: [{ tipe: 'obat', barang_id: obat.id, jumlah: 1 }] }); // 20000 < 100000
  assert.equal(gagal.status, 422, JSON.stringify(gagal.data));
  const setelahGagal = (await api('GET', `/api/tagihan/${noDp}`, dengan(tokenAdmin))).data;
  assert.equal(setelahGagal.total, 310000);
  assert.equal(setelahGagal.revisi_ke, 1, 'revisi yang gagal tidak tercatat');

  // Dokter tidak dikirim = tidak berubah; item baru lagi masuk gelombang 3 (sudah ada pembayaran)
  const e2 = await ubah({ items: [
    { tipe: 'layanan', layanan_id: periksa.id, jumlah: 2, diskon: 10, diskon_tipe: '%' },
    { tipe: 'obat', barang_id: obat.id, jumlah: 2 },
    { tipe: 'layanan', layanan_id: cukur.id },
  ] });
  assert.equal(e2.status, 201, JSON.stringify(e2.data));
  assert.equal(e2.data.dokter.id, dokterB.id);
  assert.deepEqual(e2.data.items.map((i) => i.gelombang), [1, 2, 3]);
  assert.deepEqual([e2.data.revisi_ke, e2.data.riwayat_revisi.map((r) => r.revisi_ke)], [2, [1, 2]]);
  assert.equal(e2.data.riwayat_revisi[1].alasan, null);

  // Tanpa pembayaran, item baru tetap gelombang 1
  const e3 = await ubah({ items: [itemPeriksa, { tipe: 'obat', barang_id: obat.id, jumlah: 1 }] }, t1.data.no_tagihan);
  assert.deepEqual(e3.data.items.map((i) => i.gelombang), [1, 1]);

  // Harga manual dipertahankan kalau tidak dikirim ulang, dan item yang layanannya sudah nonaktif tetap bisa disimpan
  const manual = await kirim({ items: [{ tipe: 'layanan', layanan_id: cukur.id, harga_satuan: 90000 }] });
  await db.query(`UPDATE layanan SET aktif = false WHERE id = $1`, [cukur.id]);
  const e4 = await ubah({ items: [{ tipe: 'layanan', layanan_id: cukur.id, jumlah: 2 }] }, manual.data.no_tagihan);
  assert.equal(e4.status, 201, JSON.stringify(e4.data));
  assert.equal(e4.data.items[0].harga_satuan, 90000);
  assert.equal(e4.data.total, 180000);
  assert.equal((await kirim({ items: [{ tipe: 'layanan', layanan_id: cukur.id }] })).status, 422, 'item baru nonaktif tetap ditolak');
  await db.query(`UPDATE layanan SET aktif = true WHERE id = $1`, [cukur.id]);

  // Total turun sampai sama dengan yang sudah dibayar: tagihan langsung lunas (final)
  const e5 = await ubah({ items: [{ tipe: 'layanan', layanan_id: periksa.id, jumlah: 1, harga_satuan: 100000 }] });
  assert.equal(e5.status, 201, JSON.stringify(e5.data));
  assert.equal(e5.data.status_tagihan, 'dibayar');
  assert.equal(e5.data.final, true);

  // Tagihan final tidak bisa diedit; validasi dan nomor tidak dikenal
  assert.equal((await ubah({ items: [itemPeriksa] }, lunas.data.no_tagihan)).status, 409);
  assert.equal((await ubah({ items: [] })).status, 422);
  assert.equal((await ubah({ items: [itemPeriksa] }, 'INV-20200101-999')).status, 404);
  assert.equal((await ubah({ items: [itemPeriksa] }, 'ABC-1')).status, 404);
  assert.equal((await api('PUT', `/api/tagihan/${noDp}`, { ...dengan(tokenAdmin), body: { items: [itemPeriksa] } })).status, 404, 'edit di tempat tidak ada lagi');
});

test('item tagihan: layanan yang sama digabung jadi satu baris, pelaksana berbeda tetap terpisah', async () => {
  const dokter = (await api('GET', '/api/dokter', dengan(tokenAdmin))).data.data[0];
  const periksa = (await api('GET', '/api/layanan', dengan(tokenAdmin))).data.data.find((l) => l.kode === 'pemeriksaan_pengobatan');
  await db.query(`UPDATE layanan SET harga = 150000 WHERE kode = 'pemeriksaan_pengobatan'`);
  const pasien = await api('POST', '/api/pasien', { ...dengan(tokenAdmin), body: { nama_owner: 'Gita Gabung', no_hp: '081355500004', nama_hewan: 'Kopi', jenis_hewan: 'Kucing' } });
  const k1 = await api('POST', '/api/karyawan', { ...dengan(tokenSuper), body: { nama: 'Pelaksana Satu', jabatan: 'frontliner', gaji_pokok: 1000000 } });
  const k2 = await api('POST', '/api/karyawan', { ...dengan(tokenSuper), body: { nama: 'Pelaksana Dua', jabatan: 'frontliner', gaji_pokok: 1000000 } });
  const kirim = (items) => api('POST', '/api/tagihan', { ...dengan(tokenAdmin), body: { hewan_id: pasien.data.id, dokter_id: dokter.id, items } });
  const baris = (ekstra) => ({ tipe: 'layanan', layanan_id: periksa.id, ...ekstra });

  const gabung = await kirim([baris({ jumlah: 2 }), baris({ jumlah: 3 })]);
  assert.equal(gabung.status, 201, JSON.stringify(gabung.data));
  assert.equal(gabung.data.items.length, 1, 'dua baris layanan yang sama jadi satu');
  assert.equal(gabung.data.items[0].jumlah, 5);
  assert.equal(gabung.data.total, 750000);

  const beda = await kirim([baris(), baris({ diskon: 10, diskon_tipe: '%' })]);
  assert.equal(beda.status, 422);
  assert.equal(beda.data.galat?.[0]?.field ?? beda.data.errors?.[0]?.field ?? JSON.stringify(beda.data).includes('items.1.layanan_id'), true);
  assert.equal((await kirim([baris({ jumlah: 600 }), baris({ jumlah: 400 })])).status, 422, 'gabungan melebihi 999');

  const pelaksana = await kirim([baris({ karyawan_id: k1.data.id }), baris({ karyawan_id: k2.data.id }), baris({ karyawan_id: k1.data.id })]);
  assert.equal(pelaksana.status, 201, JSON.stringify(pelaksana.data));
  assert.deepEqual(pelaksana.data.items.map((i) => [i.pelaksana.id, i.jumlah]), [[k1.data.id, 2], [k2.data.id, 1]]);

  const revisi = await api('POST', `/api/tagihan/${gabung.data.no_tagihan}/revisi`, { ...dengan(tokenAdmin), body: { items: [baris({ jumlah: 1 }), baris({ jumlah: 1 })] } });
  assert.equal(revisi.status, 201, JSON.stringify(revisi.data));
  assert.deepEqual(revisi.data.items.map((i) => i.jumlah), [2], 'revisi juga menggabungkan');
});

test('alur pasien dan rekam medis', async () => {
  const p = await api('POST', '/api/pasien', { ...dengan(tokenAdmin), body: { nama_owner: 'Siti Aminah', no_hp: '+62 812-3456-7001', nama_hewan: 'Luna', jenis_hewan: 'kucing', ras_hewan: 'persia' } });
  assert.equal(p.status, 201);
  assert.equal(p.data.pemilik.no_hp, '081234567001');
  assert.equal((await api('POST', '/api/pasien', { ...dengan(tokenAdmin), body: { nama_owner: 'Siti Aminah', no_hp: '081234567001', nama_hewan: 'Luna', jenis_hewan: 'Kucing' } })).status, 409);

  const rm = await api('POST', '/api/rekam-medis', { ...dengan(tokenSuper), body: { hewan_id: p.data.id, diagnosa: 'Flu kucing', perawatan: 'Vitamin' } });
  assert.equal(rm.status, 201);
  assert.match(rm.data.no_rm, /^RM-\d{4,}$/);
  assert.equal((await api('PATCH', `/api/rekam-medis/${rm.data.no_rm}`, { ...dengan(tokenSuper), body: { diagnosa: 'Flu kucing ringan' } })).data.diagnosa, 'Flu kucing ringan');
  assert.equal((await api('PATCH', `/api/rekam-medis/${rm.data.no_rm}`, { ...dengan(tokenSuper), body: { hewan_id: 1 } })).status, 422);

  // Pasien yang punya rekam medis tidak boleh dihapus; riwayat harus utuh
  assert.equal((await api('DELETE', `/api/pasien/${p.data.id}`, dengan(tokenSuper))).status, 409);
  assert.equal((await api('DELETE', `/api/pasien/${p.data.id}`, dengan(tokenAdmin))).status, 403);
});

test('alur booking dari chatbot, ringkasan, dan statistik', async () => {
  const { tanggalHariIni, tambahHari } = await import('../utils/waktu.js');
  const tanggal = tambahHari(tanggalHariIni(), 3);
  const kirim = (kunci) => api('POST', '/api/bookings', {
    header: { 'X-Service-Key': KUNCI_LAYANAN },
    body: { idempotency_key: kunci, channel: 'whatsapp', owner_name: 'Dewi Lestari', owner_phone: '081234567003', pet_name: 'Kiko', pet_species: 'Kelinci', service: 'vaksinasi', date: tanggal, time: '10:00' },
  });
  const booking = await kirim('wamid-1');
  assert.equal(booking.status, 201, JSON.stringify(booking.data));
  assert.equal((await kirim('wamid-1')).status, 200, 'kunci yang sama = hasil yang sama');

  const stat = await api('GET', `/api/statistik/booking?tanggal_dari=${tanggalHariIni()}&tanggal_sampai=${tanggal}`, dengan(tokenAdmin));
  assert.equal(stat.data.total, 1);
  assert.equal(stat.data.per_saluran.find((s) => s.saluran === 'chatbot_whatsapp').jumlah, 1);
  assert.equal(stat.data.per_hari.length, 4);

  const ringkasan = await api('GET', '/api/ringkasan', dengan(tokenAdmin));
  assert.equal(typeof ringkasan.data.booking_hari_ini.total, 'number');
});

test('dashboard: ringkasan, antrean hari ini, dan grafik kunjungan dari data booking', async () => {
  const { tanggalHariIni } = await import('../utils/waktu.js');
  const hariIni = tanggalHariIni();
  const buat = (nama, jam, keperluan) => api('POST', '/api/booking', {
    token: tokenAdmin,
    body: {
      nama_owner: 'Uji Dashboard', no_hp: '081200000222', nama_hewan: nama, jenis_hewan: 'Kucing',
      keperluan, tanggal_kedatangan: hariIni, jam_kedatangan: jam, saluran: 'admin_whatsapp',
    },
  });
  const status = (id, s) => api('PATCH', `/api/booking/${id}/status`, { token: tokenAdmin, body: { status_booking: s } });

  const sebelum = (await api('GET', '/api/ringkasan', dengan(tokenAdmin))).data;
  const a = (await buat('Mochi', '19:00', 'vaksinasi')).data;
  const b = (await buat('Bolu', '19:30', 'grooming')).data;
  const c = (await buat('Oyen', '20:00', 'vaksinasi')).data;
  assert.equal((await status(a.booking_id, 'dikonfirmasi')).status, 200);
  assert.equal((await status(a.booking_id, 'selesai')).status, 200);
  assert.equal((await status(c.booking_id, 'dibatalkan')).status, 200);

  const r = await api('GET', '/api/ringkasan', dengan(tokenAdmin));
  assert.equal(r.status, 200);
  const hari = r.data.booking_hari_ini;
  assert.equal(hari.total - sebelum.booking_hari_ini.total, 2, 'total jadwal tidak menghitung yang dibatalkan');
  assert.equal(hari.dibatalkan - sebelum.booking_hari_ini.dibatalkan, 1);
  assert.equal(hari.selesai - sebelum.booking_hari_ini.selesai, 1);
  assert.equal(hari.menunggu - sebelum.booking_hari_ini.menunggu, 1);

  const antrean = r.data.antrean_hari_ini;
  assert.ok(!antrean.some((x) => x.booking_id === c.booking_id), 'yang dibatalkan tidak tampil di antrean');
  assert.deepEqual(antrean.map((x) => x.jam), [...antrean.map((x) => x.jam)].sort(), 'urut menurut jam');
  const mochi = antrean.find((x) => x.booking_id === a.booking_id);
  assert.deepEqual(
    { nama_hewan: mochi.nama_hewan, jenis_hewan: mochi.jenis_hewan, nama_owner: mochi.nama_owner, kode: mochi.keperluan.kode, status: mochi.status_booking, jam: mochi.jam },
    { nama_hewan: 'Mochi', jenis_hewan: 'Kucing', nama_owner: 'Uji Dashboard', kode: 'vaksinasi', status: 'selesai', jam: '19:00' },
  );

  assert.equal(r.data.pasien.total - sebelum.pasien.total, 3, 'tiga hewan baru terdaftar');
  assert.equal(r.data.pasien.baru_bulan_ini - sebelum.pasien.baru_bulan_ini, 3);
  for (const k of ['booking_menunggu_konfirmasi', 'total_pasien', 'pasien_belum_steril']) {
    assert.equal(k in r.data, false, `${k} tidak ada di dashboard FE`);
  }

  // Grafik kunjungan: hanya booking selesai, rincian per hari untuk tooltip
  const g = await api('GET', '/api/statistik/kunjungan', dengan(tokenAdmin));
  assert.equal(g.status, 200, JSON.stringify(g.data));
  assert.ok(g.data.tanggal_dari <= hariIni && hariIni <= g.data.tanggal_sampai, 'periode memuat hari ini');
  assert.equal(g.data.total, g.data.per_hari.reduce((j, x) => j + x.jumlah, 0));
  const hariG = g.data.per_hari.find((x) => x.tanggal === hariIni);
  assert.ok(hariG.rincian.some((x) => x.nama_hewan === 'Mochi' && x.layanan === 'Vaksinasi'));
  assert.ok(!hariG.rincian.some((x) => x.nama_hewan === 'Bolu' || x.nama_hewan === 'Oyen'), 'menunggu dan dibatalkan bukan kunjungan');
  assert.equal(hariG.jumlah, hariG.rincian.length);
  assert.equal(g.data.per_hari[0].tanggal, g.data.tanggal_dari);
  assert.equal(g.data.per_hari.at(-1).tanggal, g.data.tanggal_sampai);

  assert.equal((await api('GET', '/api/statistik/kunjungan?bulan=2026-13', dengan(tokenAdmin))).status, 422);
  assert.equal((await api('GET', '/api/statistik/pasien', dengan(tokenAdmin))).status, 404, 'statistik hanya dari booking');
  assert.equal((await api('GET', '/api/statistik/kunjungan')).status, 401);
});

test('alur gambar chatbot: path dan analisis dicatat, dashboard menerima url_media', async () => {
  const header = { 'X-Service-Key': KUNCI_LAYANAN };
  const room = '6281300000001@s.whatsapp.net';
  const ok = await api('POST', '/api/chatbot/pesan', {
    header,
    body: { room_id: room, pengirim: 'pelanggan', jenis: 'gambar', path_media: 'media/9f3a1c7e.jpg', analisis_gambar: 'Kucing dengan luka kecil di kaki depan' },
  });
  assert.equal(ok.status, 201, JSON.stringify(ok.data));
  const jahat = await api('POST', '/api/chatbot/pesan', {
    header, body: { room_id: room, pengirim: 'pelanggan', jenis: 'gambar', path_media: '../../etc/passwd' },
  });
  assert.equal(jahat.status, 422);

  const riwayat = await api('GET', `/api/chat/${encodeURIComponent(room)}/pesan`, dengan(tokenAdmin));
  assert.equal(riwayat.status, 200);
  const pesan = riwayat.data.pesan.find((p) => p.jenis === 'gambar');
  // Mengikuti MEDIA_BASE_URL di .env (bawaan /media), supaya tes tidak bergantung isi .env
  const pangkalMedia = (process.env.MEDIA_BASE_URL || '/media').replace(/\/+$/, '');
  const [alamat, tanda] = pesan.url_media.split('?');
  assert.equal(alamat, `${pangkalMedia}/9f3a1c7e.jpg`);
  assert.equal((await api('GET', '/media/9f3a1c7e.jpg')).status, 403); // tanpa tanda tangan
  assert.notEqual((await api('GET', `/media/9f3a1c7e.jpg?${tanda}`)).status, 403);
  assert.equal(pesan.analisis_gambar, 'Kucing dengan luka kecil di kaki depan');
});

test('kelola akun pengguna: buat, ubah, reset kata sandi, ganti sendiri, pengaman', async () => {
  // Hanya superadmin
  assert.equal((await api('GET', '/api/pengguna', dengan(tokenAdmin))).status, 403);
  assert.equal((await api('POST', '/api/pengguna', dengan(tokenAdmin))).status, 403);
  assert.equal((await api('GET', '/api/pengguna')).status, 401);

  // Validasi
  const salah = await api('POST', '/api/pengguna', {
    ...dengan(tokenSuper),
    body: { nama_pengguna: 'rina.tes', kata_sandi: 'pendek', peran: 'admin' },
  });
  assert.equal(salah.status, 422);

  // Karyawan dulu, lalu akun yang terhubung ke karyawan itu
  const karyawan = (await api('POST', '/api/karyawan', {
    ...dengan(tokenSuper), body: { nama: 'Rina Tes', jabatan: 'frontliner' },
  })).data;
  assert.ok(karyawan.id);

  const buat = await api('POST', '/api/pengguna', {
    ...dengan(tokenSuper),
    body: { nama_pengguna: 'rina.tes', kata_sandi: 'sandi-rina-123', peran: 'admin', karyawan_id: karyawan.id },
  });
  assert.equal(buat.status, 201);
  assert.equal(buat.data.karyawan.nama, 'Rina Tes');
  assert.equal(buat.data.aktif, true);
  assert.ok(!JSON.stringify(buat.data).includes('hash'), 'hash kata sandi tidak boleh bocor');
  const idRina = buat.data.id;

  // Duplikat nama dan satu karyawan satu akun
  assert.equal((await api('POST', '/api/pengguna', {
    ...dengan(tokenSuper), body: { nama_pengguna: 'rina.tes', kata_sandi: 'sandi-lain-123', peran: 'admin' },
  })).status, 409);
  assert.equal((await api('POST', '/api/pengguna', {
    ...dengan(tokenSuper),
    body: { nama_pengguna: 'rina.dua', kata_sandi: 'sandi-lain-123', peran: 'admin', karyawan_id: karyawan.id },
  })).status, 409);
  assert.equal((await api('POST', '/api/pengguna', {
    ...dengan(tokenSuper),
    body: { nama_pengguna: 'tanpa.karyawan', kata_sandi: 'sandi-lain-123', peran: 'admin', karyawan_id: 30000 },
  })).status, 422);

  // Akun baru bisa login, tapi tidak boleh membuka kelola akun
  const login = await api('POST', '/api/auth/masuk', { body: { nama_pengguna: 'rina.tes', kata_sandi: 'sandi-rina-123' } });
  assert.equal(login.status, 200);
  const tokenRina = login.data.token;
  assert.equal(login.data.nama, 'Rina Tes');
  assert.equal(login.data.jabatan, 'frontliner');
  const sayaRina = await api('GET', '/api/auth/saya', dengan(tokenRina));
  assert.equal(sayaRina.data.nama, 'Rina Tes');
  assert.equal(sayaRina.data.jabatan, 'frontliner');  
  assert.equal((await api('GET', '/api/pengguna', dengan(tokenRina))).status, 403);

  // Daftar, filter, detail
  const daftar = await api('GET', '/api/pengguna?peran=admin', dengan(tokenSuper));
  assert.equal(daftar.status, 200);
  assert.ok(daftar.data.data.some((p) => p.nama_pengguna === 'rina.tes'));
  assert.equal((await api('GET', '/api/pengguna?aktif=mungkin', dengan(tokenSuper))).status, 422);
  assert.equal((await api('GET', `/api/pengguna/${idRina}`, dengan(tokenSuper))).data.nama_pengguna, 'rina.tes');
  assert.equal((await api('GET', '/api/pengguna/999999', dengan(tokenSuper))).status, 404);

  // Ubah peran
  const ubah = await api('PATCH', `/api/pengguna/${idRina}`, { ...dengan(tokenSuper), body: { peran: 'dokter' } });
  assert.equal(ubah.status, 200);
  assert.equal(ubah.data.peran, 'dokter');
  assert.equal((await api('PATCH', `/api/pengguna/${idRina}`, { ...dengan(tokenSuper), body: {} })).status, 422);

  // Pengaman: tidak boleh menonaktifkan atau menurunkan akun sendiri
  const idSuper = Number((await api('GET', '/api/auth/saya', dengan(tokenSuper))).data.id);
  assert.equal((await api('PATCH', `/api/pengguna/${idSuper}`, { ...dengan(tokenSuper), body: { aktif: false } })).status, 422);
  assert.equal((await api('PATCH', `/api/pengguna/${idSuper}`, { ...dengan(tokenSuper), body: { peran: 'admin' } })).status, 422);

// Akun yang dinonaktifkan langsung ditolak
  const super2 = await api('POST', '/api/pengguna', {
    ...dengan(tokenSuper), body: { nama_pengguna: 'super.dua', kata_sandi: 'sandi-super-123', peran: 'superadmin' },
  });
  assert.equal(super2.status, 201);
  await db.query("UPDATE pengguna SET aktif = FALSE WHERE nama_pengguna = 'super'");
  const terakhir = await api('PATCH', `/api/pengguna/${super2.data.id}`, { ...dengan(tokenSuper), body: { aktif: false } });
  assert.equal(terakhir.status, 401);
  await db.query("UPDATE pengguna SET aktif = TRUE WHERE nama_pengguna = 'super'");
  assert.equal((await api('PATCH', `/api/pengguna/${super2.data.id}`, { ...dengan(tokenSuper), body: { aktif: false } })).status, 200);

  // Superadmin mengatur ulang kata sandi orang lain
  assert.equal((await api('PUT', `/api/pengguna/${idRina}/kata-sandi`, { ...dengan(tokenSuper), body: { kata_sandi: 'pendek' } })).status, 422);
  assert.equal((await api('PUT', `/api/pengguna/${idRina}/kata-sandi`, { ...dengan(tokenSuper), body: { kata_sandi: 'sandi-baru-456' } })).status, 200);
  assert.equal((await api('POST', '/api/auth/masuk', { body: { nama_pengguna: 'rina.tes', kata_sandi: 'sandi-rina-123' } })).status, 401);
  assert.equal((await api('POST', '/api/auth/masuk', { body: { nama_pengguna: 'rina.tes', kata_sandi: 'sandi-baru-456' } })).status, 200);

  // Token lama ikut tidak berlaku setelah kata sandi diatur ulang
  assert.equal((await api('GET', '/api/auth/saya', dengan(tokenRina))).status, 401);
  let tokenBaru = (await api('POST', '/api/auth/masuk', { body: { nama_pengguna: 'rina.tes', kata_sandi: 'sandi-baru-456' } })).data.token;

  // Pengguna mengganti kata sandinya sendiri
  const ganti = (lama, baru) => api('POST', '/api/auth/ganti-kata-sandi', {
    ...dengan(tokenBaru), body: { kata_sandi_lama: lama, kata_sandi_baru: baru },
  });
  assert.equal((await ganti('salah-sekali', 'sandi-final-789')).status, 422);
  assert.equal((await ganti('sandi-baru-456', 'sandi-baru-456')).status, 422);
  const hasilGanti = await ganti('sandi-baru-456', 'sandi-final-789');
  assert.equal(hasilGanti.status, 200);
  assert.equal((await api('GET', '/api/auth/saya', dengan(tokenBaru))).status, 401);
  assert.equal((await api('GET', '/api/auth/saya', dengan(hasilGanti.data.token))).status, 200);
  assert.equal((await api('POST', '/api/auth/masuk', { body: { nama_pengguna: 'rina.tes', kata_sandi: 'sandi-final-789' } })).status, 200);
  assert.equal((await api('POST', '/api/auth/ganti-kata-sandi', { body: {} })).status, 401);

  // Karyawan keluar: akun ikut nonaktif dan tidak bisa diaktifkan lagi selama karyawannya nonaktif
  assert.equal((await api('PATCH', `/api/karyawan/${karyawan.id}`, { ...dengan(tokenSuper), body: { aktif: false } })).status, 200);
  assert.equal((await api('GET', `/api/pengguna/${idRina}`, dengan(tokenSuper))).data.aktif, false);
  assert.equal((await api('PATCH', `/api/pengguna/${idRina}`, { ...dengan(tokenSuper), body: { aktif: true } })).status, 422);
  assert.equal((await api('POST', '/api/auth/masuk', { body: { nama_pengguna: 'rina.tes', kata_sandi: 'sandi-final-789' } })).status, 401);
});

test('login dibatasi setelah terlalu banyak percobaan salah', async () => {
  let terakhir = 0;
  for (let i = 0; i < 12; i += 1) {
    terakhir = (await api('POST', '/api/auth/masuk', { body: { nama_pengguna: 'admin', kata_sandi: 'salah-terus' } })).status;
  }
  assert.equal(terakhir, 429);
});

test('intent AE-1: tersimpan, minta_admin mematikan chatbot sekali, AE-1 mati tidak menggagalkan pesan', async () => {
  const { createServer } = await import('node:http');
  const palsu = createServer((req, res) => {
    let isi = '';
    req.on('data', (b) => { isi += b; });
    req.on('end', () => {
      const { text } = JSON.parse(isi);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({
        intent: text.includes('admin') ? 'minta_admin' : 'sapaan',
        top_score: 1, score_margin: 1, accepted: true,
      }));
    });
  });
  await new Promise((selesai) => { palsu.listen(0, '127.0.0.1', selesai); });

  const urlAsli = process.env.INTENT_API_URL;
  const kirim = (room, isi) => api('POST', '/api/chatbot/pesan', {
    header: { 'X-Service-Key': KUNCI_LAYANAN },
    body: { room_id: room, pengirim: 'pelanggan', jenis: 'teks', isi },
  });

  try {
    process.env.INTENT_API_URL = `http://127.0.0.1:${palsu.address().port}`;
    const room = 'tes-intent@s.whatsapp.net';

    const sapaan = await kirim(room, 'halo kak');
    assert.equal(sapaan.status, 201);
    assert.equal(sapaan.data.intent.nama, 'sapaan');
    assert.equal(sapaan.data.chatbot_aktif, true);
    assert.equal(sapaan.data.alihkan_ke_admin, false);

    const minta = await kirim(room, 'mau bicara sama admin');
    assert.equal(minta.data.chatbot_aktif, false);
    assert.equal(minta.data.alihkan_ke_admin, true);

    const ulang = await kirim(room, 'mau bicara sama admin');
    assert.equal(ulang.data.chatbot_aktif, false);
    assert.equal(ulang.data.alihkan_ke_admin, false, 'penyerahan hanya sekali');

    const { rows } = await db.query('SELECT intent FROM pesan WHERE room_id = $1 ORDER BY id', [room]);
    assert.deepEqual(rows.map((r) => r.intent), ['sapaan', 'minta_admin', 'minta_admin']);

    process.env.INTENT_API_URL = 'http://127.0.0.1:1';
    const mati = await kirim('tes-intent-mati@s.whatsapp.net', 'halo kak');
    assert.equal(mati.status, 201);
    assert.equal(mati.data.intent, null);
    assert.equal(mati.data.chatbot_aktif, true);
  } finally {
    if (urlAsli === undefined) delete process.env.INTENT_API_URL;
    else process.env.INTENT_API_URL = urlAsli;
    palsu.closeAllConnections();
    await new Promise((selesai) => { palsu.close(selesai); });
  }
});

test('sesi percakapan: progres tersimpan lintas pesan, divalidasi, jadi booking, dibatalkan, kedaluwarsa', async () => {
  const { tanggalHariIni, tambahHari } = await import('../utils/waktu.js');
  const tanggal = tambahHari(tanggalHariIni(), 5);
  const room = '6281299990002@s.whatsapp.net';
  const header = { 'X-Service-Key': KUNCI_LAYANAN };
  const alamat = `/api/chatbot/sesi/${room}`;
  const baca = () => api('GET', alamat, { header });
  const simpan = (body) => api('PATCH', alamat, { header, body });
  const selesai = () => api('POST', `${alamat}/selesai`, { header });
  const batal = () => api('POST', `${alamat}/batal`, { header });

  // Belum ada sesi: kondisi normal, bukan error
  const awal = await baca();
  assert.equal(awal.status, 200);
  assert.equal(awal.data.sesi, null);

  // Pelanggan memberi nama; no HP diambil dari nomor room
  const satu = await simpan({ data: { nama_owner: 'Andi', alamat: 'Jl. Mawar No. 1, Depok' }, field_ditanya: 'nama_hewan' });
  assert.equal(satu.status, 200, JSON.stringify(satu.data));
  assert.equal(satu.data.sesi.data.nama_owner, 'Andi');
  assert.equal(satu.data.sesi.data.no_hp, '081299990002');
  assert.equal(satu.data.sesi.field_berikutnya, 'nama_hewan');

  // Pelanggan bertanya hal lain di tengah booking: progres tidak hilang
  const pesan = await api('POST', '/api/chatbot/pesan', {
    header, body: { room_id: room, pengirim: 'pelanggan', jenis: 'teks', isi: 'berapa harga vaksin' },
  });
  assert.equal(pesan.status, 201, JSON.stringify(pesan.data));
  assert.equal((await baca()).data.sesi.data.nama_owner, 'Andi');

  // Dilanjutkan: data lama tetap, data baru ditambah, pertanyaan yang sudah dijawab dikosongkan
  const dua = await simpan({ data: { nama_hewan: 'Milo' } });
  assert.equal(dua.data.sesi.data.nama_owner, 'Andi');
  assert.equal(dua.data.sesi.data.nama_hewan, 'Milo');
  assert.equal(dua.data.sesi.field_ditanya, null);
  assert.equal(dua.data.sesi.field_berikutnya, 'jenis_hewan');

  // Isi yang salah ditolak dan tidak mengubah sesi
  assert.equal((await simpan({ data: { jenis_kelamin: 'campur' } })).status, 422);
  assert.equal((await simpan({ data: { foo: 1 } })).status, 422);
  assert.equal((await baca()).data.sesi.data.jenis_kelamin, undefined);

  // Belum lengkap: tidak bisa diselesaikan, dan sesi tetap aktif
  assert.equal((await selesai()).status, 422);
  assert.notEqual((await baca()).data.sesi, null);

  // Dilengkapi lalu diselesaikan menjadi booking
  const lengkap = await simpan({
    data: {
      jenis_hewan: 'Kucing', ras_hewan: 'Persia', jenis_kelamin: 'Jantan', umur: '2 tahun', warna_bulu: 'Putih',
      keperluan: 'vaksinasi', tanggal_kedatangan: tanggal, jam_kedatangan: '14:00',
    },
  });
  assert.equal(lengkap.data.sesi.siap_diselesaikan, true);

  const jadi = await selesai();
  assert.equal(jadi.status, 201, JSON.stringify(jadi.data));
  assert.match(jadi.data.booking_id, /^CVB-/);
  assert.equal(jadi.data.status, 'menunggu');

  const tersimpan = await db.query(
    'SELECT status, booking_id FROM sesi_percakapan WHERE room_id = $1 ORDER BY id DESC LIMIT 1', [room],
  );
  assert.equal(tersimpan.rows[0].status, 'selesai');
  assert.equal(tersimpan.rows[0].booking_id, jadi.data.booking_id);
  const booking = await db.query('SELECT saluran FROM booking WHERE booking_id = $1', [jadi.data.booking_id]);
  assert.equal(booking.rows[0].saluran, 'chatbot_whatsapp');

  // Diulang setelah sukses (mis. AE-2 timeout lalu mencoba lagi): booking yang sama, bukan ganda
  const ulang = await selesai();
  assert.equal(ulang.status, 200);
  assert.equal(ulang.data.booking_id, jadi.data.booking_id);
  assert.equal(ulang.data.sudah_selesai, true);
  assert.equal((await baca()).data.sesi, null);

  // Sesi baru mulai dari kosong, lalu dibatalkan (aman diulang)
  const baru = await simpan({ data: { nama_owner: 'Budi' } });
  assert.equal(baru.data.sesi.data.nama_hewan, undefined, 'sesi lama tidak terbawa');
  assert.equal((await batal()).data.dibatalkan, true);
  assert.equal((await batal()).data.dibatalkan, false);
  assert.equal((await baca()).data.sesi, null);
  // Sesi terakhir sudah dibatalkan, jadi "selesai" tidak boleh mengembalikan booking lama
  assert.equal((await selesai()).status, 404);
  
  // Sesi yang lewat masa aktif ditutup sebagai kedaluwarsa saat dibaca
  await simpan({ data: { nama_owner: 'Citra' } });
  await db.query(
    `UPDATE sesi_percakapan SET kedaluwarsa_pada = now() - interval '1 minute' WHERE room_id = $1 AND status = 'aktif'`,
    [room],
  );
  assert.equal((await baca()).data.sesi, null);
  const lama = await db.query('SELECT status FROM sesi_percakapan WHERE room_id = $1 ORDER BY id DESC LIMIT 1', [room]);
  assert.equal(lama.rows[0].status, 'kedaluwarsa');

  // Chatbot diserahkan ke admin lalu dinyalakan lagi: booking setengah jadi dibatalkan
  const ubahBot = (aktif) => api('PATCH', `/api/chat/${room}/chatbot`, { token: tokenAdmin, body: { aktif } });
  await simpan({ data: { nama_owner: 'Dewi' } });
  assert.equal((await ubahBot(false)).status, 200);
  assert.notEqual((await baca()).data.sesi, null, 'dimatikan saja tidak menutup sesi');
  assert.equal((await ubahBot(true)).data.chatbot_aktif, true);
  assert.equal((await baca()).data.sesi, null);

  // Dinyalakan lagi saat sudah menyala: sesi tidak disentuh
  await simpan({ data: { nama_owner: 'Eka' } });
  assert.equal((await ubahBot(true)).status, 200);
  assert.notEqual((await baca()).data.sesi, null);

  // Pembersih berkala menutup sesi kedaluwarsa tanpa menunggu room-nya dibaca
  await db.query(
    `UPDATE sesi_percakapan SET kedaluwarsa_pada = now() - interval '1 minute' WHERE room_id = $1 AND status = 'aktif'`,
    [room],
  );
  const { tutupSemuaKedaluwarsa } = await import('../services/sesi.js');
  assert.ok((await tutupSemuaKedaluwarsa()) >= 1);
  const disapu = await db.query('SELECT status FROM sesi_percakapan WHERE room_id = $1 ORDER BY id DESC LIMIT 1', [room]);
  assert.equal(disapu.rows[0].status, 'kedaluwarsa');

  // Tanpa kunci layanan: ditolak
  assert.equal((await api('GET', alamat)).status, 401);
});

test('jadwal ulang booking: slot, status, dokter, dan batasannya', async () => {
  const besok = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const buat = (nama, jam, keperluan = 'grooming') => api('POST', '/api/booking', {
    token: tokenAdmin,
    body: {
      nama_owner: 'Sari Uji', no_hp: '081200000111', nama_hewan: nama, jenis_hewan: 'Kucing',
      keperluan, tanggal_kedatangan: besok, jam_kedatangan: jam, saluran: 'admin_whatsapp',
    },
  });
  const jadwal = (id, body) => api('PATCH', `/api/booking/${id}/jadwal`, { token: tokenAdmin, body });

  const a = (await buat('Kopi', '10:00')).data;
  const b = (await buat('Susu', '11:00')).data;
  assert.equal(a.status_booking, 'menunggu');

  // Slot grooming jam 11:00 sudah terisi booking lain
  const penuh = await jadwal(a.booking_id, { keperluan: 'grooming', tanggal_kedatangan: besok, jam_kedatangan: '11:00' });
  assert.equal(penuh.status, 409);
  assert.equal(penuh.data.error.kode, 'SLOT_PENUH');
  assert.equal((await api('GET', `/api/booking/${a.booking_id}`, dengan(tokenAdmin))).data.jam_kedatangan, '10:00');

  // Pindah ke slot kosong + pilih dokter: jadi dikonfirmasi
  const ok = await jadwal(a.booking_id, { keperluan: 'grooming', tanggal_kedatangan: besok, jam_kedatangan: '12:00', dokter_id: 1 });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(ok.data.status_booking, 'dikonfirmasi');
  assert.equal(ok.data.jam_kedatangan, '12:00');
  assert.equal(ok.data.dokter.id, 1);

  // Hanya ganti layanan ke jalur medis di jam yang sama: tidak bentrok dengan booking dirinya sendiri
  const medis = await jadwal(a.booking_id, { keperluan: 'vaksinasi', tanggal_kedatangan: besok, jam_kedatangan: '12:00' });
  assert.equal(medis.status, 200);
  assert.equal(medis.data.keperluan.kode, 'vaksinasi');
  assert.equal(medis.data.dokter.id, 1, 'dokter tidak dikirim = tidak diubah');
  assert.equal((await jadwal(a.booking_id, { keperluan: 'vaksinasi', tanggal_kedatangan: besok, jam_kedatangan: '12:00', dokter_id: null })).data.dokter, null);

  // Validasi dan batasan
  assert.equal((await jadwal(a.booking_id, { keperluan: 'vaksinasi', tanggal_kedatangan: besok, jam_kedatangan: '23:00' })).status, 422);
  assert.equal((await jadwal(a.booking_id, { keperluan: 'tidak_ada', tanggal_kedatangan: besok, jam_kedatangan: '12:00' })).status, 422);
  assert.equal((await jadwal(a.booking_id, { keperluan: 'vaksinasi', tanggal_kedatangan: besok, jam_kedatangan: '12:00', dokter_id: 999 })).status, 422);
  assert.equal((await jadwal('CVB-9999', { keperluan: 'vaksinasi', tanggal_kedatangan: besok, jam_kedatangan: '12:00' })).status, 404);
  assert.equal((await api('PATCH', `/api/booking/${a.booking_id}/jadwal`, { body: {} })).status, 401);

  // Booking yang sudah dibatalkan tidak bisa dijadwal ulang
  await api('PATCH', `/api/booking/${b.booking_id}/status`, { token: tokenAdmin, body: { status_booking: 'dibatalkan' } });
  const batal = await jadwal(b.booking_id, { keperluan: 'grooming', tanggal_kedatangan: besok, jam_kedatangan: '15:00' });
  assert.equal(batal.status, 422);
});
test('pasien: tanggal lahir, berat, vaksin, dan alergi tersimpan dan bisa diubah', async () => {
  const dasar = { nama_owner: 'Tari Medis', no_hp: '081355500099', nama_hewan: 'Momo', jenis_hewan: 'Kucing' };
  const kirim = (method, jalur, body) => api(method, jalur, { token: tokenAdmin, body });

  const baru = await kirim('POST', '/api/pasien', {
    ...dasar, tanggal_lahir: '2024-07-12', berat_kg: 4.25, vaksin: true, alergi: 'Ayam',
  });
  assert.equal(baru.status, 201, JSON.stringify(baru.data));
  assert.equal(baru.data.tanggal_lahir, '2024-07-12');
  assert.equal(baru.data.berat_kg, 4.25);
  assert.equal(baru.data.vaksin, true);
  assert.equal(baru.data.alergi, 'Ayam');

  const ubah = await kirim('PATCH', `/api/pasien/${baru.data.id}`, { berat_kg: 4.5, alergi: null });
  assert.equal(ubah.status, 200, JSON.stringify(ubah.data));
  assert.equal(ubah.data.berat_kg, 4.5);
  assert.equal(ubah.data.alergi, null);
  assert.equal(ubah.data.tanggal_lahir, '2024-07-12', 'field yang tidak dikirim tidak berubah');

  assert.equal((await kirim('PATCH', `/api/pasien/${baru.data.id}`, { berat_kg: -1 })).status, 422);
  assert.equal((await kirim('PATCH', `/api/pasien/${baru.data.id}`, { tanggal_lahir: '2999-01-01' })).status, 422);
});

test('rekam medis: field klinis tersimpan, bisa diubah, dan divalidasi', async () => {
  const kirim = (method, jalur, body) => api(method, jalur, { token: tokenSuper, body });
  const pasien = await kirim('POST', '/api/pasien', { nama_owner: 'Rudi Klinis', no_hp: '081355500098', nama_hewan: 'Coco', jenis_hewan: 'Anjing' });
  const dasar = { hewan_id: pasien.data.id, diagnosa: 'Dermatitis', perawatan: 'Obat topikal', tanggal: '2026-01-10' };

  const baru = await kirim('POST', '/api/rekam-medis', {
    ...dasar, keluhan: 'Gatal', pemeriksaan: 'Kemerahan', berat_kg: 3.8, suhu_c: 38.7,
    status: 'Kontrol Ulang', kategori: 'Pemeriksaan Umum', kontrol_berikutnya: '2026-01-20',
  });
  assert.equal(baru.status, 201, JSON.stringify(baru.data));
  assert.equal(baru.data.suhu_c, 38.7);
  assert.equal(baru.data.kontrol_berikutnya, '2026-01-20');

  const jalur = `/api/rekam-medis/${baru.data.no_rm}`;
  const ubah = await kirim('PATCH', jalur, { status: 'Selesai', kontrol_berikutnya: null });
  assert.equal(ubah.status, 200, JSON.stringify(ubah.data));
  assert.equal(ubah.data.status, 'Selesai');
  assert.equal(ubah.data.kontrol_berikutnya, null);
  assert.equal(ubah.data.keluhan, 'Gatal');

  assert.equal((await kirim('PATCH', jalur, { kontrol_berikutnya: '2026-01-01' })).status, 422);
  assert.equal((await kirim('POST', '/api/rekam-medis', { ...dasar, status: 'Lainnya' })).status, 422);
  assert.equal((await kirim('PATCH', '/api/rekam-medis/RM-9999', { keluhan: 'x' })).status, 404);

  const polos = await kirim('POST', '/api/rekam-medis', dasar);
  assert.equal(polos.status, 201, 'permintaan tanpa field baru tetap diterima');
  assert.equal(polos.data.status, 'Selesai');
});

test('sinkron FE: email unik, hak_akses, patient_no, jam rekam medis, bisa_dibooking', async () => {
  const s = dengan(tokenSuper);
  const k = await api('POST', '/api/karyawan', { ...s, body: { nama: 'Uji Email', jabatan: 'groomer', email: ' Uji@Clover.id ' } });
  assert.equal(k.status, 201);
  assert.equal(k.data.email, 'uji@clover.id');
  assert.equal(k.data.hak_akses, null);
  const dobel = await api('POST', '/api/karyawan', { ...s, body: { nama: 'Uji Dobel', jabatan: 'groomer', email: 'UJI@clover.id' } });
  assert.equal(dobel.status, 409);
  assert.match(JSON.stringify(dobel.data), /Email sudah dipakai/);

  await db.query(`UPDATE pengguna SET karyawan_id = $1 WHERE nama_pengguna = 'admin'`, [k.data.id]);
  const lengkap = await api('GET', '/api/karyawan/lengkap', s);
  assert.equal(lengkap.data.data.find((x) => x.id === k.data.id).hak_akses, 'admin');

  const p = await api('POST', '/api/pasien', { ...s, body: { nama_owner: 'Sari', no_hp: '081234567001', nama_hewan: 'Mimi', jenis_hewan: 'Kucing' } });
  assert.equal(p.status, 201);
  assert.match(p.data.patient_no, /^PSN-\d{3,}$/);

  const rm = await api('POST', '/api/rekam-medis', { ...s, body: {
    hewan_id: p.data.id, tanggal: '2026-01-10T14:15', diagnosa: 'a', perawatan: 'b', kontrol_berikutnya: '2026-01-10' } });
  assert.equal(rm.status, 201);
  assert.equal(rm.data.tanggal, '2026-01-10T14:15:00+07:00');
  const cari = await api('GET', `/api/rekam-medis?tanggal_dari=2026-01-10&tanggal_sampai=2026-01-10&hewan_id=${p.data.id}`, s);
  assert.equal(cari.data.total, 1);

  const layanan = await api('POST', '/api/layanan', { ...s, body: { kode: 'uji_booking', nama: 'Uji Booking', bisa_dibooking: false } });
  assert.equal(layanan.data.bisa_dibooking, false);
  const ubah = await api('PATCH', `/api/layanan/${layanan.data.id}`, { ...s, body: { bisa_dibooking: true } });
  assert.equal(ubah.data.bisa_dibooking, true);
});

test('rekam medis: items, waktu booking, dan riwayat di detail pasien', async () => {
  const s = dengan(tokenSuper);
  const p = await api('POST', '/api/pasien', { ...s, body: { nama_owner: 'Dina', no_hp: '081234567002', nama_hewan: 'Coco', jenis_hewan: 'Anjing' } });
  const { rows: [b] } = await db.query(
    `INSERT INTO booking (pemilik_id, hewan_id, layanan_id, dokter_id, tanggal_kedatangan, jam_kedatangan, saluran)
     VALUES ($1, $2, (SELECT id FROM layanan WHERE kode = 'vaksinasi'), 1, '2026-01-12', '09:30', 'admin_whatsapp')
     RETURNING booking_id`, [p.data.pemilik.id, p.data.id]);

  const rm = await api('POST', '/api/rekam-medis', { ...s, body: {
    booking_id: b.booking_id, diagnosa: 'a', perawatan: 'b', keluhan: 'batuk',
    items: [{ nama: 'Vaksin F3', dosis: '1 ml', biaya: 200000 }, { nama: 'Konsultasi' }] } });
  assert.equal(rm.status, 201);
  assert.deepEqual(rm.data.booking, { id: b.booking_id, waktu: '2026-01-12T09:30:00+07:00' });
  assert.deepEqual(rm.data.items[1], { nama: 'Konsultasi', dosis: '', biaya: 0 });

  const ubah = await api('PATCH', `/api/rekam-medis/${rm.data.no_rm}`, { ...s, body: { items: [] } });
  assert.deepEqual(ubah.data.items, []);
  const salah = await api('PATCH', `/api/rekam-medis/${rm.data.no_rm}`, { ...s, body: { items: [{ nama: 'x', biaya: -1 }] } });
  assert.equal(salah.status, 422);

  const detail = await api('GET', `/api/pasien/${p.data.id}`, s);
  assert.equal(detail.data.rekam_medis[0].keluhan, 'batuk');
  assert.equal(detail.data.rekam_medis[0].dokter.id, 1);
});

test('dokter melihat karyawan tanpa data gaji dan tidak bisa mengubah', async () => {
  const jwt = (await import('jsonwebtoken')).default;
  const { rows: [u] } = await db.query(
    `INSERT INTO pengguna (nama_pengguna, kata_sandi_hash, peran) VALUES ('dokter.lihat', 'x', 'dokter') RETURNING id`,
  );
  const token = jwt.sign({ sub: String(u.id) }, process.env.JWT_RAHASIA);
  const daftar = await api('GET', '/api/karyawan/lengkap', dengan(token));
  assert.equal(daftar.status, 200);
  assert.ok(daftar.data.data.length > 0);
  for (const kolom of ['gaji_pokok', 'uang_mesh', 'lembur_per_jam', 'fee']) {
    assert.ok(daftar.data.data.every((k) => !(kolom in k)), kolom);
  }
  assert.equal((await api('PATCH', `/api/karyawan/${daftar.data.data[0].id}`, { ...dengan(token), body: {} })).status, 403);
});
