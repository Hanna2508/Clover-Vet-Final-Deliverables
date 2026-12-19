"""Parser berbasis aturan untuk jawaban slot booking.

Prinsip: coba aturan dulu (cepat, gratis, deterministik). Gemini hanya dipakai
bila aturan gagal untuk slot yang memang bebas bentuknya (keperluan, tanggal, jam).
Pencocokan keperluan ada di knowledge.KnowledgeBase.match_keperluan.
Nama dan nomor HP TIDAK pernah dikirim ke Gemini.
"""
from __future__ import annotations

import re
from datetime import date, datetime, time, timedelta

from .textnorm import normalize

# ---------------------------------------------------------------- nama & nomor

_NAME_PREFIX_RX = re.compile(
    r"^(nama (saya|aku|pemilik(nya)?|owner(nya)?)( adalah)?|atas nama|saya|aku|namaku|nama)\s+",
    re.I,
)
_PET_PREFIX_RX = re.compile(
    r"^(nama(nya)?( (kucing|anjing|hewan|anabul|kelinci|hamster)(nya| saya| aku)?)?( adalah)?|"
    r"(kucing|anjing|anabul|kelinci|hamster)(nya| saya| aku)?( namanya| bernama)?|bernama)\s+",
    re.I,
)
_NAME_OK_RX = re.compile(r"^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .'\-]{1,59}$")
_PHONE_RX = re.compile(r"(?:\+?62|0)\s?8[\d\s\-.]{7,14}\d")


# kata yang hampir pasti bukan bagian nama orang ("kucingnya suka gigit", "ya", "mau booking")
_NOT_NAME_WORDS = {
    "kucing", "kucingnya", "anjing", "anjingnya", "anabul", "kelinci", "hamster", "hewan", "suka", "mau", "ingin",
    "booking", "tidak", "gak", "ga", "ya", "iya", "oke", "ok", "halo", "hai", "kak", "dok", "bisa", "boleh",
    "berapa", "apa", "apakah", "jam", "tanggal", "besok", "harga", "biaya", "vaksin", "grooming", "steril",
    "terima", "kasih", "makasih", "sudah", "belum", "ada", "sakit", "gigit", "nomor", "hp", "wa", "batal",
}


# Awal bagian pesan yang sudah bukan nama, mis. "Rina, alamat ...", "Rina 0812...", "Rina kucing saya Mochi".
# Pemotongan hanya dipakai kalau ada teks sebelum penanda, jadi "kucingnya suka gigit" tetap ditolak utuh.
_NAME_STOP_RX = re.compile(
    r"\s*[,;/\n]|\s+(?=\+?\d)|\s+\b(?:alamat(?:nya)?|almt|no|nomor|nomer|hp|wa|telp|telepon|kucing(?:nya)?|"
    r"anjing(?:nya)?|kelinci|hamster|anabul(?:nya)?|hewan(?:nya)?|umur|tanggal|tgl|jam|mau|untuk|buat|dan|di|"
    r"dari|yang|ya)\b",
    re.I,
)


def parse_owner_name(text: str) -> str | None:
    t = _NAME_PREFIX_RX.sub("", (text or "").strip()).strip()
    m = _NAME_STOP_RX.search(t)
    if m and m.start() > 0:
        t = t[:m.start()]
    t = re.sub(r"[!?.,]+$", "", t).strip()
    t = re.sub(r"\s*,?\s*(kak|ka|kk|dok)$", "", t, flags=re.I).strip()
    if not _NAME_OK_RX.match(t) or len(t.split()) > 5:
        return None
    if any(w.lower().strip(".'-") in _NOT_NAME_WORDS for w in t.split()):
        return None
    return " ".join(w.capitalize() if w.islower() else w for w in t.split())


_ADDRESS_HINT_RX = re.compile(
    r"\balamat(?:nya)?(?:\s+(?:saya|aku|rumah|rumahnya))?\s*(?:di\s+|:\s*)?(?P<isi>.+)", re.I | re.S)
# Penanda data lain sesudah alamat. "No. 5" tetap bagian alamat; yang memotong hanya "no hp"/"no wa".
_ADDRESS_END_RX = re.compile(
    r"\s*[,;\n]?\s*\b(?:no(?:mor|mer)?\.?\s*(?:hp|wa|telp)|hp|wa|kucing(?:nya| saya| aku)?|anjing(?:nya| saya| aku)?|"
    r"kelinci|hamster|anabul(?:nya)?|nama (?:kucing|anjing|hewan|anabul)|tanggal|tgl|jam|umur)\b",
    re.I,
)


