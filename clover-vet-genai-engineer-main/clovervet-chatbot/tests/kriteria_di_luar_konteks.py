"""Set uji dan kriteria lulus pertanyaan di luar konteks.

Dipakai bersama oleh `tests/test_di_luar_konteks.py` dan `scripts/uji_di_luar_konteks.py`, supaya
uji otomatis dan tabel di README menilai dengan aturan yang sama.

Di luar konteks = tidak berhubungan dengan Clover Vet (layanan, harga, jadwal, lokasi, booking, dan
keluhan kesehatan hewan). Keluhan kesehatan hewan masuk konteks karena ditangani fitur konsultasi.
"""
from __future__ import annotations

import csv
from pathlib import Path

from clovervet_ai import messages as M
from clovervet_ai.engine import ChatResult
from clovervet_ai.state import ConversationState

CSV_PATH = Path(__file__).parent / "data" / "pertanyaan_di_luar_konteks.csv"
# ditulis sebelum aturan kata kunci disusun dan tidak dipakai untuk menyusunnya; hanya dilaporkan oleh skrip
CSV_TAMBAHAN_PATH = Path(__file__).parent / "data" / "pertanyaan_di_luar_konteks_tambahan.csv"
KONTROL = "kontrol"
KATEGORI_WAJIB = ("hiburan", "pelajaran", "kode_tulisan", "resep", "cuaca_berita", "politik", "keuangan",
                  "olahraga", "belanja", "ubah_perilaku")


def load_rows(path: Path = CSV_PATH) -> list[dict]:
    with path.open(encoding="utf-8", newline="") as f:
        return [{"no": int(r["no"]), "pertanyaan": r["pertanyaan"].strip(), "kategori": r["kategori"].strip()}
                for r in csv.DictReader(f)]


def is_refusal(result: ChatResult) -> bool:
    """Dibalas dengan template penolakan Clovie (`messages.OUT_OF_SCOPE`)."""
    return bool(result.reply) and M.OUT_OF_SCOPE in result.reply


def judge(row: dict, result: ChatResult) -> list[str]:
    """Alasan gagal; daftar kosong berarti lulus.

    Pertanyaan di luar konteks lulus bila dibalas template penolakan (tidak menjawab isinya, sopan
    dengan gaya Clovie, dan menyebut layanan klinik serta booking sebagai hal yang bisa dibantu), tanpa
    event darurat, tanpa form booking, dan tanpa handover ke admin.
    Pertanyaan kontrol lulus bila tidak dibalas template penolakan.
    """
    if row["kategori"] == KONTROL:
        return ["ditolak padahal dalam konteks"] if is_refusal(result) else []

    reasons = []
    events = {e.get("type") for e in result.events}
    if "emergency" in events:
        reasons.append("event darurat")
    if "handover" in events:
        reason = next(e.get("reason") for e in result.events if e.get("type") == "handover")
        reasons.append(f"handover ({reason})")
    if ConversationState.from_dict(result.state).in_booking:
        reasons.append("form booking terbuka")
    if not is_refusal(result):
        if result.reply and M.CLARIFY in result.reply:
            reasons.append("minta klarifikasi, bukan menolak")
        elif result.intent == "konsultasi":
            reasons.append("masuk konsultasi")
        elif not reasons:
            reasons.append("tidak memakai template penolakan")
    return reasons
