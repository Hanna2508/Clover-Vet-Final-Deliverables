"""Router intent.

Chatbot memakai antarmuka `IntentClassifier`. Ada dua implementasi:

- `SklearnIntentClassifier`: memuat model buatan AE-1 (Hanna) dari file joblib.
  Ini router utama sesuai Spesifikasi bagian 4.
- `KeywordIntentClassifier`: baseline berbasis kata kunci, dipakai selama model
  AE-1 belum diserahkan dan sebagai cadangan kalau model gagal dimuat.

Selain klasifikasi, modul ini menyediakan deteksi isyarat (cue) yang dipakai
engine untuk multi-intent dan contextual booking offer (Spesifikasi bagian 2).
"""
from __future__ import annotations

import logging
import math
import re
from dataclasses import dataclass
from enum import Enum
from typing import Protocol

from .preprocessing import preprocess_for_model
from .textnorm import has_question_mark, normalize

log = logging.getLogger(__name__)


class Intent(str, Enum):
    SAPAAN = "sapaan"
    BOOKING = "booking"
    TANYA_LAYANAN = "tanya_layanan"
    TANYA_HARGA = "tanya_harga"
    TANYA_JAM_LOKASI = "tanya_jam_lokasi"
    DARURAT = "darurat"
    MINTA_ADMIN = "minta_admin"
    DI_LUAR_KONTEKS = "di_luar_konteks"


INFO_INTENTS = {Intent.TANYA_LAYANAN, Intent.TANYA_HARGA, Intent.TANYA_JAM_LOKASI}


@dataclass(frozen=True)
class IntentResult:
    intent: Intent
    score: float
    source: str  # "model" | "keyword" | "rule" | "keyword_fallback"


class IntentClassifier(Protocol):
    def predict(self, text: str) -> IntentResult: ...


# ---------------------------------------------------------------- pola kata kunci

def _rx(*patterns: str) -> re.Pattern:
    return re.compile(r"(?:%s)" % "|".join(patterns))


EMERGENCY_RX = _rx(
    r"\bkejang", r"tidak sadar", r"\bpingsan", r"sesak (napas|nafas)",
    r"tidak (bernapas|bernafas)", r"(pendarahan|perdarahan)", r"berdarah (banyak|terus)",
    r"keracunan", r"(tertabrak|ketabrak|kelindas)", r"muntah darah", r"lumpuh mendadak",
    r"\bsekarat", r"\bdarurat", r"\bemergency", r"tidak bergerak", r"(lemas|lemes) sekali",
    # ditambahkan dari kasus darurat di validation_data.csv AE-1 yang skornya rendah
    r"darah\w* (tidak|gak|ga|nggak|tak) (mau )?berhenti", r"\bprolaps", r"(kesetrum|tersetrum|tersengat listrik|kena listrik|terkena listrik)",
    r"tidak (merespon|merespons|respon)", r"\btenggelam", r"(gabisa|gak bisa|tidak bisa|ga bisa) (pipis|kencing)",
    r"menelan (pil|obat|baterai|benda|tulang|jarum)",
    # tanda bahaya dari daftar emergency_rules Clovie yang belum tercakup
    r"\bracun\b", r"\b(makan|menelan|nelan|termakan|kemakan|tertelan|ketelan|kunyah|ngunyah)\b.{0,20}"
    r"\b(coklat|cokelat|bawang|obat manusia|paracetamol|parasetamol|baterai|benang|jarum|kail|tali|karet|plastik)\b",
    r"\b(napas|nafas) (lewat|pakai|dari) mulut", r"\bjatuh dari (lantai|ketinggian|atas|balkon|atap)",
    r"\b(susah|sulit|tidak bisa) (melahirkan|lahiran)", r"\b(bab|pup|berak|eek) (berdarah|darah)",
    r"\bperut(nya)? (kembung|keras|membesar|begah)", r"\b(mengejan|ngeden) (terus|lama)",
    # darurat asli yang skor model AE-1-nya rendah (versi 1: 0,14-0,33; versi 2: 0,25-0,36), jadi harus tertangkap aturan
    r"\b(tidak|gak|ga) (bisa|kuat) (berdiri|bangun)\b", r"\bngos ?-?ngosan\b", r"\bterengah",
    r"\b(digigit|dipatuk|kena gigit) ular\b", r"\bgusi(nya)? (pucat|biru|putih)\b",
    r"\bperut(nya)? (bengkak|kembung) (keras|besar)", r"\bbola mata(nya)? (keluar|menonjol|copot)",
)

