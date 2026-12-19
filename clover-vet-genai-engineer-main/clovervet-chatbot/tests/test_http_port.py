"""Uji integrasi modul AI dengan API backend lewat HTTP sungguhan (server tiruan, lihat fake_backend.py)."""
from __future__ import annotations

from datetime import date

import pytest

from clovervet_ai.config import AISettings
from clovervet_ai.engine import ChatbotAI
from clovervet_ai.intents import KeywordIntentClassifier
from clovervet_ai.knowledge import KnowledgeBase
from clovervet_ai.ports import (BookingRejected, BookingUnavailable, DuplicateBooking, HttpBookingPort,
                                SlotTaken)

from .conftest import ALAMAT, DETAIL_HEWAN, NOW, Conversation, FakeLLM
from .fake_backend import KEY, FakeBackend

DAY = "2026-11-15"


@pytest.fixture
def backend():
    b = FakeBackend()
    yield b
    b.close()


@pytest.fixture
def http_port(backend):
    return HttpBookingPort(backend.url, KEY, timeout_s=3)


def _payload(**kw):
    p = {"idempotency_key": "k1", "channel": "whatsapp", "owner_name": "Rina", "owner_phone": "6281234567890",
         "owner_address": ALAMAT, "pet_name": "Mochi", "pet_type": "Kucing", "pet_breed": "Persia",
         "pet_gender": "Betina", "pet_age": "2 tahun", "pet_color": "putih", "keperluan": "vaksinasi_pengobatan",
         "layanan_detail": "vaksinasi", "date": DAY, "time": "14:00", "notes": None}
    p.update(kw)
    return p


def test_payload_sesuai_nama_field_backend(http_port, backend):
    code = http_port.create_booking(_payload())
    assert code == "CVB-0001"
    body = backend.requests[-1][2]
    assert body == {"idempotency_key": "k1", "channel": "whatsapp", "owner_name": "Rina",
                    "owner_phone": "6281234567890", "owner_address": ALAMAT, "pet_name": "Mochi",
                    "pet_species": "kucing", "pet_breed": "Persia", "pet_gender": "Betina", "pet_age": "2 tahun",
                    "pet_color": "putih", "service": "vaksinasi", "date": DAY, "time": "14:00"}


def test_pengobatan_tanpa_kata_vaksin_dipetakan_ke_pemeriksaan(http_port, backend):
    http_port.create_booking(_payload(layanan_detail=None))
    assert backend.requests[-1][2]["service"] == "pemeriksaan_pengobatan"


def test_kirim_ulang_kunci_sama_tidak_membuat_booking_baru(http_port, backend):
    assert http_port.create_booking(_payload()) == http_port.create_booking(_payload())
    assert len(backend.bookings) == 1


def test_slot_penuh_jadi_slottaken(http_port):
    http_port.create_booking(_payload())
    with pytest.raises(SlotTaken):
        http_port.create_booking(_payload(idempotency_key="k2", owner_name="Budi", owner_phone="6281200000001",
                                          pet_name="Rocky"))


def test_jalur_grooming_terpisah(http_port):
    http_port.create_booking(_payload())
    code = http_port.create_booking(_payload(idempotency_key="k2", pet_name="Rocky", keperluan="grooming"))
    assert code == "CVB-0002"


def test_duplikat_booking(http_port):
    http_port.create_booking(_payload())
    with pytest.raises(DuplicateBooking):
        http_port.create_booking(_payload(idempotency_key="k2", time="15:00"))


def test_data_ditolak_membawa_daftar_field(http_port):
    with pytest.raises(BookingRejected) as e:
        http_port.create_booking(_payload(keperluan="dental_scaling"))
    assert e.value.code == "DATA_TIDAK_VALID" and e.value.field_names == {"service"}


def test_kunci_layanan_salah_dianggap_backend_tidak_tersedia(backend):
    with pytest.raises(BookingUnavailable):
        HttpBookingPort(backend.url, "salah").check_availability("grooming", date(2026, 11, 15))


def test_backend_mati(backend):
    url = backend.url
    backend.close()
    with pytest.raises(BookingUnavailable):
        HttpBookingPort(url, KEY, timeout_s=1).check_availability("grooming", date(2026, 11, 15))


def test_availability_dan_config(http_port, backend):
    http_port.create_booking(_payload())
    slots = {s.time: s.available for s in http_port.check_availability("vaksinasi_pengobatan", date(2026, 11, 15))}
    assert slots["14:00"] is False and slots["14:30"] is True and len(slots) == 23
    assert "service=pemeriksaan_pengobatan" in backend.requests[-1][1]
    conf = http_port.fetch_config()
    assert conf["jam_buka"] == "09:00" and conf["batas_maksimal_hari"] == 14
    kode = {x["kode"] for x in conf["layanan"]}
    assert {"vaksinasi", "grooming", "pemeriksaan_pengobatan"} <= kode and "dental_scaling" not in kode


