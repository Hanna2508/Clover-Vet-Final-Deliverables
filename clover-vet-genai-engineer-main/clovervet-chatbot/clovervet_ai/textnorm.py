"""Normalisasi teks chat berbahasa Indonesia informal.

Dipakai bersama oleh router intent dan parser slot. Kalau model AE-1 (Hanna)
punya preprocessing sendiri, model itu menerima teks mentah dan memakai
preprocessing-nya sendiri; fungsi ini hanya untuk logika aturan di chatbot.
"""
from __future__ import annotations

import re
import unicodedata

# singkatan umum di dataset Clover Vet
_ABBREV = {
    "yg": "yang", "brp": "berapa", "brpa": "berapa", "bpr": "berapa",
    "sdh": "sudah", "udh": "sudah", "udah": "sudah", "dlu": "dulu", "dl": "dulu",
    "bsk": "besok", "bsok": "besok", "gmn": "gimana", "gmna": "gimana",
    "jd": "jadi", "utk": "untuk", "tuk": "untuk", "kk": "kak", "ka": "kak",
    "kakak": "kak", "ngga": "tidak", "nggak": "tidak", "ga": "tidak", "gak": "tidak",
    "enggak": "tidak", "tdk": "tidak", "bsa": "bisa", "bs": "bisa", "prlu": "perlu",
    "hrs": "harus", "msi": "masih", "msh": "masih", "krn": "karena", "klo": "kalau",
    "kalo": "kalau", "kl": "kalau", "sy": "saya", "aq": "aku", "sm": "sama",
    "tgl": "tanggal", "jm": "jam", "dok": "dok", "dgn": "dengan", "skrg": "sekarang",
    "sekrang": "sekarang", "trs": "terus", "lg": "lagi", "aja": "saja", "y": "ya",
    "d": "di", "kpn": "kapan", "dmn": "dimana", "mksh": "makasih", "makasi": "makasih",
    "trims": "terima kasih", "tq": "terima kasih", "thx": "terima kasih",
    "terimakasih": "terima kasih", "ok": "oke", "okee": "oke", "okey": "oke",
    "sndri": "sendiri", "setlh": "setelah", "nta": "nya", "ntn": "nanti",
    "prhari": "per hari", "beru": "baru", "anak2": "anak", "kira2": "kira kira",
    "konsul": "konsultasi", "checkup": "check up", "homecall": "home call",
    "homevisit": "home visit", "visite": "visit",
}

_EMOJI_RE = re.compile(
    "[\U0001F000-\U0001FAFF\U00002600-\U000027BF\U0001F900-\U0001F9FF️‍]+"
)
_REPEAT_RE = re.compile(r"([a-z])\1{2,}")      # "kaaa" -> "ka", "inii" tetap
_SPACE_RE = re.compile(r"\s+")


def strip_emoji(text: str) -> str:
    return _EMOJI_RE.sub(" ", text)


def normalize(text: str) -> str:
    """Huruf kecil, buang emoji, rapikan huruf berulang, dan ekspansi singkatan."""
    t = unicodedata.normalize("NFKC", text or "")
    t = strip_emoji(t).lower()
    t = _REPEAT_RE.sub(r"\1", t)
    t = t.replace("/", " / ")
    tokens = re.findall(r"[a-z0-9]+(?:[.:,][0-9]+)*|[?!.,/\-]", t)
    out = []
    for tok in tokens:
        # "inii" -> "ini", "yaa" -> "ya" (2 huruf akhir sama)
        if len(tok) > 3 and tok[-1] == tok[-2] and tok[-1] in "aiu":
            tok = tok[:-1]
        out.append(_ABBREV.get(tok, tok))
    return _SPACE_RE.sub(" ", " ".join(out)).strip()


def has_question_mark(text: str) -> bool:
    return "?" in (text or "")
