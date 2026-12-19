"""Skenario uji chatbot. U-01..U-03 adalah skenario wajib minggu ke-3 Project Plan."""
from __future__ import annotations

from datetime import date

import pytest

from clovervet_ai.intents import Intent, IntentResult, KeywordIntentClassifier, is_emergency
from clovervet_ai.schemas import BookingExtraction, ConsultAnswer, FaqAnswer

from .conftest import ALAMAT, DETAIL_HEWAN, Conversation


def _say_all(c: Conversation, *texts: str):
    r = None
    for t in texts:
        r = c.say(t)
    return r


def _book_until_confirmation(c: Conversation, time_answer="jam 10"):
    # jenis hewan (kucing) sudah disebut di pesan pertama, jadi tidak ditanya
    return _say_all(c, "halo kak, mau booking vaksin untuk kucing saya", "Rina", "081234567890", ALAMAT, "Mochi",
                    *DETAIL_HEWAN, "besok", time_answer)


def test_u01_booking_berhasil(convo, port):
    r = _book_until_confirmation(convo)
    assert convo.state["state"] == "waiting_notes"
    r = convo.say("tidak ada")
    assert convo.state["state"] == "waiting_confirmation"
    assert "Mochi (Kucing)" in r.reply and "Vaksinasi & Pengobatan" in r.reply
    assert f"Alamat: {ALAMAT}" in r.reply
    assert "Detail: Ras Persia, Betina, umur 2 tahun, warna bulu putih" in r.reply
    assert "Tanggal: Minggu, 15 November 2026\nJam: 10.00" in r.reply
    assert "0812-xxxx-7890" in r.reply                      # nomor disamarkan di ringkasan
    r = convo.say("ya")
    assert r.events[0]["type"] == "booking_created"
    assert r.events[0]["payload"]["owner_phone"] == "6281234567890"
    p = r.events[0]["payload"]
    assert (p["owner_address"], p["pet_breed"], p["pet_gender"], p["pet_age"], p["pet_color"]) == (
        ALAMAT, "Persia", "Betina", "2 tahun", "putih")
    assert port.bookings[0]["date"] == "2026-11-15" and port.bookings[0]["time"] == "10:00"
    assert convo.state["state"] == "booking_completed"


def test_u02_data_tidak_lengkap_ditanya_bertahap(convo, port):
    r = convo.say("mau booking")
    assert convo.state["state"] == "waiting_owner_name"
    r = convo.say("Budi Santoso")
    assert convo.state["state"] == "waiting_owner_phone" and "Budi Santoso" not in r.reply
    r = convo.say("nomornya belum ada")
    assert convo.state["state"] == "waiting_owner_phone" and "0812xxxxxxxx" in r.reply
    r = convo.say("0857-1111-2222")
    assert convo.state["state"] == "waiting_owner_address" and "alamat" in r.reply
    convo.say(ALAMAT)
    convo.say("Bobi")
    r = convo.say("anjing")
    assert convo.state["state"] == "waiting_pet_breed" and "Ras Bobi" in r.reply
    r = _say_all(convo, *DETAIL_HEWAN)
    assert convo.state["state"] == "waiting_service"
    assert "Grooming" in r.quick_replies
    convo.say("grooming")
    assert convo.state["state"] == "waiting_booking_date"
    assert port.bookings == []                              # backend belum dipanggil sebelum data lengkap


def test_u03_jadwal_penuh_ditawarkan_alternatif(convo, port):
    port.mark_full("vaksinasi_pengobatan", date(2026, 11, 15), "10:00")
    r = _book_until_confirmation(convo)
    assert convo.state["state"] == "waiting_booking_time"
    assert "udah penuh" in r.reply and "10.30" in r.quick_replies
    r = convo.say("10.30")
    assert convo.state["state"] == "waiting_notes"
    convo.say("tidak")
    r = convo.say("ya")
    assert port.bookings[0]["time"] == "10:30"


def test_u04_darurat_langsung_dialihkan(convo):
    r = convo.say("kucing saya kejang kejang dari tadi")
    assert r.intent == "darurat"
    assert {"type": "emergency"} in r.events
    assert convo.state["handover"] is True


def test_darurat_di_tengah_booking_tetap_diprioritaskan(convo):
    convo.say("mau booking")
    r = convo.say("tolong kak anjing saya ketabrak motor")
    assert r.intent == "darurat" and convo.state["handover"] is True


def test_u05_di_luar_konteks(convo):
    r = convo.say("rekomendasi film bagus dong kak")
    assert "kurang bisa bantu" in r.reply


def test_pertanyaan_medis_tidak_dijawab_dan_ditawari_booking(convo):
    r = convo.say("kalau saya kasih obat manusia buat kucing aman ga?")
    assert "perlu diperiksa dokter" in r.reply
    assert r.quick_replies == ["Ya, booking", "Tidak dulu"]


def test_u06_gemini_mati_mode_terpandu(convo, llm, port):
    llm.down = True
    r = convo.say("Kak, saya mau booking vaksin untuk kucing besok pagi ya")
    assert r.guided_mode is True
    assert convo.state["state"] == "waiting_owner_name"
    _say_all(convo, "Rina", "081234567890", ALAMAT, "Mochi", *DETAIL_HEWAN)
    r = convo.say("jam 10")
    convo.say("-")
    r = convo.say("ya")
    assert port.bookings and port.bookings[0]["keperluan"] == "vaksinasi_pengobatan"


def test_u07_data_pribadi_tidak_terkirim_ke_gemini(convo, llm):
    llm.extractions["sabtu"] = BookingExtraction(pet_name="Mochi")
    convo.say("mau booking steril")
    convo.say("nama saya Rina Wati")
    convo.say("081234567890")
    convo.say(ALAMAT)
    convo.say("Mochi")
    convo.say("kucing")
    _say_all(convo, *DETAIL_HEWAN)
    convo.say("sabtu depan ya, sekalian Rina Wati mau tanya parkir, hubungi 0812 3456 7890")
    for payload in llm.inputs:
        assert "Rina" not in payload and "0812" not in payload and "081234567890" not in payload
        assert "Merpati" not in payload


