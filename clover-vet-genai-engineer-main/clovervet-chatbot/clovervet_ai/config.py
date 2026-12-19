"""Konfigurasi bagian AI chatbot: Gemini, router intent, dan aturan booking yang
dipakai untuk validasi percakapan.

Semua angka aturan booking di sini adalah asumsi sementara atau berasal dari
notebook tim (sumber dicatat per baris). Validasi akhir ketersediaan slot tetap
dilakukan backend FS; chatbot hanya memakai aturan ini untuk menolak jawaban yang
jelas tidak mungkin (tanggal lampau, jam di luar operasional) sebelum memanggil backend.
"""
from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from datetime import time
from functools import lru_cache
from pathlib import Path
from zoneinfo import ZoneInfo

DATA_DIR = Path(__file__).parent / "data"
TZ = ZoneInfo("Asia/Jakarta")


@dataclass(frozen=True)
class BookingRules:
    open_time: time = time(9, 0)          # jam buka 09.00 (perlu konfirmasi PIC)
    last_slot: time = time(20, 0)         # asumsi: slot terakhir 20.00
    slot_minutes: int = 30                # notebook Bening: jeda 30 menit
    min_lead_minutes: int = 120           # asumsi: paling cepat 2 jam dari sekarang
    max_days_ahead: int = 14              # asumsi: paling jauh 14 hari
    # notebook Bening: drh. Indra libur hari Rabu, drh. Syaiful praktik hari Rabu
    doctor_days_off: dict[str, list[int]] = field(default_factory=lambda: {"indra": [2]})
    doctor_display: dict[str, str] = field(default_factory=lambda: {"indra": "drh. Indra", "syaiful": "drh. Syaiful"})

    @classmethod
    def from_backend(cls, config: dict, base: "BookingRules | None" = None) -> "BookingRules":
        """Aturan dari GET /api/config backend (backend/src/config/aturan.js), supaya validasi chatbot
        selalu sama dengan validasi backend. Kolom yang tidak ada atau tidak valid memakai nilai `base`."""
        base = base or cls()

        def jam(key: str, default: time) -> time:
            try:
                return time.fromisoformat(str(config[key]))
            except (KeyError, ValueError, TypeError):
                return default

        def angka(key: str, default: int) -> int:
            v = config.get(key)
            return int(v) if isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0 else default

        return cls(
            open_time=jam("jam_buka", base.open_time),
            last_slot=jam("slot_terakhir", base.last_slot),
            slot_minutes=angka("durasi_slot_menit", base.slot_minutes),
            min_lead_minutes=angka("batas_minimal_jam", base.min_lead_minutes // 60) * 60,
            max_days_ahead=angka("batas_maksimal_hari", base.max_days_ahead),
            doctor_days_off=base.doctor_days_off,
            doctor_display=base.doctor_display,
        )


@dataclass(frozen=True)
class AISettings:
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.1-flash-lite"
    gemini_timeout_s: float = 10.0
    intent_threshold: float = 0.30        # threshold awal AE-1 (belum final, lihat notebook training)
    # Threshold khusus darurat: lebih rendah karena salah lewat lebih berbahaya daripada salah tangkap.
    # Model AE-1 versi 2 menangkap semua darurat di validation_data.csv, dan teks acak ("qwerty zxcv")
    # mendapat skor darurat ~0,12, jadi 0,20 masih di atas derau.
    emergency_threshold: float = 0.20
    # Di atas ambang ini tebakan darurat model langsung dipercaya. Di antara emergency_threshold dan ambang
    # ini model ragu: bila Gemini aktif, konsultasi Gemini menilai urgensinya dan bila Gemini gagal tetap
    # dianggap darurat. EMERGENCY_RX (kejang, muntah darah, racun, dll) berlaku di skor berapa pun.
    # Diukur pada model AE-1 versi 2 (word + char TF-IDF, 14 Des 2026): darurat asli yang lolos aturan kata
    # kunci mendapat 0,43-0,47 ("makan lily lalu muntah dan lemas", "kaki membengkak besar"), sedangkan keluhan
    # biasa sampai 0,36 ("muntah terus dari pagi"), "bersin terus dari kemarin" 0,29, "buruk rupa" 0,25.
    # Versi 1 memakai 0,35; di versi 2 itu membuat "muntah terus dari pagi" langsung di-handover sebagai darurat.
    emergency_threshold_consult: float = 0.40
    max_unclear: int = 2                  # 2x tidak dipahami -> handover
    max_field_retry: int = 2              # 2x jawaban slot tidak valid -> tawarkan admin
    session_ttl_minutes: int = 30
    catalog_ttl_s: float = 600.0          # cache katalog layanan dari backend (10 menit)
    # Persona Clovie membalas seperti admin di WhatsApp: pilihan ditulis di kalimat, tanpa tombol.
    # Nyalakan bila frontend ingin tetap menampilkan tombol balasan cepat.
    quick_replies: bool = False
    rules: BookingRules = field(default_factory=BookingRules)

    @classmethod
    def from_env(cls) -> "AISettings":
        g = os.environ.get
        return cls(
            gemini_api_key=g("GEMINI_API_KEY", "").strip(),
            gemini_model=g("GEMINI_MODEL", "gemini-3.1-flash-lite").strip(),
            gemini_timeout_s=float(g("GEMINI_TIMEOUT_S", "10")),
            intent_threshold=float(g("INTENT_THRESHOLD", "0.30")),
            emergency_threshold=float(g("EMERGENCY_THRESHOLD", "0.20")),
            catalog_ttl_s=float(g("CATALOG_TTL_S", "600")),
            quick_replies=g("QUICK_REPLIES", "0").strip().lower() in ("1", "true", "ya", "yes"),
        )


@lru_cache(maxsize=1)
def load_clinic_info() -> dict:
    with open(DATA_DIR / "clinic_info.json", encoding="utf-8") as f:
        return json.load(f)