# ---------------------------------------------------------------- percakapan penuh lewat HTTP

@pytest.fixture
def http_bot(http_port):
    return ChatbotAI(KeywordIntentClassifier(), FakeLLM(), KnowledgeBase.from_backend(http_port), http_port,
                     AISettings(intent_threshold=0.3, quick_replies=True), clock=lambda: NOW)


def test_percakapan_whatsapp_sampai_tersimpan_di_backend(http_bot, backend):
    c = Conversation(http_bot, channel="whatsapp", sender_phone="6281234567890")
    c.say("halo kak mau booking vaksin kucing")
    for t in ("Rina", ALAMAT, "Mochi", *DETAIL_HEWAN, "besok", "jam 10", "tidak"):
        c.say(t)
    r = c.say("ya")
    assert "CVB-0001" in r.reply
    body = backend.bookings[0]
    assert body["service"] == "vaksinasi" and body["channel"] == "whatsapp"
    assert body["owner_phone"] == "6281234567890" and body["pet_species"] == "kucing"


def test_slot_keburu_diambil_ditawari_jam_lain(http_bot, backend):
    c = Conversation(http_bot)
    for t in ("mau booking grooming anjing", "Rina", "081234567890", ALAMAT, "Bobi", *DETAIL_HEWAN,
              "besok", "jam 10", "tidak"):
        c.say(t)
    backend.taken[("grooming", DAY, "10:00")] = "CVB-9999"     # diambil orang lain sebelum "ya"
    r = c.say("ya")
    assert c.state["state"] == "waiting_booking_time" and "udah penuh" in r.reply
    c.say("10.30")
    r = c.say("ya")
    assert "CVB-0001" in r.reply and backend.bookings[0]["time"] == "10:30"


def test_layanan_nonaktif_di_backend_langsung_ke_admin(http_bot):
    # dental_scaling nonaktif di tabel layanan backend: diteruskan ke admin sejak pesan pertama,
    # bukan setelah nama, nomor, hewan, tanggal, dan jam terkumpul lalu ditolak backend
    c = Conversation(http_bot)
    r = c.say("mau booking scaling karang gigi kucing")
    assert c.state["handover"] and "Dental Scaling" in r.reply
    assert r.events[-1]["reason"] == "keperluan_dental_scaling"


def test_layanan_nonaktif_tidak_ditawarkan(http_bot):
    c = Conversation(http_bot)
    for t in ("mau booking", "Rina", "081234567890", ALAMAT, "Mochi", "kucing", *DETAIL_HEWAN):
        c.say(t)
    r = c.say("hmm apa ya")                            # jawaban keperluan tidak dikenali -> daftar pilihan
    assert "Grooming" in r.reply and "Dental Scaling" not in r.reply and "Cek Laboratorium" not in r.reply


def test_backend_lama_tanpa_config_tetap_jalan():
    # backend sebelum revisi Alda 25 Nov: harga string, /api/config 404
    b = FakeBackend(legacy=True)
    port = HttpBookingPort(b.url, KEY, timeout_s=3)
    kb = KnowledgeBase.from_backend(port)
    assert kb.is_bookable("dental_scaling")            # tanpa daftar layanan aktif: ikut clinic_info.json
    assert {it["layanan"]: it for it in kb.catalog}["Steril kucing betina"]["harga"] == "Rp315.000"
    bot = ChatbotAI(KeywordIntentClassifier(), FakeLLM(), kb, port, AISettings(intent_threshold=0.3), clock=lambda: NOW)
    c = Conversation(bot)
    for t in ("mau booking scaling karang gigi kucing", "Rina", "081234567890", ALAMAT, "Mochi", *DETAIL_HEWAN,
              "besok"):
        c.say(t)
    r = c.say("jam 10")                                # ditolak backend (422) -> tetap ke admin
    assert c.state["handover"] and "Dental Scaling" in r.reply
    b.close()


def test_kode_layanan_sama_dengan_tabel_layanan_backend(http_port):
    from .fake_backend import LAYANAN_BOOKING
    kode_backend = {k for k, *_ in LAYANAN_BOOKING}
    for keperluan in ("vaksinasi_pengobatan", "steril", "operasi", "cek_lab", "grooming", "dental_scaling",
                      "rawat_inap", "pet_hotel", "house_call", "antar_jemput"):
        assert http_port.service_key(keperluan) in kode_backend, keperluan
    assert http_port.service_key("cek_lab") == "cek_laboratorium"
    aktif = http_port.bookable_keperluan(["vaksinasi_pengobatan", "steril", "cek_lab", "grooming", "dental_scaling"])
    assert aktif == {"vaksinasi_pengobatan", "steril", "grooming"}