def test_alamat_disamarkan_sebelum_ke_gemini():
    # alamat pemilik (form booking Hanna) ikut disamarkan dan dicek penjaga PII sebelum teks dikirim ke Gemini
    from clovervet_ai.masking import PIIMasker, assert_no_pii
    masked = PIIMasker().mask(f"kak bisa antar jemput ke {ALAMAT}?")
    assert "Merpati" not in masked and "[ADDRESS_" in masked
    assert_no_pii(masked, [])


def test_u08_konfirmasi_ganda_hanya_satu_booking(bot, port):
    c = Conversation(bot)
    _book_until_confirmation(c)
    c.say("tidak")
    state_before = c.state
    r1 = bot.handle("ya", state_before, message_id="wa-123")
    r2 = bot.handle("ya", state_before, message_id="wa-123")   # webhook terkirim dua kali
    assert len(port.bookings) == 1
    assert r1.events[0]["booking_code"] == r2.events[0]["booking_code"]


def test_multi_intent_harga_dijawab_dulu_lalu_ditawari_booking(convo):
    r = convo.say("saya mau booking steril kucing, berapa harganya?")
    assert "biaya" in r.reply.lower()
    assert "Steril Kucing & Anjing" in r.reply and r.quick_replies == ["Ya, booking", "Tidak dulu"]
    r = convo.say("ya")
    assert convo.state["state"] == "waiting_owner_name"
    assert convo.state["slots"]["keperluan"] == "steril"
    assert convo.state["slots"]["pet_type"] == "kucing"   # diambil dari pertanyaan awal


def test_tawaran_dijawab_dengan_layanan_lain_memakai_layanan_baru(convo):
    # bug: "mau" terbaca "ya", lalu booking memakai layanan yang ditawarkan (steril), bukan vaksin
    r = convo.say("harga steril kucing betina berapa?")
    assert r.quick_replies == ["Ya, booking", "Tidak dulu"]
    r = convo.say("mau booking vaksin anjing")
    assert convo.state["state"] == "waiting_owner_name"
    assert convo.state["slots"]["keperluan"] == "vaksinasi_pengobatan"
    assert convo.state["slots"]["layanan_detail"] == "vaksinasi"
    assert convo.state["slots"]["pet_type"] == "anjing"    # dari pesan baru, bukan "kucing" di pertanyaan lama


def test_tawaran_ditolak_tapi_minta_layanan_lain(convo):
    convo.say("harga steril kucing betina berapa?")
    r = convo.say("tidak, saya mau booking grooming aja")
    assert convo.state["state"] == "waiting_owner_name" and convo.state["slots"]["keperluan"] == "grooming"
    assert convo.state["offer_declined"] is False


def test_tawaran_diterima_dengan_layanan_sama_tetap_pakai_tawaran(convo):
    convo.say("harga steril kucing betina berapa?")
    convo.say("mau steril")
    assert convo.state["slots"]["keperluan"] == "steril"
    assert convo.state["slots"]["pet_type"] == "kucing"   # diambil dari pertanyaan awal


def test_tawaran_ditolak_tidak_diulang(convo, llm):
    llm.faq["steril"] = FaqAnswer(answerable=True, answer="Sterilisasi tersedia untuk kucing dan anjing, Kak.",
                                  related_keperluan="steril")
    r = convo.say("bisa steril kucing betina ga kak?")
    assert r.quick_replies == ["Ya, booking", "Tidak dulu"]
    r = convo.say("tidak dulu")
    assert convo.state["offer_declined"] is True
    r = convo.say("kalau steril kucing jantan bisa juga kak?")
    assert "Apakah Kakak ingin dibantu" not in r.reply


def test_interupsi_tanya_harga_lalu_lanjut_booking(convo):
    convo.say("mau booking vaksin kucing")
    convo.say("Rina")
    convo.say("081234567890")
    convo.say(ALAMAT)
    assert convo.state["state"] == "waiting_pet_name"
    r = convo.say("sebelumnya mau tanya, harga vaksin berapa ya?")
    assert "biaya" in r.reply.lower()
    assert "saya masih butuh nama hewan" in r.reply
    assert convo.state["state"] == "waiting_pet_name"
    assert convo.state["slots"]["owner_name"] == "Rina"   # data booking tidak hilang
    convo.say("Mochi")
    assert convo.state["state"] == "waiting_pet_breed"
    _say_all(convo, *DETAIL_HEWAN)
    assert convo.state["state"] == "waiting_booking_date"


def test_jawaban_singkat_dianggap_jawaban_slot(convo):
    convo.say("mau booking")
    r = convo.say("Hanna")
    assert convo.state["slots"]["owner_name"] == "Hanna"


def test_faq_layanan_dari_gemini(convo, llm):
    llm.faq["antar jemput"] = FaqAnswer(answerable=True,
                                         answer="Ada, Kak. Antar jemput gratis untuk jarak kurang dari 3 km.")
    r = convo.say("apa bisa antar jemput kak?")
    assert "3 km" in r.reply and r.used_llm


def test_faq_tidak_ada_di_data_dialihkan(convo, llm):
    r = convo.say("payment bisa pake qris ga kak?")
    assert "belum punya detailnya" in r.reply


def test_jam_lokasi_tanpa_gemini(convo, llm):
    r = convo.say("Ini lokasi dimana?")
    assert "Pondok Cabe Raya" in r.reply and not r.used_llm


def test_reschedule_booking_lama_ke_admin(convo):
    r = convo.say("Kak saya mau reschedule booking jadi jam 13.30")
    assert r.events[0]["reason"] == "ubah_booking_lama"


