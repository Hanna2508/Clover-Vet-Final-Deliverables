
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
    "thx": "thanks"
}


def clean_text(text: str) -> str:
    """
    Membersihkan teks dengan:
    1. Mengubah huruf menjadi lowercase.
    2. Menghapus spasi di awal dan akhir.
    3. Mengubah spasi berlebih menjadi satu spasi.

    Tidak menghapus tanda baca, emoji, maupun
    kata informal.
    """

    text = str(text)
    text = text.lower()
    text = text.strip()
    text = re.sub(r"\s+", " ", text)

    return text


def normalize_abbreviation(text: str) -> str:
    """
    Mengganti singkatan berdasarkan normalization_dict.

    Tanda baca yang berada di sekitar kata
    tetap dipertahankan.
    """

    words = text.split()
    normalized_words = []

    for word in words:

        match = re.match(
            r"^([^\w]*)([\w]+)([^\w]*)$",
            word,
            flags=re.UNICODE
        )

        if match:
            prefix, core, suffix = match.groups()

            replacement = normalization_dict.get(
                core,
                core
            )

            normalized_words.append(
                prefix + replacement + suffix
            )

        else:
            normalized_words.append(word)

    return " ".join(normalized_words)


def preprocess_text(text: str) -> str:
    """
    Menjalankan seluruh tahapan preprocessing.
    """

    text = clean_text(text)
    text = normalize_abbreviation(text)

    return text
