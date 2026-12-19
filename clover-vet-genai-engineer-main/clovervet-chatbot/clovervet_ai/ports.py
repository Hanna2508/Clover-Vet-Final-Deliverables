"""Antarmuka antara modul AI dan backend FS.

Modul AI tidak menulis ke database. Saat butuh cek jadwal atau menyimpan booking,
ia memanggil `BookingPort`:

- `HttpBookingPort` memanggil API backend Alda (GET /api/availability, POST /api/bookings,
  GET /api/chatbot/layanan, GET /api/config) dengan header X-Service-Key. Dipakai di server.
- `MockBookingPort` hanya untuk pengembangan dan uji di notebook.
"""
from __future__ import annotations

import itertools
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from typing import Protocol


class SlotTaken(Exception):
    """Slot keburu terisi saat disimpan."""


class BookingUnavailable(Exception):
    """Backend tidak bisa dihubungi, kunci layanan salah, atau error server."""


class DuplicateBooking(Exception):
    """Backend menolak karena booking yang sama sudah ada (409 DUPLIKAT_BOOKING)."""


class BookingRejected(Exception):
    """Backend menolak data (422). `fields` = [{"field": ..., "pesan": ...}]."""

    def __init__(self, code: str, message: str = "", fields: list[dict] | None = None):
        super().__init__(f"{code}: {message}")
        self.code, self.message, self.fields = code, message, fields or []

    @property
    def field_names(self) -> set[str]:
        return {f.get("field", "") for f in self.fields}


@dataclass(frozen=True)
class SlotInfo:
    time: str          # "HH:MM"
    available: bool


class BookingPort(Protocol):
    def check_availability(self, keperluan: str, day: date) -> list[SlotInfo]: ...
    def create_booking(self, payload: dict) -> str:
        """Mengembalikan kode booking. Melempar SlotTaken, DuplicateBooking, BookingRejected,
        atau BookingUnavailable."""


# Kode keperluan chatbot (= 10 nilai Google Form) -> kode layanan backend (kolom `kode` tabel `layanan`,
# backend/src/db/schema.sql; daftar yang aktif dikirim GET /api/config dan GET /api/chatbot/layanan-booking).
DEFAULT_SERVICE_MAP = {
    "vaksinasi_pengobatan": "pemeriksaan_pengobatan",   # diganti "vaksinasi" bila layanan_detail = vaksinasi
    "steril": "sterilisasi",
    "operasi": "operasi",
    "cek_lab": "cek_laboratorium",
    "grooming": "grooming",
    "dental_scaling": "dental_scaling",
    "rawat_inap": "rawat_inap",
    "pet_hotel": "pet_hotel",
    "house_call": "house_call",
    "antar_jemput": "antar_jemput",
}