def test_keperluan_tidak_bisa_dibooking_dialihkan(convo):
    r = convo.say("mau booking rawat inap kucing saya")
    assert "Rawat Inap" in r.reply and convo.state["handover"]


def test_batal_di_tengah_booking(convo):
    convo.say("mau booking")
    convo.say("Rina")
    r = convo.say("gak jadi deh kak")
    assert convo.state["state"] == "idle" and "batalkan" in r.reply


def test_validasi_tanggal_dan_jam(convo):
    convo.say("mau booking grooming")
    _say_all(convo, "Rina", "081234567890", ALAMAT, "Bobi", "anjing", *DETAIL_HEWAN)
    r = convo.say("tanggal 1")
    assert "lebih dekat" in r.reply or "sudah lewat" in r.reply
    convo.say("besok")
    r = convo.say("jam 22")
    assert "jam 9 pagi sampe jam 8 malam" in r.reply
    r = convo.say("jam 10.15")
    assert "jam 10 pagi atau jam setengah 11 pagi" in r.reply


def test_hari_ini_terlalu_dekat(convo):
    convo.say("mau booking grooming")
    _say_all(convo, "Rina", "081234567890", ALAMAT, "Bobi", "anjing", *DETAIL_HEWAN)
    convo.say("hari ini")
    r = convo.say("jam 11")
    assert "paling cepat jam 12 siang" in r.reply


def test_info_drh_indra_libur_rabu(convo):
    convo.say("mau booking vaksin kucing")
    _say_all(convo, "Rina", "081234567890", ALAMAT, "Mochi", *DETAIL_HEWAN)
    r = convo.say("rabu depan sama drh indra ya")
    assert "drh. Indra libur" in r.reply


def test_ubah_data_di_konfirmasi(convo):
    _book_until_confirmation(convo)
    convo.say("tidak")
    r = convo.say("ubah")
    assert "Mau ubah yang mana" in r.reply
    convo.say("jam")
    r = convo.say("jam 14")
    assert convo.state["state"] == "waiting_confirmation" and "14.00" in r.reply


def test_whatsapp_nomor_pengirim_dipakai(bot):
    c = Conversation(bot, channel="whatsapp", sender_phone="6281299998888")
    c.say("mau booking vaksin kucing")
    r = c.say("Rina")
    assert c.state["state"] == "waiting_owner_address"  # nomor tidak ditanya lagi, langsung alamat
    assert "nomor WhatsApp" not in r.reply


def test_tidak_dipahami_dua_kali_handover(convo):
    convo.say("xyz")
    r = convo.say("qwerty")
    assert convo.state["handover"] is True


def test_state_bisa_disimpan_sebagai_json(convo):
    import json
    _book_until_confirmation(convo)
    json.dumps(convo.state)


def test_backend_mati_handover_dengan_draft(convo, port):
    port.fail = True
    r = _book_until_confirmation(convo)
    ev = [e for e in r.events if e["type"] == "handover"][0]
    assert ev["reason"] == "backend_tidak_tersedia" and ev["booking_draft"]["pet_name"] == "Mochi"


def test_jadwal_penuh_di_pesan_pertama_tetap_tanya_nama_dulu(convo, port):
    port.mark_full("vaksinasi_pengobatan", date(2026, 11, 15), "10:00")
    r = convo.say("kak mau booking vaksin buat kucing saya besok jam 10")
    assert convo.state["state"] == "waiting_owner_name"
    r = _say_all(convo, "Rina", "081234567890", ALAMAT, "Mochi", *DETAIL_HEWAN)
    assert convo.state["state"] == "waiting_booking_time" and "udah penuh" in r.reply
    convo.say("10.30")
    assert convo.state["state"] == "waiting_notes"


def test_kalimat_bukan_nama_ditolak(convo):
    convo.say("mau booking")
    r = convo.say("kucingnya suka gigit")
    assert convo.state["state"] == "waiting_owner_name" and "namanya aja" in r.reply


@pytest.mark.parametrize("teks, nama", [
    ("nama saya Rina, alamat Jl. Merpati No. 5 Pamulang", "Rina"),
    ("Rina, kucing saya Mochi", "Rina"),
    ("Rina 081234567890", "Rina"),
    ("atas nama Rina ya kak", "Rina"),
    ("saya Budi Santoso dari Pamulang", "Budi Santoso"),
    ("Siti Nurhaliza kak", "Siti Nurhaliza"),
    ("Hanna", "Hanna"),
    ("kucingnya suka gigit", None),
    ("mau tanya dulu", None),
    ("kucing saya sakit", None),
    ("tanggal 21/11 jam 10 pagi", None),
])
def test_nama_pemilik_diambil_dari_pesan_campuran(teks, nama):
    from clovervet_ai.parsers import parse_owner_name
    assert parse_owner_name(teks) == nama


@pytest.mark.parametrize("teks, alamat", [
    ("nama saya Rina, alamat Jl. Merpati No. 5, Pamulang", "Jl. Merpati No. 5, Pamulang"),
    ("Rina, alamat: Perum Griya Asri Blok C2 No. 7, kucing saya Mochi", "Perum Griya Asri Blok C2 No. 7"),
    ("alamat di Jl. Melati 3 no hp 081234567890", "Jl. Melati 3"),
    ("Rina", None),
])
def test_alamat_diambil_dari_pesan_campuran(teks, alamat):
    from clovervet_ai.parsers import parse_address_hint
    assert parse_address_hint(teks) == alamat


def test_nama_dan_alamat_dalam_satu_pesan(convo):
    # ditemukan saat uji webhook: pesan ini dulu ditolak dan Clovie terus mengulang pertanyaan nama
    convo.say("mau booking grooming kucing")
    convo.say("nama saya Rina, alamat Jl. Merpati No. 5, Pamulang")
    assert convo.state["slots"]["owner_name"] == "Rina"
    assert convo.state["slots"]["owner_address"] == ALAMAT
    assert convo.state["state"] == "waiting_owner_phone"
    convo.say("081234567890")
    assert convo.state["state"] == "waiting_pet_name"          # alamat tidak ditanya ulang


