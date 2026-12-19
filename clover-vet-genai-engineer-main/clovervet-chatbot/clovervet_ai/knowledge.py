"""Basis pengetahuan chatbot: info klinik (`data/clinic_info.json`) + katalog layanan & harga.

Katalog layanan diambil dari **database backend** lewat API, bukan dari file:
`GET /api/chatbot/layanan` dengan header `X-Service-Key` (tabel PostgreSQL `harga_layanan`,
diisi Alda dari data DS Bening). Chatbot tidak membaca database langsung.

- `KnowledgeBase.from_backend(port)` memuat katalog lewat `port.fetch_services()` dan menyimpannya
  di cache selama `ttl_s` detik (env `CATALOG_TTL_S`, bawaan 600), jadi backend tidak dipanggil di
  setiap pesan.
- Gagal saat pertama memuat: katalog kosong dan peringatan dicatat di log. Pertanyaan harga lalu
  dijawab "daftar harga belum bisa disampaikan" (perilaku lama saat katalog kosong). Tidak ada lagi
  JSON cadangan; pemuatan dicoba lagi paling cepat 60 detik kemudian.
- Gagal saat refresh: tetap memakai katalog terakhir yang berhasil dimuat.

Setiap baris dinormalisasi ke format internal `{"layanan", "kategori", "harga", "keterangan"?}`:
harga yang dipakai adalah `harga` backend (= harga promo bila ada), diformat `Rp900.000` plus
satuan ("Rp65.000 per malam"); harga 0 ditulis "Gratis". Baris berstatus `perlu_konfirmasi`
(DS: `show_price` False) tidak menampilkan harga, dan baris nonaktif dibuang. Loader juga menerima
kolom versi CSV DS (`service_name`, `current_price`, `price_status`, `is_active`, ...) dan list
JSON lama `{"layanan", "kategori", "harga"}`; cek hasilnya dengan `KnowledgeBase.summary()`.
"""
from __future__ import annotations

import json
import logging
import re
import threading
import time
from pathlib import Path

from .config import DATA_DIR
from .textnorm import normalize

log = logging.getLogger(__name__)

_NAME_KEYS = ("layanan", "nama_layanan", "nama", "service_name", "service", "name")
_CAT_KEYS = ("kategori", "category")
_PRICE_KEYS = ("harga", "current_price", "biaya", "tarif", "price")
_NORMAL_PRICE_KEYS = ("harga_normal", "regular_price")
_UNIT_KEYS = ("satuan", "price_unit")
_PROMO_KEYS = ("keterangan_promo", "promo_condition")
_NOTE_KEYS = ("keterangan", "catatan", "deskripsi", "notes", "note")
_SPECIES_KEYS = ("spesies", "species")
_ACTIVE_KEYS = ("aktif", "is_active")
_STATUS_KEYS = ("price_status", "status")
_HIDDEN_PRICE_STATUS = {"perlu_konfirmasi", "needs_confirmation", "unavailable"}
_PRICE_IN_TEXT = re.compile(r"rp\s*\.?\s*\d", re.I)
_RETRY_S = 60.0                     # jeda coba ulang setelah backend gagal (dibatasi TTL)
def _words(text: str) -> set[str]:
    """Kata dalam teks yang sudah dinormalisasi, tanpa tanda baca."""
    return set(re.findall(r"[a-z0-9]+", normalize(text)))


_PRICE_STOPWORDS = {
    "harga", "biaya", "tarif", "berapa", "brp", "kak", "ka", "kakak", "dok", "ya", "yah", "ga", "gak", "nggak",
    "untuk", "buat", "utk", "yang", "yg", "di", "ke", "dan", "atau", "saya", "aku", "mau", "tanya", "ingin",
    "kalau", "kalo", "klo", "itu", "ini", "nya", "sih", "dong", "apa", "ada", "bisa", "minta", "info", "per",
    "sekali", "halo", "permisi", "sebelumnya", "rp", "juga", "berapaan", "kisaran", "mulai", "dari",
}


def _pick(d: dict, keys: tuple[str, ...]):
    lower = {k.lower(): v for k, v in d.items()}
    for k in keys:
        if k in lower and lower[k] not in (None, ""):
            return lower[k]
    return None


def _to_int(value) -> int | None:
    """Angka rupiah dari backend: integer (backend sekarang meng-cast `harga::integer`) atau string
    angka ("315000", backend versi lama yang mengirim BIGINT apa adanya dari driver pg)."""
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return int(value)
    if isinstance(value, str) and re.fullmatch(r"\d+(\.0+)?", value.strip()):
        return int(float(value))
    return None


def _rupiah(n: int) -> str:
    return "Gratis" if n == 0 else f"Rp{n:,}".replace(",", ".")