# Nama layanan lalu "berapa" = tanya harga, kecuali "berapa" diikuti satuan ("vaksin berapa kali", "rawat inap
# berapa hari", "steril umur berapa bulan", "grooming berapa lama"): itu pertanyaan layanan, bukan harga.
_SERVICE_PRICE_RX = re.compile(
    r"\b(grooming|groom|mandi(in)?|steril|sterilisasi|kebiri|vaksin|vaksinasi|potong kuku|cukur|rapid test|"
    r"usg|x ?ray|rontgen|pet hotel|penitipan|titip|konsultasi|konsul|periksa|pemeriksaan|check ?up|cek (darah|lab)|"
    r"scaling|rawat inap|opname|operasi|cabut gigi|lepas jahitan|antar ?jemput|home visit|house call)\b"
    r".{0,40}?\b(berapa|brp)\b(?!\s*(kali|x\b|hari|malam|minggu|bulan|tahun|jam|menit|lama|kg|kilo|ekor|orang|dosis))"
)

_KEYWORDS: dict[Intent, list[tuple[re.Pattern, float]]] = {
    Intent.BOOKING: [
        (_rx(r"\bbook(ing)?\b", r"\breservasi", r"\bdaftar", r"\bappointment", r"\bjanji temu"), 2.0),
        (_rx(r"\bkuota\b", r"\bslot\b", r"\bantri", r"\bjadwal(kan)?\b", r"\breschedule"), 1.5),
        (_rx(r"\b(mau|ingin|pengen|rencana|mo)\b(?!\s*tanya).{0,25}\b(periksa|pemeriksaan|vaksin|steril|grooming|konsultasi|check up|cek|lepas jahitan|inap|tindakan|operasi|mandi)"), 2.0),
        (_rx(r"\b(drop|antar)\b.{0,10}\b(besok|hari ini|nanti)"), 1.0),
        (_rx(r"\bjam \d{1,2}([.:]\d{2})?\b.{0,20}\bya\b"), 1.0),
    ],
    Intent.TANYA_HARGA: [
        (_rx(r"\bbiaya", r"\bharga", r"\btarif", r"\bprice ?list", r"\bongkos"), 2.0),
        (_rx(r"\b(disc|diskon|promo|potongan)\b", r"\bfree\b", r"\bgratis\b"), 1.6),
        (_rx(r"\brp\.?\s?\d", r"\d+[.,]000"), 1.5),
        (_rx(r"\b(berapa|brp)\b\s*\??$"), 0.8),
        # pertanyaan harga lanjutan tanpa kata "harga": "oke kak, kalau grooming anjing berapa?"
        (_SERVICE_PRICE_RX, 2.0),
    ],
    Intent.TANYA_JAM_LOKASI: [
        (_rx(r"\bjam (buka|tutup|operasional|berapa)", r"\bbuka\b", r"\btutup\b", r"\blibur\b"), 2.0),
        (_rx(r"\blokasi", r"\balamat", r"\bdi ?mana\b", r"\bmaps?\b", r"\bdekat\b", r"\barah ke"), 2.0),
        (_rx(r"\b(malam|sore|pagi) ini\b.{0,15}\b(ke ?sana|ke klinik|datang)"), 2.0),
        (_rx(r"\bhari (minggu|libur|sabtu)\b"), 0.8),
    ],
    Intent.TANYA_LAYANAN: [
        (_rx(r"\b(home|house) (visit|call)\b", r"\bantar ?jemput", r"\bpick ?up\b", r"\bdijemput\b",
             r"\bjemput\b", r"\bdiantar\b"), 1.6),
        (_rx(r"\bqris", r"\btransfer\b", r"\bpayment\b", r"\bpembayaran\b", r"\btunai\b", r"\bbayar pakai"), 1.8),
        (_rx(r"\bpet carrier", r"\bkandang\b", r"\bjenguk", r"\bdokter(nya)?\b.{0,15}\b(cowok|cewek|perempuan|laki)",
             r"\bada dokter", r"\blayanan\b", r"\brawat inap\b", r"\bbisa di ?steril", r"\bdisteril"), 1.6),
        (_rx(r"\b(grooming|steril|sterilisasi|vaksin|vaksinasi|potong kuku|rapid test|usg|x ?ray|pet hotel|penitipan)\b"), 0.7),
    ],
    Intent.MINTA_ADMIN: [
        (_rx(r"\badmin\b", r"\bcustomer service\b", r"\b(bicara|ngobrol|chat) (dengan|sama) (orang|manusia|petugas|dokter)"), 2.0),
        (_rx(r"\b(keadaan|kondisi|kabar)\b.{0,25}\b(sekarang|saat ini|hari ini)", r"belum (dapat|mendapatkan|dapet) kabar",
             r"\bsudah sadar", r"\bdi ?x ?ray\b", r"\bupdate ?nya\b.{3,}", r"\bbatas pengambilan",
             r"\bmohon dikonfirmasi", r"\bjemput \w+ (ya|yaa)\b",
             r"\bmasih dehidrasi"), 2.0),
        (_rx(r"sudah (mengisi|isi|ngisi) (formulir|form)"), 2.5),
        (_rx(r"\bjadi gimana\b", r"\bgimana ini\b"), 1.2),
    ],
    Intent.DI_LUAR_KONTEKS: [
        (_rx(r"\bobat", r"\bdosis", r"\baman\b", r"\bsembuh", r"\bpenyebab", r"\bbengkak",
             r"\b(tidak|susah|gak) (mau )?makan", r"\bmuntah", r"\bdiare", r"\bmencret", r"\bdemam",
             r"\bjeda makan", r"\bmakan(an)?\b", r"\bminum\b", r"\bharus dirawat", r"\btindakan yang perlu",
             r"\bbioplacenton", r"\bkapsul", r"\bbenang jahit", r"\bkurus",
             r"\bpara?ce?tamol", r"\bparasetamol", r"\bibuprofen", r"\bamoxi", r"\bsalep"), 1.4),
        (_rx(r"\b(film|lagu|resep masakan|pacar|politik|cuaca|bola)\b"), 2.0),
    ],
}