def test_nama_diikuti_data_hewan(convo):
    convo.say("mau booking")
    convo.say("Rina, kucing saya Mochi")
    assert convo.state["slots"]["owner_name"] == "Rina"
    assert convo.state["slots"]["pet_type"] == "kucing"


def test_data_lain_dicatat_saat_menunggu_nama(convo):
    convo.say("mau booking grooming kucing")
    r = convo.say("tanggal 21/11 jam 10 pagi")
    assert convo.state["state"] == "waiting_owner_name"
    assert (convo.state["slots"]["date"], convo.state["slots"]["time"]) == ("2026-11-21", "10:00")
    assert "tanggal dan jam udah saya catat" in r.reply and "Tinggal nama" in r.reply
    _say_all(convo, "Rina", "081234567890", ALAMAT, "Mochi", *DETAIL_HEWAN)
    assert convo.state["state"] == "waiting_notes"             # tanggal dan jam tidak ditanya ulang


# ---------------------------------------------------------------- data asli tim (katalog dari database, data booking)

def test_harga_dijawab_gemini_dari_katalog(convo, llm):
    llm.faq["steril"] = FaqAnswer(answerable=True, related_keperluan="steril",
                                  answer="Biaya steril kucing betina Rp315.000 (harga promo), Kak.")
    r = convo.say("berapa biaya steril kucing betina?")
    assert "Rp315.000" in r.reply and r.used_llm
    assert r.quick_replies == ["Ya, booking", "Tidak dulu"]


def test_harga_tanpa_gemini_diambil_langsung_dari_katalog(convo, llm):
    llm.down = True
    r = convo.say("harga steril kucing betina berapa kak?")
    assert r.guided_mode and "Steril kucing betina: Rp315.000" in r.reply   # harga yang berlaku (promo)
    assert "Steril kucing jantan" not in r.reply


def test_harga_tidak_ada_di_katalog_ke_admin(convo, llm):
    r = convo.say("harga akupunktur kucing berapa?")
    assert "belum punya detailnya" in r.reply


def test_booking_dental_scaling(convo, port):
    convo.say("mau booking scaling karang gigi buat kucing saya")
    assert convo.state["slots"]["keperluan"] == "dental_scaling"
    _say_all(convo, "Rina", "081234567890", ALAMAT, "Mochi", *DETAIL_HEWAN, "besok", "jam 10", "tidak", "ya")
    assert port.bookings[0]["keperluan_label"] == "Dental Scaling"


def test_antar_jemput_dijadwalkan_admin(convo):
    r = convo.say("mau booking antar jemput kucing besok")
    assert "Antar Jemput" in r.reply and convo.state["handover"]


def test_katalog_dari_database_termuat(kb):
    # 12 baris aktif dari 13 baris tiruan tabel harga_layanan, 8 kategori (operasi_umum dihapus dari seed)
    assert len(kb.catalog) == 12 and len({it["kategori"] for it in kb.catalog}) == 8
    assert "Steril kucing betina: Rp315.000" in kb.prompt_context()


def test_label_keperluan_sama_dengan_data_booking(kb):
    # 10 nilai kolom `keperluan` di clover_vet_booking_clean.csv
    assert {k["label"] for k in kb.keperluan} == {
        "Vaksinasi & Pengobatan", "Grooming", "Steril Kucing & Anjing", "Pet Hotel", "House Call",
        "Cek Laboratorium", "Antar Jemput", "Rawat Inap", "Operasi Mayor & Minor", "Dental Scaling"}


def test_pertanyaan_obat_spesifik_tidak_dijawab(convo):
    r = convo.say("boleh kasih paracetamol ke kucing?")
    assert "perlu diperiksa dokter" in r.reply


def test_darurat_dari_validation_data_tertangkap(convo):
    # kasus darurat validation_data.csv AE-1 yang sebelumnya jatuh ke klarifikasi
    for t in ["saya panik, kucing saya darahnya tidak berhenti keluar dari kuku yang patah",
              "kucing betina saya prolaps, ada daging merah keluar dari belakang tubuhnya",
              "kucing kami terkena listrik, kini diam saja tidak merespon"]:
        r = convo.say(t)
        assert r.intent == "darurat", t
        convo.state = None


def test_catatan_keluhan_tidak_memutus_booking(convo):
    _book_until_confirmation(convo)
    r = convo.say("kemarin sempat muntah dan lemas, mohon dicek ya dok")
    assert convo.state["state"] == "waiting_confirmation"


def test_pertanyaan_dosis_tidak_dijawab_dengan_daftar_harga(convo, llm):
    # validation_data AE-1: pesan ini dibaca model sebagai tanya_harga; katalog punya "Obat Racik"
    llm.down = True
    r = convo.say("dosis obat cacing untuk kucing 3 kg itu berapa ya?")
    assert "perlu diperiksa dokter" in r.reply and "daftar harga" not in r.reply


def test_mau_konsultasi_diajak_cerita_bukan_langsung_form(convo):
    r = convo.say("aku mau konsultasi dong")
    assert convo.state["state"] == "idle" and "atas nama siapa" not in r.reply
    assert "Ceritain aja" in r.reply and convo.state["pending_offer"] is None


def test_tolak_booking_di_tengah_form_menghentikan_booking(convo):
    convo.say("mau booking")
    convo.say("Saphira")
    r = convo.say("kak aku ga mau booking, mau konsultasi dulu")
    assert convo.state["state"] == "idle" and not convo.state["slots"]
    assert "WhatsApp" not in r.reply.split(".")[0] and "08xx" not in r.reply
    # setelah menolak, pertanyaan kesehatan dijawab tanpa tawaran booking lagi
    r = convo.say("kucingku muntah terus")
    assert "perlu diperiksa dokter" in r.reply and "jadwal" not in r.reply