def parse_address_hint(text: str) -> str | None:
    """Alamat yang disebut dengan kata "alamat" di tengah pesan lain, mis. "Rina, alamat Jl. Merpati 5"."""
    m = _ADDRESS_HINT_RX.search(text or "")
    if not m:
        return None
    isi = m.group("isi")
    end = _ADDRESS_END_RX.search(isi)
    if end:
        isi = isi[:end.start()]
    isi = re.sub(r"[\s,;.!?]+$", "", isi).strip()
    return isi if len(isi) >= 5 else None


def normalize_phone(raw: str) -> str | None:
    digits = re.sub(r"\D", "", raw or "")
    if digits.startswith("62"):
        digits = "0" + digits[2:]
    if not re.fullmatch(r"08\d{8,12}", digits):
        return None
    return digits


def find_phone(text: str) -> str | None:
    m = _PHONE_RX.search(text or "")
    return normalize_phone(m.group(0)) if m else None


def phone_to_62(phone: str) -> str:
    """08xxx -> 628xxx (format backend sesuai rekomendasi notebook Bening)."""
    return "62" + phone[1:] if phone.startswith("0") else phone


def display_phone(phone: str) -> str:
    """0812xxxx7890 -> 0812-xxxx-7890 (disamarkan sebagian di ringkasan)."""
    return f"{phone[:4]}-xxxx-{phone[-4:]}" if len(phone) >= 10 else phone


def parse_pet_name(text: str) -> str | None:
    t = re.sub(r"[!?.,]+$", "", (text or "").strip())
    t = _PET_PREFIX_RX.sub("", t).strip()
    t = re.sub(r"\s*,?\s*(kak|ka|kk|dok)$", "", t, flags=re.I).strip()
    if not re.fullmatch(r"[A-Za-z0-9À-ÿ][A-Za-z0-9À-ÿ .'\-]{0,29}", t) or len(t.split()) > 4:
        return None
    return " ".join(w.capitalize() if w.islower() else w for w in t.split())


# ---------------------------------------------------------------- jenis hewan

_PET_TYPES = {
    "kucing": r"\b(kucing|kitten|cat|meong|kucingku|kucingnya)\b",
    "anjing": r"\b(anjing|puppy|dog|doggy|anjingku|anjingnya)\b",
    "kelinci": r"\b(kelinci|rabbit)\b",
    "hamster": r"\bhamster\b",
    "lainnya": r"\b(lainnya|lain|burung|reptil|kura|musang|sugar glider|eksotis)\b",
}


def parse_pet_type(text: str) -> str | None:
    norm = normalize(text)
    for code, rx in _PET_TYPES.items():
        if re.search(rx, norm):
            return code
    return None


# ---------------------------------------------------------------- tanggal & jam

_DAYS = {"senin": 0, "selasa": 1, "rabu": 2, "kamis": 3, "jumat": 4, "sabtu": 5, "minggu": 6, "ahad": 6}
_MONTHS = {
    "januari": 1, "jan": 1, "februari": 2, "feb": 2, "maret": 3, "mar": 3, "april": 4, "apr": 4,
    "mei": 5, "juni": 6, "jun": 6, "juli": 7, "jul": 7, "agustus": 8, "agu": 8, "agt": 8,
    "september": 9, "sep": 9, "sept": 9, "oktober": 10, "okt": 10, "november": 11, "nov": 11,
    "desember": 12, "des": 12,
}


def _next_valid(year: int, month: int, day: int, today: date) -> date | None:
    for y in (year, year + 1):
        try:
            d = date(y, month, day)
        except ValueError:
            return None
        if d >= today:
            return d
    return None


def parse_date(text: str, today: date) -> date | None:
    norm = normalize(text)
    if re.search(r"\b(hari ini|sekarang|nanti)\b", norm):
        return today
    if re.search(r"\blusa\b", norm):
        return today + timedelta(days=2)
    if re.search(r"\bbesok\b", norm):
        return today + timedelta(days=1)

    m = re.search(r"\b(\d{1,2})\s*[/\-]\s*(\d{1,2})(?:\s*[/\-]\s*(\d{2,4}))?\b", norm)
    if m:
        d, mo = int(m.group(1)), int(m.group(2))
        if m.group(3):
            y = int(m.group(3))
            y = y + 2000 if y < 100 else y
            try:
                return date(y, mo, d)
            except ValueError:
                return None
        return _next_valid(today.year, mo, d, today)

    m = re.search(r"\b(\d{1,2})\s+(%s)\b(?:\s+(\d{4}))?" % "|".join(_MONTHS), norm)
    if m:
        d, mo = int(m.group(1)), _MONTHS[m.group(2)]
        if m.group(3):
            try:
                return date(int(m.group(3)), mo, d)
            except ValueError:
                return None
        return _next_valid(today.year, mo, d, today)

    m = re.search(r"\b(%s)\b(\s+depan)?" % "|".join(_DAYS), norm)
    if m:
        delta = (_DAYS[m.group(1)] - today.weekday()) % 7
        if m.group(2):          # "sabtu depan" = sabtu minggu depan
            delta = delta + 7 if delta else 7
        return today + timedelta(days=delta)

    m = re.search(r"\btanggal\s+(\d{1,2})\b", norm)
    if m:
        d = int(m.group(1))
        y, mo = today.year, today.month
        for _ in range(2):  # bulan ini, lalu bulan depan
            try:
                cand = date(y, mo, d)
                if cand >= today:
                    return cand
            except ValueError:
                pass
            y, mo = (y + 1, 1) if mo == 12 else (y, mo + 1)
    return None