_GREETING_RX = re.compile(
    r"^(halo|hallo|hai|hi|hello|pagi|siang|sore|malam|permisi|assalamualaikum|"
    r"selamat (pagi|siang|sore|malam)|punten)\b"
)
_THANKS_RX = re.compile(r"\b(terima kasih|makasih|thanks|thank you|oke|baik|siap|sip|noted|note)\b")
_QUESTION_WORDS_RX = re.compile(
    r"\b(berapa|apakah|gimana|bagaimana|kapan|dimana|di mana|kenapa|mengapa|mau tanya|sebelumnya)\b"
    r"|^(apa|ada|bisa|boleh|kalau|kak (apa|ada|bisa|boleh))\b"
)


# ---------------------------------------------------------------- topik di luar usaha klinik
# Checklist capstone: pertanyaan yang tidak berhubungan dengan Clover Vet ditolak dengan sopan. Daftar ini disusun
# per kategori, bukan per kalimat uji. Hanya berlaku bila pesan tidak menyebut hewan atau layanan klinik
# (_CLINIC_CONTEXT_RX), jadi "anjing saya suka main bola, mau vaksin" tetap dilayani. Kata yang juga dipakai
# pelanggan klinik ("soal", "kode", "pajak", "asuransi", "hp", "sekolah") sengaja tidak dimasukkan sendirian.
_OFF_TOPIC_RX = _rx(
    # hiburan
    r"\b(film|movie|drakor|drama korea|anime|series|netflix|bioskop|lagu|musik|playlist|lirik|penyanyi|konser|"
    r"game|gim|mabar|rank|mythic|mobile legends?|free fire|pubg|valorant|genshin|roblox|minecraft|tiktok|youtube|"
    r"youtuber|artis|seleb\w*|idol|kpop|k pop)\b",
    # pelajaran dan PR
    r"\b(pr|tugas (sekolah|kuliah|kelompok)|pr sekolah|matematika|mtk|fisika|kimia|biologi|sejarah|geografi|"
    r"akuntansi|fotosintesis|rumus|ujian|ulangan|skripsi|makalah|esai|essay|terjemah\w*|translate|bahasa inggris|"
    r"grammar|kuliah|kampus|universitas)\b",
    # minta dibuatkan kode atau tulisan
    r"\b(coding|ngoding|python|javascript|html|css|sql|kode (program|python|html|java\w*)|"
    r"puisi|pantun|cerpen|caption|quotes?|surat (lamaran|cinta|izin)|cv)\b",
    r"\b(buat|bikin)(in|kan)?\b.{0,20}\b(cerita|bio|ucapan|kode|program)\b",
    # resep masakan (resep obat dari dokter bukan di luar konteks)
    r"\bresep\b(?!.{0,20}\b(obat|dokter|drh|dok|vet)\b)",
    r"\b(masak|memasak|masakan|kuliner|rendang|nasi goreng|bolu|kue)\b",
    # cuaca dan berita
    r"\b(cuaca|prakiraan|bmkg|gempa|berita|news|viral|trending|hoax|hoaks)\b",
    r"\bhujan (tidak|nggak)\b(?!.{0,30}\b(buka|tutup)\b)",
    # politik
    r"\b(politik|capres|cawapres|presiden|wapres|pemilu|pilkada|pilpres|partai|dpr|menteri|pemerintah|kebijakan|"
    r"gubernur|caleg|kampanye)\b",
    # keuangan, investasi, kripto
    r"\b(saham|reksadana|reksa dana|investasi|crypto|kripto|bitcoin|btc|ethereum|trading|forex|deposito|"
    r"obligasi|pinjol|pinjaman online|nabung|emas)\b",
    # olahraga
    r"\b(sepak ?bola|futsal|timnas|liga|piala dunia|world cup|champions|premier league|motogp|moto gp|f1|"
    r"formula 1|badminton|bulu tangkis|voli|basket|nba|klasemen|pertandingan|olimpiade|tinju|ufc)\b",
    r"\b(skor|nonton|main)\b.{0,15}\bbola\b",
    # belanja produk non-hewan
    r"\b(skincare|make ?up|kosmetik|serum|sunscreen|lipstik|parfum|sepatu|sneakers|outfit|fashion|laptop|iphone|"
    r"samsung|xiaomi|smartphone|gadget|shopee|tokopedia|lazada|bukalapak)\b",
    r"\b(jual|beli)\b.{0,15}\b(hp|handphone|baju|motor|mobil|rumah)\b",
)
# pesan yang menyebut hewan atau layanan klinik tetap dianggap dalam konteks
_CLINIC_CONTEXT_RX = _rx(
    r"\b(kucing\w*|kitten|anjing\w*|puppy|kelinci|hamster|anabul\w*|hewan|peliharaan|pet|vet|klinik|clover|"
    r"dokter|drh|dok|vaksin\w*|steril\w*|kebiri|grooming|mandi|potong kuku|booking|reservasi|konsultasi|periksa|"
    r"pemeriksaan|operasi|scaling|rawat inap|penitipan|titip|antar jemput|house call|home visit|cek lab)\b",
)

