"""Uji layanan HTTP chatbot (server.py) seperti dipanggil backend Node.js: kunci, validasi, state yang
bolak-balik lewat JSON, booking sungguhan ke API backend tiruan (fake_backend.py), dan penanganan error."""
from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient

import server
from clovervet_ai.config import AISettings
from clovervet_ai.intents import KeywordIntentClassifier
from clovervet_ai.knowledge import KnowledgeBase
from clovervet_ai.ports import HttpBookingPort

from .conftest import ALAMAT, DETAIL_HEWAN, FakeLLM
from .fake_backend import KEY, FakeBackend

CHATBOT_KEY = "kunci-chatbot-uji"
HEADERS = {"X-Chatbot-Key": CHATBOT_KEY}
PHONE = "6281234567890"
# nomor WhatsApp tidak ditanya (sudah dari saluran); form booking Hanna: alamat, lalu detail hewan
BOOKING = ("mau booking grooming kucing", "Rina", ALAMAT, "Mochi", *DETAIL_HEWAN, "besok", "jam 10", "tidak",
           "ya")


@pytest.fixture
def backend():
    b = FakeBackend()
    yield b
    b.close()


def _components(backend, classifier=None):
    port = HttpBookingPort(backend.url, KEY, timeout_s=3)
    return server.Components(classifier or KeywordIntentClassifier(), FakeLLM(), KnowledgeBase.from_backend(port),
                             port, AISettings())


@pytest.fixture
def client(backend):
    with TestClient(server.create_app(_components(backend), CHATBOT_KEY)) as c:
        yield c


class Room:
    """Meniru backend: simpan `state` dari respons, kirim lagi di pesan berikutnya (lewat JSON)."""

    def __init__(self, client, room_id="r1"):
        self.client, self.room_id, self.state, self.n = client, room_id, None, 0

    def say(self, text, message_id=None):
        self.n += 1
        body = {"room_id": self.room_id, "text": text, "channel": "whatsapp", "sender_phone": PHONE,
                "message_id": message_id or f"{self.room_id}-m{self.n}", "state": self.state}
        res = self.client.post("/chatbot/balas", json=body, headers=HEADERS)
        assert res.status_code == 200, res.text
        data = res.json()
        self.state = json.loads(json.dumps(data["state"]))    # seperti disimpan di kolom JSONB
        return data


def test_health(client):
    d = client.get("/health").json()
    assert d["status"] == "ok" and d["intent_model"] == "keyword" and d["backend"] == "ok"


def test_health_backend_mati(backend):
    comps = _components(backend)
    backend.close()
    with TestClient(server.create_app(comps, CHATBOT_KEY)) as c:
        assert c.get("/health").json()["backend"] == "tidak_terhubung"


@pytest.mark.parametrize("headers", [{}, {"X-Chatbot-Key": "salah"}])
def test_tanpa_kunci_ditolak(client, headers):
    res = client.post("/chatbot/balas", json={"room_id": "r1", "text": "halo"}, headers=headers)
    assert res.status_code == 401 and res.json()["error"]["kode"] == "KUNCI_CHATBOT_SALAH"


def test_kunci_dicek_sebelum_validasi(client):
    assert client.post("/chatbot/balas", json={}, headers={}).status_code == 401


@pytest.mark.parametrize("body,field", [
    ({"room_id": "r1", "text": "   "}, "text"),
    ({"room_id": "r1", "text": "halo", "channel": "telegram"}, "channel"),
    ({"text": "halo"}, "room_id"),
])
def test_data_tidak_valid(client, body, field):
    res = client.post("/chatbot/balas", json=body, headers=HEADERS)
    err = res.json()["error"]
    assert res.status_code == 422 and err["kode"] == "DATA_TIDAK_VALID"
    assert field in [f["field"] for f in err["detail"]["fields"]]
    assert "telegram" not in res.text                    # nilai input tidak dikembalikan


def test_sapaan(client):
    d = Room(client).say("halo")
    assert d["reply"] and d["bubbles"] and d["intent"] == "sapaan" and d["events"] == []
    assert set(d) == {"reply", "bubbles", "state", "intent", "intent_score", "events", "quick_replies",
                      "used_llm", "guided_mode"}


def test_booking_lewat_http_masuk_backend(client, backend):
    room = Room(client)
    for t in BOOKING:
        d = room.say(t)
    created = [e for e in d["events"] if e["type"] == "booking_created"]
    assert created and created[0]["booking_code"] == "CVB-0001"
    assert len(backend.bookings) == 1
    posted = [body for m, path, body in backend.requests if (m, path) == ("POST", "/api/bookings")][-1]
    assert posted["owner_phone"] == PHONE and posted["service"] == "grooming" and posted["channel"] == "whatsapp"


def test_kirim_ulang_message_id_sama_tidak_booking_ganda(client, backend):
    room = Room(client)
    for t in BOOKING[:-1]:
        room.say(t)
    before = room.state
    first = room.say("ya", message_id="wa-konfirmasi")
    room.state = before                                   # backend timeout, lalu mengulang request yang sama
    second = room.say("ya", message_id="wa-konfirmasi")
    codes = [e["booking_code"] for d in (first, second) for e in d["events"] if e["type"] == "booking_created"]
    assert codes == ["CVB-0001", "CVB-0001"] and len(backend.bookings) == 1


def test_handover(client):
    d = Room(client).say("mau ngobrol sama admin")
    assert any(e["type"] == "handover" for e in d["events"])


def test_setelah_handover_bot_diam(client):
    room = Room(client)
    room.say("mau ngobrol sama admin")
    d = room.say("halo?")
    assert d["reply"] is None and d["bubbles"] == [] and {"type": "forward_to_admin"} in d["events"]


def test_state_rusak_mulai_ulang(client):
    res = client.post("/chatbot/balas", headers=HEADERS,
                      json={"room_id": "r1", "text": "halo", "state": {"state": "tidak_dikenal"}})
    assert res.status_code == 200 and res.json()["state"]["state"] == "idle"


def test_error_chatbot_jadi_500(backend):
    class Broken(KeywordIntentClassifier):
        def predict(self, text):
            raise RuntimeError("rusak")

    with TestClient(server.create_app(_components(backend, Broken()), CHATBOT_KEY),
                    raise_server_exceptions=False) as c:
        res = c.post("/chatbot/balas", json={"room_id": "r1", "text": "halo"}, headers=HEADERS)
    assert res.status_code == 500 and res.json()["error"]["kode"] == "CHATBOT_ERROR"


def test_tidak_menyala_tanpa_chatbot_key(backend, monkeypatch):
    monkeypatch.delenv("CHATBOT_KEY", raising=False)
    with pytest.raises(RuntimeError, match="CHATBOT_KEY"):
        with TestClient(server.create_app(_components(backend))):
            pass


def test_isi_pesan_tidak_masuk_log(client, caplog):
    caplog.set_level("DEBUG")
    Room(client).say("halo nama saya Rina Rahasia")
    assert "Rahasia" not in caplog.text