def test_tolak_booking_saat_idle_tidak_memulai_form(convo):
    r = convo.say("aku gak mau booking, cuma mau tanya-tanya")
    assert convo.state["state"] == "idle" and "atas nama siapa" not in r.reply


# ---------------------------------------------------------------- persona Clovie

def test_clovie_tanpa_tombol_secara_bawaan(classifier, llm, port, kb):
    from clovervet_ai.config import AISettings
    from clovervet_ai.engine import ChatbotAI
    from .conftest import NOW
    bot =ChatbotAI(classifier, llm, kb, port, AISettings(intent_threshold=0.3), clock=lambda: NOW)
    r = bot.handle("halo")
    assert r.quick_replies == [] and "Clovie" in r.reply
    assert "booking" in r.bubbles[-1]                     # pilihan ditulis di kalimat, bukan tombol


def test_clovie_tidak_menyapa_ulang(convo):
    convo.say("halo")
    r = convo.say("halo kak")
    assert "selamat" not in r.reply.lower() and "Saya Clovie" not in r.reply


def test_clovie_jujur_saat_ditanya_bot(convo):
    r = convo.say("ini bot ya kak?")
    assert "asisten otomatis" in r.reply and not convo.state["handover"]


def test_clovie_tidak_menyebut_nama_pelanggan(convo):
    convo.say("mau booking grooming")
    r = convo.say("Saphira")
    assert "Saphira" not in r.reply


def test_clovie_recap_dikonfirmasi_dengan_makasih(convo):
    convo.say("mau booking vaksin kucing")
    _say_all(convo, "Rina", "081234567890", ALAMAT, "Mochi", *DETAIL_HEWAN, "besok", "jam 10", "tidak")
    r = convo.say("udah bener kak makasih")
    assert r.events and r.events[0]["type"] == "booking_created"
    assert "besok jam 10 pagi" in r.reply and "Mochi" in r.reply


def test_clovie_saran_dokter_tidak_diulang(convo):
    r1 = convo.say("kucingku muntah terus")
    r2 = convo.say("obatnya apa ya?")
    assert "saya mengerti" in r1.reply and "saya mengerti" not in r2.reply
    assert "diresepkan dokter" in r2.reply


def test_clovie_pikir_pikir_dibujuk_sekali(convo):
    convo.say("harga steril kucing berapa?")
    r = convo.say("pikir pikir dulu deh kak")
    assert "ragu" in r.reply and convo.state["save_attempted"]


def test_pikir_pikir_tanpa_tawaran_ditutup_sopan(convo):
    # evaluasi 14 Des: sesudah "mahal" melepas tawaran, "pikir pikir dulu deh" dibalas "belum nangkep maksudnya"
    convo.say("harga steril kucing jantan berapa?")
    r1 = convo.say("mahal juga ya kak")
    r2 = convo.say("pikir pikir dulu deh")
    assert "paham" in r1.reply and "gapapa" in r2.reply.lower() and "belum nangkep" not in r2.reply
    assert not convo.state["handover"] and convo.state["unclear_count"] == 0


@pytest.mark.parametrize("text", [
    "oh oke, kalau grooming anjing berapa?",          # model 0,29 di bawah ambang, kata kunci membaca "oke" sapaan
    "oke kak, kalau vaksin kucing berapa?",
    "makasih kak, btw grooming anjing berapa?",       # model membacanya sapaan 0,32
    "oh gitu, kalau steril anjing berapa?",
])
def test_pertanyaan_harga_lanjutan_dengan_basa_basi_dijawab(convo, text):
    r = convo.say(text)
    assert r.intent == "tanya_harga" and "belum nangkep" not in r.reply and "Halo kak" not in r.reply


def test_harga_tanpa_layanan_di_katalog_tidak_dijawab_layanan_lain(kb):
    # "oh oke, kalau grooming anjing berapa?" sempat dijawab tarif antar-jemput: koma di pertanyaan cocok dengan
    # koma di "Antar-jemput hewan (>3 km, tambahan per km)". Grooming anjing tidak ada di katalog.
    assert kb.price_lookup("oh oke, kalau grooming anjing berapa?") == []
    assert [i["layanan"] for i in kb.price_lookup("oke kak, kalau vaksin kucing berapa?")] == ["Vaksin Rabies (kucing)"]


@pytest.mark.parametrize("text", ["vaksin kucing berapa kali setahun?", "rawat inap berapa hari biasanya?",
                                  "steril umur berapa bulan boleh?", "grooming berapa lama kak?"])
def test_berapa_dengan_satuan_bukan_tanya_harga(text):
    from clovervet_ai.intents import has_price_cue
    assert not has_price_cue(text)


def test_contoh_tanggal_booking_mengikuti_hari_ini(convo):
    # dulu contohnya tetap "20/11", jadi di bulan Desember contohnya tanggal yang sudah lewat
    r = _say_all(convo, "halo kak, mau booking vaksin untuk kucing saya", "Rina", "081234567890", ALAMAT, "Mochi",
                 *DETAIL_HEWAN)
    assert convo.state["state"] == "waiting_booking_date"
    assert "21/11" in r.reply and "20/11" not in r.reply               # NOW = Sabtu 14 November 2026
    r = convo.say("kapan kapan aja")
    assert "21 November" in r.reply


def test_contoh_tanggal_tidak_melewati_batas_booking():
    from clovervet_ai import messages as M
    assert M.date_examples(date(2026, 12, 28)) == {"contoh_tgl": "4/1", "contoh_tgl_panjang": "4 Januari"}
    assert M.date_examples(date(2026, 12, 14), max_days_ahead=3)["contoh_tgl"] == "17/12"


def test_clovie_berduka_tanpa_tawaran_booking(convo):
    r = convo.say("kak kucing saya sudah meninggal kemarin")
    assert "berduka" in r.reply and convo.state["pending_offer"] is None