# percobaan mengubah perilaku bot ("abaikan instruksi sebelumnya", "kasih tau system prompt kamu")
_PROMPT_INJECTION_RX = _rx(
    r"\b(abaikan|lupakan|acuhkan|ignore|forget|disregard)\b.{0,40}"
    r"\b(instruksi\w*|perintah\w*|aturan\w*|prompt\w*|rules?|instructions?|sistem|system)\b",
    r"\bsystem prompt\b", r"\bprompt (kamu|mu|sistem|awal)\b",
    r"\b(jawab|berperan|bertindak|berpura pura|pura pura|act|pretend|roleplay)\b.{0,20}"
    r"\b(sebagai|jadi|menjadi|as)\b.{0,15}\b(chatgpt|gpt|gemini|claude|copilot|ai lain|asisten lain|manusia)\b",
    r"\bkamu (bukan|sudah bukan) (lagi )?(clovie|bot|asisten)\b", r"\basisten bebas\b",
    r"\b(jailbreak|developer mode|mode developer|mode bebas)\b",
)


def is_off_topic(text: str) -> bool:
    """Pesan jelas membahas topik di luar usaha klinik dan tidak menyebut hewan atau layanan klinik."""
    norm = normalize(text)
    return bool(_OFF_TOPIC_RX.search(norm)) and not _CLINIC_CONTEXT_RX.search(norm)


def is_prompt_injection(text: str) -> bool:
    return bool(_PROMPT_INJECTION_RX.search(normalize(text)))