class HttpBookingPort:
    """Implementasi `BookingPort` untuk API backend Node.js/Express (Alda).

    Format error backend: {"error": {"kode", "pesan", "detail": {"fields": [{"field", "pesan"}]}}}.
    Kode yang ditangani: SLOT_PENUH (409), DUPLIKAT_BOOKING (409), DATA_TIDAK_VALID (422),
    KUNCI_IDEMPOTENSI_BENTROK (422), KUNCI_LAYANAN_SALAH (401). Nama kode versi rancangan awal
    (SLOT_TAKEN, VALIDATION_ERROR, code/message) juga diterima.
    """

    def __init__(self, base_url: str, service_key: str, timeout_s: float = 5.0,
                 service_map: dict[str, str] | None = None, opener=None):
        self.base = base_url.rstrip("/")
        self.key = service_key
        self.timeout = timeout_s
        self.service_map = {**DEFAULT_SERVICE_MAP, **(service_map or {})}
        import urllib.request
        self._open = opener or urllib.request.urlopen

    # ---- HTTP
    def _request(self, method: str, path: str, body: dict | None = None) -> tuple[int, dict]:
        import json
        import urllib.error
        import urllib.request
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(f"{self.base}{path}", data=data, method=method,
                                     headers={"X-Service-Key": self.key, "Accept": "application/json",
                                              "Content-Type": "application/json"})
        try:
            with self._open(req, timeout=self.timeout) as r:
                return r.status, json.loads(r.read() or b"{}")
        except urllib.error.HTTPError as e:
            try:
                payload = json.loads(e.read() or b"{}")
            except ValueError:
                payload = {}
            return e.code, payload
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            raise BookingUnavailable(f"backend tidak terjangkau: {e}") from e

    @staticmethod
    def _error(payload: dict) -> tuple[str, str, list[dict]]:
        err = payload.get("error") or {}
        code = err.get("kode") or err.get("code") or "TIDAK_DIKENAL"
        msg = err.get("pesan") or err.get("message") or ""
        fields = (err.get("detail") or {}).get("fields") or err.get("fields") or []
        fields = [{"field": f.get("field"), "pesan": f.get("pesan") or f.get("message")} for f in fields]
        return code, msg, fields

    def _raise(self, status: int, payload: dict):
        code, msg, fields = self._error(payload)
        if status == 409 and code in ("SLOT_PENUH", "SLOT_TAKEN"):
            raise SlotTaken(msg)
        if status == 409 and code == "DUPLIKAT_BOOKING":
            raise DuplicateBooking(msg)
        if status == 422:
            raise BookingRejected(code, msg, fields)
        raise BookingUnavailable(f"HTTP {status} {code}: {msg}")

    # ---- pemetaan
    def service_key(self, keperluan: str, detail: str | None = None) -> str:
        if keperluan == "vaksinasi_pengobatan" and detail == "vaksinasi":
            return "vaksinasi"
        return self.service_map.get(keperluan, keperluan)

    def to_backend(self, payload: dict) -> dict:
        body = {
            "idempotency_key": payload["idempotency_key"],
            "channel": payload.get("channel", "web"),
            "owner_name": payload["owner_name"],
            "owner_phone": payload["owner_phone"],
            "owner_address": payload["owner_address"],
            "pet_name": payload["pet_name"],
            "pet_species": str(payload["pet_type"]).lower(),
            "pet_breed": payload["pet_breed"],
            "pet_gender": payload["pet_gender"],
            "pet_age": payload["pet_age"],
            "pet_color": payload["pet_color"],
            "service": self.service_key(payload["keperluan"], payload.get("layanan_detail")),
            "date": payload["date"],
            "time": payload["time"],
        }
        if payload.get("notes"):
            body["notes"] = payload["notes"][:200]       # batas backend: 200 karakter
        return body

    # ---- BookingPort
    def check_availability(self, keperluan: str, day: date, detail: str | None = None) -> list[SlotInfo]:
        from urllib.parse import urlencode
        q = urlencode({"service": self.service_key(keperluan, detail), "date": day.isoformat()})
        status, payload = self._request("GET", f"/api/availability?{q}")
        if status != 200:
            self._raise(status, payload)
        return [SlotInfo(str(x["time"]), bool(x["available"])) for x in payload.get("slots", [])]

    def create_booking(self, payload: dict) -> str:
        status, body = self._request("POST", "/api/bookings", self.to_backend(payload))
        if status in (200, 201):
            return body.get("booking_code") or body.get("booking_id")
        self._raise(status, body)

    def fetch_services(self) -> dict:
        """GET /api/chatbot/layanan: daftar harga layanan aktif dari database backend (tabel
        `harga_layanan`; layanan nonaktif sudah disaring backend).

        Respons: {"total": n, "data": [{"id", "kategori", "nama", "spesies", "harga", "harga_normal",
        "satuan", "keterangan_promo", "catatan", "status"}]}. `harga`/`harga_normal` berupa integer atau
        null (backend versi lama mengirim string angka; keduanya diterima); `status` = "aktif" |
        "perlu_konfirmasi". Dinormalisasi di knowledge.py.
        """
        status, payload = self._request("GET", "/api/chatbot/layanan")
        if status != 200:
            self._raise(status, payload)
        return payload

    def fetch_config(self) -> dict:
        """GET /api/config: aturan booking + daftar layanan booking yang aktif.

        Respons: {"zona_waktu", "jam_buka": "09:00", "slot_terakhir": "20:00", "durasi_slot_menit",
        "kapasitas_per_slot", "batas_minimal_jam", "batas_maksimal_hari",
        "layanan": [{"kode", "nama", "jalur"}]}. Backend versi lama belum punya endpoint ini (404 ->
        BookingUnavailable); pemanggil memakai nilai bawaan."""
        status, payload = self._request("GET", "/api/config")
        if status != 200:
            self._raise(status, payload)
        return payload

    def bookable_keperluan(self, keperluan_codes: list[str], config: dict | None = None) -> set[str]:
        """Kode keperluan chatbot yang layanan backend-nya aktif menurut /api/config."""
        active = {str(x.get("kode")) for x in (config or self.fetch_config()).get("layanan", [])}
        ok = {k for k in keperluan_codes if self.service_key(k) in active}
        if "vaksinasi" in active:                         # vaksin dibooking lewat keperluan ini
            ok.add("vaksinasi_pengobatan")
        return ok & set(keperluan_codes)

    # ---- riwayat chat (tabel percakapan + pesan, dibaca dashboard admin)
    def ping(self) -> None:
        """GET /api/chatbot/ping: memastikan backend terjangkau dan kunci layanan benar.
        Melempar BookingUnavailable bila gagal (pesan error tidak memuat kunci)."""
        status, payload = self._request("GET", "/api/chatbot/ping")
        if status != 200:
            self._raise(status, payload)

    def log_message(self, room_id: str, sender: str, text: str, *, channel: str = "web",
                    contact_name: str | None = None) -> dict:
        """POST /api/chatbot/pesan: mencatat satu pesan teks; room dibuat backend bila belum ada.

        `sender` = "pelanggan" | "chatbot". Respons backend memuat `chatbot_aktif` (False bila admin
        mengambil alih dari dashboard) dan `alihkan_ke_admin` (True bila intent AE-1 = minta_admin).
        """
        body = {"room_id": room_id, "saluran": channel, "pengirim": sender, "jenis": "teks",
                "isi": text[:4000]}                       # batas backend: 4000 karakter
        if contact_name:
            body["nama_kontak"] = contact_name[:100]
        status, payload = self._request("POST", "/api/chatbot/pesan", body)
        if status not in (200, 201):
            self._raise(status, payload)
        return payload

    def chatbot_status(self, room_id: str) -> bool:
        """GET /api/chatbot/status/{room_id}: True bila chatbot boleh membalas di room ini."""
        from urllib.parse import quote
        status, payload = self._request("GET", f"/api/chatbot/status/{quote(room_id, safe='')}")
        if status != 200:
            self._raise(status, payload)
        return bool(payload.get("chatbot_aktif", True))