def parse_time(text: str, bare_ok: bool = False) -> time | None:
    """'jam 10', '10.30', '19:00', 'jam 7 malam'. Dengan bare_ok=True, jawaban berupa
    angka saja ('10', '3 sore') juga diterima (dipakai saat chatbot sedang menanyakan jam)."""
    norm = normalize(text)
    half = re.search(r"\bsetengah\s*(\d{1,2})\s*(pagi|siang|sore|malam)?\b", norm)
    if half:                                   # "setengah 2 siang" = 13.30 (cara Clovie menulis jam)
        h = int(half.group(1)) - 1 or 12       # "setengah 1" = 12.30
        norm = norm[:half.start()] + f"jam {h}.30 {half.group(2) or ''}" + norm[half.end():]
    m = re.search(r"\b(?:jam|pukul|pkl)\s*(\d{1,2})(?:[.:](\d{2}))?\s*(pagi|siang|sore|malam)?\b", norm) \
        or re.search(r"\b(\d{1,2})[.:](\d{2})\s*(pagi|siang|sore|malam)?\b", norm)
    if not m and bare_ok:
        m = re.fullmatch(r"\s*(\d{1,2})(?:[.:](\d{2}))?\s*(pagi|siang|sore|malam)?\s*(?:ya|kak)?\s*", norm)
    if not m:
        return None
    h, mi, part = int(m.group(1)), int(m.group(2) or 0), m.group(3)
    if part in ("sore", "malam") and h < 12:
        h += 12
    elif part == "siang" and h < 6:
        h += 12
    elif part is None and 1 <= h <= 8:   # klinik buka 09-21: "jam 3" berarti 15.00
        h += 12
    if not (0 <= h <= 23 and 0 <= mi <= 59):
        return None
    return time(h, mi)


# ---------------------------------------------------------------- konfirmasi

_YES_RX = re.compile(r"^(ya|iya|iyah|y|yes|yup|ok|oke|boleh|betul|benar|setuju|lanjut|sip|siap|mau|bisa|gas|konfirmasi)\b")
_NO_RX = re.compile(r"^(tidak|enggak|no|nanti saja|nanti dulu|belum|jangan|skip|gak usah|tidak usah|tidak dulu|nanti)\b")
_CHANGE_RX = re.compile(r"\b(ubah|ganti|salah|koreksi|edit|ralat)\b")
# penolakan booking yang eksplisit: "ga mau booking", "belum mau daftar", "bukan mau booking"
# (teks sudah dinormalisasi: ga/gak/nggak -> tidak)
_REFUSE_BOOKING_RX = re.compile(
    r"\b(tidak|belum) (mau|ingin|pengen|perlu|usah|jadi) (booking|book|reservasi|daftar|bikin jadwal|buat jadwal)\b"
    r"|\bbukan (mau |ingin )?(booking|book|reservasi)\b"
)
_CANCEL_RX = re.compile(r"\b(batal|batalkan|cancel|tidak jadi|gak jadi|enggak jadi|stop)\b|" + _REFUSE_BOOKING_RX.pattern)


def refuses_booking(text: str) -> bool:
    """Konsumen menyatakan tidak (atau belum) ingin booking."""
    return bool(_REFUSE_BOOKING_RX.search(normalize(text)))


def parse_yes_no(text: str) -> str | None:
    """'yes' | 'no' | 'change' | 'cancel' | None"""
    norm = normalize(text)
    if _CANCEL_RX.search(norm):
        return "cancel"
    if _CHANGE_RX.search(norm):
        return "change"
    if _NO_RX.search(norm):
        return "no"
    if _YES_RX.search(norm):
        return "yes"
    return None


def now_jakarta() -> datetime:
    from .config import TZ
    return datetime.now(TZ)