def _is_false(value) -> bool:
    return value is False or str(value).strip().lower() in ("false", "0", "tidak", "no")


def _category_label(cat: str) -> str:
    """Kode kategori database ("konsultasi_dan_pemeriksaan") -> label ("Konsultasi dan pemeriksaan")."""
    if re.fullmatch(r"[a-z0-9_]+", cat):
        cat = cat.replace("_", " ")
        return cat[:1].upper() + cat[1:]
    return cat


def _species(value) -> set[str]:
    if isinstance(value, str):
        value = re.split(r"[|,]", value.strip("{}"))
    return {str(s).strip().lower() for s in value or [] if str(s).strip()}


def _sentence(text: str) -> str:
    text = str(text).strip()
    return text if text.endswith((".", "!", "?")) else f"{text}."


def _normalize_catalog(raw) -> list[dict]:
    if isinstance(raw, dict) and isinstance(raw.get("data"), list):   # respons API: {"total", "data": [...]}
        raw = raw["data"]
    elif isinstance(raw, dict):                   # {"kategori": [..]} atau {"layanan": [..]}
        items = []
        for k, v in raw.items():
            if isinstance(v, list):
                for it in v:
                    if isinstance(it, dict):
                        items.append({"kategori": k, **it})
        raw = items
    out = []
    seen: set[tuple] = set()
    for it in raw or []:
        if not isinstance(it, dict):
            continue
        name = _pick(it, _NAME_KEYS)
        if not name:
            continue
        active = _pick(it, _ACTIVE_KEYS)
        if active is not None and _is_false(active):
            continue                              # layanan nonaktif tidak ikut ke Gemini maupun jawaban harga
        name = str(name).strip()
        status = str(_pick(it, _STATUS_KEYS) or "").strip().lower()
        show_price = _pick(it, ("show_price",))
        hidden = status in _HIDDEN_PRICE_STATUS or (show_price is not None and _is_false(show_price))

        # jenis hewan ditulis di nama bila belum ada, supaya "Vaksin Rabies" kucing dan anjing bisa dibedakan
        species = _species(_pick(it, _SPECIES_KEYS)) & {"kucing", "anjing", "lainnya"}
        if len(species) == 1 and species <= {"kucing", "anjing"}:
            animal = next(iter(species))
            if animal not in normalize(name).split():
                name = f"{name} ({animal})"

        raw_price = _pick(it, _PRICE_KEYS)
        amount = _to_int(raw_price)
        notes = []
        if hidden:
            price = None
        elif amount is not None:
            price = _rupiah(amount)
            unit = _pick(it, _UNIT_KEYS)
            if unit and amount > 0:
                price = f"{price} {str(unit).strip()}"
            normal = _to_int(_pick(it, _NORMAL_PRICE_KEYS))
            if normal and normal > amount:
                notes.append(f"Harga promo, harga normal {_rupiah(normal)}.")
            promo = _pick(it, _PROMO_KEYS)
            if promo:
                notes.append(_sentence(promo))
        else:
            price = str(raw_price).strip() if raw_price is not None else None
        note = _pick(it, _NOTE_KEYS)
        # harga yang belum dikonfirmasi tidak boleh bocor lewat catatan (mis. "Rp650.000 vs Rp700.000")
        if note and not (hidden and _PRICE_IN_TEXT.search(str(note))):
            notes.append(_sentence(note))
        if hidden:
            notes.append("Harga perlu dikonfirmasi ke admin.")
        entry = {
            "layanan": name,
            "kategori": _category_label(str(_pick(it, _CAT_KEYS) or "Lainnya").strip()),
            "harga": price,
        }
        if notes:
            entry["keterangan"] = " ".join(notes)
        # database yang di-seed dua kali (sebelum ada UNIQUE di harga_layanan) mengirim baris kembar
        sig = (entry["kategori"], entry["layanan"], entry["harga"], entry.get("keterangan"))
        if sig in seen:
            continue
        seen.add(sig)
        out.append(entry)
    return out


