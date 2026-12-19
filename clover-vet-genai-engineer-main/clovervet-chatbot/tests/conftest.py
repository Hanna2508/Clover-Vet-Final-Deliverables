from __future__ import annotations

from datetime import datetime
from pathlib import Path

import pytest

from clovervet_ai.config import TZ, AISettings
from clovervet_ai.engine import ChatbotAI
from clovervet_ai.intents import KeywordIntentClassifier, SklearnIntentClassifier
from clovervet_ai.knowledge import KnowledgeBase
from clovervet_ai.llm import LLMUnavailable
from clovervet_ai.ports import MockBookingPort
from clovervet_ai.schemas import BookingExtraction, FaqAnswer

from .fake_backend import layanan_response

# Sabtu, 14 November 2026 pukul 10.00 WIB
NOW = datetime(2026, 11, 14, 10, 0, tzinfo=TZ)

# Form booking sejak revisi Hanna (commit f77180f, 4 Des 2026): setelah nomor WhatsApp ditanya alamat pemilik,
# dan setelah jenis hewan ditanya ras, jenis kelamin, umur, lalu warna bulu. Jawaban contoh untuk uji:
ALAMAT = "Jl. Merpati No. 5, Pamulang"
DETAIL_HEWAN = ("Persia", "betina", "2 tahun", "putih")


class FakeLLM:
    """Pengganti Gemini untuk uji: jawaban ditentukan di tes, semua input direkam."""

    def __init__(self):
        self.inputs: list[str] = []
        self.extractions: dict[str, BookingExtraction] = {}
        self.faq: dict[str, FaqAnswer] = {}
        self.consults: dict = {}
        self.down = False

    def extract_booking(self, masked_text, kb, today, asking):
        self.inputs.append(masked_text)
        if self.down:
            raise LLMUnavailable("down")
        for key, ext in self.extractions.items():
            if key in masked_text.lower():
                return ext
        return BookingExtraction()

    def answer_faq(self, masked_question, kb):
        self.inputs.append(masked_question)
        if self.down:
            raise LLMUnavailable("down")
        for key, ans in self.faq.items():
            if key in masked_question.lower():
                return ans
        return FaqAnswer(answerable=False, answer="")

    def answer_consult(self, masked_input):
        """Konsultasi singkat: hanya menjawab bila tes mengisi `consults`; selain itu dianggap Gemini
        tidak tersedia, jadi skenario lama tetap memakai template medis."""
        self.inputs.append(masked_input)
        if self.down:
            raise LLMUnavailable("down")
        latest = masked_input.lower().split("pesan terbaru:")[-1]
        for key, ans in self.consults.items():
            if key in latest:
                return ans
        raise LLMUnavailable("konsultasi tidak dikonfigurasi di tes")


class Conversation:
    def __init__(self, bot: ChatbotAI, channel="web", sender_phone=None):
        self.bot, self.state, self.channel, self.sender_phone = bot, None, channel, sender_phone
        self.results = []

    def say(self, text: str):
        r = self.bot.handle(text, self.state, channel=self.channel, sender_phone=self.sender_phone,
                            message_id=f"m{len(self.results)}")
        self.state = r.state
        self.results.append(r)
        return r


@pytest.fixture
def llm():
    return FakeLLM()


@pytest.fixture
def port():
    return MockBookingPort()


class StaticServicesPort:
    """Pengganti `HttpBookingPort.fetch_services()` tanpa HTTP: mengembalikan respons tetap."""

    def __init__(self, payload):
        self.payload, self.calls = payload, 0

    def fetch_services(self):
        self.calls += 1
        if isinstance(self.payload, Exception):
            raise self.payload
        return self.payload


@pytest.fixture
def kb():
    # katalog dari "database": bentuk respons GET /api/chatbot/layanan (lihat fake_backend.py)
    return KnowledgeBase.from_backend(StaticServicesPort(layanan_response()))


MODEL_PATH = Path(__file__).parents[1] / "models" / "best_model.joblib"


@pytest.fixture(scope="session")
def real_model():
    """Model asli AE-1 (best_model.joblib Hanna). Uji yang memakainya dilewati bila file tidak ada."""
    if not MODEL_PATH.exists():
        pytest.skip("models/best_model.joblib tidak ada")
    pytest.importorskip("sklearn")
    return SklearnIntentClassifier(str(MODEL_PATH))


@pytest.fixture(params=["model_ae1", "keyword"])
def classifier(request):
    """Setiap skenario dijalankan dua kali: dengan model asli AE-1 dan dengan baseline kata kunci
    (cadangan saat model gagal dimuat)."""
    if request.param == "keyword":
        return KeywordIntentClassifier()
    return request.getfixturevalue("real_model")


@pytest.fixture
def bot(classifier, llm, port, kb):
    return ChatbotAI(classifier, llm, kb, port, AISettings(intent_threshold=0.3, quick_replies=True), clock=lambda: NOW)


@pytest.fixture
def convo(bot):
    return Conversation(bot)
