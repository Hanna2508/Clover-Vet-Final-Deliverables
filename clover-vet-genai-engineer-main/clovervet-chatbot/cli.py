"""Mencoba chatbot Clover Vet (Clovie) langsung di terminal, seperti cli.py di AI-Sales-Agent.

Jalankan dari folder `clovervet-chatbot/` (backend Node.js harus menyala):

    python cli.py

Ketik pesan seperti pelanggan WhatsApp; `exit` atau `quit` untuk keluar.

Penyimpanan: CLI tidak menulis apa pun ke database.
- Percakapan (riwayat chat `history` dan conversation state) hanya ada di memori Python.
- Booking juga hanya di memori (`MemoryBookingPort`), dengan kode `CLI-0001` dst. Tidak ada
  POST /api/bookings, jadi tidak ada data percobaan di PostgreSQL.
- Semuanya hilang saat program ditutup.
- Yang dibaca dari backend (PostgreSQL): katalog layanan & harga dan ketersediaan slot, supaya jawaban
  dan jadwal sesuai data klinik. Slot yang dibooking di CLI ikut dianggap penuh selama program berjalan.

Konfigurasi dari environment atau file `clovervet-chatbot/.env` (salin dari `.env.example`; variabel yang
sudah diset di terminal tidak ditimpa): BACKEND_URL (bawaan http://localhost:3000), SERVICE_KEY (sama
dengan SERVICE_KEY di backend/.env), dan GEMINI_API_KEY (kosong = mode terpandu tanpa Gemini).
Kunci tidak pernah dicetak.
"""
from __future__ import annotations

import logging
import os
import sys
from dataclasses import replace
from datetime import date, datetime
from pathlib import Path

ROOT = Path(__file__).parent
MODEL_PATH = ROOT / "models" / "best_model.joblib"
ENV_PATH = ROOT / ".env"
DEFAULT_BACKEND_URL = "http://localhost:3000"
DUMMY_PHONE = "6281234567890"   # seperti AI-Sales-Agent: di WhatsApp nanti, ini nomor pengirim asli
CHANNEL = "whatsapp"

from clovervet_ai.envfile import load_dotenv              # noqa: E402

load_dotenv(ENV_PATH)                                     # sebelum AISettings.from_env

from clovervet_ai.config import AISettings, BookingRules  # noqa: E402
from clovervet_ai.engine import ChatbotAI, ChatResult     # noqa: E402
from clovervet_ai.intents import build_classifier         # noqa: E402
from clovervet_ai.knowledge import KnowledgeBase          # noqa: E402
from clovervet_ai.llm import build_llm                    # noqa: E402
from clovervet_ai.ports import (BookingUnavailable, DuplicateBooking, HttpBookingPort, SlotInfo,  # noqa: E402
                                SlotTaken)

BOT_LABEL = "Clovie"


def _connect() -> HttpBookingPort:
    """API backend, hanya untuk membaca katalog dan slot. Keluar dengan pesan jelas bila belum bisa dipakai."""
    url = os.environ.get("BACKEND_URL", "").strip() or DEFAULT_BACKEND_URL
    key = os.environ.get("SERVICE_KEY", "").strip()
    if not key:
        sys.exit("SERVICE_KEY belum diisi. Isi di clovervet-chatbot/.env (nilainya sama dengan "
                 "SERVICE_KEY di backend/.env).")
    port = HttpBookingPort(url, key)
    try:
        port.ping()
    except BookingUnavailable as e:
        hint = ("SERVICE_KEY berbeda dengan yang dipakai backend." if "401" in str(e) else
                "Pastikan backend menyala: cd clover-vet-ai-fullstack/backend && npm start")
        sys.exit(f"Backend di {url} tidak bisa dipakai ({e}).\n{hint}")
    return port


