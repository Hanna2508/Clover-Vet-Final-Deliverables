"""Masking data pribadi sebelum teks dikirim ke Gemini.

Free tier Gemini memakai konten request untuk meningkatkan produk Google, jadi
nama pemilik dan nomor HP tidak boleh ikut terkirim. Lapisan:
  1. pola (nomor HP, email, deret angka panjang)
  2. frasa perkenalan ("nama saya X", "atas nama X")
  3. giliran data pemilik tidak pernah dikirim ke Gemini (diatur engine)
  4. nama yang sudah diketahui sesi diganti token
  5. penjaga keluaran: payload dicek ulang sebelum dikirim
"""
from __future__ import annotations

import re

_PHONE_RX = re.compile(r"(?:\+?62|\b0)\s?8[\d\s\-.]{7,14}\d")
_EMAIL_RX = re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+")
# Alamat hanya dikenali dari bentuk yang jelas, karena "jalan", "kampung", dan "desa" juga muncul di keluhan
# ("kucingku ga bisa jalan dari tadi pagi", "kucing kampung saya muntah"). Grup 1 = penanda, grup 2 = alamatnya.
_ADDRESS_RXS = (
    # "alamat saya ...", "alamat rumah: ...": seluruh sisa kalimat dianggap alamat
    re.compile(r"\b(alamat(?:nya)?\s+(?:saya|aku|kami|rumah(?:\s+saya)?|lengkap(?:nya)?(?:\s+saya)?)|alamatku"
               r"|alamat\s*[:=])\s*[:=]?\s*([^\n]+)", re.I),
    # singkatan jalan: "Jl. Merpati No. 5", "jln merpati 5" (sampai koma)
    re.compile(r"\b(jl|jln)\.?\s+([^,\n]+)", re.I),
    # jalan/gang/perumahan/kampung/desa yang diikuti nomor, blok, RT, atau RW: "jalan merpati no 5",
    # "perum griya asri blok a3 no 5", "kampung rawa rt 03 rw 05"
    re.compile(r"\b(jalan|gang|gg|perumahan|perum|komplek|kompleks|kampung|kp|dusun|desa|kelurahan|kecamatan)\.?\s+"
               r"((?:[^\s,]+\s+){0,5}?(?:no|nomor|blok|rt|rw)\.?\s*[a-z]?\d[^\s,]*"
               r"(?:\s*(?:/|no|nomor|rt|rw)\.?\s*\d[^\s,]*)*)", re.I),
)
_LONG_NUM_RX = re.compile(r"\b\d{8,}\b")
_INTRO_RX = re.compile(
    r"\b(nama (?:saya|aku|pemilik(?:nya)?)(?: adalah)?|atas nama|namaku|saya|aku)\s+"
    r"([A-Z][a-zA-Z'\-]+(?:\s+[A-Z][a-zA-Z'\-]+){0,3})"
)


class PIIMasker:
    def __init__(self, known_names: list[str] | None = None, known_addresses: list[str] | None = None):
        self.mapping: dict[str, str] = {}
        self.known_names = [n for n in (known_names or []) if n and len(n) >= 2]
        # alamat yang sudah diisi di form booking: disamarkan persis, apa pun bentuknya
        self.known_addresses = [a.strip() for a in (known_addresses or []) if a and len(a.strip()) >= 3]

    def _token(self, kind: str, value: str) -> str:
        for tok, val in self.mapping.items():
            if val == value and tok.startswith(f"[{kind}_"):
                return tok
        n = sum(1 for t in self.mapping if t.startswith(f"[{kind}_")) + 1
        tok = f"[{kind}_{n}]"
        self.mapping[tok] = value
        return tok

    def mask(self, text: str) -> str:
        t = text or ""
        t = _EMAIL_RX.sub(lambda m: self._token("EMAIL", m.group(0)), t)
        for addr in sorted(self.known_addresses, key=len, reverse=True):
            t = re.sub(re.escape(addr), lambda m: self._token("ADDRESS", m.group(0)), t, flags=re.I)
        for rx in _ADDRESS_RXS:
            t = rx.sub(lambda m: f"{m.group(1)} {self._token('ADDRESS', m.group(2).strip())}", t)
        t = _PHONE_RX.sub(lambda m: self._token("PHONE", m.group(0).strip()), t)
        t = _LONG_NUM_RX.sub(lambda m: self._token("NUM", m.group(0)), t)
        t = _INTRO_RX.sub(lambda m: f"{m.group(1)} {self._token('NAME', m.group(2))}", t)
        for name in sorted(self.known_names, key=len, reverse=True):
            t = re.sub(rf"\b{re.escape(name)}\b", lambda m: self._token("NAME", m.group(0)), t, flags=re.I)
        return t


def assert_no_pii(payload: str, sensitive_values: list[str]) -> None:
    """Penjaga keluaran sebelum teks dikirim ke Gemini."""

    address_unmasked = any(not re.match(r"\[ADDRESS_\d+\]", m.group(2).strip())
                           for rx in _ADDRESS_RXS for m in rx.finditer(payload))

    if _PHONE_RX.search(payload) or _EMAIL_RX.search(payload) or address_unmasked:
        raise ValueError("Payload ke Gemini masih memuat data pribadi")

    low = payload.lower()
    for v in sensitive_values:
        if v and len(v) >= 3 and v.lower() in low:
            raise ValueError("Payload ke Gemini masih memuat data pribadi sesi")