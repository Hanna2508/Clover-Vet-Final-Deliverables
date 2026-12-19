"""Layanan HTTP chatbot Clovie untuk backend Node.js (Alda).

Backend memanggil layanan ini untuk setiap pesan pelanggan, sama seperti `services/intent.js` memanggil
API model AE-1. Logika chatbot tetap ada di `clovervet_ai/`; file ini hanya menerjemahkan HTTP <-> Python.

Jalankan dari folder `clovervet-chatbot/` (isi `.env` dulu, salin dari `.env.example`):

    python server.py                       # http://127.0.0.1:8001 (CHATBOT_HOST, CHATBOT_PORT)

Endpoint:
    GET  /health           tanpa kunci: status layanan, model intent, Gemini, dan koneksi ke backend
    POST /chatbot/balas    header X-Chatbot-Key: satu pesan pelanggan -> balasan Clovie
    GET  /docs             Swagger, untuk mencoba endpoint dari browser

Layanan ini tidak menyimpan apa pun. Backend mengirim `state` terakhir di setiap request dan menyimpan
`state` baru dari respons. Booking yang dikonfirmasi pelanggan langsung dibuat lewat POST /api/bookings
(header X-Service-Key). Isi pesan dan data pelanggan tidak pernah ditulis ke log.

Format error sama dengan backend: {"error": {"kode", "pesan", "detail": {"fields": [{"field", "pesan"}]}}}.
"""
from __future__ import annotations

import hmac
import logging
import os
import time
from contextlib import asynccontextmanager
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any, Literal

from clovervet_ai.envfile import load_dotenv

ROOT = Path(__file__).parent
load_dotenv(ROOT / ".env")                                # sebelum AISettings.from_env

from fastapi import Depends, FastAPI, Header, Request      # noqa: E402
from fastapi.exceptions import RequestValidationError     # noqa: E402
from fastapi.responses import JSONResponse                # noqa: E402
from pydantic import BaseModel, Field, field_validator    # noqa: E402

from clovervet_ai.config import AISettings, BookingRules  # noqa: E402
from clovervet_ai.engine import ChatbotAI                 # noqa: E402
from clovervet_ai.intents import SklearnIntentClassifier, build_classifier  # noqa: E402
from clovervet_ai.knowledge import KnowledgeBase          # noqa: E402
from clovervet_ai.llm import OfflineLLM, build_llm        # noqa: E402
from clovervet_ai.ports import BookingUnavailable, HttpBookingPort  # noqa: E402
from clovervet_ai.state import ConversationState          # noqa: E402

log = logging.getLogger("clovervet.server")
MODEL_PATH = ROOT / "models" / "best_model.joblib"
DEFAULT_BACKEND_URL = "http://localhost:3000"
DEFAULT_PORT = 8001                                       # 8000 dipakai API intent AE-1 (INTENT_API_URL)


# ------------------------------------------------------------------ komponen

@dataclass
class Components:
    """Komponen berat yang dimuat sekali saat server menyala dan dipakai bersama semua request."""
    classifier: Any
    llm: Any
    kb: KnowledgeBase
    booking: Any
    settings: AISettings


def build_components() -> Components:
    """Merakit chatbot dari environment, sama seperti `cli.py` tetapi booking benar-benar ke backend."""
    cfg = AISettings.from_env()
    key = os.environ.get("SERVICE_KEY", "").strip()
    if not key:
        raise RuntimeError("SERVICE_KEY belum diisi. Nilainya sama dengan SERVICE_KEY di backend/.env.")
    port = HttpBookingPort(os.environ.get("BACKEND_URL", "").strip() or DEFAULT_BACKEND_URL, key)
    try:                                                  # aturan booking dari backend (GET /api/config)
        cfg = replace(cfg, rules=BookingRules.from_backend(port.fetch_config(), cfg.rules))
    except BookingUnavailable as e:
        # backend mati atau versi lama: tetap menyala dengan aturan bawaan, chatbot menangani sisanya
        log.warning("GET /api/config gagal (%s); aturan booking memakai nilai bawaan", e)
    return Components(
        classifier=build_classifier(str(MODEL_PATH) if MODEL_PATH.exists() else None),
        llm=build_llm(cfg.gemini_api_key, cfg.gemini_model, cfg.gemini_timeout_s),
        kb=KnowledgeBase.from_backend(port, ttl_s=cfg.catalog_ttl_s),
        booking=port,
        settings=cfg,
    )


