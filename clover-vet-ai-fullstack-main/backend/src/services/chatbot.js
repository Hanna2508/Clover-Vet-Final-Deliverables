// Memanggil layanan chatbot (AE-2): POST {CHATBOT_URL}/chatbot/balas.
// Tidak pernah melempar error: kalau chatbot mati, lambat, atau menolak, hasilnya
// { tersedia: false, alasan } dan pemanggil menyerahkan percakapan ke admin.

export async function balasChatbot({ roomId, teks, saluran, nomorPengirim, idPesan, state }) {
  const alamat = process.env.CHATBOT_URL;
  const kunci = process.env.CHATBOT_KEY;
  if (!alamat || !kunci) return { tersedia: false, alasan: 'tidak_dikonfigurasi' };

  const batasWaktu = Number(process.env.CHATBOT_TIMEOUT_MS) || 30000;

  try {
    const res = await fetch(`${alamat.replace(/\/+$/, '')}/chatbot/balas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Chatbot-Key': kunci },
      body: JSON.stringify({
        room_id: roomId,
        text: teks,
        channel: saluran,
        sender_phone: nomorPengirim ?? null,
        message_id: idPesan ?? null,
        state: state ?? null,
      }),
      signal: AbortSignal.timeout(batasWaktu),
    });

    if (!res.ok) return { tersedia: false, alasan: `http_${res.status}` };

    const d = await res.json();
    return {
      tersedia: true,
      reply: d.reply ?? null,
      bubbles: Array.isArray(d.bubbles) ? d.bubbles : [],
      state: d.state ?? null,
      intent: d.intent ?? null,
      intent_score: d.intent_score ?? null,
      events: Array.isArray(d.events) ? d.events : [],
    };
  } catch (err) {
    // Jangan catat isi pesan pelanggan, cukup jenis errornya
    const alasan = err.name === 'TimeoutError' ? 'timeout' : 'tidak_terhubung';
    return { tersedia: false, alasan };
  }
}