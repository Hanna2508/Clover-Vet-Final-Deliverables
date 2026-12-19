// Memanggil API klasifikasi intent (AE-1). Tidak pernah melempar error:
// kalau AE-1 mati atau lambat, hasilnya { tersedia: false } dan chatbot jalan terus.

export async function klasifikasiIntent(teks) {
  const alamat = process.env.INTENT_API_URL;
  if (!alamat) return { tersedia: false, alasan: 'tidak_dikonfigurasi' };

  const batasWaktu = Number(process.env.INTENT_TIMEOUT_MS) || 3000;

  try {
    const res = await fetch(`${alamat}/predict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: teks }),
      signal: AbortSignal.timeout(batasWaktu),
    });

    if (!res.ok) return { tersedia: false, alasan: `http_${res.status}` };

    const d = await res.json();
    return {
      tersedia: true,
      intent: d.intent,
      skor: d.top_score,
      margin: d.score_margin,
      diterima: d.accepted,
    };
  } catch (err) {
    // Jangan catat isi pesan pelanggan, cukup jenis errornya
    const alasan = err.name === 'TimeoutError' ? 'timeout' : 'tidak_terhubung';
    return { tersedia: false, alasan };
  }
}