# ------------------------------------------------------------------ skema request/response

class BalasRequest(BaseModel):
    room_id: str = Field(min_length=1, max_length=100,
                         description="ID room percakapan di backend (kolom percakapan.room_id).")
    text: str = Field(min_length=1, max_length=4000,
                      description="Isi pesan pelanggan. Pesan beruntun sebaiknya sudah digabung (debounce).")
    channel: Literal["whatsapp", "web"] = Field("whatsapp", description="Saluran pesan.")
    sender_phone: str | None = Field(None, max_length=20,
                                     description="Nomor WhatsApp pengirim. Kalau diisi, nomor HP tidak ditanyakan.")
    message_id: str | None = Field(None, max_length=200,
                                   description="ID pesan unik (ID pesan Evolution). Dasar kunci idempotensi "
                                               "booking: kirim ulang dengan ID yang sama tidak membuat booking ganda.")
    state: dict[str, Any] | None = Field(None, description="`state` dari respons sebelumnya untuk room ini, "
                                                           "atau null untuk percakapan baru.")

    @field_validator("text")
    @classmethod
    def _not_blank(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("pesan kosong")
        return v

    model_config = {"json_schema_extra": {"examples": [{
        "room_id": "6281234567890", "text": "halo kak, mau booking grooming buat kucing",
        "channel": "whatsapp", "sender_phone": "6281234567890", "message_id": "3EB0A1B2C3D4", "state": None,
    }]}}


class BalasResponse(BaseModel):
    reply: str | None = Field(description="Balasan utuh, atau null bila bot harus diam (dipegang admin).")
    bubbles: list[str] = Field(description="`reply` dipecah per bubble; kirim satu per satu.")
    state: dict[str, Any] = Field(description="Simpan apa adanya (JSON) dan kirim lagi di pesan berikutnya.")
    intent: str | None
    intent_score: float | None
    events: list[dict[str, Any]] = Field(description="handover, emergency, forward_to_admin, booking_created.")
    quick_replies: list[str]
    used_llm: bool
    guided_mode: bool


def _error(status: int, kode: str, pesan: str, fields: list[dict] | None = None) -> JSONResponse:
    err: dict[str, Any] = {"kode": kode, "pesan": pesan}
    if fields:
        err["detail"] = {"fields": fields}
    return JSONResponse(status_code=status, content={"error": err})


class _Unauthorized(Exception):
    pass


# ------------------------------------------------------------------ aplikasi

def create_app(components: Components | None = None, chatbot_key: str | None = None) -> FastAPI:
    """`components` dan `chatbot_key` diisi oleh uji; di server keduanya dibaca dari environment."""

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if app.state.chatbot_key is None:
            app.state.chatbot_key = os.environ.get("CHATBOT_KEY", "").strip()
        if not app.state.chatbot_key:
            raise RuntimeError("CHATBOT_KEY belum diisi. Buat kunci acak dan isi nilai yang sama di "
                               "clovervet-chatbot/.env dan backend/.env.")
        if app.state.components is None:
            app.state.components = build_components()
        c = app.state.components
        log.info("Chatbot siap: model intent %s, Gemini %s", _intent_model(c), "aktif" if _gemini(c) else "mati")
        yield

    app = FastAPI(title="Clovie Chatbot API", version="1.0.0", lifespan=lifespan,
                  description="Layanan chatbot Clover Vet untuk backend. Lihat DOKUMENTASI.md bagian 3.")
    app.state.components = components
    app.state.chatbot_key = chatbot_key

    @app.exception_handler(_Unauthorized)
    async def _unauthorized(request: Request, exc: _Unauthorized):
        return _error(401, "KUNCI_CHATBOT_SALAH", "Header X-Chatbot-Key tidak ada atau salah")

    @app.exception_handler(RequestValidationError)
    async def _invalid(request: Request, exc: RequestValidationError):
        # nilai input tidak dikembalikan, karena bisa berisi pesan atau data pelanggan
        fields = [{"field": ".".join(str(p) for p in e["loc"] if p != "body") or "body", "pesan": e["msg"]}
                  for e in exc.errors()]
        return _error(422, "DATA_TIDAK_VALID", "Data request tidak valid", fields)

    def require_key(request: Request, x_chatbot_key: str | None = Header(None)) -> None:
        expected = request.app.state.chatbot_key or ""
        if not (x_chatbot_key and expected
                and hmac.compare_digest(x_chatbot_key.encode(), expected.encode())):
            raise _Unauthorized()

    @app.get("/health", summary="Status layanan (tanpa kunci)")
    def health(request: Request) -> dict:
        c: Components = request.app.state.components
        return {
            "status": "ok",
            "intent_model": _intent_model(c),
            "gemini": _gemini(c),
            "gemini_model": c.settings.gemini_model if _gemini(c) else None,
            "backend": _backend_status(c.booking),
        }

    @app.post("/chatbot/balas", response_model=BalasResponse, dependencies=[Depends(require_key)],
              summary="Balas satu pesan pelanggan",
              responses={401: {"description": "KUNCI_CHATBOT_SALAH"}, 422: {"description": "DATA_TIDAK_VALID"},
                         500: {"description": "CHATBOT_ERROR: backend sebaiknya handover ke admin"}})
    def balas(body: BalasRequest, request: Request):
        c: Components = request.app.state.components
        state = body.state
        try:
            ConversationState.from_dict(state)
        except (TypeError, ValueError):
            log.warning("state rusak, percakapan dimulai ulang")
            state = None
        started = time.monotonic()
        try:
            # ChatbotAI dibuat baru per pesan (menyimpan data sementara pesan); komponen berat dipakai bersama
            bot = ChatbotAI(c.classifier, c.llm, c.kb, c.booking, c.settings)
            r = bot.handle(body.text, state, channel=body.channel, sender_phone=body.sender_phone,
                           message_id=body.message_id)
        except Exception:
            log.exception("bot.handle gagal")
            return _error(500, "CHATBOT_ERROR", "Chatbot gagal memproses pesan")
        log.info("balas: intent=%s skor=%s events=%s llm=%s %.0f ms", r.intent,
                 None if r.intent_score is None else round(r.intent_score, 2),
                 [e["type"] for e in r.events], r.used_llm, (time.monotonic() - started) * 1000)
        return BalasResponse(reply=r.reply, bubbles=r.bubbles, state=r.state, intent=r.intent,
                             intent_score=r.intent_score, events=r.events, quick_replies=r.quick_replies,
                             used_llm=r.used_llm, guided_mode=r.guided_mode)

    return app


def _intent_model(c: Components) -> str:
    return "model_ae1" if isinstance(c.classifier, SklearnIntentClassifier) else "keyword"


def _gemini(c: Components) -> bool:
    return not isinstance(c.llm, OfflineLLM)


def _backend_status(port) -> str:
    if not hasattr(port, "ping"):
        return "tidak_dicek"
    try:
        port.ping()
        return "ok"
    except BookingUnavailable as e:
        return "kunci_salah" if "401" in str(e) else "tidak_terhubung"


app = create_app()


if __name__ == "__main__":
    import uvicorn

    logging.basicConfig(level=logging.INFO, format="[%(levelname)s] %(name)s: %(message)s")
    uvicorn.run(app, host=os.environ.get("CHATBOT_HOST", "127.0.0.1"),
                port=int(os.environ.get("CHATBOT_PORT", DEFAULT_PORT)))
