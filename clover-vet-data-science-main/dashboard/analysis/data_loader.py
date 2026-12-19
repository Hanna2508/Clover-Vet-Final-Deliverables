"""Membaca, memvalidasi, dan menyiapkan data booking. Tidak bergantung pada Streamlit."""
import pandas as pd

from config import MAX_UPLOAD_ROWS, STATUSES

REQUIRED = ["booking_id", "tanggal_final", "jam_final", "keperluan", "status_booking", "jenis_hewan"]
OPTIONAL = ["ras_hewan"]


class DataError(ValueError):
    """Kesalahan data dengan pesan yang dapat ditampilkan kepada pengguna."""


def load_bookings(source) -> pd.DataFrame:
    try:
        raw = pd.read_csv(source, dtype=str)
    except (pd.errors.ParserError, pd.errors.EmptyDataError, UnicodeDecodeError) as exc:
        raise DataError("File tidak dapat dibaca sebagai CSV berformat UTF-8.") from exc

    missing = [c for c in REQUIRED if c not in raw.columns]
    if missing:
        raise DataError("Kolom wajib belum ada. " + ", ".join(missing))
    if raw.empty:
        raise DataError("File tidak berisi data booking.")
    if len(raw) > MAX_UPLOAD_ROWS:
        raise DataError(f"File melebihi batas {MAX_UPLOAD_ROWS} baris.")

    # Kolom pribadi (nama, nomor HP, alamat, catatan) sengaja tidak ikut dibawa
    df = raw[REQUIRED + [c for c in OPTIONAL if c in raw.columns]].copy()
    for col in df.columns:
        df[col] = df[col].str.strip()

    df["tanggal"] = pd.to_datetime(df["tanggal_final"], format="%Y-%m-%d", errors="coerce")
    jam = pd.to_datetime(df["jam_final"], format="%H:%M", errors="coerce")
    df["status_booking"] = df["status_booking"].str.lower()

    problems = {
        "tanggal tidak sesuai format YYYY-MM-DD": df["tanggal"].isna(),
        "jam tidak sesuai format HH:MM": jam.isna(),
        "status di luar " + "/".join(STATUSES): ~df["status_booking"].isin(STATUSES),
        "booking_id kosong atau ganda": df["booking_id"].isna() | df["booking_id"].duplicated(keep=False),
        "keperluan atau jenis_hewan kosong": df[["keperluan", "jenis_hewan"]].isna().any(axis=1),
    }
    errors = [f"{int(mask.sum())} baris dengan {label}" for label, mask in problems.items() if mask.any()]
    if errors:
        raise DataError("Data ditolak. " + ". ".join(errors) + ".")

    df["jam"] = jam.dt.hour.astype(int)
    df["jam_final"] = jam.dt.strftime("%H:%M")
    df["hari"] = df["tanggal"].dt.dayofweek
    return df.drop(columns="tanggal_final").sort_values(["tanggal", "jam_final"]).reset_index(drop=True)
