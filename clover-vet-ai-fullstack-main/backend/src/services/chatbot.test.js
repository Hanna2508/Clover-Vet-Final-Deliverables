import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { balasChatbot } from './chatbot.js';

const asli = globalThis.fetch;
const env = { ...process.env };

beforeEach(() => {
  process.env.CHATBOT_URL = 'http://127.0.0.1:8001/';
  process.env.CHATBOT_KEY = 'kunci-rahasia';
  delete process.env.CHATBOT_TIMEOUT_MS;
});
afterEach(() => {
  globalThis.fetch = asli;
  process.env = { ...env };
});

const masukan = { roomId: '6281234567890', teks: 'halo', saluran: 'whatsapp', nomorPengirim: '6281234567890', idPesan: 'ABC', state: null };

test('mengirim request sesuai kontrak dan mengembalikan balasan', async () => {
  let dipanggil;
  globalThis.fetch = async (url, opsi) => {
    dipanggil = { url, opsi };
    return { ok: true, json: async () => ({ reply: 'Hai', bubbles: ['Hai'], state: { a: 1 }, intent: 'sapaan', intent_score: 0.9, events: [] }) };
  };
  const hasil = await balasChatbot(masukan);
  assert.equal(dipanggil.url, 'http://127.0.0.1:8001/chatbot/balas');
  assert.equal(dipanggil.opsi.headers['X-Chatbot-Key'], 'kunci-rahasia');
  assert.deepEqual(JSON.parse(dipanggil.opsi.body), {
    room_id: '6281234567890', text: 'halo', channel: 'whatsapp',
    sender_phone: '6281234567890', message_id: 'ABC', state: null,
  });
  assert.equal(hasil.tersedia, true);
  assert.deepEqual(hasil.bubbles, ['Hai']);
  assert.deepEqual(hasil.state, { a: 1 });
});

test('reply null (bot diam) menghasilkan bubbles kosong', async () => {
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ reply: null, bubbles: [], state: {}, events: [{ type: 'forward_to_admin' }] }) });
  const hasil = await balasChatbot(masukan);
  assert.equal(hasil.reply, null);
  assert.deepEqual(hasil.bubbles, []);
  assert.equal(hasil.events[0].type, 'forward_to_admin');
});

test('tidak dikonfigurasi: tidak memanggil fetch', async () => {
  delete process.env.CHATBOT_KEY;
  globalThis.fetch = async () => { throw new Error('tidak boleh dipanggil'); };
  assert.deepEqual(await balasChatbot(masukan), { tersedia: false, alasan: 'tidak_dikonfigurasi' });
});

test('status error dari chatbot', async () => {
  globalThis.fetch = async () => ({ ok: false, status: 500 });
  assert.deepEqual(await balasChatbot(masukan), { tersedia: false, alasan: 'http_500' });
});

test('timeout dan tidak terhubung tidak melempar error', async () => {
  globalThis.fetch = async () => { const e = new Error('x'); e.name = 'TimeoutError'; throw e; };
  assert.deepEqual(await balasChatbot(masukan), { tersedia: false, alasan: 'timeout' });
  globalThis.fetch = async () => { throw new TypeError('fetch failed'); };
  assert.deepEqual(await balasChatbot(masukan), { tersedia: false, alasan: 'tidak_terhubung' });
});