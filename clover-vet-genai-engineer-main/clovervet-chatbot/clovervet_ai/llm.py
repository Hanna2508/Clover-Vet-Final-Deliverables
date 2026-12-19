"""Klien Gemini (Interactions API + structured output) dan klien cadangan offline."""
from __future__ import annotations

import logging
import time as _time
from datetime import date
from typing import Protocol

from pydantic import ValidationError

from .knowledge import KnowledgeBase
from .prompts import CONSULT_SYSTEM, extraction_system, faq_system
from .schemas import BookingExtraction, ConsultAnswer, FaqAnswer

log = logging.getLogger(__name__)


class LLMUnavailable(Exception):
    """Gemini tidak bisa dipakai (kuota habis, timeout, error, atau keluaran tidak valid).
    Engine menanggapinya dengan beralih ke mode terpandu (tanpa LLM)."""


class LLMClient(Protocol):
    def extract_booking(self, masked_text: str, kb: KnowledgeBase, today: date, asking: str) -> BookingExtraction: ...
    def answer_faq(self, masked_question: str, kb: KnowledgeBase) -> FaqAnswer: ...
    def answer_consult(self, masked_input: str) -> ConsultAnswer: ...


class OfflineLLM:
    """Dipakai saat GEMINI_API_KEY kosong. Semua panggilan langsung memicu mode terpandu."""

    def extract_booking(self, masked_text, kb, today, asking):
        raise LLMUnavailable("Gemini tidak dikonfigurasi")

    def answer_faq(self, masked_question, kb):
        raise LLMUnavailable("Gemini tidak dikonfigurasi")

    def answer_consult(self, masked_input):
        raise LLMUnavailable("Gemini tidak dikonfigurasi")


def _status_code(exc: Exception) -> int | None:
    for attr in ("code", "status_code", "status"):
        v = getattr(exc, attr, None)
        if isinstance(v, int):
            return v
    resp = getattr(exc, "response", None)
    return getattr(resp, "status_code", None)


class GeminiClient:
    """Satu panggilan Gemini per tugas, keluaran JSON sesuai skema Pydantic.

    - Interactions API (`client.interactions.create`), `store=False`: riwayat percakapan
      dikelola state machine sendiri, tidak dititipkan ke server Google.
    - Tidak memakai temperature/top_p/top_k (deprecated sejak Juli 2026).
    - Timeout + retry 1x untuk 429/5xx/timeout, lalu LLMUnavailable.
    """

    RETRYABLE = {429, 500, 502, 503, 504}

    def __init__(self, api_key: str, model: str, timeout_s: float = 10.0, client=None):
        if client is None:
            from google import genai
            client = genai.Client(api_key=api_key)
        self.client = client
        self.model = model
        self.timeout_s = timeout_s

    def _call(self, system: str, user_input: str, schema: type):
        self.last_input = user_input          # untuk audit masking di notebook/uji
        last_exc: Exception | None = None
        for attempt in range(2):
            try:
                t0 = _time.monotonic()
                interaction = self.client.interactions.create(
                    model=self.model,
                    input=user_input,
                    system_instruction=system,
                    response_format={
                        "type": "text",
                        "mime_type": "application/json",
                        "schema": schema.model_json_schema(),
                    },
                    store=False,
                    timeout=self.timeout_s,
                )
                log.info("gemini ok schema=%s latency_ms=%d", schema.__name__,
                         int((_time.monotonic() - t0) * 1000))
                return schema.model_validate_json(interaction.output_text or "")
            except ValidationError as exc:      # JSON tidak sesuai skema
                last_exc = exc
                log.warning("gemini output tidak valid (percobaan %d)", attempt + 1)
            except Exception as exc:            # jaringan, kuota, server
                last_exc = exc
                code = _status_code(exc)
                log.warning("gemini error code=%s (percobaan %d): %s", code, attempt + 1, type(exc).__name__)
                if code is not None and code not in self.RETRYABLE:
                    break
                if attempt == 0:
                    _time.sleep(0.8)
        raise LLMUnavailable(str(last_exc)) from last_exc

    def extract_booking(self, masked_text: str, kb: KnowledgeBase, today: date, asking: str) -> BookingExtraction:
        return self._call(extraction_system(kb, today, asking), masked_text, BookingExtraction)

    def answer_faq(self, masked_question: str, kb: KnowledgeBase) -> FaqAnswer:
        return self._call(faq_system(kb), masked_question, FaqAnswer)

    def answer_consult(self, masked_input: str) -> ConsultAnswer:
        return self._call(CONSULT_SYSTEM, masked_input, ConsultAnswer)


def build_llm(api_key: str, model: str, timeout_s: float) -> LLMClient:
    if not api_key:
        log.warning("GEMINI_API_KEY kosong: chatbot berjalan dalam mode terpandu (tanpa Gemini)")
        return OfflineLLM()
    return GeminiClient(api_key, model, timeout_s)