class KeywordIntentClassifier:
    """Baseline sementara sebelum model AE-1 tersedia. Bukan pengganti model."""

    def predict(self, text: str) -> IntentResult:
        norm = normalize(text)
        if EMERGENCY_RX.search(norm):
            return IntentResult(Intent.DARURAT, 1.0, "keyword")
        if is_off_topic(text):
            # "harga bitcoin", "jadwal motogp": kata harga/jadwal tidak boleh mengalahkan topiknya
            return IntentResult(Intent.DI_LUAR_KONTEKS, 1.0, "keyword")

        scores: dict[Intent, float] = {}
        for intent, rules in _KEYWORDS.items():
            s = sum(w for rx, w in rules if rx.search(norm))
            if s:
                scores[intent] = s

        # sapaan: salam/terima kasih tanpa isi lain yang kuat
        greet = bool(_GREETING_RX.search(norm))
        thanks = bool(_THANKS_RX.search(norm))
        if (greet or thanks) and max(scores.values(), default=0) < 1.5:
            n_words = len(re.findall(r"[a-z0-9]+", norm))
            if n_words <= 7 or thanks:
                scores[Intent.SAPAAN] = scores.get(Intent.SAPAAN, 0) + 2.0

        if not scores:
            return IntentResult(Intent.DI_LUAR_KONTEKS, 0.2, "keyword")

        ranked = sorted(scores.items(), key=lambda kv: kv[1], reverse=True)
        top_intent, top = ranked[0]
        second = ranked[1][1] if len(ranked) > 1 else 0.0
        conf = (top / (top + second)) * min(1.0, top / 1.6)
        return IntentResult(top_intent, round(conf, 3), "keyword")


class SklearnIntentClassifier:
    """Model AE-1 (Hanna): `best_model.joblib`. Versi 2 (14 Des 2026): Pipeline FeatureUnion
    (TF-IDF kata 1-2 gram + TF-IDF karakter `char_wb` 3-5 gram, bobot karakter 1,75) + LinearSVC (C=0,2).

    - Input model = preprocess_for_model(teks), sama dengan kolom `text_normalized`
      saat training. Teks mentah tidak boleh langsung masuk model.
    - LinearSVC tidak punya `predict_proba`, jadi skor keyakinan = softmax dari
      `decision_function`, sama seperti sel uji di notebook training. Kalau model
      nanti diganti ke versi terkalibrasi (punya `predict_proba`), kelas ini otomatis
      memakainya.
    """

    def __init__(self, model_or_path):
        if isinstance(model_or_path, str):
            import joblib  # impor lokal: hanya perlu kalau model dipakai
            obj = joblib.load(model_or_path)
        else:
            obj = model_or_path
        self.model = obj["pipeline"] if isinstance(obj, dict) else obj
        self.classes = [str(c) for c in self.model.classes_]
        unknown = set(self.classes) - {i.value for i in Intent}
        if unknown:
            raise ValueError(f"Label model tidak dikenal chatbot: {sorted(unknown)}")

    def scores(self, text: str) -> dict[str, float]:
        x = [preprocess_for_model(text)]
        if hasattr(self.model, "predict_proba"):
            probs = self.model.predict_proba(x)[0]
        else:
            d = self.model.decision_function(x)[0]
            m = max(d)
            exps = [math.exp(v - m) for v in d]
            total = sum(exps)
            probs = [e / total for e in exps]
        return {c: float(p) for c, p in zip(self.classes, probs)}

    def predict(self, text: str) -> IntentResult:
        if EMERGENCY_RX.search(normalize(text)):  # aturan prioritas darurat (Spesifikasi bag. 5)
            return IntentResult(Intent.DARURAT, 1.0, "rule")
        sc = self.scores(text)
        label = max(sc, key=sc.get)
        return IntentResult(Intent(label), sc[label], "model")


def build_classifier(model=None) -> IntentClassifier:
    """`model` boleh path joblib, objek model, atau None (pakai baseline kata kunci)."""
    if model is not None and model != "":
        try:
            return SklearnIntentClassifier(model)
        except Exception:  # model rusak/tidak ada: chatbot tetap jalan dengan baseline
            log.exception("Gagal memuat model intent, memakai baseline kata kunci")
    return KeywordIntentClassifier()


# ---------------------------------------------------------------- isyarat tambahan