def test_duplikat_dialihkan_ke_admin(http_bot, backend):
    for i in range(2):
        c = Conversation(http_bot)
        for t in ("mau booking grooming kucing", "Rina", "081234567890", ALAMAT, "Mochi", *DETAIL_HEWAN,
                  "besok", f"jam {10 + i}", "tidak"):
            c.say(t)
        r = http_bot.handle("ya", c.state, message_id=f"konfirmasi-{i}")   # ID pesan berbeda
    assert any(e.get("reason") == "duplikat_booking" for e in r.events)
    assert len(backend.bookings) == 1


# ---------------------------------------------------------------- katalog layanan dari database (GET /api/chatbot/layanan)

class _Clock:
    def __init__(self):
        self.t = 0.0

    def __call__(self):
        return self.t


def _catalog_calls(backend) -> int:
    return sum(1 for _, path, _ in backend.requests if path.startswith("/api/chatbot/layanan"))


def test_fetch_services_dengan_kunci_layanan(http_port, backend):
    payload = http_port.fetch_services()
    assert payload["total"] == len(payload["data"]) == 12
    steril = next(r for r in payload["data"] if r["nama"] == "Steril kucing betina")
    assert steril["harga"] == 315000 and steril["harga_normal"] == 900000         # integer (harga::integer)
    with pytest.raises(BookingUnavailable):
        HttpBookingPort(backend.url, "kunci-salah", timeout_s=3).fetch_services()   # 401


def test_katalog_backend_dinormalisasi(http_port):
    kb = KnowledgeBase.from_backend(http_port)
    by = {it["layanan"]: it for it in kb.catalog}
    steril = by["Steril kucing betina"]
    assert steril["harga"] == "Rp315.000" and steril["kategori"] == "Sterilisasi"
    assert "harga normal Rp900.000" in steril["keterangan"] and "20 pendaftar pertama" in steril["keterangan"]
    assert by["Konsultasi dan pemeriksaan dokter"]["kategori"] == "Konsultasi dan pemeriksaan"
    assert by["Pet hotel kucing termasuk dry food"]["harga"] == "Rp65.000 per malam"
    assert by["Antar-jemput hewan (<3 km)"]["harga"] == "Gratis"
    assert by["Antar-jemput hewan (>3 km, tambahan per km)"]["harga"] == "Rp15.000 per km"
    # nama yang sama untuk dua spesies dibedakan
    assert by["Vaksin Rabies (kucing)"]["harga"] == by["Vaksin Rabies (anjing)"]["harga"] == "Rp125.000 per vaksinasi"
    # perlu_konfirmasi: harga tidak ditampilkan, termasuk angka di catatan
    kateter = by["Kateter urin anjing (barang)"]
    assert kateter["harga"] is None and "dikonfirmasi ke admin" in kateter["keterangan"]
    assert "Operasi umum" not in by                    # dihapus dari seed harga (revisi Alda)
    ctx = kb.prompt_context()
    assert "Steril kucing betina: Rp315.000" in ctx and "700.000" not in ctx and "650.000" not in ctx


def test_layanan_nonaktif_tidak_muncul(http_port):
    kb = KnowledgeBase.from_backend(http_port)
    assert all("Cukur gimbal" not in it["layanan"] for it in kb.catalog)
    assert "Cukur gimbal" not in kb.prompt_context()
    assert kb.price_lookup("harga cukur gimbal berapa") == []


def test_layanan_nonaktif_disaring_juga_di_sisi_chatbot():
    # pengaman bila backend suatu saat mengirim kolom aktif (atau format CSV DS: is_active, show_price)
    from .conftest import StaticServicesPort
    kb = KnowledgeBase.from_backend(StaticServicesPort({"total": 3, "data": [
        {"kategori": "grooming", "nama": "Grooming A", "spesies": ["kucing"], "harga": "50000",
         "status": "aktif", "aktif": False},
        {"category": "grooming", "service_name": "Grooming B", "species": "kucing", "current_price": 60000,
         "price_status": "confirmed", "show_price": "True", "is_active": "False"},
        {"category": "grooming", "service_name": "Grooming C", "species": "kucing|anjing", "current_price": 70000,
         "price_unit": "per grooming", "price_status": "needs_confirmation", "show_price": "False",
         "is_active": "True"},
    ]}))
    assert [it["layanan"] for it in kb.catalog] == ["Grooming C"] and kb.catalog[0]["harga"] is None


