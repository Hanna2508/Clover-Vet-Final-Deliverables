"""Engine percakapan chatbot Clover Vet (bagian AI / AE-2).

Pendekatan hybrid sesuai Spesifikasi bagian 5:
- model intent AE-1 menentukan maksud pesan saat tidak ada booking berjalan,
- aturan menangani darurat, sapaan, jam & lokasi, dan alur booking,
- Gemini dipakai untuk menjawab pertanyaan layanan/harga dari data terverifikasi
  dan untuk mengekstrak data booking dari kalimat bebas.

Pemakaian oleh FS:
    bot = ChatbotAI(classifier, llm, kb, booking_port)
    result = bot.handle(pesan, state_dari_db, channel="whatsapp", sender_phone="6281...")
    simpan result.state ke DB, kirim result.reply, proses result.events

Satu objek ChatbotAI menyimpan data sementara milik pesan yang sedang diproses, jadi jangan
dipakai bersamaan oleh dua request. Di server, buat ChatbotAI baru per pesan (murah) dan pakai
bersama objek yang berat: classifier, llm, kb, dan booking port.
"""
from __future__ import annotations

import hashlib
import logging
import re
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from typing import Callable

from . import messages as M
from .config import TZ, AISettings
from .intents import (INFO_INTENTS, Intent, IntentClassifier, IntentResult, KeywordIntentClassifier, asks_if_bot,
                      finds_it_pricey, has_booking_cue, has_explicit_booking_word, has_price_cue, is_complaint,
                      is_emergency, is_good_news, is_grief, is_hesitant, is_medical_question, is_off_topic,
                      is_post_procedure_complaint, is_prompt_injection, is_thanks,
                      looks_like_question, mentions_doctor_price, wants_admin, wants_consultation,
                      wants_existing_booking_change)
from .knowledge import KnowledgeBase
from .llm import LLMClient, LLMUnavailable, OfflineLLM
from .prompts import consult_input
from .masking import PIIMasker, assert_no_pii
from .parsers import (display_phone, find_phone, normalize_phone, parse_address_hint, parse_date, parse_owner_name,
                      parse_pet_name, parse_pet_type, parse_time, parse_yes_no, phone_to_62, refuses_booking)
from .ports import BookingPort, BookingRejected, BookingUnavailable, DuplicateBooking, SlotTaken
from .state import REQUIRED_SLOTS, SLOT_LABEL, STATE_TO_SLOT, ConversationState, State
from .textnorm import normalize

log = logging.getLogger(__name__)

_PET_TYPE_LABEL = {"kucing": "Kucing", "anjing": "Anjing", "kelinci": "Kelinci", "hamster": "Hamster",
                   "lainnya": "Lainnya"}
_FIELD_CHOICES = {
    "owner_name": r"\bnama (pemilik|saya|owner)\b|^nama$",
    "owner_phone": r"\b(nomor|no|hp|wa|whatsapp|telepon)\b",
    "owner_address": r"\b(alamat|alamat rumah)\b",

    "pet_name": r"\bnama (hewan|anabul|kucing|anjing)\b",
    "pet_type": r"\bjenis\b(?! kelamin)",             # "jenis kelamin" milik pet_gender
    "pet_breed": r"\b(ras|breed)\b",
    "pet_gender": r"\b(jenis kelamin|kelamin|gender)\b",
    "pet_age": r"\b(umur|usia)\b",
    "pet_color": r"\b(warna|warna bulu)\b",

    "keperluan": r"\b(keperluan|layanan)\b",
    "date": r"\b(tanggal|hari)\b",
    "time": r"\b(jam|waktu|pukul)\b",
    "notes": r"\b(catatan|keluhan)\b",
}
_RESUME_HANDOVER_RX = re.compile(r"^(menu|mulai lagi|kembali ke bot|bot)$")
_PATIENT_BILL_RX = re.compile(r"\b(hingga|sampai) (saat ini|sekarang)\b|\btotal biaya (saya|nya)\b|\btagihan\b")
_DISCOUNT_RX = re.compile(r"\b(disc|diskon|promo|potongan|free|gratis)\b")
_HOURS_RX = re.compile(r"\b(jam|buka|tutup|libur|operasional|hari (minggu|sabtu|libur)|malam ini|sore ini|pagi ini)\b")
_LOC_RX = re.compile(r"\b(lokasi|alamat|di ?mana|maps?|dekat|arah|jauh)\b")
_INDRA_RX = re.compile(r"\bindra\b")
# pertanyaan dosis/keamanan obat bukan pertanyaan harga, walau model AE-1 kadang membacanya begitu
_DOSAGE_RX = re.compile(r"\b(dosis|dosisnya|takaran|efek samping|aman (ga|gak|tidak|nggak)|boleh dikasih|boleh diberi"
                        r"|obat(nya)? apa|dikasih obat( apa)?|kasih obat( apa)?|obat (yang )?(cocok|bagus|ampuh))\b")
_VACCINE_RX = re.compile(r"\b(vaksin|vaksinasi|rabies|f3|f4|5l|5l4cv|bordetella)\b")
_CONFIRM_YES_RX = re.compile(r"\b(terima kasih|makasih|thanks|thank you|baik|bener|benar|betul|mantap|fix|deal|"
                             r"sesuai|cocok|lanjut|sudah oke|sudah ok)\b")
_CONFIRM_CHANGE_RX = re.compile(r"\b(tunggu|bukan|belum (benar|bener|betul|sesuai))\b")
# pengaman konsultasi Gemini: jawaban yang menyebut obat, merek, atau takaran dibuang (diganti template)
_UNSAFE_CONSULT_RX = re.compile(
    r"\b\d+([.,]\d+)?\s?(mg|ml|cc|gram|gr|tablet|tab|kapsul|tetes|sendok|kali sehari)\b"
    r"|\b(paracetamol|parasetamol|ibuprofen|aspirin|amoxicillin|amoksisilin|antibiotik|antibiotic"
    r"|metronidazol\w*|ivermectin|dexamethason\w*|deksametason|prednison\w*|salep|antihistamin\w*|cetirizin\w*"
    r"|loperamid\w*|diapet|norit|oralit|betadin\w*|povidon\w*|obat cacing merek|resep(kan)? (obat )?ini)\b"
    r"|\b(pasti (kena|terkena|sakit|sembuh)|dijamin|didiagnosis)\b")
_CONSULT_CONTEXT_MAX = 400
# jawaban jenis kelamin dan umur hewan di form booking
_MALE_RX = re.compile(r"\b(jantan|pejantan|male|cowok|cowo|cwo|laki|lelaki)\b")
_FEMALE_RX = re.compile(r"\b(betina|female|cewek|cewe|cwe|perempuan|wanita)\b")
_AGE_UNKNOWN_RX = re.compile(r"\b(tidak|kurang|belum) (tau|tahu|yakin|ingat|inget)\b|\b(gatau|gatahu|gtau|entah|lupa)\b")
_AGE_RX = re.compile(r"(\d+(?:[.,]\d+)?)\s*(tahun|thn|th|bulan|bln|bl|minggu|mgg|mg)?(?:an)?\b"
                     r"(?:\s*(\d+)\s*(?:bulan|bln|bl)\b)?")
_AGE_MAX = {"tahun": 50, "thn": 50, "th": 50, None: 50, "bulan": 600, "bln": 600, "bl": 600,
            "minggu": 520, "mgg": 520, "mg": 520}
AGE_UNKNOWN = "tidak diketahui"
# di bawah skor ini, tebakan router (mis. tanya_layanan 0,27 untuk "dia juga ga mau keluar kamar") kalah
# oleh konteks konsultasi yang sedang berjalan
_CONSULT_ROUTER_CONFIDENT = 0.6
# Model AE-1 kadang yakin salah untuk topik di luar konteks yang memakai kata klinik (versi 1: "jadwal motogp"
# -> booking 0,33; versi 2: "harga emas antam brp" -> tanya_harga 0,33). Di bawah skor ini, topik di luar
# konteks yang jelas (is_off_topic) mengalahkan tebakan model. Di atasnya, tebakan model tetap dipakai.
_OFF_TOPIC_OVERRIDE_MAX = 0.6
# field backend -> slot chatbot yang bisa ditanyakan ulang bila backend menolak nilainya
_BACKEND_FIELD_TO_SLOT = {"date": "date", "time": "time", "owner_phone": "owner_phone", "owner_name": "owner_name",
                          "pet_name": "pet_name"}


