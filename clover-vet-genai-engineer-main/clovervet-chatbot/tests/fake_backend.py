"""Server tiruan API backend Alda untuk uji `HttpBookingPort`.

Perilaku ditiru dari dokumen "Uji manual di Thunder Client" (P2-05, P2-06, P2-07):
format error {"error": {"kode", "pesan", "detail": {"fields": [...]}}}, kode booking CVB-0001,
SLOT_PENUH per jalur (medis/grooming), DUPLIKAT_BOOKING, KUNCI_IDEMPOTENSI_BENTROK,
layanan nonaktif (dental_scaling) ditolak 422, dan 401 tanpa X-Service-Key.

GET /api/chatbot/layanan, GET /api/chatbot/layanan-booking, dan GET /api/config ditiru dari
backend/src/routes/hargaLayanan.js (revisi Alda 25 Nov 2026, commit 44ceb7e): tabel `harga_layanan`
disaring `aktif = TRUE`, diurutkan `kategori, nama`, respons {"total", "data": [...]}, `harga` dan
`harga_normal` dikirim sebagai integer (`::integer`). Baris di LAYANAN disalin dari seed
backend/scripts/seedHargaLayanan.js (sebagian), ditambah satu baris nonaktif untuk uji. LAYANAN_BOOKING
= tabel `layanan` di backend/src/db/schema.sql.

FakeBackend(legacy=True) meniru backend sebelum revisi itu: harga sebagai string, tanpa /api/config dan
/api/chatbot/layanan-booking (404).
"""
from __future__ import annotations

import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

KEY = "kunci-uji"
# tabel `layanan` backend: (kode, nama, jalur, aktif)
LAYANAN_BOOKING = [
    ("pemeriksaan_pengobatan", "Pemeriksaan & Pengobatan", "medis", True),
    ("vaksinasi", "Vaksinasi", "medis", True),
    ("sterilisasi", "Sterilisasi", "medis", True),
    ("operasi", "Operasi Mayor & Minor", "medis", True),
    ("grooming", "Grooming", "grooming", True),
    ("rawat_inap", "Rawat Inap", None, True),
    ("pet_hotel", "Pet Hotel", None, True),
    ("house_call", "House Call", None, True),
    ("antar_jemput", "Antar Jemput", None, True),
    ("cek_laboratorium", "Cek Laboratorium", None, False),
    ("dental_scaling", "Dental Scaling", None, False),
    ("cukur", "Cukur", "grooming", True),
]
# layanan aktif yang punya jalur slot (bisa dicek di /api/availability dan dibooking)
SERVICES = {kode: jalur for kode, _, jalur, aktif in LAYANAN_BOOKING if aktif and jalur}
INACTIVE = {kode for kode, _, _, aktif in LAYANAN_BOOKING if not aktif}
ATURAN = {"zona_waktu": "Asia/Jakarta", "jam_buka": "09:00", "slot_terakhir": "20:00", "durasi_slot_menit": 30,
          "kapasitas_per_slot": 1, "batas_minimal_jam": 2, "batas_maksimal_hari": 14}
TIMES = [f"{h:02d}:{m:02d}" for h in range(9, 21) for m in (0, 30) if (h, m) <= (20, 0)]

_ALL = ["kucing", "anjing", "lainnya"]
_PROMO_STERIL = ("Diskon 65%. Promo website untuk 20 pendaftar pertama dan berakhir setelah kuota terpenuhi. "
                 "Syarat dan ketentuan berlaku; konfirmasi ke admin.")
