"""Uji cli.py: CLI tidak menulis apa pun ke database. Percakapan dan booking hanya di memori; backend
hanya dibaca (katalog, slot). Memakai server tiruan API backend, bukan database asli."""
from __future__ import annotations

import pytest

import cli
from clovervet_ai.config import AISettings
from clovervet_ai.intents import KeywordIntentClassifier
from clovervet_ai.knowledge import KnowledgeBase
from clovervet_ai.ports import HttpBookingPort

from .conftest import ALAMAT, DETAIL_HEWAN, FakeLLM
from .fake_backend import KEY, FakeBackend

# nomor WhatsApp tidak ditanya (sudah dari saluran); form booking Hanna: alamat, lalu detail hewan
BOOKING = ("mau booking grooming kucing", "Rina", ALAMAT, "Mochi", *DETAIL_HEWAN, "besok", "jam 10", "tidak",
           "ya")


@pytest.fixture
def backend():
    b = FakeBackend()
    yield b
    b.close()


def _session(backend):
    port = cli.MemoryBookingPort(HttpBookingPort(backend.url, KEY, timeout_s=3))
    return cli.Session(KeywordIntentClassifier(), FakeLLM(), KnowledgeBase.from_backend(port), port, AISettings())


def _writes(backend):
    return [(m, path) for m, path, _ in backend.requests if m != "GET"]


def test_percakapan_hanya_di_memori(backend):
    s = _session(backend)
    s.send("halo")
    assert [who for who, _ in s.history] == ["pelanggan", "chatbot"] and s.history[0][1] == "halo"
    assert _writes(backend) == []


def test_booking_hanya_di_memori_tidak_masuk_database(backend, capsys):
    s = _session(backend)
    for t in BOOKING:
        cli._show(s.send(t))
    assert [b["booking_code"] for b in s.port.bookings] == ["CLI-0001"]
    assert backend.bookings == [] and _writes(backend) == []          # tidak ada POST /api/bookings
    out = capsys.readouterr().out
    assert "Kodenya CLI-0001" in out and "tidak masuk database" in out


def test_slot_yang_dibooking_di_cli_jadi_penuh(backend):
    s = _session(backend)
    for t in BOOKING:
        s.send(t)
    s.send("mau booking grooming kucing")
    for t in ("Budi", "Jl. Kenari No. 7, Pamulang", "Kiko", *DETAIL_HEWAN, "besok"):
        s.send(t)
    r = s.send("jam 10")
    assert "udah penuh" in r.reply and _writes(backend) == []


def test_katalog_dan_slot_dibaca_dari_backend(backend):
    s = _session(backend)
    s.send("harga steril kucing berapa?")
    paths = [path for m, path, _ in backend.requests if m == "GET"]
    assert "/api/chatbot/layanan" in paths


def test_nomor_dummy_seperti_ai_sales_agent_tidak_ditanya(backend):
    s = _session(backend)
    s.send("mau booking grooming kucing")
    r = s.send("Rina")
    assert "nomor WhatsApp" not in r.reply and s.state["slots"]["owner_phone"] == "081234567890"


def test_handover_ditandai(backend, capsys):
    s = _session(backend)
    cli._show(s.send("mau ngobrol sama admin"))
    assert "HANDOVER ke admin" in capsys.readouterr().out


def test_tanpa_service_key_berhenti_dengan_pesan_jelas(monkeypatch):
    monkeypatch.setenv("SERVICE_KEY", "")
    with pytest.raises(SystemExit, match="SERVICE_KEY belum diisi"):
        cli._connect()


def test_main_tanpa_opsi_dan_exit(backend, monkeypatch, capsys):
    monkeypatch.setattr(cli, "_connect", lambda: HttpBookingPort(backend.url, KEY, timeout_s=3))
    monkeypatch.setattr(cli, "build_llm", lambda *a: FakeLLM())
    inputs = iter(["halo", "exit"])
    monkeypatch.setattr("builtins.input", lambda _: next(inputs))
    cli.main()
    out = capsys.readouterr().out
    assert "Clovie > Halo kak" in out and "Sampai jumpa!" in out
    assert _writes(backend) == []