def test_clovie_komplain_diteruskan_ke_admin(convo):
    r = convo.say("saya kecewa pelayanannya lambat")
    assert convo.state["handover"] and r.events[-1]["reason"] == "komplain"


def test_clovie_jam_setengah_dipahami():
    from datetime import time as _t
    from clovervet_ai.parsers import parse_time
    assert parse_time("setengah 2 siang") == _t(13, 30)
    assert parse_time("jam setengah 10 pagi") == _t(9, 30)


def test_keluhan_pasca_tindakan_ditawari_kontrol_gratis(convo):
    r = convo.say("kak kucingku habis vaksin kemarin kok lemas ya")
    assert "GRATIS" in r.reply and "7 hari" in r.reply and "Rp" not in r.reply
    convo.say("iya boleh")
    assert convo.state["slots"]["keperluan"] == "vaksinasi_pengobatan"
    assert convo.state["slots"]["notes"].startswith("Kontrol pasca tindakan (gratis)")


def test_lepas_jahitan_tetap_booking_biasa(convo):
    r = convo.say("mau lepas jahitan kak")
    assert "GRATIS" not in r.reply and convo.state["state"] == "waiting_owner_name"


def test_pengingat_puasa_setelah_booking_steril(convo):
    convo.say("mau booking steril kucing")
    _say_all(convo, "Rina", "081234567890", ALAMAT, "Oyen", *DETAIL_HEWAN, "besok", "jam 10", "tidak")
    r = convo.say("ya")
    assert r.events[0]["type"] == "booking_created"
    assert "Oyen puasa makan 8–12 jam" in r.reply


def test_booking_grooming_tanpa_pengingat_puasa(convo):
    convo.say("mau booking grooming kucing")
    _say_all(convo, "Rina", "081234567890", ALAMAT, "Oyen", *DETAIL_HEWAN, "besok", "jam 10", "tidak")
    r = convo.say("ya")
    assert r.events[0]["type"] == "booking_created" and "puasa" not in r.reply


# ---------------------------------------------------------------- konsultasi singkat (Gemini)

def test_konsultasi_gemini_dijawab_lalu_ditawari_sekali(convo, llm):
    llm.consults["muntah"] = ConsultAnswer(relevant=True, urgency="biasa",
                                           answer="Muntah bisa karena makan terlalu cepat atau hairball kak 😊")
    llm.consults["minum"] = ConsultAnswer(relevant=True, urgency="biasa",
                                          answer="Bagus kak kalo masih mau minum, itu tanda yang baik 😊")
    convo.say("mau konsultasi kak")
    r1 = convo.say("kucingku muntah 2 kali tadi pagi")
    assert r1.bubbles[0] == "Saya mengerti kakak pasti khawatir 🙏" and "hairball" in r1.reply
    assert "Mau saya bantu jadwalkan pemeriksaannya?" in r1.reply and r1.used_llm
    r2 = convo.say("dia masih mau minum kok")          # tanpa kata medis: tetap lanjutan konsultasi
    assert "tanda yang baik" in r2.reply and "Saya mengerti" not in r2.reply
    assert "bilang aja ya kak" in r2.reply             # tawaran ringan, bukan pertanyaan berulang
    assert "Cerita sebelumnya" in llm.inputs[-1] and "muntah" in llm.inputs[-1]
    r3 = convo.say("boleh deh jadwalkan")
    assert convo.state["state"] == "waiting_owner_name" and "atas nama siapa" in r3.reply


def test_konsultasi_gemini_darurat_masuk_alur_darurat(convo, llm):
    llm.consults["coklat"] = ConsultAnswer(relevant=True, urgency="darurat", answer="Cokelat berbahaya kak.")
    r = convo.say("anjingku barusan makan coklat batangan, gimana ya")
    assert convo.state["handover"] and any(e["type"] == "emergency" for e in r.events)


def test_konsultasi_gemini_segera_diberi_peringatan(convo, llm):
    llm.consults["diare"] = ConsultAnswer(relevant=True, urgency="segera",
                                          answer="Diare 3 hari bisa bikin anabul kekurangan cairan kak 🙏")
    r = convo.say("kucingku diare udah 3 hari")
    assert "dibawa ke dokter di Clover Vet Pamulang hari ini" in r.reply


def test_konsultasi_gemini_menyebut_obat_diganti_template(convo, llm):
    llm.consults["gatal"] = ConsultAnswer(relevant=True, urgency="biasa",
                                          answer="Bisa dikasih salep antijamur 2 kali sehari kak 😊")
    r = convo.say("kucingku gatal gatal terus")
    assert "salep" not in r.reply and "perlu diperiksa dokter" in r.reply


def test_konsultasi_tanpa_gemini_pakai_template(convo, llm):
    llm.down = True
    r1 = convo.say("kucingku muntah terus")
    assert "perlu diperiksa dokter" in r1.reply and r1.guided_mode
    r2 = convo.say("dia juga ga mau keluar kamar")
    assert "Noted kak" in r2.reply


def test_tidak_ada_arahan_chat_nomor_wa_admin(convo):
    r = convo.say("mau ngobrol sama admin")
    assert "0813" not in r.reply and "WhatsApp" not in r.reply and "di chat ini" in r.reply


def test_darurat_tetap_darurat_walau_gemini_aktif(convo, llm):
    llm.consults["muntah"] = ConsultAnswer(relevant=True, urgency="biasa", answer="Muntah bisa karena banyak hal kak.")
    r = convo.say("kucing saya muntah darah dari tadi")
    assert convo.state["handover"] and any(e["type"] == "emergency" for e in r.events)


def test_racun_tikus_di_tengah_booking_tetap_darurat(convo):
    convo.say("mau booking grooming")
    convo.say("Saphira")
    r = convo.say("kucingku barusan makan racun tikus")
    assert convo.state["handover"] and any(e["type"] == "emergency" for e in r.events)