# (kategori, nama, spesies, harga, harga_normal, satuan, keterangan_promo, catatan, status, aktif)
LAYANAN = [
    ("konsultasi_dan_pemeriksaan", "Konsultasi dan pemeriksaan dokter", _ALL, 55000, 110000, "per kunjungan",
     "Diskon 50%. Diskon jasa dokter berlaku selama 3 bulan pertama sesuai ketentuan promo website.",
     "Pemeriksaan langsung dan konsultasi dengan dokter hewan. Admin perlu memastikan masa promo masih berlaku.",
     "aktif", True),
    ("vaksinasi", "Vaksin Rabies", ["kucing"], 125000, None, "per vaksinasi", None, None, "aktif", True),
    ("vaksinasi", "Vaksin Rabies", ["anjing"], 125000, None, "per vaksinasi", None, None, "aktif", True),
    ("sterilisasi", "Steril kucing jantan", ["kucing"], 210000, 600000, None, _PROMO_STERIL, None, "aktif", True),
    ("sterilisasi", "Steril kucing betina", ["kucing"], 315000, 900000, None, _PROMO_STERIL, None, "aktif", True),
    ("sterilisasi", "Steril anjing betina large breed (>12 kg)", ["anjing"], None, None, None, None,
     "Harga tidak tercantum pada website maupun katalog. Arahkan pemilik untuk menghubungi admin.",
     "perlu_konfirmasi", True),
    ("grooming", "Grooming kucing sehat", ["kucing"], 55000, None, "per grooming", None,
     "Gratis vitamin untuk pasien grooming.", "aktif", True),
    ("pet_hotel", "Pet hotel kucing termasuk dry food", ["kucing"], 65000, None, "per malam", None,
     "Tanyakan ketersediaan kandang dan ketentuan menginap kepada admin.", "aktif", True),
    ("rawat_inap", "Rawat inap kucing non-infeksius", ["kucing"], 65000, None, "per malam", None,
     "Konfirmasi ketersediaan kandang dan ketentuan rawat inap kepada admin.", "aktif", True),
    ("antar_jemput", "Antar-jemput hewan (<3 km)", _ALL, 0, None, None, None,
     "Gratis. Hewan dijemput dan diantar kembali oleh tim klinik. Konfirmasi detail jarak dan biaya kepada admin.",
     "aktif", True),
    ("antar_jemput", "Antar-jemput hewan (>3 km, tambahan per km)", _ALL, 15000, None, "per km", None,
     "Tambahan Rp15.000 per km. Hewan dijemput dan diantar kembali oleh tim klinik. Konfirmasi detail jarak "
     "dan biaya kepada admin.", "aktif", True),
    ("barang_kateter_urin", "Kateter urin anjing (barang)", ["anjing"], 700000, None, "per barang", None,
     "Harga barang kateter pada bagian tindakan bedah. Tidak termasuk jasa pemasangan. Katalog mencantumkan "
     "Rp650.000 (poli) dan Rp700.000 (bedah); konfirmasi nama tindakan dan tarif yang benar ke admin.",
     "perlu_konfirmasi", True),
    # disembunyikan admin (aktif = FALSE): tidak boleh keluar dari endpoint
    ("grooming_tambahan", "Cukur gimbal", ["anjing"], 55000, None, None, None, None, "aktif", False),
]
_COLS = ("kategori", "nama", "spesies", "harga", "harga_normal", "satuan", "keterangan_promo", "catatan",
         "status", "aktif")


def layanan_response(rows=LAYANAN, legacy: bool = False) -> dict:
    """Respons GET /api/chatbot/layanan persis seperti backend (tanpa filter query). `legacy`: harga
    sebagai string seperti backend sebelum `harga::integer`."""
    data = []
    for i, row in enumerate(rows, start=1):
        r = dict(zip(_COLS, row))
        if not r.pop("aktif"):
            continue
        if legacy:
            for k in ("harga", "harga_normal"):        # BIGINT -> string (perilaku bawaan driver pg)
                r[k] = None if r[k] is None else str(r[k])
        data.append({"id": i, **r})
    data.sort(key=lambda r: (r["kategori"], r["nama"]))
    return {"total": len(data), "data": data}


def layanan_booking() -> list[dict]:
    """Isi `layanan` di /api/config dan /api/chatbot/layanan-booking: hanya yang aktif."""
    return [{"kode": k, "nama": n, "jalur": j} for k, n, j, aktif in LAYANAN_BOOKING if aktif]