def test_katalog_di_cache_selama_ttl(http_port, backend):
    clock = _Clock()
    kb = KnowledgeBase.from_backend(http_port, ttl_s=600, clock=clock)
    kb.prompt_context(); kb.price_lookup("harga steril kucing betina"); assert kb.has_prices
    clock.t = 599
    kb.catalog
    assert _catalog_calls(backend) == 1                         # dalam TTL: backend dipanggil sekali
    backend.layanan = [r for r in backend.layanan if r[1] != "Steril kucing betina"]
    clock.t = 601
    assert _catalog_calls(backend) == 1 and "Steril kucing betina" not in kb.prompt_context()
    assert _catalog_calls(backend) == 2                         # lewat TTL: dimuat ulang


def test_backend_mati_saat_awal_katalog_kosong_lalu_pulih(http_port, backend, caplog):
    clock = _Clock()
    backend.layanan_error = 500
    with caplog.at_level("WARNING", logger="clovervet_ai.knowledge"):
        kb = KnowledgeBase.from_backend(http_port, clock=clock)
    assert kb.catalog == [] and not kb.has_prices and "tidak bisa dimuat" in caplog.text
    bot = ChatbotAI(KeywordIntentClassifier(), FakeLLM(), kb, http_port, AISettings(intent_threshold=0.3, quick_replies=True),
                    clock=lambda: NOW)
    r = Conversation(bot).say("harga steril kucing betina berapa kak?")
    assert "belum bisa saya buka" in r.reply and "Rp" not in r.reply
    assert _catalog_calls(backend) == 1                         # tidak dicoba ulang di setiap pesan
    backend.layanan_error = None
    clock.t = 61                                                # dicoba lagi setelah jeda 60 detik
    assert kb.has_prices and _catalog_calls(backend) == 2


def test_refresh_gagal_tetap_pakai_cache(http_port, backend, caplog):
    clock = _Clock()
    kb = KnowledgeBase.from_backend(http_port, ttl_s=600, clock=clock)
    before = list(kb.catalog)
    backend.layanan_error = 500
    clock.t = 601
    with caplog.at_level("WARNING", logger="clovervet_ai.knowledge"):
        assert kb.catalog == before
    assert "tetap memakai 12 layanan dari cache" in caplog.text


def test_harga_tanpa_gemini_dari_katalog_backend(http_bot, backend):
    http_bot.llm.down = True
    c = Conversation(http_bot)
    r = c.say("harga steril kucing betina berapa kak?")
    assert "Steril kucing betina: Rp315.000" in r.reply and "Steril kucing jantan" not in r.reply
    r = c.say("biaya vaksin rabies anjing berapa?")
    assert "Vaksin Rabies (anjing): Rp125.000 per vaksinasi" in r.reply and "(kucing)" not in r.reply
    assert _catalog_calls(backend) == 1                         # dua pesan, satu panggilan backend


# ---------------------------------------------------------------- riwayat chat (dashboard admin)

def test_ping_dan_kunci_salah(http_port, backend):
    http_port.ping()
    assert backend.requests[-1][:2] == ("GET", "/api/chatbot/ping")
    with pytest.raises(BookingUnavailable, match="401"):
        HttpBookingPort(backend.url, "salah").ping()


def test_log_message_sesuai_kontrak_backend(http_port, backend):
    resp = http_port.log_message("cli-web-1", "pelanggan", "halo", channel="web", contact_name="Rina")
    assert resp["chatbot_aktif"] is True and resp["alihkan_ke_admin"] is False
    method, path, body = backend.requests[-1]
    assert (method, path) == ("POST", "/api/chatbot/pesan")
    assert body == {"room_id": "cli-web-1", "saluran": "web", "pengirim": "pelanggan", "jenis": "teks",
                    "isi": "halo", "nama_kontak": "Rina"}
    http_port.log_message("cli-web-1", "chatbot", "x" * 5000)
    assert len(backend.messages[-1]["isi"]) == 4000 and "nama_kontak" not in backend.messages[-1]


def test_log_message_ditolak_jadi_bookingrejected(http_port):
    with pytest.raises(BookingRejected) as e:
        http_port.log_message("cli-web-1", "pelanggan", "   ")
    assert "isi" in e.value.field_names


def test_chatbot_status(http_port, backend):
    assert http_port.chatbot_status("room-baru") is True                 # room belum tercatat: aktif
    http_port.log_message("6281234567890", "pelanggan", "halo", channel="whatsapp")
    backend.rooms["6281234567890"]["chatbot_aktif"] = False              # admin mengambil alih
    assert http_port.chatbot_status("6281234567890") is False
