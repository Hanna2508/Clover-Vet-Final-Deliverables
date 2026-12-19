"""Seluruh rumus KPI dan agregasi."""
import pandas as pd

from config import DAY_NAMES, STATUSES

KPI_DEFINITIONS = {
    "total_booking": "Jumlah seluruh booking pada filter aktif",
    "selesai": "Jumlah booking berstatus selesai",
    "dikonfirmasi": "Jumlah booking berstatus dikonfirmasi",
    "menunggu": "Jumlah booking berstatus menunggu",
    "dibatalkan": "Jumlah booking berstatus dibatalkan",
    "persentase_penyelesaian": "selesai / booking dengan jadwal sampai tanggal acuan x 100",
    "persentase_pembatalan": "dibatalkan / total_booking x 100",
}


def pct(part, whole):
    return round(100 * part / whole, 1) if whole else None


def kpis(df: pd.DataFrame, reference_date) -> dict:
    counts = df["status_booking"].value_counts()
    due = df[df["tanggal"] <= pd.Timestamp(reference_date)]
    result = {"total_booking": int(len(df))}
    result.update({s: int(counts.get(s, 0)) for s in STATUSES})
    result["persentase_penyelesaian"] = pct(int((due["status_booking"] == "selesai").sum()), len(due))
    result["persentase_pembatalan"] = pct(result["dibatalkan"], len(df))
    return result


def overdue(df: pd.DataFrame, reference_date) -> pd.DataFrame:
    """Jadwal yang sudah lewat tetapi statusnya masih menunggu."""
    late = (df["tanggal"] < pd.Timestamp(reference_date)) & (df["status_booking"] == "menunggu")
    return df[late]


def trend(df: pd.DataFrame, freq: str) -> pd.DataFrame:
    """freq: D (harian), W (mingguan, mulai Senin), M (bulanan)."""
    period = df["tanggal"].dt.to_period(freq).dt.start_time.rename("periode")
    table = df.groupby([period, "status_booking"]).size().unstack(fill_value=0)
    table = table.reindex(columns=STATUSES, fill_value=0)
    if len(table):
        full = pd.period_range(table.index.min(), table.index.max(), freq=freq).start_time
        table = table.reindex(full, fill_value=0)
    table["total"] = table[STATUSES].sum(axis=1)
    return table.rename_axis("periode").reset_index()


def breakdown(df: pd.DataFrame, column: str) -> pd.DataFrame:
    table = df.groupby(column).agg(
        jumlah=("booking_id", "size"),
        dibatalkan=("status_booking", lambda s: int((s == "dibatalkan").sum())),
    )
    table["persentase"] = (100 * table["jumlah"] / len(df)).round(1)
    table["persentase_pembatalan"] = (100 * table["dibatalkan"] / table["jumlah"]).round(1)
    return table.sort_values("jumlah", ascending=False).reset_index()


def by_weekday(df: pd.DataFrame, start, end) -> pd.DataFrame:
    """Rata-rata booking per tanggal, agar hari yang muncul lebih sering tidak tampak lebih ramai."""
    calendar = pd.date_range(start, end)
    days = pd.Series(calendar.dayofweek).value_counts().reindex(range(7), fill_value=0)
    total = df["hari"].value_counts().reindex(range(7), fill_value=0)
    return pd.DataFrame({
        "hari": DAY_NAMES,
        "jumlah": total.values,
        "jumlah_tanggal": days.values,
        "rata_rata": (total / days.where(days > 0)).round(1).fillna(0).values,
    })


def by_hour(df: pd.DataFrame) -> pd.DataFrame:
    counts = df["jam"].value_counts().sort_index()
    if counts.empty:
        return pd.DataFrame(columns=["jam", "jumlah"])
    counts = counts.reindex(range(counts.index.min(), counts.index.max() + 1), fill_value=0)
    return pd.DataFrame({"jam": [f"{h:02d}.00" for h in counts.index], "jumlah": counts.values})