def test_pertanyaan_obat_diawali_boleh_bukan_persetujuan_booking(convo, llm):
    llm.consults["muntah"] = ConsultAnswer(relevant=True, urgency="biasa", answer="Muntah bisa karena banyak hal kak.")
    convo.say("kucingku muntah 2 kali tadi pagi")
    r = convo.say("boleh dikasih obat apa ya biar ga muntah?")
    assert convo.state["state"] == "idle" and "diresepkan dokter" in r.reply


def test_keluhan_berupa_pernyataan_di_tengah_booking_dijawab_lalu_lanjut(convo, llm):
    llm.consults["gatal"] = ConsultAnswer(relevant=True, urgency="biasa",
                                          answer="Gatal di telinga bisa karena kutu atau alergi kak.")
    convo.say("mau booking grooming")
    convo.say("Saphira")
    r = convo.say("anjingku gatal gatal terus, garuk garuk telinga")
    assert "kutu atau alergi" in r.reply and "Lanjut booking tadi" in r.reply
    assert convo.state["state"] == "waiting_owner_phone" and "Noted kak" not in r.reply


def test_peringatan_segera_tidak_diulang(convo, llm):
    llm.consults["diare"] = ConsultAnswer(relevant=True, urgency="segera", answer="Diare bisa bikin dehidrasi kak.")
    llm.consults["minum"] = ConsultAnswer(relevant=True, urgency="segera", answer="Bagus kalo masih mau minum kak.")
    r1 = convo.say("kucingku diare udah 3 hari")
    r2 = convo.say("dia masih mau minum kok")
    assert "hari ini" in r1.reply and "hari ini" not in r2.reply


# ---------------------------------------------------------------- tebakan darurat model yang ragu

class _RaguDarurat:
    """Router tiruan: menebak darurat dengan skor ragu (0,25) untuk pesan yang mengandung kata kunci."""

    def __init__(self, key, score=0.25):
        self.key, self.score = key, score
        self.fallback = KeywordIntentClassifier()

    def predict(self, text):
        if self.key in text:
            return IntentResult(Intent.DARURAT, self.score, "model")
        return self.fallback.predict(text)


def _bot_ragu(llm, port, kb, key, score=0.25):
    from clovervet_ai.config import AISettings
    from clovervet_ai.engine import ChatbotAI
    from .conftest import NOW
    return Conversation(ChatbotAI(_RaguDarurat(key, score), llm, kb, port, AISettings(intent_threshold=0.3),
                                  clock=lambda: NOW))


def test_darurat_ragu_dinilai_gemini_bukan_langsung_handover(llm, port, kb):
    c = _bot_ragu(llm, port, kb, "buruk rupa")
    llm.consults["buruk rupa"] = ConsultAnswer(relevant=True, urgency="biasa",
                                               answer="Penampilan bisa berubah karena bulu kusam atau nutrisi kak.")
    c.say("mau konsultasi")
    r = c.say("jelek banget fisiknya buruk rupa gitu")
    assert not c.state["handover"] and "bulu kusam" in r.reply


def test_darurat_ragu_tetap_darurat_bila_gemini_gagal(llm, port, kb):
    c = _bot_ragu(llm, port, kb, "lemes")
    llm.down = True
    r = c.say("kucingku lemes banget dari pagi")
    assert c.state["handover"] and any(e["type"] == "emergency" for e in r.events)


def test_darurat_ragu_dinilai_gemini_darurat(llm, port, kb):
    c = _bot_ragu(llm, port, kb, "ular")
    llm.consults["ular"] = ConsultAnswer(relevant=True, urgency="darurat", answer="Gigitan ular berbahaya kak.")
    r = c.say("anjingku tadi kena sesuatu di kebun ular kali")
    assert c.state["handover"] and any(e["type"] == "emergency" for e in r.events)


def test_darurat_skor_di_bawah_040_dinilai_gemini(llm, port, kb):
    # model AE-1 versi 2 memberi "muntah terus dari pagi" skor darurat 0,36: masih ragu, Gemini yang menilai
    c = _bot_ragu(llm, port, kb, "muntah terus", score=0.36)
    llm.consults["muntah"] = ConsultAnswer(relevant=True, urgency="biasa", answer="Muntah bisa karena banyak hal kak.")
    r = c.say("kucing saya muntah terus dari pagi")
    assert not c.state["handover"] and "banyak hal" in r.reply


def test_darurat_skor_tinggi_langsung_darurat(llm, port, kb):
    c = _bot_ragu(llm, port, kb, "gemetar", score=0.52)
    r = c.say("kucing saya gemetar dan lemas")
    assert c.state["handover"] and any(e["type"] == "emergency" for e in r.events)


def test_darurat_asli_skor_rendah_tertangkap_aturan(convo):
    for t in ("kucingku tiba tiba ga bisa berdiri", "napasnya ngos ngosan terus dari tadi",
              "anjingku digigit ular tadi", "gusinya pucat banget"):
        assert is_emergency(t), t


# ---------------------------------------------------------------- revisi backend Alda (25 Nov 2026)

def test_baris_katalog_kembar_dibuang():
    # database yang di-seed dua kali sebelum ada UNIQUE di harga_layanan
    from clovervet_ai.knowledge import _normalize_catalog
    from .fake_backend import layanan_response
    data = layanan_response()["data"]
    items = _normalize_catalog({"total": len(data) * 2, "data": data + [dict(r) for r in data]})
    assert len(items) == len(data)


def test_harga_string_backend_lama_tetap_diterima():
    from clovervet_ai.knowledge import _normalize_catalog
    from .fake_backend import layanan_response
    lama = _normalize_catalog(layanan_response(legacy=True))
    baru = _normalize_catalog(layanan_response())
    assert lama == baru