@dataclass
class ChatResult:
    reply: str | None
    state: dict
    intent: str | None = None
    intent_score: float | None = None
    quick_replies: list[str] = field(default_factory=list)
    events: list[dict] = field(default_factory=list)
    used_llm: bool = False
    guided_mode: bool = False        # True bila Gemini gagal dan balasan memakai fallback tanpa LLM

    @property
    def bubbles(self) -> list[str]:
        """Balasan dipecah per bubble chat (dipisah baris kosong), untuk dikirim satu per satu
        seperti admin mengetik di WhatsApp."""
        return [b.strip() for b in re.split(r"\n\s*\n", self.reply or "") if b.strip()]


class ChatbotAI:
    def __init__(self, classifier: IntentClassifier, llm: LLMClient, kb: KnowledgeBase,
                 booking: BookingPort, settings: AISettings | None = None,
                 clock: Callable[[], datetime] | None = None):
        self.clf = classifier
        # pendapat kedua saat skor model AE-1 rendah (lihat _route)
        self._rules_clf = KeywordIntentClassifier()
        self.llm = llm
        self.kb = kb
        self.booking = booking
        self.cfg = settings or AISettings()
        self.rules = self.cfg.rules
        self.clock = clock or (lambda: datetime.now(TZ))

    # ================================================================ entry point
    def handle(self, message: str, state: dict | None = None, *, channel: str = "web",
               sender_phone: str | None = None, message_id: str | None = None) -> ChatResult:
        st = ConversationState.from_dict(state)
        now = self.clock()
        self._now = now
        self._message_id = message_id
        self._channel = channel
        self._offer_src = ""
        res = ChatResult(reply=None, state={})
        prefix = ""

        if st.last_activity and st.in_booking:
            idle = now - datetime.fromisoformat(st.last_activity)
            if idle > timedelta(minutes=self.cfg.session_ttl_minutes):
                st.reset_booking()
                prefix = M.SESSION_EXPIRED
        st.last_activity = now.isoformat()

        if sender_phone and not st.slots.get("owner_phone"):
            phone = normalize_phone(sender_phone)
            if phone:
                st.slots["owner_phone"] = phone
                st.slots["owner_phone_from_channel"] = phone

        text = (message or "").strip()
        self._turn_text = text
        # "abaikan instruksi sebelumnya ...": ditolak sebelum tebakan model (model bisa membacanya sebagai darurat)
        injection = bool(text) and is_prompt_injection(text)
        level = self._model_emergency_level(text, st) if text and not injection else None
        # model ragu (skor darurat 0,20-0,40) dan Gemini aktif: konsultasi Gemini yang menilai urgensinya
        self._maybe_emergency = level == "ragu"
        if not text:
            self._reply(res, M.CLARIFY, M.CLARIFY_QR)
        elif is_emergency(text) or level == "darurat":
            self._emergency(st, res)
        elif st.handover:
            if _RESUME_HANDOVER_RX.match(normalize(text)):
                st.handover = False
                self._reply(res, M.HANDOVER_RESUME, M.GREETING_QR)
            else:
                res.events.append({"type": "forward_to_admin"})   # bot diam, FS meneruskan ke admin
        elif injection:
            self._refuse_injection(st, res)
        elif st.in_booking:
            self._booking_turn(text, st, res)
        else:
            self._idle_turn(text, st, res)

        self._note_service_detail(text, st)
        if prefix and res.reply:
            res.reply = prefix + res.reply
        if res.reply:
            st.greeted = True                      # sapaan pembuka tidak diulang di percakapan yang sama
        if not self.cfg.quick_replies:
            res.quick_replies = []                 # gaya Clovie: pilihan ditulis di kalimat, tanpa tombol
        res.state = st.to_dict()
        return res

    def _refuse_injection(self, st: ConversationState, res: ChatResult):
        """Percobaan mengubah perilaku bot dibalas penolakan biasa. Gemini tidak dipanggil, dan booking yang
        sedang berjalan dilanjutkan dari langkah terakhir."""
        res.intent, res.intent_score = Intent.DI_LUAR_KONTEKS.value, 1.0
        if not st.in_booking:
            self._reply(res, M.OUT_OF_SCOPE, M.GREETING_QR)
            return
        self._reply(res, M.OUT_OF_SCOPE.split("\n\n")[0])
        if st.state == State.WAITING_CONFIRMATION:
            self._reply(res, M.CONFIRM_UNCLEAR, M.SUMMARY_QR)
        else:
            slot = STATE_TO_SLOT[st.state]
            self._ask(slot, st, res, prefix=M.RESUME.format(label=SLOT_LABEL[slot]))

    def _note_service_detail(self, text: str, st: ConversationState):
        """Keperluan Google Form "Vaksinasi & Pengobatan" dipecah backend menjadi `vaksinasi` dan
        `pemeriksaan_pengobatan`. Kalau konsumen menyebut vaksin selama booking, catat agar
        backend menerima kunci yang tepat. Hanya penanda, bukan teks konsumen."""
        if st.in_booking and st.slots.get("keperluan") == "vaksinasi_pengobatan":
            src = f"{text} {(st.pending_offer or {}).get('source_text', '')}"
            if _VACCINE_RX.search(normalize(src)) or _VACCINE_RX.search(normalize(self._offer_src)):
                st.slots["layanan_detail"] = "vaksinasi"

    # ================================================================ helpers umum
    @staticmethod
    def _reply(res: ChatResult, text: str, qr: list[str] | None = None):
        res.reply = text if not res.reply else f"{res.reply}\n\n{text}"
        if qr is not None:
            res.quick_replies = qr

    @property
    def _gemini_active(self) -> bool:
        return self.llm is not None and not isinstance(self.llm, OfflineLLM)

    def _model_emergency_level(self, text: str, st: ConversationState) -> str | None:
        """Tebakan darurat model AE-1: "darurat", "ragu", atau None.

        Skor model untuk darurat asli dan keluhan ringan saling tumpang tindih (model AE-1 versi 2):
        "digigit ular" 0,31 dan "ngos-ngosan" 0,25, tapi "muntah terus dari pagi" 0,36 dan "bersin terus" 0,29.
        Karena itu:
        - skor >= emergency_threshold_consult (0,40): langsung darurat;
        - skor >= emergency_threshold (0,20): bila Gemini aktif -> "ragu", konsultasi Gemini menilai urgensinya
          dan bila Gemini gagal tetap dianggap darurat (fail-safe); bila Gemini mati -> langsung darurat.
        Tidak dipakai untuk jawaban slot yang pendek atau isi catatan, supaya alur booking tidak terputus."""
        if st.state == State.WAITING_NOTES or len(text.split()) < 4:
            return None
        ir = self.clf.predict(text)
        if ir.intent != Intent.DARURAT or ir.score < self.cfg.emergency_threshold:
            return None
        if ir.score < self.cfg.emergency_threshold_consult and is_off_topic(text):
            return None        # model ragu dan pesannya jelas bukan soal hewan; kata kunci darurat tetap berlaku
        if ir.score >= self.cfg.emergency_threshold_consult or not self._gemini_active:
            return "darurat"
        return "ragu"

    def _route(self, text: str) -> IntentResult:
        """Model AE-1 dulu. Kalau skornya di bawah threshold, aturan kata kunci dipakai sebagai
        pendapat kedua: model belum pernah melihat sebagian frasa nyata (mis. "lokasinya dimana",
        "bisa antar jemput?") dan memberi skor rendah untuk itu. Kalau aturan juga ragu, hasil
        model yang rendah dikembalikan dan engine meminta klarifikasi.

        Aturan penimpa: topik yang jelas di luar konteks (is_off_topic: ada kata topik seperti motogp atau bitcoin
        dan tidak ada kata hewan/klinik) mengalahkan tebakan model yang skornya di bawah _OFF_TOPIC_OVERRIDE_MAX.
        Keputusan ini datang dari aturan, bukan model, jadi sumbernya "rule"."""
        ir = self.clf.predict(text)
        if (ir.source == "model" and ir.intent != Intent.DI_LUAR_KONTEKS and ir.score < _OFF_TOPIC_OVERRIDE_MAX
                and is_off_topic(text)):
            return IntentResult(Intent.DI_LUAR_KONTEKS, 1.0, "rule")
        if ir.source == "model" and ir.intent == Intent.SAPAAN and looks_like_question(text):
            # "makasih kak, btw grooming anjing berapa?": basa-basi di depan tidak boleh menelan pertanyaannya.
            # Model membacanya sapaan (0,32); aturan kata kunci yang menangkap pertanyaannya dipakai.
            kr = self._rules_clf.predict(text)
            if kr.intent not in (Intent.SAPAAN, Intent.DI_LUAR_KONTEKS) and kr.score >= self.cfg.intent_threshold:
                return IntentResult(kr.intent, kr.score, "keyword_fallback")
        if ir.source != "model" or ir.score >= self.cfg.intent_threshold:
            return ir
        kr = self._rules_clf.predict(text)
        if kr.score >= self.cfg.intent_threshold:
            return IntentResult(kr.intent, kr.score, "keyword_fallback")
        return ir

    def _handover(self, st: ConversationState, res: ChatResult, text: str = M.HANDOVER, reason: str = "minta_admin"):
        st.handover = True
        st.pending_offer = None
        self._reply(res, text, [])
        res.events.append({"type": "handover", "reason": reason,
                           "booking_draft": {k: v for k, v in st.slots.items() if k != "owner_phone_from_channel"}
                           or None})

    @property
    def _clinic(self) -> dict:
        """Nama, alamat, dan link Google Maps klinik (clinic_info.json) untuk balasan yang mengarahkan
        pasien ke klinik."""
        info = self.kb.info
        return {"nama": info.get("nama", "Clover Vet Pamulang"), "alamat": info["alamat"], "maps": info["maps_url"]}

    def _clinic_open_now(self) -> bool:
        r = self.rules
        closing = (datetime.combine(self._now.date(), r.last_slot) + timedelta(minutes=r.slot_minutes)).time()
        return r.open_time <= self._now.time().replace(tzinfo=None) < closing

    def _emergency(self, st: ConversationState, res: ChatResult):
        res.intent, res.intent_score = Intent.DARURAT.value, 1.0
        st.handover = True
        st.pending_offer = None
        text = M.EMERGENCY.format(**self._clinic) if self._clinic_open_now() else M.EMERGENCY_CLOSED
        self._reply(res, text, [])
        res.events.append({"type": "emergency"})
        res.events.append({"type": "handover", "reason": "darurat"})

    def _masked(self, text: str, st: ConversationState) -> str | None:
        """Teks aman untuk Gemini, atau None bila data pribadi tidak bisa dipastikan tersamarkan."""
        address = st.slots.get("owner_address", "")
        masker = PIIMasker(known_names=[st.slots.get("owner_name", "")], known_addresses=[address])
        masked = masker.mask(text)
        try:
            assert_no_pii(masked, [st.slots.get("owner_name", ""), st.slots.get("owner_phone", ""), address])
        except ValueError:
            log.warning("payload Gemini diblokir oleh penjaga PII")
            return None
        self._mask_map = masker.mapping
        return masked

    # ================================================================ giliran tanpa booking
    def _idle_turn(self, text: str, st: ConversationState, res: ChatResult):
        if st.state == State.BOOKING_COMPLETED:
            st.state = State.IDLE

        # balasan untuk tawaran booking sebelumnya
        if st.pending_offer is not None:
            yn = parse_yes_no(text)
            if yn == "yes" and not self._accepts_offer(text):
                yn = None                    # "boleh dikasih obat apa?" diawali "boleh" tapi bukan persetujuan
            named = self.kb.match_keperluan(text)
            if (named and named != st.pending_offer.get("keperluan")
                    and (yn == "yes" or (yn == "no" and has_booking_cue(text)))):
                # "mau booking vaksin" saat ditawari steril, atau "tidak, mau grooming aja": layanan yang
                # disebut di pesan baru yang dipakai, bukan tawaran lama ("mau" terbaca "ya")
                st.pending_offer = None
                self._start_booking(text, st, res)
                res.intent = Intent.BOOKING.value
                return
            if yn == "yes" or normalize(text) in ("ya booking", "booking"):
                code = st.pending_offer.get("keperluan")
                source = st.pending_offer.get("source_text") or ""
                notes = st.pending_offer.get("notes")
                self._offer_src = source
                st.pending_offer = None
                # data yang sudah disebut di pertanyaan awal ikut dipakai (mis. "steril kucing")
                self._start_booking(source, st, res, prefill_keperluan=code, extract=bool(source),
                                    prefill_notes=notes)
                res.intent = Intent.BOOKING.value
                return
            if (is_hesitant(text) or finds_it_pricey(text)) and not st.save_attempted:
                # aturan Clovie "PIKIR-PIKIR DULU" / "MAHAL": satu kali usaha, setelah itu dilepas
                st.pending_offer = None
                st.save_attempted = True
                st.offer_declined = True
                self._reply(res, M.PRICE_HESITATION if finds_it_pricey(text) else M.SAVE_ATTEMPT, [])
                return
            if yn in ("no", "cancel") or normalize(text) in ("tidak dulu",) or is_hesitant(text):
                st.pending_offer = None
                st.offer_declined = True
                self._reply(res, M.OFFER_DECLINED, [])
                return
            st.pending_offer = None          # pesan lain: lanjut diproses normal

        if wants_existing_booking_change(text):
            res.intent = Intent.BOOKING.value
            self._handover(st, res, M.EXISTING_BOOKING_CHANGE, reason="ubah_booking_lama")
            return
        if self._special_scenario(text, st, res):
            return
        if self._maybe_emergency and not (has_explicit_booking_word(text) or has_price_cue(text)):
            res.intent = "konsultasi"
            self._consult(text, st, res, offer=True)
            return
        if (is_hesitant(text) or finds_it_pricey(text)) and not looks_like_question(text):
            # "pikir pikir dulu deh" / "mahal ya" tanpa tawaran yang sedang berjalan (mis. sesudah tawaran
            # dilepas): ditutup dengan sopan, bukan dibalas "belum nangkep maksudnya"
            st.unclear_count = 0
            st.offer_declined = True
            res.intent = Intent.SAPAAN.value           # balasan penutup; tidak menambah nilai intent baru (3.4)
            self._reply(res, M.PRICE_HESITATION if finds_it_pricey(text) else M.OFFER_DECLINED, [])
            return

        qr_map = {"booking jadwal": Intent.BOOKING, "info layanan": Intent.TANYA_LAYANAN,
                  "jam & lokasi": Intent.TANYA_JAM_LOKASI, "jam lokasi": Intent.TANYA_JAM_LOKASI,
                  "hubungi admin": Intent.MINTA_ADMIN}
        qr_hit = qr_map.get(normalize(text))
        ir = IntentResult(qr_hit, 1.0, "rule") if qr_hit else self._route(text)
        res.intent, res.intent_score = ir.intent.value, round(ir.score, 3)

        if qr_hit is None and refuses_booking(text) and ir.intent in (Intent.BOOKING, Intent.DI_LUAR_KONTEKS,
                                                                      Intent.SAPAAN):
            # "ga mau booking, mau konsultasi dulu": kata "booking" jangan sampai memulai form booking
            st.unclear_count = 0
            self._decline_booking(text, st, res, cancelled=False)
            return
        if refuses_booking(text):
            st.offer_declined = True                       # pertanyaannya tetap dijawab, tanpa tawaran booking

        if (qr_hit is None and wants_consultation(text) and not has_explicit_booking_word(text)
                and not is_medical_question(text) and parse_date(text, self._now.date()) is None
                and ir.intent in (Intent.BOOKING, Intent.DI_LUAR_KONTEKS, Intent.SAPAAN)):
            # "mau konsultasi" belum tentu minta jadwal: ajak cerita dulu, konsultasi singkat oleh Gemini
            st.unclear_count = 0
            res.intent = "konsultasi"
            st.consult_context = st.consult_context or "(pemilik ingin konsultasi)"
            self._reply(res, M.CONSULT, [])
            return

        # konsultasi singkat: keluhan yang tidak dikenali model dengan yakin, atau lanjutan cerita
        # ("dia masih mau minum kok") yang tidak selalu mengandung kata medis
        if qr_hit is None and self._is_consult_turn(text, ir, st):
            st.unclear_count = 0
            res.intent = "konsultasi"
            self._consult(text, st, res, offer=True)
            return

        if ir.score < self.cfg.intent_threshold:
            st.unclear_count += 1
            if st.unclear_count >= self.cfg.max_unclear:
                st.unclear_count = 0
                self._handover(st, res, M.HANDOVER_UNCLEAR, reason="tidak_dipahami")
            else:
                self._reply(res, M.CLARIFY, M.CLARIFY_QR)
            return
        st.unclear_count = 0
        intent = ir.intent

        if intent == Intent.DARURAT:
            self._emergency(st, res)
        elif intent == Intent.SAPAAN:
            if is_thanks(text):
                self._reply(res, M.CLOSING, [])
            elif st.greeted:                               # aturan Clovie: jangan menyapa ulang
                self._reply(res, M.GREETING_AGAIN, M.GREETING_QR)
            else:
                self._reply(res, M.GREETING.format(waktu=M.time_of_day(self._now.hour)), M.GREETING_QR)
        elif intent == Intent.BOOKING:
            # multi-intent: pertanyaan informasi dijawab dulu, lalu tawarkan booking (Spesifikasi 2.1)
            if has_price_cue(text) and qr_hit is None:
                self._answer_info(text, Intent.TANYA_HARGA, st, res, force_offer=True)
            else:
                self._start_booking(text, st, res)
        elif intent in INFO_INTENTS:
            if intent == Intent.TANYA_LAYANAN and qr_hit is not None:
                labels = M.join_choices([k["label"] for k in self.kb.keperluan], last="dan")
                self._reply(res, M.INFO_FALLBACK_SERVICES.format(layanan=labels), M.GREETING_QR)
                return
            self._answer_info(text, intent, st, res, force_offer=has_booking_cue(text))
        elif intent == Intent.MINTA_ADMIN:
            self._handover(st, res)
        else:  # di_luar_konteks
            if is_medical_question(text):
                res.intent = "konsultasi"
                self._consult(text, st, res, offer=True)
            else:
                self._reply(res, M.OUT_OF_SCOPE, M.GREETING_QR)

    def _special_scenario(self, text: str, st: ConversationState, res: ChatResult) -> bool:
        """Skenario persona Clovie yang tidak punya label di model AE-1 (SPECIAL SCENARIOS di
        prompts/system.md AI-Sales-Agent). True bila pesan sudah dibalas."""
        if asks_if_bot(text):
            res.intent = "identitas_bot"
            self._reply(res, M.BOT_IDENTITY, ["Hubungi admin"])
        elif is_post_procedure_complaint(text) and self.kb.free_control_days:
            # aturan Clovie: keluhan setelah tindakan di klinik -> Kontrol Pasca Tindakan GRATIS, bukan
            # konsultasi berbayar. Tanda darurat sudah ditangani lebih dulu di handle().
            res.intent = "kontrol_pasca_tindakan"
            st.medical_advised = True
            self._reply(res, M.POST_PROCEDURE.format(hari=self.kb.free_control_days))
            self._offer(st, res, keperluan="vaksinasi_pengobatan", force=not st.offer_declined,
                        text=M.POST_PROCEDURE_OFFER)
            if st.pending_offer is not None:
                st.pending_offer["notes"] = M.POST_PROCEDURE_NOTE.format(keluhan=text.strip())[:200]
        elif is_grief(text):
            res.intent = "berduka"
            st.offer_declined = True                       # jangan promosi atau tawarkan booking
            self._reply(res, M.GRIEF, [])
        elif is_complaint(text):
            res.intent = Intent.MINTA_ADMIN.value
            self._handover(st, res, M.COMPLAINT, reason="komplain")
        elif mentions_doctor_price(text):
            res.intent = Intent.BOOKING.value
            self._reply(res, M.DOCTOR_PRICE)
            self._offer(st, res, keperluan=self.kb.match_keperluan(text), force=True)
        elif is_good_news(text) and not looks_like_question(text):
            res.intent = Intent.SAPAAN.value
            self._reply(res, M.GOOD_NEWS, [])
        else:
            return False
        st.unclear_count = 0
        return True

    def _consult_price_text(self, template: str) -> str:
        price = self.kb.consult_price()
        return template.format(harga=price) if price else " 🙏"

    def _is_consult_turn(self, text: str, ir: IntentResult, st: ConversationState) -> bool:
        norm = normalize(text)
        if (is_thanks(text) or has_explicit_booking_word(text) or has_price_cue(text) or wants_admin(text)
                or parse_yes_no(text) is not None):
            return False
        # darurat yang jelas (aturan kata kunci / skor model di atas ambang) sudah ditangani di handle();
        # tebakan "darurat" yang ragu diteruskan ke konsultasi, dan Gemini ikut menilai urgensinya
        unsure = ir.intent == Intent.DI_LUAR_KONTEKS or ir.score < _CONSULT_ROUTER_CONFIDENT
        if is_medical_question(text):
            return unsure
        # lanjutan cerita: hanya selama konsultasi berjalan dan bukan pertanyaan jam/lokasi yang jelas
        return bool(st.consult_context) and unsure and not (_HOURS_RX.search(norm) or _LOC_RX.search(norm))

    def _consult(self, text: str, st: ConversationState, res: ChatResult, offer: bool):
        """Konsultasi singkat: Gemini menjelaskan keluhan secara umum supaya pemilik tenang, tanpa diagnosis,
        obat, atau dosis. Empati hanya di tanggapan pertama; saran ke dokter dan tawaran booking ditambahkan
        di sini (bukan oleh Gemini) dan tidak diulang-ulang. Gemini mati, menolak, atau jawabannya menyebut
        obat/dosis -> template medis."""
        history = st.consult_context
        st.consult_context = f"{history} | {text}".strip(" |")[-_CONSULT_CONTEXT_MAX:]
        fail_safe = getattr(self, "_maybe_emergency", False)
        if _DOSAGE_RX.search(normalize(text)) and not fail_safe:
            self._medical(st, res, offer=offer)            # pertanyaan obat/dosis tidak diteruskan ke Gemini
            return
        ans = None
        masked = self._masked(consult_input(text, history), st)
        if masked is None or self.llm is None:
            res.guided_mode = True
        else:
            try:
                ans = self.llm.answer_consult(masked)
                res.used_llm = True
            except LLMUnavailable:
                res.guided_mode = True
        if ans is not None and ans.relevant and ans.urgency == "darurat":
            self._emergency(st, res)
            return
        if ans is None and fail_safe:
            # model AE-1 menduga darurat dan Gemini tidak bisa memastikan: lebih aman dianggap darurat
            self._emergency(st, res)
            return
        if ans is None or not ans.relevant or not ans.answer.strip() or _UNSAFE_CONSULT_RX.search(normalize(ans.answer)):
            if ans is not None and ans.answer.strip() and _UNSAFE_CONSULT_RX.search(normalize(ans.answer)):
                log.warning("jawaban konsultasi Gemini menyebut obat/dosis, diganti template")
            if st.medical_advised and not is_medical_question(text):
                # cerita lanjutan tanpa Gemini: cukup terima infonya, saran ke dokter tidak diulang panjang
                self._reply(res, M.CONSULT_NOTED)
                if offer:
                    self._offer(st, res, keperluan="vaksinasi_pengobatan", force=not st.offer_declined,
                                text=M.CONSULT_SOFT_OFFER)
                return
            self._medical(st, res, offer=offer)
            return

        first = not st.medical_advised
        st.medical_advised = True
        body = ans.answer.strip()
        self._reply(res, f"{M.CONSULT_EMPATHY}\n\n{body}" if first else body)
        urgent_now = ans.urgency == "segera" and not st.consult_urgent_sent
        if urgent_now:
            st.consult_urgent_sent = True
            self._reply(res, M.CONSULT_URGENT.format(**self._clinic))
        if offer:
            # tawaran tegas hanya sekali (atau bila perlu segera diperiksa); selanjutnya cukup tawaran ringan
            strong = first or urgent_now
            self._offer(st, res, keperluan="vaksinasi_pengobatan", force=not st.offer_declined,
                        text=M.CONSULT_FIRST_OFFER if strong else M.CONSULT_SOFT_OFFER)

    def _medical(self, st: ConversationState, res: ChatResult, offer: bool):
        """Keluhan kesehatan: arahkan ke pemeriksaan dokter. Sesuai aturan Clovie no. 5, saran yang
        panjang hanya sekali; giliran berikutnya cukup versi singkat."""
        if st.medical_advised:
            self._reply(res, M.MEDICAL_SHORT)
        else:
            st.medical_advised = True
            self._reply(res, M.MEDICAL.format(price=self._consult_price_text(M.MEDICAL_PRICE)))
        if offer:
            # tawaran tidak diulang bila konsumen sudah menolak booking
            self._offer(st, res, keperluan="vaksinasi_pengobatan", force=not st.offer_declined, text=M.MEDICAL_OFFER)

    # ================================================================ menjawab pertanyaan informasi
    def _hours_text(self) -> str:
        """"Setiap hari, pukul 09.00–21.00 WIB (perlu konfirmasi PIC)" -> "setiap hari, jam 09.00 sampai
        21.00 WIB". Catatan internal dalam kurung tidak ditampilkan ke pelanggan."""
        jam = re.sub(r"\s*\([^)]*\)", "", self.kb.info["jam_operasional"]).strip()
        jam = re.sub(r"\s*[–—-]\s*", " sampai ", jam).replace("pukul", "jam")
        return jam[:1].lower() + jam[1:]

    def _answer_info(self, text: str, intent: Intent, st: ConversationState, res: ChatResult,
                     force_offer: bool = False, offer: bool = True):
        related = self.kb.match_keperluan(text)
        norm = normalize(text)
        if _DOSAGE_RX.search(norm):
            self._medical(st, res, offer=offer)
            return

        if intent == Intent.TANYA_JAM_LOKASI:
            parts = []
            want_hours, want_loc = bool(_HOURS_RX.search(norm)), bool(_LOC_RX.search(norm))
            if want_hours or not want_loc:
                parts.append(M.HOURS.format(jam=self._hours_text()))
            if want_loc or not want_hours:
                parts.append(M.LOCATION.format(**self._clinic))
            self._reply(res, "\n\n".join(parts))
        elif intent == Intent.TANYA_HARGA and (_PATIENT_BILL_RX.search(norm) or _DISCOUNT_RX.search(norm)):
            self._handover(st, res, M.PRICE_NEEDS_ADMIN, reason="harga_perlu_admin")
            return
        elif intent == Intent.TANYA_HARGA and not self.kb.has_prices:
            self._reply(res, M.PRICE_UNAVAILABLE)
        else:
            answer = self._faq(text, st, res)
            prices = self.kb.price_lookup(text) if intent == Intent.TANYA_HARGA else []
            if prices and (answer is None or not answer.answerable):
                # Gemini mati atau ragu, tapi katalog Bening punya harganya: jawab langsung dari katalog
                self._reply(res, M.price_list(prices))
            elif answer is None:                          # Gemini tidak tersedia -> mode terpandu
                fact = self.kb.fallback_fact(text)
                if fact:
                    fact = re.sub(r"\s*\((sumber|perlu)[^)]*\)", "", fact).rstrip(".")
                    self._reply(res, M.FACT_WITH_ADMIN.format(fact=fact))
                else:
                    labels = M.join_choices([k["label"] for k in self.kb.keperluan], last="dan")
                    self._reply(res, M.INFO_FALLBACK_SERVICES.format(layanan=labels))
            elif not answer.answerable:
                self._handover(st, res, M.INFO_UNKNOWN, reason="info_tidak_tersedia")
                return
            else:
                self._reply(res, answer.answer.strip())
                related = related or (answer.related_keperluan if answer.related_keperluan in self.kb.all_codes else None)

        if offer:
            self._offer(st, res, keperluan=related, force=force_offer)
            if st.pending_offer is None:
                # aturan Clovie PHASE 3: pertanyaan umum ditutup dengan pertanyaan terbuka, bukan dipaksa booking
                self._reply(res, M.OPEN_CLOSING)

    def _faq(self, text: str, st: ConversationState, res: ChatResult):
        masked = self._masked(text, st)
        if masked is None:
            res.guided_mode = True
            return None
        try:
            ans = self.llm.answer_faq(masked, self.kb)
            res.used_llm = True
            return ans
        except LLMUnavailable:
            res.guided_mode = True
            return None

    def _offer(self, st: ConversationState, res: ChatResult, keperluan: str | None, force: bool = False,
               text: str | None = None):
        """Contextual booking offer (Spesifikasi 2.2): sekali, tidak diulang bila sudah ditolak,
        dan hanya untuk keperluan yang memang bisa dibooking lewat chat. Pertanyaannya jadi bubble
        sendiri di akhir balasan (aturan Clovie: informasi dulu, lalu satu pertanyaan)."""
        if keperluan and not self.kb.is_bookable(keperluan):
            return
        if not force and (st.offer_declined or keperluan is None):
            return
        for_service = f" {self.kb.label(keperluan)}" if keperluan else ""
        st.pending_offer = {"keperluan": keperluan, "source_text": getattr(self, "_turn_text", "")}
        self._reply(res, text or M.OFFER.format(for_service=for_service), M.OFFER_QR)

    # ================================================================ alur booking
    def _start_booking(self, text: str, st: ConversationState, res: ChatResult,
                       prefill_keperluan: str | None = None, extract: bool = True,
                       prefill_notes: str | None = None):
        st.reset_booking()
        st.offer_declined = False
        if prefill_keperluan:
            st.slots["keperluan"] = prefill_keperluan
        if prefill_notes:                          # mis. "Kontrol pasca tindakan (gratis). Keluhan: ..."
            st.slots["notes"] = prefill_notes[:200]
        if extract:
            self._opportunistic_fill(text, st, res, use_llm=True)
        kep = st.slots.get("keperluan")
        if kep and not self.kb.is_bookable(kep):
            label = self.kb.label(kep)
            st.reset_booking()
            self._handover(st, res, M.NOT_BOOKABLE.format(label=label), reason=f"keperluan_{kep}")
            return
        if not res.reply:
            self._reply(res, M.BOOKING_START)
        self._advance(st, res)

    def _opportunistic_fill(self, text: str, st: ConversationState, res: ChatResult, use_llm: bool,
                            skip: str | None = None):
        """Isi slot non-pribadi yang disebut sekaligus dalam satu pesan."""
        s = st.slots
        today = self._now.date()
        if "keperluan" not in s and skip != "keperluan":
            k = self.kb.match_keperluan(text)
            if k:
                s["keperluan"] = k
        if "pet_type" not in s and skip != "pet_type":
            p = parse_pet_type(text)
            if p:
                s["pet_type"] = p
        if "date" not in s and skip != "date":
            d = parse_date(text, today)
            if d and self._date_error(d) is None:
                s["date"] = d.isoformat()
        if "time" not in s and skip != "time":
            t = parse_time(text)
            if t:
                s["time"] = t.strftime("%H:%M")
        if "owner_phone" not in s:
            ph = find_phone(text)
            if ph:
                s["owner_phone"] = ph

        missing_llm = [
            f for f in (
                "pet_name",
                "pet_breed",
                "pet_gender",
                "pet_age",
                "pet_color",
                "keperluan",
                "date",
                "time",
            )
            if f not in s and f != skip
        ]
        if use_llm and missing_llm and len(normalize(text).split()) >= 4:
            ext = self._extract(text, st, res, asking="data booking apa pun")
            if ext:
                self._merge_extraction(ext, st, only=missing_llm)

    def _save_other_booking_data(self, text: str, st: ConversationState, res: ChatResult) -> list[str]:
        """Simpan data booking yang disebut di pesan langkah nama pemilik, hanya dengan aturan (tanpa Gemini).
        Mengembalikan slot yang baru terisi."""
        before = set(st.slots)
        if "owner_address" not in st.slots:
            addr = parse_address_hint(text)
            if addr:
                st.slots["owner_address"] = addr
        self._opportunistic_fill(text, st, res, use_llm=False, skip="owner_name")
        return [k for k in st.slots if k not in before and k in SLOT_LABEL]

    def _extract(self, text: str, st: ConversationState, res: ChatResult, asking: str):
        masked = self._masked(text, st)
        if masked is None:
            res.guided_mode = True
            return None
        try:
            ext = self.llm.extract_booking(masked, self.kb, self._now.date(), asking)
            res.used_llm = True
            return ext
        except LLMUnavailable:
            res.guided_mode = True
            return None

    def _merge_extraction(self, ext, st: ConversationState, only: list[str]):
        s = st.slots
        if "pet_name" in only and ext.pet_name:
            name = ext.pet_name.strip()
            if name.startswith("[") and name in getattr(self, "_mask_map", {}):
                name = self._mask_map[name]           # nama hewan ikut tersamarkan oleh pola perkenalan
            if not name.startswith("[NAME") and parse_pet_name(name):
                s["pet_name"] = parse_pet_name(name)
        if "pet_type" in only and "pet_type" not in s and ext.pet_type:
            s["pet_type"] = ext.pet_type
        # Ras hewan
        if "pet_breed" in only and "pet_breed" not in s:
            breed = getattr(ext, "pet_breed", None)
            if breed:
                breed = " ".join(breed.strip().split())
                if breed:
                    s["pet_breed"] = breed

        # Jenis kelamin hewan
        if "pet_gender" in only and "pet_gender" not in s:
            gender = getattr(ext, "pet_gender", None)
            if gender:
                gender = normalize(gender)
                if gender in ("jantan", "male"):
                    s["pet_gender"] = "Jantan"
                elif gender in ("betina", "female"):
                    s["pet_gender"] = "Betina"

        # Umur hewan
        if "pet_age" in only and "pet_age" not in s:
            age = getattr(ext, "pet_age", None)
            if age:
                age = " ".join(age.strip().split())
                if age:
                    s["pet_age"] = age

        # Warna bulu hewan
        if "pet_color" in only and "pet_color" not in s:
            color = getattr(ext, "pet_color", None)
            if color:
                color = " ".join(color.strip().split())
                if color:
                    s["pet_color"] = color
                    
        if "keperluan" in only and ext.keperluan in self.kb.all_codes:
            s["keperluan"] = ext.keperluan
        if "date" in only and ext.date:
            try:
                d = date.fromisoformat(ext.date)
                if self._date_error(d) is None:
                    s["date"] = d.isoformat()
            except ValueError:
                pass
        if "time" in only and ext.time:
            try:
                s["time"] = time.fromisoformat(ext.time).strftime("%H:%M")
            except ValueError:
                pass
        if ext.notes and "notes" not in s:
            s["notes"] = ext.notes[:200]

    def _next_missing(self, st: ConversationState) -> tuple[str, State] | None:
        for f, state in REQUIRED_SLOTS:
            if not st.slots.get(f):
                return f, state
        return None

    def _advance(self, st: ConversationState, res: ChatResult, prefix: str = ""):
        """Tentukan langkah berikutnya setelah slot terisi."""
        st.field_retry = 0
        if prefix:
            self._reply(res, prefix.strip())

        # cek ketersediaan setelah semua data wajib lengkap, supaya urutan pertanyaan tetap
        # mengikuti Spesifikasi 3.2 walau tanggal & jam sudah disebut di pesan pertama
        if self._next_missing(st) is None and not st.slots.get("_slot_ok"):
            if not self._validate_and_check_slot(st, res):
                return

        if st.return_to_confirmation and self._next_missing(st) is None:
            st.return_to_confirmation = False
            self._ask_confirmation(st, res)
            return

        nxt = self._next_missing(st)
        if nxt:
            f, state = nxt
            st.state = state
            self._ask(f, st, res)
            return
        if not st.notes_asked:
            st.notes_asked = True
            if st.slots.get("notes"):
                self._ask_confirmation(st, res)
                return
            st.state = State.WAITING_NOTES
            self._ask("notes", st, res)
            return
        self._ask_confirmation(st, res)

    def _ask(self, f: str, st: ConversationState, res: ChatResult, prefix: str = ""):
        s = st.slots
        pet = s.get("pet_name")
        q = M.ASK[f].format(pet_name=pet or ("anabulnya" if f == "keperluan" else "Anabulnya"),
                            layanan=self._bookable_labels(),
                            open=M.natural_time(self.rules.open_time), last=M.natural_time(self.rules.last_slot),
                            **M.date_examples(self._now.date(), self.rules.max_days_ahead))
        qr: list[str] = []
        if f == "pet_type":
            qr = M.PET_TYPE_QR
        elif f == "keperluan":
            qr = [self.kb.label(c) for c in self.kb.bookable_codes]
        elif f == "notes":
            qr = ["Tidak ada"]
        if prefix:
            q = q.removeprefix("Noted kak 😊 ")       # "Lanjut booking tadi ..." sudah jadi pembukanya
        self._reply(res, prefix + q, qr)

    def _bookable_labels(self) -> str:
        """Pilihan layanan ditulis di kalimat (gaya Clovie tanpa tombol): "Grooming, Steril, atau ..."."""
        return M.join_choices([self.kb.label(c) for c in self.kb.bookable_codes])

    # Bagian ada yang diubah Hanna 
    def _ask_confirmation(self, st: ConversationState, res: ChatResult):
        s = st.slots
        st.state = State.WAITING_CONFIRMATION
        d = date.fromisoformat(s["date"])
        notes_line = f"Catatan: {s['notes']}\n" if s.get("notes") else ""

        self._reply(res, M.SUMMARY.format(
            owner_name=s["owner_name"],
            phone=display_phone(s["owner_phone"]),
            owner_address=s["owner_address"],
            pet_name=s["pet_name"],
            pet_type=_PET_TYPE_LABEL.get(s["pet_type"], s["pet_type"]),
            pet_breed=s["pet_breed"],
            pet_gender=s["pet_gender"],
            pet_age=s["pet_age"],
            pet_color=s["pet_color"],
            keperluan=self.kb.label(s["keperluan"]),
            date_long=M.date_long(d),
            time=s["time"].replace(":", "."),
            notes_line=notes_line
        ), M.SUMMARY_QR)

    # ---------------------------------------------------------------- validasi jadwal
    def _date_error(self, d: date) -> str | None:
        today = self._now.date()
        if d < today:
            return M.DATE_PAST
        if d > today + timedelta(days=self.rules.max_days_ahead):
            return M.DATE_TOO_FAR.format(max_days=self.rules.max_days_ahead)
        if d == today:
            earliest = (self._now + timedelta(minutes=self.rules.min_lead_minutes)).time()
            if earliest > self.rules.last_slot:
                return M.TODAY_FULLY_PAST
        return None

    def _time_error(self, d: date, t: time) -> str | None:
        r = self.rules
        if t < r.open_time or t > r.last_slot:
            return M.TIME_OUTSIDE.format(open=M.natural_time(r.open_time), last=M.natural_time(r.last_slot))
        if t.minute % r.slot_minutes:
            base = t.replace(minute=(t.minute // r.slot_minutes) * r.slot_minutes)
            nxt = (datetime.combine(d, base) + timedelta(minutes=r.slot_minutes)).time()
            return M.TIME_NOT_ON_GRID.format(a=M.natural_time(base), b=M.natural_time(nxt))
        if d == self._now.date():
            earliest = self._now + timedelta(minutes=r.min_lead_minutes)
            if datetime.combine(d, t, tzinfo=self._now.tzinfo) < earliest:
                mins = earliest.hour * 60 + earliest.minute
                mins = -(-mins // r.slot_minutes) * r.slot_minutes          # bulatkan ke atas ke grid slot
                return M.TIME_TOO_SOON.format(earliest=M.natural_time(time(mins // 60, mins % 60)))
        return None

    def _validate_and_check_slot(self, st: ConversationState, res: ChatResult) -> bool:
        s = st.slots
        d = date.fromisoformat(s["date"])
        t = time.fromisoformat(s["time"])
        err = self._date_error(d)
        if err:
            s.pop("date"); s.pop("time", None)
            st.state = State.WAITING_BOOKING_DATE
            self._reply(res, err)
            return False
        err = self._time_error(d, t)
        if err:
            s.pop("time")
            st.state = State.WAITING_BOOKING_TIME
            self._reply(res, err)
            return False
        try:
            slots = self.booking.check_availability(s["keperluan"], d)
        except BookingRejected as e:
            if "date" in e.field_names:                   # aturan tanggal backend lebih ketat
                s.pop("date"); s.pop("time", None)
                st.state = State.WAITING_BOOKING_DATE
                self._reply(res, M.BACKEND_DATE_REJECTED)
            else:                                         # mis. layanan dinonaktifkan admin
                label = self.kb.label(s["keperluan"])
                self._handover(st, res, M.NOT_BOOKABLE.format(label=label), reason="layanan_ditolak_backend")
            return False
        except BookingUnavailable:
            self._handover(st, res, M.BOOKING_ERROR, reason="backend_tidak_tersedia")
            return False
        free = [x.time for x in slots if x.available]
        if s["time"] in free:
            s["_slot_ok"] = True
            st.alternatives = []
            return True
        s.pop("time")
        st.state = State.WAITING_BOOKING_TIME
        if not free:
            s.pop("date")
            st.state = State.WAITING_BOOKING_DATE
            self._reply(res, M.DAY_FULL.format(date=M.date_casual(d, self._now.date())))
            return False
        target = t.hour * 60 + t.minute
        alts = sorted(free, key=lambda x: abs(int(x[:2]) * 60 + int(x[3:]) - target))[:3]
        alts.sort()
        st.alternatives = alts
        self._reply(res, M.SLOT_FULL.format(time=M.natural_time(t), date=M.date_casual(d, self._now.date()),
                                            alts=M.join_choices([M.natural_time(a) for a in alts], last="sama")),
                    [a.replace(":", ".") for a in alts])
        return False

    # ---------------------------------------------------------------- satu giliran saat booking berjalan
    def _booking_turn(self, text: str, st: ConversationState, res: ChatResult):
        res.intent = Intent.BOOKING.value
        yn = parse_yes_no(text)
        norm = normalize(text)

        # "ga mau booking" berlaku di semua langkah, termasuk saat menunggu catatan
        if (yn == "cancel" and st.state != State.WAITING_NOTES) or refuses_booking(text):
            self._decline_booking(text, st, res, cancelled=True)
            return

        # tanpa tombol "Hubungi admin", permintaan admin harus dikenali dari teks di langkah mana pun
        if st.state != State.WAITING_NOTES and (wants_admin(text) or asks_if_bot(text)):
            if asks_if_bot(text):
                self._reply(res, M.BOT_IDENTITY)
                if st.state != State.WAITING_CONFIRMATION:
                    slot = STATE_TO_SLOT[st.state]
                    self._ask(slot, st, res, prefix=M.RESUME.format(label=SLOT_LABEL[slot]))
                return
            self._handover(st, res)
            return

        if st.state == State.WAITING_CONFIRMATION:
            self._confirmation_turn(text, yn, st, res)
            return

        if self._maybe_emergency:
            res.intent = "konsultasi"
            self._consult(text, st, res, offer=False)
            if not st.handover:
                slot = STATE_TO_SLOT[st.state]
                self._ask(slot, st, res, prefix=M.RESUME.format(label=SLOT_LABEL[slot]))
            return

        # interupsi: pertanyaan baru di tengah booking (Spesifikasi 3.4)
        if self._is_interruption(text, st):
            ir = self._route(text)
            res.intent, res.intent_score = ir.intent.value, round(ir.score, 3)
            if ir.intent == Intent.MINTA_ADMIN:
                self._handover(st, res)
                return
            if is_medical_question(text) and ir.intent not in INFO_INTENTS:
                res.intent = "konsultasi"
                self._consult(text, st, res, offer=False)
            elif ir.intent == Intent.DI_LUAR_KONTEKS:
                self._reply(res, M.OUT_OF_SCOPE.split("\n\n")[0])
            else:
                self._answer_info(text, ir.intent, st, res, offer=False)
            if st.handover:                            # info tidak tersedia -> sudah diteruskan ke admin
                return
            slot = STATE_TO_SLOT[st.state]
            self._ask(slot, st, res, prefix=M.RESUME.format(label=SLOT_LABEL[slot]))
            return

        slot = STATE_TO_SLOT[st.state]
        ok, prefix = self._fill_slot(slot, text, st, res)
        if not ok:
            st.field_retry += 1
            hint = M.RETRY_ADMIN_HINT if st.field_retry >= self.cfg.max_field_retry else ""
            if slot == "owner_name":
                # Nama belum ada, tapi data lain yang disebut (tanggal, jam, alamat, ...) tetap dicatat
                # supaya pelanggan tidak mengulang dan tidak menerima kalimat yang persis sama terus.
                saved = self._save_other_booking_data(text, st, res)
                # jenis hewan saja ("kucingnya suka gigit") disimpan tanpa dikomentari
                if any(k != "pet_type" for k in saved):
                    self._reply(res, M.NOTED_STILL_NEED_NAME.format(
                        fields=M.join_labels([SLOT_LABEL[k] for k in saved])) + hint)
                    return
            if prefix:                             # validasi tanggal/jam sudah menulis alasan
                self._reply(res, prefix.strip() + hint)
                if slot == "keperluan":
                    res.quick_replies = [self.kb.label(c) for c in self.kb.bookable_codes]
                return
            qr = [self.kb.label(c) for c in self.kb.bookable_codes] if slot == "keperluan" else (
                M.PET_TYPE_QR if slot == "pet_type" else [])
            if hint:
                qr = qr + ["Hubungi admin"]
            
            # Bagian ada yang diubah Hanna 
            pet_name = st.slots.get("pet_name") or "anabulnya"
            self._reply(
                res,
                M.RETRY[slot].format(
                    layanan=self._bookable_labels(),
                    pet_name=pet_name,
                    **M.date_examples(self._now.date(), self.rules.max_days_ahead),
                ) + hint,
                qr,
            )
            return
        if st.handover:                                # handover terjadi saat mengisi slot
            return
        self._advance(st, res, prefix)

    def _decline_booking(self, text: str, st: ConversationState, res: ChatResult, cancelled: bool):
        """Konsumen tidak ingin booking: hentikan form, jangan tawarkan booking lagi di percakapan ini
        kecuali konsumen sendiri yang memintanya."""
        if cancelled:
            st.reset_booking()
        st.pending_offer = None
        st.offer_declined = True
        if wants_consultation(text):
            st.consult_context = st.consult_context or "(pemilik ingin konsultasi)"
            body = f"{M.BOOKING_STOPPED}\n\n{M.CONSULT_INVITE}" if cancelled else M.CONSULT
            self._reply(res, body, [])
        elif cancelled:
            self._reply(res, M.BOOKING_CANCELLED, M.NO_BOOKING_QR)
        else:
            self._reply(res, M.NO_BOOKING_ACK, M.NO_BOOKING_QR)

    def _accepts_offer(self, text: str) -> bool:
        """Jawaban "ya" atas tawaran booking. Pertanyaan yang kebetulan diawali "boleh"/"bisa"
        ("boleh dikasih obat apa ya?") bukan persetujuan."""
        norm = normalize(text)
        if has_explicit_booking_word(text) or re.search(r"\b(jadwal\w*|booking|daftar\w*)\b", norm):
            return True
        if "?" in text or is_medical_question(text) or _DOSAGE_RX.search(norm):
            return False
        return len(norm.split()) <= 5 or bool(parse_date(text, self._now.date()) or parse_time(text))

    def _is_interruption(self, text: str, st: ConversationState) -> bool:
        slot = STATE_TO_SLOT.get(st.state)
        # keluhan yang ditulis sebagai pernyataan ("anjingku gatal gatal terus") juga menyela booking
        complaint = slot not in ("notes", None) and is_medical_question(text) and len(text.split()) >= 3
        if not looks_like_question(text) and not complaint:
            return False
        # jawaban yang jelas valid untuk slot saat ini bukan interupsi ("bisa sabtu?", "jam 10 ada?")
        today = self._now.date()
        if slot == "date" and parse_date(text, today):
            return False
        if slot == "time" and (parse_time(text, bare_ok=True) or self._pick_alternative(text, st)):
            return False
        if slot == "keperluan" and self.kb.match_keperluan(text) and not has_price_cue(text):
            return False
        if slot == "pet_type" and parse_pet_type(text) and "?" not in text:
            return False
        if complaint:
            return True
        ir = self._route(text)
        return ir.intent != Intent.BOOKING and ir.score >= self.cfg.intent_threshold

    def _pick_alternative(self, text: str, st: ConversationState) -> str | None:
        if not st.alternatives:
            return None
        t = parse_time(text, bare_ok=True)
        if t and t.strftime("%H:%M") in st.alternatives:
            return t.strftime("%H:%M")
        m = re.search(r"\b(pertama|kedua|ketiga|1|2|3)\b", normalize(text))
        if m:
            idx = {"pertama": 0, "1": 0, "kedua": 1, "2": 1, "ketiga": 2, "3": 2}[m.group(1)]
            if idx < len(st.alternatives):
                return st.alternatives[idx]
        return None
    
    # Bagian ada yang diubah Hanna 
    def _fill_slot(self, slot: str, text: str, st: ConversationState, res: ChatResult) -> tuple[bool, str]:
        """Mengisi satu slot. Mengembalikan (berhasil, prefix_pesan)."""
        s = st.slots
        today = self._now.date()

        if slot == "owner_name":                      # tidak pernah dikirim ke Gemini
            v = parse_owner_name(text)
            if not v:
                return False, ""
            s["owner_name"] = v
            # "nama saya Rina, alamat Jl. Merpati 5, kucing saya ..." : data lain di pesan yang sama ikut
            # disimpan supaya tidak ditanya ulang. Hanya aturan, karena pesan ini berisi nama dan alamat.
            self._save_other_booking_data(text, st, res)
            return True, ""

        if slot == "owner_phone":                     # tidak pernah dikirim ke Gemini
            v = find_phone(text) or normalize_phone(text)
            if not v:
                return False, ""
            s["owner_phone"] = v
            return True, ""
        
        if slot == "owner_address":
            v = text.strip()
            if not v:
                return False, ""
            s["owner_address"] = v
            return True, ""

        if slot == "pet_name":
            v = parse_pet_name(text.split(",")[0])
            if not v:
                return False, ""
            s["pet_name"] = v
            self._opportunistic_fill(text, st, res, use_llm=False, skip="pet_name")
            return True, ""

        if slot == "pet_type":
            v = parse_pet_type(text)
            if not v:
                ext = self._extract(text, st, res, asking="jenis hewan")
                v = ext.pet_type if ext else None
            if not v:
                return False, ""
            s["pet_type"] = v
            return True, ""
        
        if slot == "pet_breed":
            v = text.strip()
            if not v:
                return False, ""
            s["pet_breed"] = v
            return True, ""

        if slot == "pet_gender":
            v = normalize(text)
            # "cewek", "cowok", "laki-laki", "perempuan" juga lazim dipakai pelanggan
            if _MALE_RX.search(v) and not _FEMALE_RX.search(v):
                s["pet_gender"] = "Jantan"
            elif _FEMALE_RX.search(v) and not _MALE_RX.search(v):
                s["pet_gender"] = "Betina"
            else:
                return False, ""
            return True, ""
        
        if slot == "pet_age":
            # angka + satuan di mana pun dalam jawaban ("sekitar 2 tahun", "3 bulanan", "2,5 tahun", "1 thn 3 bln");
            # pemilik yang tidak tahu umurnya boleh lanjut ("ga tau")
            v = normalize(text)
            if _AGE_UNKNOWN_RX.search(v) and not re.search(r"\d", v):
                s["pet_age"] = AGE_UNKNOWN
                return True, ""
            m = _AGE_RX.search(v)
            if not m:
                return False, ""
            value = float(m.group(1).replace(",", "."))
            months = int(m.group(3) or 0)
            if value <= 0 or value > _AGE_MAX[m.group(2)] or months > 11:
                return False, ""
            s["pet_age"] = text.strip()
            return True, ""

        if slot == "pet_color":
            v = text.strip()
            if not v:
                return False, ""
            s["pet_color"] = v
            return True, ""

        if slot == "keperluan":
            v = self.kb.match_keperluan(text)
            if not v:
                ext = self._extract(text, st, res, asking="keperluan")
                if ext and ext.keperluan in self.kb.all_codes:
                    v = ext.keperluan
            if not v:
                return False, ""
            if not self.kb.is_bookable(v):
                label = self.kb.label(v)
                st.reset_booking()
                self._handover(st, res, M.NOT_BOOKABLE.format(label=label), reason=f"keperluan_{v}")
                return True, ""
            s["keperluan"] = v
            s.pop("_slot_ok", None)
            self._opportunistic_fill(text, st, res, use_llm=False, skip="keperluan")
            return True, ""

        if slot == "date":
            d = parse_date(text, today)
            if not d:
                ext = self._extract(text, st, res, asking="tanggal kunjungan")
                if ext and ext.date:
                    try:
                        d = date.fromisoformat(ext.date)
                    except ValueError:
                        d = None
                    if ext.time and "time" not in s:
                        s["time"] = ext.time
            if not d:
                return False, ""
            err = self._date_error(d)
            if err:
                return False, err
            s["date"] = d.isoformat()
            s.pop("_slot_ok", None)
            t = parse_time(text)
            if t:
                s["time"] = t.strftime("%H:%M")
            prefix = ""
            if _INDRA_RX.search(normalize(text)) and d.weekday() in self.rules.doctor_days_off.get("indra", []):
                prefix = M.DOCTOR_OFF
            return True, prefix

        if slot == "time":
            alt = self._pick_alternative(text, st)
            t = time.fromisoformat(alt) if alt else parse_time(text, bare_ok=True)
            if not t:
                ext = self._extract(text, st, res, asking="jam kunjungan")
                if ext and ext.time:
                    try:
                        t = time.fromisoformat(ext.time)
                    except ValueError:
                        t = None
            if not t:
                return False, ""
            d = date.fromisoformat(s["date"])
            err = self._time_error(d, t)
            if err:
                return False, err
            s["time"] = t.strftime("%H:%M")
            s.pop("_slot_ok", None)
            return True, ""

        if slot == "notes":                           # catatan tidak dikirim ke Gemini
            if parse_yes_no(text) in ("no", "cancel") or normalize(text) in ("tidak ada", "-", "skip", "lewati"):
                s.pop("notes", None)
            else:
                s["notes"] = text.strip()[:200]
            return True, ""
        return False, ""

    def _confirmation_turn(self, text: str, yn: str | None, st: ConversationState, res: ChatResult):
        if st.choosing_field:
            norm = normalize(text)
            for f, rx in _FIELD_CHOICES.items():
                if re.search(rx, norm):
                    st.choosing_field = False
                    st.return_to_confirmation = True
                    if f == "notes":
                        st.state = State.WAITING_NOTES
                    else:
                        st.slots.pop(f, None)
                        if f in ("date", "time", "keperluan"):
                            st.slots.pop("_slot_ok", None)
                        st.state = dict(REQUIRED_SLOTS)[f]
                    self._ask(f, st, res)
                    return
            self._reply(res, M.CHOOSE_FIELD, M.CHOOSE_FIELD_QR)
            return
        # aturan Clovie setelah recap: balasan positif apa pun ("makasih", "udah bener", "baik kak") berarti
        # lanjut; hanya koreksi eksplisit ("salah", "bukan", "tunggu", "belum bener") yang menahan booking
        norm = normalize(text)
        if yn != "cancel" and _CONFIRM_CHANGE_RX.search(norm):
            yn = "change"
        elif yn is None and _CONFIRM_YES_RX.search(norm):
            yn = "yes"
        if yn == "yes":
            self._submit(st, res)
        elif yn in ("change", "no"):
            st.choosing_field = True
            self._reply(res, M.CHOOSE_FIELD, M.CHOOSE_FIELD_QR)
        elif self._is_interruption(text, st):
            ir = self._route(text)
            res.intent, res.intent_score = ir.intent.value, round(ir.score, 3)
            if ir.intent == Intent.MINTA_ADMIN:
                self._handover(st, res)
                return
            self._answer_info(text, ir.intent, st, res, offer=False)
            self._reply(res, M.CONFIRM_UNCLEAR, M.SUMMARY_QR)
        else:
            self._reply(res, M.CONFIRM_UNCLEAR, M.SUMMARY_QR)

    def _submit(self, st: ConversationState, res: ChatResult):
        s = st.slots
        key_src = self._message_id or f"{s['owner_phone']}|{s['date']}|{s['time']}|{s['keperluan']}"
        payload = {
                "idempotency_key": hashlib.sha1(key_src.encode()).hexdigest()[:16],
                "owner_name": s["owner_name"],
                "owner_phone": phone_to_62(s["owner_phone"]),
                "owner_address": s["owner_address"],
                "pet_name": s["pet_name"],
                "pet_type": _PET_TYPE_LABEL.get(s["pet_type"], s["pet_type"]),
                "pet_breed": s["pet_breed"],
                "pet_gender": s["pet_gender"],
                "pet_age": s["pet_age"],
                "pet_color": s["pet_color"],
                "keperluan": s["keperluan"],
                "keperluan_label": self.kb.label(s["keperluan"]),
                "date": s["date"],
                "time": s["time"],
                "notes": s.get("notes"),
                "channel": getattr(self, "_channel", "web"),
                "layanan_detail": s.get("layanan_detail"),
            }
        try:
            code = self.booking.create_booking(payload)
        except SlotTaken:
            s.pop("_slot_ok", None)
            st.state = State.WAITING_BOOKING_TIME
            self._validate_and_check_slot(st, res)
            return
        except DuplicateBooking:
            self._handover(st, res, M.BOOKING_DUPLICATE.format(pet=s["pet_name"]), reason="duplikat_booking")
            return
        except BookingRejected as e:
            slots = [_BACKEND_FIELD_TO_SLOT[f] for f in e.field_names if f in _BACKEND_FIELD_TO_SLOT]
            if slots and len(slots) == len(e.field_names):
                slot = slots[0]                           # tanya ulang field pertama yang ditolak
                s.pop(slot, None)
                s.pop("_slot_ok", None)
                st.state = {v: k for k, v in STATE_TO_SLOT.items()}[slot]
                st.return_to_confirmation = True
                self._ask(slot, st, res, prefix=M.BACKEND_FIELD_REJECTED.format(label=SLOT_LABEL[slot]))
            else:
                self._handover(st, res, M.BOOKING_REJECTED, reason="data_ditolak_backend")
                res.events[-1]["fields"] = e.fields
            return
        except BookingUnavailable:
            self._handover(st, res, M.BOOKING_ERROR, reason="backend_tidak_tersedia")
            return
        res.events.append({"type": "booking_created", "booking_code": code, "payload": payload})
        st.reset_booking()
        st.state = State.BOOKING_COMPLETED
        when = f"{M.date_casual(date.fromisoformat(s['date']), self._now.date())} {M.natural_time(s['time'])}"
        puasa = self.kb.fasting_reminder(s["keperluan"])
        reminder = M.FASTING_REMINDER.format(pet_name=s["pet_name"], puasa=puasa) if puasa else ""
        self._reply(res, M.BOOKING_SUCCESS.format(code=code, when=when, pet_name=s["pet_name"], reminder=reminder,
                                                  **self._clinic),
                    [])
