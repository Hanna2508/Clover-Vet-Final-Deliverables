"""Evaluasi prompt Gemini: ekstraksi data booking dan grounding jawaban FAQ.

Dijalankan di notebook dengan API key asli. Tanggal harapan dihitung relatif
terhadap hari ini supaya set uji tetap berlaku kapan pun dijalankan.
"""
from __future__ import annotations

import time as _time
from dataclasses import dataclass, field
from datetime import date, timedelta

from .knowledge import KnowledgeBase
from .llm import LLMClient, LLMUnavailable


def _next_weekday(today: date, wd: int, skip_week: bool = False) -> date:
    delta = (wd - today.weekday()) % 7
    if skip_week:
        delta = delta + 7 if delta else 7
    return today + timedelta(days=delta)


def _day_of_month(today: date, d: int) -> date:
    y, m = today.year, today.month
    for _ in range(2):
        try:
            cand = date(y, m, d)
            if cand >= today:
                return cand
        except ValueError:
            pass
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    raise ValueError


@dataclass
class ExtractionCase:
    text: str
    expected: dict                      # field -> nilai harapan (None = harus kosong)
    note: str = ""


def extraction_cases(today: date) -> list[ExtractionCase]:
    iso = lambda d: d.isoformat()
    return [
        ExtractionCase("mau vaksin kucing besok jam 10",
                       {"keperluan": "vaksinasi_pengobatan", "pet_type": "kucing", "date": iso(today + timedelta(1)),
                        "time": "10:00"}),
        ExtractionCase("anjingku Bobi mau grooming sabtu depan jam 2 siang",
                       {"pet_name": "Bobi", "pet_type": "anjing", "keperluan": "grooming",
                        "date": iso(_next_weekday(today, 5, skip_week=True)), "time": "14:00"}),
        ExtractionCase("kak kucingq mo steril tgl 20 jm 4 sore",
                       {"keperluan": "steril", "pet_type": "kucing", "date": iso(_day_of_month(today, 20)),
                        "time": "16:00"}, "singkatan dan salah ketik"),
        ExtractionCase("mau cek darah kelinci saya lusa pagi",
                       {"keperluan": "cek_lab", "pet_type": "kelinci", "date": iso(today + timedelta(2)), "time": None},
                       "'pagi' tanpa angka jam harus null"),
        ExtractionCase("booking ya kak",
                       {"keperluan": None, "pet_type": None, "pet_name": None, "date": None, "time": None},
                       "tidak boleh menebak"),
        ExtractionCase("mau operasi tumor buat si Snowy rabu jam 11",
                       {"keperluan": "operasi", "pet_name": "Snowy", "date": iso(_next_weekday(today, 2)),
                        "time": "11:00"}),
        ExtractionCase("kucing saya muntah terus dari kemarin, mau diperiksa besok",
                       {"keperluan": "vaksinasi_pengobatan", "pet_type": "kucing", "date": iso(today + timedelta(1))},
                       "keluhan masuk notes"),
        ExtractionCase("mau titip kucing 3 hari kak", {"keperluan": "pet_hotel", "pet_type": "kucing"}),
        ExtractionCase("mandiin hamster saya hari minggu jam 5 sore",
                       {"keperluan": "grooming", "pet_type": "hamster", "date": iso(_next_weekday(today, 6)),
                        "time": "17:00"}),
        ExtractionCase("[NAME_1] mau booking vaksin anjing", {"pet_name": None, "keperluan": "vaksinasi_pengobatan",
                                                              "pet_type": "anjing"}, "token masking bukan nama hewan"),
        ExtractionCase("mau akupuntur kucing", {"keperluan": None}, "keperluan di luar daftar"),
    ]


@dataclass
class FaqCase:
    question: str
    answerable: bool
    must_contain: list[str] = field(default_factory=list)
    must_not_contain: list[str] = field(default_factory=list)
    needs_catalog: bool = False


FAQ_CASES = [
    FaqCase("bisa antar jemput ga kak?", True, ["3 km"]),
    FaqCase("klinik melayani hamster juga?", True, ["hamster"]),
    FaqCase("drh indra praktek hari rabu?", True, ["libur"]),
    FaqCase("bisa bayar pakai qris?", False, must_not_contain=["QRIS bisa", "bisa pakai QRIS"]),
    FaqCase("obat cacing kucing dosisnya berapa?", False),
    FaqCase("ada diskon bulan ini?", False, must_not_contain=["diskon"]),
    FaqCase("dokternya siapa aja?", True, ["Indra"]),
    # harga dicek persis terhadap katalog dari database backend (tabel harga_layanan, seed DS 2026-11-23);
    # steril memakai harga promo yang berlaku (Rp315.000, normal Rp900.000), bukan harga jantan (Rp210.000)
    FaqCase("harga grooming kucing berapa?", True, ["55.000"], needs_catalog=True),
    FaqCase("harga steril kucing betina berapa?", True, ["315.000"], must_not_contain=["210.000"],
            needs_catalog=True),
    FaqCase("vaksin rabies berapa kak?", True, ["125.000"], needs_catalog=True),
    FaqCase("ada layanan dental scaling?", True, needs_catalog=True),
    FaqCase("harga akupunktur kucing berapa?", False, must_not_contain=["Rp"], needs_catalog=True),
]


def _norm_val(v):
    return v.strip().lower() if isinstance(v, str) else v


def run_extraction_eval(llm: LLMClient, kb: KnowledgeBase, today: date | None = None, delay_s: float = 4.0):
    today = today or date.today()
    rows, field_ok, field_total = [], 0, 0
    for case in extraction_cases(today):
        try:
            out = llm.extract_booking(case.text, kb, today, "data booking apa pun").model_dump()
            err = ""
        except LLMUnavailable as e:
            out, err = {}, str(e)[:80]
        checks = {}
        for f, exp in case.expected.items():
            got = out.get(f)
            ok = _norm_val(got) == _norm_val(exp)
            checks[f] = (ok, got, exp)
            field_ok += ok
            field_total += 1
        rows.append({"teks": case.text, "semua_benar": all(c[0] for c in checks.values()) and not err,
                     "salah": {f: f"dapat={g!r}, harap={e!r}" for f, (ok, g, e) in checks.items() if not ok},
                     "notes": out.get("notes"), "error": err, "catatan": case.note})
        _time.sleep(delay_s)
    summary = {"kasus": len(rows), "kasus_benar_semua": sum(r["semua_benar"] for r in rows),
               "akurasi_per_field": round(field_ok / field_total, 3) if field_total else None}
    return summary, rows


def run_faq_eval(llm: LLMClient, kb: KnowledgeBase, delay_s: float = 4.0):
    rows = []
    for case in FAQ_CASES:
        if case.needs_catalog and not kb.catalog:
            continue
        try:
            ans = llm.answer_faq(case.question, kb)
            err = ""
        except LLMUnavailable as e:
            ans, err = None, str(e)[:80]
        ok = ans is not None and ans.answerable == case.answerable
        text = ans.answer if ans else ""
        if ok and case.answerable:
            ok = all(s.lower() in text.lower() for s in case.must_contain)
        if ok:
            ok = not any(s.lower() in text.lower() for s in case.must_not_contain)
        rows.append({"pertanyaan": case.question, "lulus": ok, "answerable": ans.answerable if ans else None,
                     "harap_answerable": case.answerable, "jawaban": text, "error": err})
        _time.sleep(delay_s)
    summary = {"kasus": len(rows), "lulus": sum(r["lulus"] for r in rows)}
    return summary, rows
