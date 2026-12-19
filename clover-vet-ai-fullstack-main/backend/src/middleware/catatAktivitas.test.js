import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import express from 'express';
import { bentukAktivitas, buatPencatat } from './catatAktivitas.js';

const reqPalsu = (o = {}) => ({
  method: 'PATCH',
  baseUrl: '/api',
  route: { path: '/booking/:booking_id/status' },
  params: { booking_id: 'CVB-0012' },
  pengguna: { id: '7' },
  ...o,
});

// ---------- bentukAktivitas ----------
test('aksi ubah data yang berhasil dicatat dengan nama aksi yang mudah dibaca', () => {
  const c = bentukAktivitas(reqPalsu(), { statusCode: 200 });
  assert.deepEqual(c, { penggunaId: 7, aksi: 'booking.ubah_status', objek: 'CVB-0012' });
});

test('GET tidak dicatat', () => {
  assert.equal(bentukAktivitas(reqPalsu({ method: 'GET' }), { statusCode: 200 }), null);
});

test('permintaan yang gagal (4xx/5xx) tidak dicatat', () => {
  assert.equal(bentukAktivitas(reqPalsu(), { statusCode: 422 }), null);
  assert.equal(bentukAktivitas(reqPalsu(), { statusCode: 500 }), null);
});

test('tanpa pengguna login (mis. panggilan chatbot) tidak dicatat', () => {
  assert.equal(bentukAktivitas(reqPalsu({ pengguna: undefined }), { statusCode: 200 }), null);
});

test('aksi yang belum punya label tetap dicatat memakai kuncinya', () => {
  const c = bentukAktivitas(reqPalsu({ route: { path: '/baru/:id' }, params: { id: '5' } }), { statusCode: 200 });
  assert.equal(c.aksi, 'PATCH /api/baru/:id');
  assert.equal(c.objek, '5');
});

test('jalur tanpa parameter: objek diambil dari id di respons', () => {
  const req = reqPalsu({ method: 'POST', route: { path: '/tagihan' }, params: {} });
  assert.equal(bentukAktivitas(req, { statusCode: 201 }, { no_tagihan: 'INV-1', id: 9 }).objek, 'INV-1');
  assert.equal(bentukAktivitas(req, { statusCode: 201 }, {}).objek, null);
});

test('isi permintaan tidak ikut tercatat', () => {
  const req = reqPalsu({ body: { kata_sandi: 'rahasia' } });
  assert.ok(!JSON.stringify(bentukAktivitas(req, { statusCode: 200 })).includes('rahasia'));
});

// ---------- buatPencatat (tanpa database) ----------
function jalankan(req, statusCode, simpan, badan) {
  const res = new EventEmitter();
  res.statusCode = statusCode;
  res.json = (b) => b;
  return new Promise((selesai) => {
    buatPencatat(simpan)(req, res, () => {
      if (badan) res.json(badan);
      res.emit('finish');
      setImmediate(selesai);
    });
  });
}

test('pencatat menyimpan setelah respons selesai', async () => {
  const tersimpan = [];
  await jalankan(reqPalsu(), 200, async (c) => { tersimpan.push(c); });
  assert.equal(tersimpan.length, 1);
  assert.equal(tersimpan[0].aksi, 'booking.ubah_status');
});

test('gagal menyimpan tidak melempar error', async () => {
  const asli = console.error;
  console.error = () => {};
  try {
    await jalankan(reqPalsu(), 200, async () => { throw new Error('database mati'); });
  } finally {
    console.error = asli;
  }
});

// ---------- Express sungguhan: memastikan baseUrl dan params terbaca saat respons selesai ----------
test('dengan Express sungguhan: aksi dan objek tercatat dari jalur yang cocok', async () => {
  const tersimpan = [];
  const app = express();
  app.use(express.json());
  app.use('/api', buatPencatat(async (c) => { tersimpan.push(c); }));
  const router = express.Router();
  const masuk = (req, res, next) => { req.pengguna = { id: '3' }; next(); };
  router.patch('/booking/:booking_id/status', masuk, (req, res) => res.json({ ok: true }));
  router.post('/tagihan', masuk, (req, res) => res.status(201).json({ no_tagihan: 'INV-9' }));
  router.get('/booking', masuk, (req, res) => res.json([]));
  app.use('/api', router);

  const server = app.listen(0);
  try {
    const { port } = server.address();
    const url = (p) => `http://127.0.0.1:${port}${p}`;
    await fetch(url('/api/booking/CVB-0001/status'), {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{}',
    });
    await fetch(url('/api/tagihan'), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
    });
    await fetch(url('/api/booking'));
    await new Promise((r) => setTimeout(r, 50));
  } finally {
    server.close();
  }
  assert.deepEqual(tersimpan, [
    { penggunaId: 3, aksi: 'booking.ubah_status', objek: 'CVB-0001' },
    { penggunaId: 3, aksi: 'tagihan.buat', objek: 'INV-9' },
  ]);
});
