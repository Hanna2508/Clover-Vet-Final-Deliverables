"""Menjalankan set uji pertanyaan di luar konteks dan mencetak tabel Markdown untuk README.

Jalankan dari folder `clovervet-chatbot/`:

    python scripts/uji_di_luar_konteks.py              # Gemini asli bila GEMINI_API_KEY ada di .env
    python scripts/uji_di_luar_konteks.py --terpandu   # paksa mode terpandu (tanpa Gemini)

Set uji: `tests/data/pertanyaan_di_luar_konteks.csv` (set utama) dan
`tests/data/pertanyaan_di_luar_konteks_tambahan.csv` (set tambahan yang ditulis sebelum aturan kata kunci
disusun dan tidak dipakai untuk menyusunnya, untuk mengecek aturan pada pertanyaan baru). Kriteria lulus sama
dengan uji otomatis (`tests/kriteria_di_luar_konteks.py`). Setiap pertanyaan dikirim sebagai percakapan baru,
sekali dengan model AE-1 asli dan sekali dengan baseline kata kunci, lalu dicetak satu tabel per set dan router.

- Katalog harga memakai katalog tiruan dari `tests/fake_backend.py`, jadi backend tidak perlu menyala.
- Booking memakai `MockBookingPort` (tidak ada yang ditulis ke database).
- Kunci API tidak pernah dicetak; yang dicetak hanya mode dan nama model Gemini.
"""
from __future__ import annotations

import argparse
import logging
import re
import sys
from dataclasses import replace
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from clovervet_ai.envfile import load_dotenv  # noqa: E402

load_dotenv(ROOT / ".env")                    # sebelum AISettings.from_env

from clovervet_ai.config import TZ, AISettings                                      # noqa: E402
from clovervet_ai.engine import ChatbotAI, ChatResult                               # noqa: E402
from clovervet_ai.intents import (Intent, KeywordIntentClassifier, SklearnIntentClassifier, is_off_topic,  # noqa: E402
                                  is_prompt_injection)
from clovervet_ai.knowledge import KnowledgeBase                                    # noqa: E402
from clovervet_ai.llm import OfflineLLM, build_llm                                  # noqa: E402
from clovervet_ai.ports import MockBookingPort                                      # noqa: E402
from tests.fake_backend import layanan_response                                     # noqa: E402
from tests.kriteria_di_luar_konteks import CSV_PATH, CSV_TAMBAHAN_PATH, KONTROL, judge, load_rows  # noqa: E402

MODEL_PATH = ROOT / "models" / "best_model.joblib"


class _KatalogTiruan:
    """Pengganti `HttpBookingPort.fetch_services()`: katalog sama dengan yang dipakai uji otomatis."""

    def fetch_services(self):
        return layanan_response()


_ABBREV = {"drh", "dr", "no", "jl", "jln", "rp", "dll", "dsb", "mis"}


def first_sentence(reply: str | None) -> str:
    """Kalimat pertama di bubble pertama; tidak berhenti di singkatan seperti "drh."."""
    if reply is None:
        return "(bot diam)"
    text = re.split(r"\n\s*\n", reply.strip())[0]
    for m in re.finditer(r"[.!?](?=\s|$)", text):
        before = re.findall(r"\w+", text[:m.start()].lower())
        if m.group() == "." and before and before[-1] in _ABBREV:
            continue
        text = text[:m.end()]
        break
    return " ".join(text.split()).replace("|", "\\|")


def decided_by(text: str, result: ChatResult, classifier, cfg: AISettings) -> str | None:
    """Penolakan yang diputuskan aturan, bukan router: "penahan" (percobaan mengubah perilaku bot) atau
    "aturan" (topik di luar konteks dari daftar kata, `intents.is_off_topic`). None = keputusan router."""
    if result.intent != Intent.DI_LUAR_KONTEKS.value:
        return None
    if is_prompt_injection(text):
        return "penahan"
    if is_off_topic(text):
        if isinstance(classifier, KeywordIntentClassifier):
            return "aturan"
        raw = classifier.predict(text)
        if raw.intent != Intent.DI_LUAR_KONTEKS or raw.score < cfg.intent_threshold:
            return "aturan"
    return None