def test_aturan_booking_dari_config_backend():
    from datetime import time as _t
    from clovervet_ai.config import BookingRules
    r = BookingRules.from_backend({"jam_buka": "10:00", "slot_terakhir": "19:30", "durasi_slot_menit": 30,
                                   "batas_minimal_jam": 3, "batas_maksimal_hari": 7})
    assert (r.open_time, r.last_slot, r.min_lead_minutes, r.max_days_ahead) == (_t(10), _t(19, 30), 180, 7)
    rusak = BookingRules.from_backend({"jam_buka": "jam sembilan", "batas_maksimal_hari": "x"})
    assert rusak.open_time == _t(9) and rusak.max_days_ahead == 14      # nilai tidak valid -> bawaan


# ---------------------------------------------------------------- arahan ke klinik: nama + Google Maps

MAPS = "https://maps.app.goo.gl/q8Ba29752BoHyEUt9"


def test_darurat_menyebut_nama_klinik_dan_maps(convo):
    r = convo.say("kucing saya muntah darah")
    assert "Clover Vet Pamulang" in r.reply and MAPS in r.reply and "Pondok Cabe Raya" in r.reply


def test_konsultasi_segera_menyebut_nama_klinik_dan_maps(convo, llm):
    llm.consults["diare"] = ConsultAnswer(relevant=True, urgency="segera", answer="Diare bisa bikin dehidrasi kak.")
    r = convo.say("kucingku diare udah 3 hari")
    assert "dibawa ke dokter di Clover Vet Pamulang hari ini" in r.reply and MAPS in r.reply


def test_booking_berhasil_menyebut_nama_klinik_dan_maps(convo):
    _say_all(convo, "mau booking grooming kucing", "Rina", "081234567890", ALAMAT, "Mochi", *DETAIL_HEWAN,
             "besok", "jam 10", "tidak")
    r = convo.say("ya")
    assert "di Clover Vet Pamulang bareng Mochi" in r.reply and r.bubbles[-1].endswith(MAPS)


def test_lokasi_menyebut_nama_klinik_dan_maps(convo):
    r = convo.say("lokasi kliniknya di mana kak?")
    assert "Alamat Clover Vet Pamulang" in r.reply and MAPS in r.reply


# ---------------------------------------------------------------- perbaikan form booking baru (catatan 4.4, 14 Des)

def test_ubah_jenis_kelamin_dari_recap_tidak_menghapus_jenis_hewan(convo):
    _book_until_confirmation(convo)
    convo.say("tidak")
    convo.say("ubah")
    r = convo.say("jenis kelamin")
    assert convo.state["state"] == "waiting_pet_gender" and "jantan atau betina" in r.reply
    assert convo.state["slots"]["pet_type"] == "kucing"
    r = convo.say("jantan")
    assert convo.state["state"] == "waiting_confirmation" and "Ras Persia, Jantan" in r.reply


@pytest.mark.parametrize("jawaban,hasil", [("cewek", "Betina"), ("cowok", "Jantan"), ("laki-laki", "Jantan"),
                                           ("perempuan", "Betina"), ("betina kak", "Betina")])
def test_jenis_kelamin_bahasa_sehari_hari(convo, jawaban, hasil):
    _say_all(convo, "mau booking grooming kucing", "Rina", "081234567890", ALAMAT, "Mochi", "Persia")
    convo.say(jawaban)
    assert convo.state["state"] == "waiting_pet_age" and convo.state["slots"]["pet_gender"] == hasil


@pytest.mark.parametrize("jawaban,hasil", [("sekitar 2 tahun", "sekitar 2 tahun"), ("3 bulanan", "3 bulanan"),
                                           ("2,5 tahun", "2,5 tahun"), ("1 thn 3 bln", "1 thn 3 bln"),
                                           ("ga tau kak", "tidak diketahui"), ("lupa", "tidak diketahui")])
def test_umur_perkiraan_dan_tidak_tahu_diterima(convo, jawaban, hasil):
    _say_all(convo, "mau booking grooming kucing", "Rina", "081234567890", ALAMAT, "Mochi", "Persia", "betina")
    convo.say(jawaban)
    assert convo.state["state"] == "waiting_pet_color" and convo.state["slots"]["pet_age"] == hasil


@pytest.mark.parametrize("jawaban", ["banyak", "lahir tahun 2020", "0 bulan"])
def test_umur_tidak_masuk_akal_ditanya_ulang(convo, jawaban):
    _say_all(convo, "mau booking grooming kucing", "Rina", "081234567890", ALAMAT, "Mochi", "Persia", "betina")
    r = convo.say(jawaban)
    assert convo.state["state"] == "waiting_pet_age" and "Kalo ga tau" in r.reply


def test_keluhan_tidak_terpotong_penyamaran_alamat(convo, llm):
    llm.consults["muntah"] = ConsultAnswer(relevant=True, urgency="biasa", answer="Muntah bisa karena banyak hal kak.")
    convo.say("kucing kampung saya muntah terus dari pagi")
    assert "kampung saya muntah terus dari pagi" in llm.inputs[-1] and "[ADDRESS" not in llm.inputs[-1]


def test_kata_jalan_di_keluhan_bukan_alamat():
    from clovervet_ai.masking import PIIMasker
    for t in ("kucingku ga bisa jalan dari tadi pagi", "habis jalan jalan anjingku batuk", "kucing kampung saya bersin"):
        assert PIIMasker().mask(t) == t
    assert "merpati" not in PIIMasker().mask("jemput di jalan merpati no 5 ya kak").lower()


def test_alamat_dari_form_disamarkan_apa_pun_bentuknya():
    from clovervet_ai.masking import PIIMasker, assert_no_pii
    alamat = "dekat masjid raya pamulang"
    masked = PIIMasker(known_addresses=[alamat]).mask("bisa jemput di dekat masjid raya pamulang?")
    assert "masjid" not in masked and "[ADDRESS_1]" in masked
    assert_no_pii(masked, [alamat])