class MemoryBookingPort:
    """Port booking untuk CLI: membaca katalog dan slot dari backend, tetapi booking hanya disimpan di
    memori (tidak pernah POST /api/bookings). Aturan dasarnya meniru backend: slot yang sudah dibooking
    penuh, booking ganda ditolak, dan kunci idempotensi yang sama mengembalikan kode yang sama."""

    def __init__(self, backend: HttpBookingPort):
        self.backend = backend
        self.bookings: list[dict] = []
        self._taken: set[tuple[str, str, str]] = set()     # (keperluan, tanggal, jam)
        self._by_key: dict[str, str] = {}

    def fetch_services(self) -> dict:
        return self.backend.fetch_services()

    def fetch_config(self) -> dict:
        return self.backend.fetch_config()

    def bookable_keperluan(self, keperluan_codes: list[str]) -> set[str]:
        return self.backend.bookable_keperluan(keperluan_codes)

    def check_availability(self, keperluan: str, day: date) -> list[SlotInfo]:
        slots = self.backend.check_availability(keperluan, day)
        return [SlotInfo(x.time, x.available and (keperluan, day.isoformat(), x.time) not in self._taken)
                for x in slots]

    def create_booking(self, payload: dict) -> str:
        key = payload.get("idempotency_key")
        if key in self._by_key:
            return self._by_key[key]
        slot = (payload["keperluan"], payload["date"], payload["time"])
        free = {x.time for x in self.check_availability(payload["keperluan"], date.fromisoformat(payload["date"]))
                if x.available}
        if payload["time"] not in free:                     # sudah dibooking di CLI atau di database
            raise SlotTaken()
        for b in self.bookings:
            if (b["owner_phone"], b["pet_name"].lower(), b["date"], b["keperluan"]) == (
                    payload["owner_phone"], payload["pet_name"].lower(), payload["date"], payload["keperluan"]):
                raise DuplicateBooking()
        code = f"CLI-{len(self.bookings) + 1:04d}"
        self.bookings.append({**payload, "booking_code": code, "status": "menunggu"})
        self._taken.add(slot)
        if key:
            self._by_key[key] = code
        return code


class Session:
    """Satu percakapan. `history`, `state`, dan booking (lewat MemoryBookingPort) hanya di memori."""

    def __init__(self, classifier, llm, kb: KnowledgeBase, port, cfg: AISettings):
        self.classifier, self.llm, self.kb, self.port, self.cfg = classifier, llm, kb, port, cfg
        self.history: list[tuple[str, str]] = []           # (pengirim, isi)
        self.state: dict | None = None
        self.n = 0
        # bagian dari message_id (kunci idempotensi booking) supaya tidak bentrok dengan sesi CLI lain
        self.run_id = datetime.now().strftime("%Y%m%d%H%M%S")

    def send(self, text: str) -> ChatResult:
        # ChatbotAI dibuat baru per pesan (menyimpan data sementara pesan); komponen lain dipakai bersama
        bot = ChatbotAI(self.classifier, self.llm, self.kb, self.port, self.cfg)
        self.n += 1
        r = bot.handle(text, self.state, channel=CHANNEL, sender_phone=DUMMY_PHONE,
                       message_id=f"cli-{self.run_id}-{self.n}")
        self.state = r.state
        self.history.append(("pelanggan", text))
        if r.reply:
            self.history.append(("chatbot", r.reply))
        return r


def _show(r: ChatResult) -> None:
    """Tampilkan seperti bubble WhatsApp, plus penanda kejadian penting (seperti [HANDOVER] di AI-Sales-Agent)."""
    for bubble in r.bubbles:
        print(f"\n{BOT_LABEL} > {bubble}")
    for e in r.events:
        if e["type"] == "booking_created":
            print(f"\n  ✓ [booking {e['booking_code']} dicatat di memori saja, tidak masuk database]")
        elif e["type"] == "handover":
            print(f"\n  ⚠ [HANDOVER ke admin: {e['reason']}]")
        elif e["type"] == "forward_to_admin":
            print("\n  (chatbot diam: percakapan sedang ditangani admin; ketik \"menu\" untuk kembali ke Clovie)")


def main() -> None:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")          # konsol Windows: emoji dan karakter "–"
    logging.basicConfig(level=logging.WARNING, format="[%(levelname)s] %(name)s: %(message)s")
    cfg = AISettings.from_env()
    port = MemoryBookingPort(_connect())                 # baca dari backend, booking hanya di memori
    try:                                                 # aturan booking dari backend (GET /api/config)
        cfg = replace(cfg, rules=BookingRules.from_backend(port.fetch_config(), cfg.rules))
    except BookingUnavailable:
        pass                                             # backend versi lama tanpa /api/config: nilai bawaan
    kb = KnowledgeBase.from_backend(port, ttl_s=cfg.catalog_ttl_s)
    classifier = build_classifier(str(MODEL_PATH) if MODEL_PATH.exists() else None)
    llm = build_llm(cfg.gemini_api_key, cfg.gemini_model, cfg.gemini_timeout_s)
    session = Session(classifier, llm, kb, port, cfg)

    print("=" * 60)
    print(f"  Clover Vet Pamulang — {BOT_LABEL} (model: {cfg.gemini_model})")
    print("  Ketik pesan seperti customer WhatsApp. 'exit' untuk keluar.")
    print("=" * 60)
    while True:
        try:
            text = input("\nCustomer > ").strip()
        except (KeyboardInterrupt, EOFError):
            break
        if not text or text.lower() in {"exit", "quit"}:
            break
        _show(session.send(text))
    print("\nSampai jumpa!")


if __name__ == "__main__":
    main()
