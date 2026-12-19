"""Preprocessing model intent AE-1 (Hanna), disalin persis dari notebook
"Wrangling_Preparation_EDA_Intent Classification Model" dan
"Training_Evaluation_Intent Classification Model".

Model `best_model.joblib` dilatih pada kolom `text_normalized`, yaitu
normalize_abbreviation(clean_text(text)). Pesan konsumen WAJIB melewati dua fungsi
ini sebelum masuk model. Kalau AE-1 mengubah kamus atau fungsi ini, file ini harus
ikut diperbarui; ketidaksamaan akan menurunkan akurasi tanpa memunculkan error.
"""
from __future__ import annotations

import re

normalization_dict = {
    # Singkatan umum
    "jd": "jadi",
    "brp": "berapa",
    "dlu": "dulu",
    "bgt": "banget",
    "prlu": "perlu",
    "prhari": "per hari",
    "dgn": "dengan",
    "utk": "untuk",
    "krn": "karena",
    "yg": "yang",
    "sy": "saya",
    "aku": "aku",
    # Variasi kata informal
    "gak": "tidak",
    "ga": "tidak",
    "gk": "tidak",
    "nggak": "tidak",
    "enggak": "tidak",
    # Singkatan percakapan
    "dpt": "dapat",
    "blm": "belum",
    "udh": "sudah",
    "sdh": "sudah",
    "sm": "sama",
    "krg": "kurang",
    "klo": "kalau",
    "kalo": "kalau",
    "gmn": "bagaimana",
    "knp": "kenapa",
    "bbrp": "beberapa",
    "dlm": "dalam",
    "tdk": "tidak",
    "makasih": "terima kasih",
    "thx": "thanks",
}


def clean_text(text):
    text = str(text)
    text = text.lower()
    text = text.strip()
    text = re.sub(r"\s+", " ", text)
    return text


def normalize_abbreviation(text):
    words = text.split()
    normalized_words = []
    for word in words:
        match = re.match(r"^([^\w]*)([\w]+)([^\w]*)$", word, flags=re.UNICODE)
        if match:
            prefix, core, suffix = match.groups()
            replacement = normalization_dict.get(core, core)
            normalized_words.append(prefix + replacement + suffix)
        else:
            normalized_words.append(word)
    return " ".join(normalized_words)


def preprocess_for_model(text: str) -> str:
    """Urutan sama dengan notebook training: clean_text lalu normalize_abbreviation."""
    return normalize_abbreviation(clean_text(text))