class FakeBackend:
    def __init__(self, legacy: bool = False):
        self.legacy = legacy
        self.taken: dict[tuple, str] = {}          # (lane, date, time) -> booking_code
        self.by_key: dict[str, tuple[dict, dict]] = {}
        self.bookings: list[dict] = []
        self.requests: list[tuple[str, str, dict | None]] = []
        self.layanan = list(LAYANAN)
        self.layanan_error: int | None = None      # isi 500 untuk mensimulasikan backend error
        # tabel percakapan (room_id -> {"nama_kontak", "saluran", "chatbot_aktif"}) dan pesan
        self.rooms: dict[str, dict] = {}
        self.messages: list[dict] = []
        backend = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def _send(self, status, body):
                raw = json.dumps(body).encode()
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

            def _err(self, status, kode, pesan, fields=None):
                body = {"error": {"kode": kode, "pesan": pesan}}
                if fields:
                    body["error"]["detail"] = {"fields": fields}
                self._send(status, body)

            def _auth(self):
                if self.headers.get("X-Service-Key") != KEY:
                    self._err(401, "KUNCI_LAYANAN_SALAH", "Kunci layanan salah")
                    return False
                return True

            def do_GET(self):
                u = urlparse(self.path)
                backend.requests.append(("GET", self.path, None))
                if not self._auth():
                    return
                if u.path == "/api/chatbot/layanan":
                    if backend.layanan_error:
                        return self._err(backend.layanan_error, "KESALAHAN_SERVER", "Terjadi kesalahan di server")
                    return self._send(200, layanan_response(backend.layanan, legacy=backend.legacy))
                if backend.legacy and u.path in ("/api/config", "/api/chatbot/layanan-booking"):
                    return self._err(404, "TIDAK_DITEMUKAN", "Endpoint tidak ditemukan")
                if u.path == "/api/chatbot/layanan-booking":
                    data = layanan_booking()
                    return self._send(200, {"total": len(data), "data": data})
                if u.path == "/api/chatbot/ping":
                    return self._send(200, {"status": "ok", "pesan": "Kunci layanan benar"})
                if u.path.startswith("/api/chatbot/status/"):
                    room = u.path.rsplit("/", 1)[1]
                    # room yang belum tercatat dianggap chatbot aktif (services/chat.js statusChatbot)
                    aktif = backend.rooms.get(room, {}).get("chatbot_aktif", True)
                    return self._send(200, {"room_id": room, "chatbot_aktif": aktif})
                if u.path == "/api/config":
                    return self._send(200, {**ATURAN, "layanan": layanan_booking()})
                if u.path == "/api/availability":
                    q = {k: v[0] for k, v in parse_qs(u.query).items()}
                    if q.get("service") not in SERVICES:
                        return self._err(422, "DATA_TIDAK_VALID", "Data tidak valid",
                                         [{"field": "service", "pesan": "Layanan tidak dikenal atau tidak aktif"}])
                    lane = SERVICES[q["service"]]
                    return self._send(200, {"date": q["date"], "service": q["service"], "slots": [
                        {"time": t, "available": (lane, q["date"], t) not in backend.taken} for t in TIMES]})
                self._err(404, "TIDAK_DITEMUKAN", "Tidak ditemukan")

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
                backend.requests.append(("POST", self.path, body))
                if not self._auth():
                    return
                if self.path == "/api/chatbot/pesan":
                    return self._log_message(body)
                key = body.get("idempotency_key")
                if key in backend.by_key:
                    old_body, resp = backend.by_key[key]
                    if old_body != body:
                        return self._err(422, "KUNCI_IDEMPOTENSI_BENTROK", "Kunci idempotensi dipakai data lain")
                    return self._send(200, resp)
                fields = []
                if body.get("service") not in SERVICES:
                    fields.append({"field": "service", "pesan": "Layanan tidak dikenal atau tidak aktif"})
                if body.get("time") not in TIMES:
                    fields.append({"field": "time", "pesan": "Jam tidak valid"})
                if fields:
                    return self._err(422, "DATA_TIDAK_VALID", "Data tidak valid", fields)
                for b in backend.bookings:
                    if (b["owner_phone"], b["pet_name"], b["date"], b["service"]) == (
                            body["owner_phone"], body["pet_name"], body["date"], body["service"]):
                        return self._err(409, "DUPLIKAT_BOOKING", "Booking yang sama sudah ada")
                slot = (SERVICES[body["service"]], body["date"], body["time"])
                if slot in backend.taken:
                    return self._err(409, "SLOT_PENUH", "Slot sudah terisi")
                code = f"CVB-{len(backend.bookings) + 1:04d}"
                backend.taken[slot] = code
                backend.bookings.append(body)
                resp = {"booking_id": code, "booking_code": code, "status": "menunggu"}
                backend.by_key[key] = (body, resp)
                self._send(201, resp)

            def _log_message(self, body):
                # ditiru dari validasi/inputChat.js (skemaPesanMasuk) + services/chat.js (catatPesan),
                # tanpa klasifikasi intent AE-1 (intent selalu null, alihkan_ke_admin selalu false)
                fields = []
                if not body.get("room_id"):
                    fields.append({"field": "room_id", "pesan": "Wajib diisi atau tipe data salah"})
                if body.get("pengirim") not in ("pelanggan", "chatbot", "admin"):
                    fields.append({"field": "pengirim", "pesan": "Harus salah satu dari: pelanggan, chatbot, admin"})
                if not str(body.get("isi") or "").strip():
                    fields.append({"field": "isi", "pesan": "Wajib diisi untuk pesan teks"})
                if fields:
                    return self._err(422, "DATA_TIDAK_VALID", "Data tidak valid", fields)
                room = backend.rooms.setdefault(body["room_id"], {
                    "nama_kontak": None, "saluran": body.get("saluran", "whatsapp"), "chatbot_aktif": True})
                room["nama_kontak"] = body.get("nama_kontak") or room["nama_kontak"]
                backend.messages.append(body)
                self._send(201, {"id": len(backend.messages), "room_id": body["room_id"],
                                 "chatbot_aktif": room["chatbot_aktif"], "intent": None,
                                 "alihkan_ke_admin": False})

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.server.server_address[1]}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def close(self):
        self.server.shutdown()