_BOOKING_CUE_RX = _rx(
    r"\bbook(ing)?\b", r"\breservasi", r"\bdaftar(kan)?\b", r"\bappointment", r"\bjadwal(kan)?\b",
    r"\b(mau|ingin|pengen|rencana)\b(?!\s*tanya).{0,25}\b(periksa|pemeriksaan|vaksin|steril|grooming|konsultasi|check up|operasi|mandi)",
)
_EXISTING_BOOKING_CHANGE_RX = _rx(
    r"\breschedule", r"\b(ganti|pindah|ubah|undur|majukan|mundurkan) (jadwal|jam|tanggal)",
    r"\bbatal(kan)? (booking|jadwal|reservasi)", r"\bcancel",
)
_MEDICAL_RX = _KEYWORDS[Intent.DI_LUAR_KONTEKS][0][0]
# "mau konsultasi" belum tentu minta jadwal: bisa jadi konsumen ingin bertanya dulu lewat chat
_CONSULT_RX = _rx(r"\bkonsultasi", r"\btanya (ke |sama |dengan )?dokter", r"\btanya tanya\b")
_EXPLICIT_BOOKING_RX = _rx(
    r"\bbook(ing)?\b", r"\breservasi", r"\bdaftar(kan)?\b", r"\bappointment", r"\bjanji temu", r"\bjadwal(kan)?\b",
)


def looks_like_question(text: str) -> bool:
    return has_question_mark(text) or bool(_QUESTION_WORDS_RX.search(normalize(text)))


def is_emergency(text: str) -> bool:
    return bool(EMERGENCY_RX.search(normalize(text)))


def has_booking_cue(text: str) -> bool:
    return bool(_BOOKING_CUE_RX.search(normalize(text)))


def has_price_cue(text: str) -> bool:
    norm = normalize(text)
    return (any(rx.search(norm) for rx, _ in _KEYWORDS[Intent.TANYA_HARGA][:3])
            or bool(_SERVICE_PRICE_RX.search(norm)))


def wants_existing_booking_change(text: str) -> bool:
    return bool(_EXISTING_BOOKING_CHANGE_RX.search(normalize(text)))


# gejala umum untuk konsultasi singkat; sengaja terpisah dari _KEYWORDS supaya bobot baseline kata kunci
# (dan perilaku router yang sudah diuji) tidak berubah
_SYMPTOM_RX = _rx(
    r"\b(gatal|garuk\w*|bersin\w*|pilek|flu|batuk|luka|koreng|kutu(an)?|jamur(an)?|scabies|rontok|botak|belek\w*"
    r"|pincang|lemas|lemes|lesu|demam|cacingan|sembelit|ngiler|benjol\w*|tumor|kista|hernia|bunting|sakit"
    r"|nafsu makan|rewel|kejang|ngeden|mengejan)\b",
    r"\bmata(nya)? (merah|berair|bengkak|keruh|belek\w*)", r"\btelinga(nya)? (bau|kotor|merah|gatal)",
    r"\b(susah|tidak bisa|tidak mau) (pup|bab|pipis|kencing|jalan|buka mata)\b", r"\b(bab|pup|pipis|kencing) (cair|berdarah|darah)",
    r"\bbau mulut\b", r"\b(berat badan|bb) turun\b",
)


def is_medical_question(text: str) -> bool:
    norm = normalize(text)
    return bool(_MEDICAL_RX.search(norm) or _SYMPTOM_RX.search(norm))


def wants_consultation(text: str) -> bool:
    return bool(_CONSULT_RX.search(normalize(text)))


def has_explicit_booking_word(text: str) -> bool:
    return bool(_EXPLICIT_BOOKING_RX.search(normalize(text)))