class KnowledgeBase:
    """Info klinik + katalog layanan. Dibuat sekali dan dipakai bersama oleh semua `ChatbotAI`.

    Bila dibuat dengan `source` (lihat `from_backend`), `catalog` dimuat ulang dari backend
    setelah `ttl_s` detik; di antara itu dipakai cache.
    """

    def __init__(self, clinic_info: dict, catalog: list[dict] | None = None, *, source=None,
                 ttl_s: float = 600.0, clock=time.monotonic):
        self.info = clinic_info
        self._catalog = catalog or []
        self._source = source                 # fungsi tanpa argumen -> respons mentah API layanan
        self._ttl = float(ttl_s)
        self._clock = clock
        self._loaded = False
        self._next_refresh = 0.0
        self._lock = threading.Lock()
        self._backend_bookable: set[str] | None = None
        self.keperluan = clinic_info["keperluan_booking"]
        # sinonim terpanjang dicocokkan lebih dulu ("mandi kutu" sebelum "mandi")
        pairs = [(normalize(s), k["kode"]) for k in self.keperluan for s in k["sinonim"]]
        self._synonyms = sorted(pairs, key=lambda p: len(p[0]), reverse=True)
        if source is not None:
            self._refresh()

    @staticmethod
    def _load_info(clinic_path: str | Path | None) -> dict:
        with open(clinic_path or DATA_DIR / "clinic_info.json", encoding="utf-8") as f:
            return json.load(f)

    @classmethod
    def from_backend(cls, port, clinic_path: str | Path | None = None, ttl_s: float = 600.0,
                     clock=time.monotonic):
        """Katalog dari database backend lewat `port.fetch_services()` (biasanya `HttpBookingPort`),
        di-cache selama `ttl_s` detik (isi dengan `AISettings.catalog_ttl_s`).

        Bila port bisa membaca GET /api/config, keperluan yang ditawarkan dibatasi ke layanan yang aktif
        di backend. Backend versi lama (tanpa /api/config) atau backend yang sedang mati: tanpa batas."""
        kb = cls(cls._load_info(clinic_path), source=port.fetch_services, ttl_s=ttl_s, clock=clock)
        if hasattr(port, "bookable_keperluan"):
            from .ports import BookingRejected, BookingUnavailable
            try:
                kb.limit_bookable(port.bookable_keperluan(kb.all_codes))
            except (BookingUnavailable, BookingRejected) as e:
                log.info("daftar layanan aktif backend tidak dimuat (%s); semua keperluan clinic_info dipakai", e)
        return kb

    @classmethod
    def from_files(cls, clinic_path: str | Path | None = None, catalog_path: str | Path | None = None):
        """Info klinik saja, tanpa backend (uji/notebook). Katalog hanya dimuat bila `catalog_path`
        diberikan (JSON berbentuk respons API atau list `{"layanan", "kategori", "harga"}`)."""
        catalog = None
        if catalog_path:
            with open(catalog_path, encoding="utf-8") as f:
                catalog = _normalize_catalog(json.load(f))
        return cls(cls._load_info(clinic_path), catalog)

    # ---- katalog (cache TTL)
    @property
    def catalog(self) -> list[dict]:
        if self._source is not None and self._clock() >= self._next_refresh:
            self._refresh()
        return self._catalog

    def _refresh(self) -> None:
        if not self._lock.acquire(blocking=False):
            return                                # thread lain sedang memuat: pakai cache yang ada
        try:
            try:
                items = _normalize_catalog(self._source())
            except Exception as e:                # backend mati, 401/500, atau respons rusak
                self._next_refresh = self._clock() + min(self._ttl, _RETRY_S)
                if self._loaded:
                    log.warning("Gagal memperbarui katalog layanan dari backend (%s); tetap memakai "
                                "%d layanan dari cache.", e, len(self._catalog))
                else:
                    log.warning("Katalog layanan tidak bisa dimuat dari backend (%s); pertanyaan harga "
                                "diarahkan ke admin sampai backend bisa dihubungi.", e)
                return
            if not items:
                log.warning("Backend mengirim katalog layanan kosong.")
            self._catalog, self._loaded = items, True
            self._next_refresh = self._clock() + self._ttl
        finally:
            self._lock.release()

    # ---- keperluan booking
    def match_keperluan(self, text: str) -> str | None:
        norm = f" {normalize(text)} "
        for syn, code in self._synonyms:
            if re.search(rf"\b{re.escape(syn)}\b", norm):
                return code
        return None

    def label(self, code: str) -> str:
        for k in self.keperluan:
            if k["kode"] == code:
                return k["label"]
        return code

    def is_bookable(self, code: str) -> bool:
        """Bisa dibooking lewat chat: diizinkan di clinic_info.json DAN layanannya aktif di backend
        (bila daftar layanan aktif backend sudah dimuat, lihat `limit_bookable`)."""
        if self._backend_bookable is not None and code not in self._backend_bookable:
            return False
        return any(k["kode"] == code and k["bisa_booking_chatbot"] for k in self.keperluan)

    @property
    def bookable_codes(self) -> list[str]:
        return [k["kode"] for k in self.keperluan if self.is_bookable(k["kode"])]

    def limit_bookable(self, codes: set[str] | None) -> None:
        """Batasi keperluan yang ditawarkan ke yang layanannya aktif di backend (None = tanpa batas).
        Contoh: cek_laboratorium dan dental_scaling nonaktif di backend, jadi tidak ditawarkan dan
        langsung diarahkan ke admin, bukan ditolak backend setelah semua data terkumpul."""
        self._backend_bookable = set(codes) if codes is not None else None

    @property
    def all_codes(self) -> list[str]:
        return [k["kode"] for k in self.keperluan]

    # ---- harga & konteks Gemini
    @property
    def has_prices(self) -> bool:
        return any(it.get("harga") for it in self.catalog)

    def prompt_context(self) -> str:
        info = {k: v for k, v in self.info.items() if not k.startswith("_")}
        info["keperluan_booking"] = [
            {"kode": k["kode"], "nama": k["label"], "bisa_dibooking_lewat_chat": k["bisa_booking_chatbot"]}
            for k in self.keperluan
        ]
        if self.catalog:
            # dikelompokkan per kategori, satu baris per layanan: hemat token (~setengah dari JSON per objek)
            grouped: dict[str, list[str]] = {}
            for it in self.catalog:
                line = f"{it['layanan']}: {it['harga'] or 'harga belum tersedia'}"
                if it.get("keterangan"):
                    line += f" ({it['keterangan']})"
                grouped.setdefault(it["kategori"], []).append(line)
            info["katalog_layanan_dan_harga"] = grouped
        else:
            info["belum_tersedia"] = list(info.get("belum_tersedia", [])) + ["daftar harga"]
        return json.dumps(info, ensure_ascii=False, indent=1)

    def price_lookup(self, question: str, limit: int = 8) -> list[dict]:
        """Cadangan tanpa Gemini: layanan katalog yang namanya paling cocok dengan pertanyaan harga.

        Kata jenis hewan (kucing/anjing) hanya dipakai sebagai penyaring, bukan pencocok,
        supaya "harga steril kucing" tidak mengembalikan semua layanan kucing.
        """
        animals = {"kucing", "anjing"}
        # hanya kata, bukan tanda baca: normalize() memisahkan koma jadi token sendiri, dan "oh oke, kalau ..."
        # sempat cocok dengan "Antar-jemput hewan (>3 km, tambahan per km)" lewat koma itu (evaluasi 14 Des)
        q = {w for w in _words(question) if w not in _PRICE_STOPWORDS}
        q_animals, q_words = q & animals, q - animals
        if not q_words:
            return []
        scored = []
        for it in self.catalog:
            words = _words(it["layanan"]) | _words(it["kategori"])
            overlap = len(q_words & words)
            if not overlap:
                continue
            item_animals = words & animals
            if q_animals and item_animals and not (q_animals & item_animals):
                continue
            scored.append((overlap, it))
        if not scored:
            return []
        best = max(sc for sc, _ in scored)
        return [it for sc, it in scored if sc == best][:limit]

    def fasting_reminder(self, code: str) -> str | None:
        """Pengingat puasa untuk keperluan yang memakai bius (steril, scaling), dari clinic_info.json."""
        value = self.info.get("pengingat_puasa", {}).get(code)
        return value if isinstance(value, str) else None

    @property
    def free_control_days(self) -> int | None:
        """Batas hari kontrol pasca tindakan gratis, atau None bila klinik tidak mencantumkannya."""
        return self.info.get("kontrol_pasca_tindakan_hari")

    def consult_price(self) -> str | None:
        """Harga konsultasi & pemeriksaan dokter dari katalog backend, bila ada (dipakai Clovie saat
        mengarahkan keluhan kesehatan ke pemeriksaan). Tidak pernah dikarang."""
        for it in self.catalog:
            if "konsultasi" in normalize(it["layanan"]).split() and it.get("harga"):
                return it["harga"]
        return None

    def fallback_fact(self, question: str) -> str | None:
        """Cadangan tanpa Gemini: cari satu fakta klinik yang kata kuncinya cocok dengan pertanyaan."""
        facts = list(self.info.get("fasilitas", [])) + [self.info.get("hewan_yang_dilayani", ""),
                                                        self.info.get("jadwal_dokter", ""),
                                                        self.info.get("kontrol_pasca_tindakan", "")]
        facts += list(self.info.get("syarat_tindakan", {}).values())
        q = {w for w in normalize(question).split() if len(w) > 3}
        best, best_score = None, 0
        for fact in facts:
            words = {w for w in normalize(fact).split() if len(w) > 3}
            score = len(q & words)
            if score > best_score:
                best, best_score = fact, score
        if not best:
            return None
        return re.sub(r"\s*\((perlu konfirmasi PIC|sumber:[^)]*)\)", "", best).strip()

    def summary(self) -> str:
        cats = sorted({it["kategori"] for it in self.catalog})
        return (f"{len(self.catalog)} layanan di katalog, {len(cats)} kategori, "
                f"{sum(1 for it in self.catalog if it.get('harga'))} berharga; "
                f"{len(self.bookable_codes)} keperluan bisa dibooking lewat chat")
