"""Menulis outputs/analytics_data.json untuk tim Full-stack.  Jalankan: python -m analysis.export"""
import json

from analysis import analytics
from analysis.data_loader import load_bookings
from analysis.insights import build_insights
from config import DATA_IS_DUMMY, DATA_PATH, OUTPUT_PATH, reference_date as default_reference


def build_payload(df, is_dummy=DATA_IS_DUMMY) -> dict:
    reference_date = default_reference(is_dummy)
    start, end = df["tanggal"].min(), df["tanggal"].max()

    def records(table):
        table = table.copy()
        if "periode" in table:
            table["periode"] = table["periode"].dt.strftime("%Y-%m-%d")
        return json.loads(table.to_json(orient="records"))

    return {
        "meta": {
            "jenis_data": "simulasi" if is_dummy else "aktual",
            "periode_mulai": str(start.date()),
            "periode_selesai": str(end.date()),
            "tanggal_acuan_status": str(reference_date),
        },
        "definisi_kpi": analytics.KPI_DEFINITIONS,
        "kpi": analytics.kpis(df, reference_date),
        "jadwal_lewat_menunggu": int(len(analytics.overdue(df, reference_date))),
        "tren_harian": records(analytics.trend(df, "D")),
        "tren_mingguan": records(analytics.trend(df, "W")),
        "tren_bulanan": records(analytics.trend(df, "M")),
        "layanan": records(analytics.breakdown(df, "keperluan")),
        "jenis_hewan": records(analytics.breakdown(df, "jenis_hewan")),
        "hari": records(analytics.by_weekday(df, start, end)),
        "jam": records(analytics.by_hour(df)),
        "insights": build_insights(df, reference_date, start, end),
    }


if __name__ == "__main__":
    payload = build_payload(load_bookings(DATA_PATH))
    OUTPUT_PATH.parent.mkdir(exist_ok=True)
    OUTPUT_PATH.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    print("Tersimpan", OUTPUT_PATH)