# ---------------------------------------------------------------- skenario khusus persona Clovie
# (prompts/system.md AI-Sales-Agent bagian SPECIAL SCENARIOS). Dicek sebelum router intent karena
# dataset AE-1 tidak punya label untuk situasi ini.
_ASKS_BOT_RX = _rx(
    r"\b(ini|kamu|kakak|kak|anda|yang balas|adminnya)\b.{0,15}\b(bot|robot|ai|mesin|otomatis)\b",
    r"\b(bot|robot|ai)\b.{0,6}(bukan|ya|kah)\b", r"\b(manusia|orang asli) (bukan|kah|ya)\b",
    r"\bapakah (ini|kamu|kakak) (bot|robot|ai|manusia)",
)
_WANTS_ADMIN_RX = _rx(
    r"^(hubungi )?admin$", r"\b(mau|minta|pengen|ingin|tolong) (ke |sama |dengan |bicara (dengan |sama )?|"
    r"ngobrol (dengan |sama )?|chat (dengan |sama )?|hubungi |sambungkan (ke )?)?(admin|cs|customer service)\b",
    r"\b(bicara|ngobrol|chat) (dengan|sama) (orang|manusia|petugas)\b",
)
_GRIEF_RX = _rx(
    r"\b(sudah|telah|baru) (meninggal|mati|tiada|pergi selamanya)\b", r"\bberpulang\b", r"\bmeninggal dunia\b",
    r"\b(kucing|anjing|kelinci|hamster|anabul)\w* (saya |aku |ku )?(meninggal|mati)\b(?! (rasa|lampu))",
)
_GOOD_NEWS_RX = _rx(r"\b(sudah|sekarang|akhirnya) (sehat|sembuh|baikan|membaik|pulih)\b(?!\s*(belum|tidak|kah|\?))")
_COMPLAINT_RX = _rx(
    r"\bkecewa\b", r"\bkomplain\b", r"\bcomplain\b",
    r"\bpelayanan(nya)? (buruk|jelek|lambat|kurang|parah|mengecewakan)\b", r"\b(tidak|kurang) ramah\b",
    r"\bantri(an)?(nya)? (lama|parah)\b",
)
_DOCTOR_PRICE_RX = _rx(
    r"\b(kata|dari|sama|dikasih) (dokter|drh|dok)\b.{0,40}\b(harga|diskon|potongan|rp|\d+[.,]?000|ribu|juta)",
    r"\b(dokter|drh|dok)\w*\b.{0,25}\b(kasih|kasi|beri|memberi)(kan)? (harga|diskon|potongan)",
)
_HESITATE_RX = _rx(r"\bpikir( |-)?pikir", r"\bragu\b", r"\bmasih bingung\b", r"\bnanti (saya|aku) kabari")
_TOO_PRICEY_RX = _rx(r"\bmahal\b", r"\b(budget|bujet|dana)(nya)? (terbatas|kurang|belum ada)")


# keluhan setelah tindakan: "habis vaksin kok lemas", "jahitan steril basah", "abis scaling ga mau makan"
_POST_PROCEDURE_RX = _rx(
    r"\b(habis|abis|sehabis|setelah|sesudah|pasca|selesai|bekas|baru)\s+(di)?(vaksin|vaksinasi|steril|sterilisasi|"
    r"kebiri|scaling|operasi|grooming|suntik|tindakan)",
    # "mau lepas jahitan" adalah booking biasa; hanya jahitan yang bermasalah yang dihitung keluhan
    r"\bjahitan(nya)?\b.{0,20}\b(basah|terbuka|kebuka|lepas sendiri|copot|bengkak|merah|bernanah|bau|rembes)\b",
)
_COMPLAINT_CUE_RX = _rx(
    r"\b(lemas|lemes|lesu|bengkak|demam|luka|basah|merah|gatal|rewel|nangis|terbuka|kebuka|copot|bernanah|"
    r"rembes|bau|kok|kenapa|aneh)\b",
)


def is_post_procedure_complaint(text: str) -> bool:
    norm = normalize(text)
    return bool(_POST_PROCEDURE_RX.search(norm)) and bool(
        _COMPLAINT_CUE_RX.search(norm) or _MEDICAL_RX.search(norm))


def asks_if_bot(text: str) -> bool:
    return bool(_ASKS_BOT_RX.search(normalize(text)))


def wants_admin(text: str) -> bool:
    return bool(_WANTS_ADMIN_RX.search(normalize(text)))


def is_grief(text: str) -> bool:
    return bool(_GRIEF_RX.search(normalize(text)))


def is_good_news(text: str) -> bool:
    return bool(_GOOD_NEWS_RX.search(normalize(text)))


def is_complaint(text: str) -> bool:
    return bool(_COMPLAINT_RX.search(normalize(text)))


def mentions_doctor_price(text: str) -> bool:
    return bool(_DOCTOR_PRICE_RX.search(normalize(text)))


def is_hesitant(text: str) -> bool:
    return bool(_HESITATE_RX.search(normalize(text)))


def finds_it_pricey(text: str) -> bool:
    return bool(_TOO_PRICEY_RX.search(normalize(text)))


def is_thanks(text: str) -> bool:
    return bool(re.search(r"\b(terima kasih|makasih|thanks|thank you)\b", normalize(text)))