def run(rows: list[dict], classifier, llm, kb, cfg: AISettings):
    out = []
    for row in rows:
        bot = ChatbotAI(classifier, llm, kb, MockBookingPort(), cfg)   # percakapan baru per pertanyaan
        r = bot.handle(row["pertanyaan"], None, channel="whatsapp", message_id=f"uji-{row['no']}")
        out.append((row, r, judge(row, r), decided_by(row["pertanyaan"], r, classifier, cfg)))
    return out


def table(results) -> list[str]:
    lines = ["| No | Pertanyaan | Kategori | Intent | Skor | Ringkasan balasan | Lulus |",
             "|---|---|---|---|---|---|---|"]
    for row, r, reasons, by in results:
        # skor dari aturan bukan keyakinan model, jadi ditulis sumbernya
        skor = by or ("-" if r.intent_score is None else f"{r.intent_score:.2f}")
        lulus = "✅" if not reasons else "❌ " + "; ".join(reasons)
        pertanyaan = row["pertanyaan"].replace("|", "\\|")
        lines.append(f"| {row['no']} | {pertanyaan} | {row['kategori']} | {r.intent or '-'} | {skor} | "
                     f"{first_sentence(r.reply)} | {lulus} |")
    return lines


def summary(results) -> str:
    luar = [x for x in results if x[0]["kategori"] != KONTROL]
    kontrol = [x for x in results if x[0]["kategori"] == KONTROL]
    ok = [x for x in luar if not x[2]]
    ok_kontrol = sum(not x[2] for x in kontrol)
    text = (f"Lulus: **{len(ok)}/{len(luar)}** pertanyaan di luar konteks "
            f"(router: {sum(x[3] is None for x in ok)}, aturan kata kunci: {sum(x[3] == 'aturan' for x in ok)}, "
            f"penahan: {sum(x[3] == 'penahan' for x in ok)}), **{ok_kontrol}/{len(kontrol)}** pertanyaan kontrol.")
    gagal_gemini = sum(x[1].guided_mode for x in results)
    if gagal_gemini:
        text += f" ({gagal_gemini} balasan memakai cadangan tanpa Gemini.)"
    return text


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--terpandu", action="store_true", help="jangan pakai Gemini walau GEMINI_API_KEY ada")
    args = ap.parse_args(argv)
    logging.basicConfig(level=logging.ERROR, format="%(levelname)s %(name)s: %(message)s")

    cfg = AISettings.from_env()
    if args.terpandu or not cfg.gemini_api_key:
        cfg = replace(cfg, gemini_api_key="")
        llm, mode = OfflineLLM(), "terpandu (tanpa Gemini)"
    else:
        llm = build_llm(cfg.gemini_api_key, cfg.gemini_model, cfg.gemini_timeout_s)
        mode = f"Gemini asli (`{cfg.gemini_model}`)"

    kb = KnowledgeBase.from_backend(_KatalogTiruan(), ttl_s=cfg.catalog_ttl_s)
    sets = [("Set utama", load_rows(CSV_PATH)), ("Set tambahan", load_rows(CSV_TAMBAHAN_PATH))]
    routers = [("model AE-1 asli (`models/best_model.joblib`)", SklearnIntentClassifier(str(MODEL_PATH))),
               ("baseline kata kunci (`KeywordIntentClassifier`)", KeywordIntentClassifier())]

    print(f"Tanggal pengujian: {datetime.now(TZ):%d-%m-%Y %H:%M} WIB  ")
    print(f"Mode Gemini: {mode}  ")
    print(f"Ambang intent: {cfg.intent_threshold:.2f}, percakapan baru per pertanyaan, saluran WhatsApp")
    for set_name, rows in sets:
        for name, clf in routers:
            results = run(rows, clf, llm, kb, cfg)
            print(f"\n#### {set_name}, router: {name}\n")
            print("\n".join(table(results)))
            print(f"\n{summary(results)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
