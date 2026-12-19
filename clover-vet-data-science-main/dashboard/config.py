import os
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

BASE_DIR = Path(__file__).parent
# Path relatif dihitung dari folder proyek
DATA_PATH = BASE_DIR / os.getenv("DATA_PATH", "data/clover_vet_booking_clean.csv")
# Isi "false" hanya jika DATA_PATH berisi booking aktual
DATA_IS_DUMMY = os.getenv("DATA_IS_DUMMY", "true").strip().lower() != "false"
OUTPUT_PATH = BASE_DIR / "outputs" / "analytics_data.json"

ADMIN_DASHBOARD_URL = os.getenv("ADMIN_DASHBOARD_URL", "http://localhost:5174")
MAX_UPLOAD_ROWS = 100_000

STATUSES = ["selesai", "dikonfirmasi", "menunggu", "dibatalkan"]
STATUS_COLORS = {"selesai": "#2e7d4f", "dikonfirmasi": "#3b7dd8",
                 "menunggu": "#c98a0a", "dibatalkan": "#c8453c"}
PRIMARY = "#426e55"
DAY_NAMES = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"]


def today() -> date:
    return datetime.now(ZoneInfo("Asia/Jakarta")).date()


def reference_date(is_dummy: bool) -> date:
    """Data simulasi memakai tanggal acuan tetap, data aktual memakai hari ini."""
    if not is_dummy:
        return today()
    return date.fromisoformat(os.getenv("REFERENCE_DATE", "2026-10-31"))