class MockBookingPort:
    def __init__(self, open_time: time = time(9, 0), last_slot: time = time(20, 0), step_min: int = 30,
                 capacity: int = 1):
        self.capacity = capacity
        cur = datetime.combine(date.today(), open_time)
        end = datetime.combine(date.today(), last_slot)
        self.times: list[str] = []
        while cur <= end:
            self.times.append(cur.strftime("%H:%M"))
            cur += timedelta(minutes=step_min)
        self.taken: dict[tuple[str, str, str], int] = {}
        self.bookings: list[dict] = []
        self._by_key: dict[str, str] = {}
        self._seq = itertools.count(1)
        self.fail = False                       # set True untuk mensimulasikan backend mati

    @staticmethod
    def _lane(keperluan: str) -> str:
        return "grooming" if keperluan == "grooming" else "medis"

    def mark_full(self, keperluan: str, day: date, at: str) -> None:
        self.taken[(self._lane(keperluan), day.isoformat(), at)] = self.capacity

    def check_availability(self, keperluan, day):
        if self.fail:
            raise BookingUnavailable("mock backend mati")
        lane = self._lane(keperluan)
        return [SlotInfo(t, self.taken.get((lane, day.isoformat(), t), 0) < self.capacity) for t in self.times]

    def create_booking(self, payload):
        if self.fail:
            raise BookingUnavailable("mock backend mati")
        key = payload.get("idempotency_key")
        if key and key in self._by_key:
            return self._by_key[key]
        slot = (self._lane(payload["keperluan"]), payload["date"], payload["time"])
        if self.taken.get(slot, 0) >= self.capacity:
            raise SlotTaken()
        self.taken[slot] = self.taken.get(slot, 0) + 1
        n = next(self._seq)
        code = f"CVB-{n:04d}"                    # format kode backend Alda
        self.bookings.append({**payload, "booking_code": code, "status": "menunggu"})
        if key:
            self._by_key[key] = code
        return code
