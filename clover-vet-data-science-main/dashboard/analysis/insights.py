"""Insight dibangun dari angka hasil hitung, mengikuti filter yang aktif."""
import pandas as pd

from analysis import analytics

MIN_SAMPLE = 30
MIN_GROUP = 20


def num(value):
    """Format desimal Indonesia."""
    return f"{value:g}".replace(".", ",")


def build_insights(df: pd.DataFrame, reference_date, start, end) -> list[dict]:
    if len(df) < MIN_SAMPLE:
        return []
    out = []
    total = len(df)

    services = analytics.breakdown(df, "keperluan")
    if len(services) > 1:
        top = services.head(2)
        share = analytics.pct(int(top["jumlah"].sum()), total)
        names = " dan ".join(top["keperluan"])
        out.append({
            "judul": "Permintaan terpusat pada dua layanan",
            "topik": "Layanan", "angka": f"{num(share)}%", "keterangan": "booking ada di dua layanan teratas",
            "batang": [[r.keperluan, int(r.jumlah)] for r in services.head(3).itertuples()],
            "temuan": f"{names} adalah layanan yang paling banyak dipesan.",
            "data": f"{top.iloc[0]['jumlah']} dan {top.iloc[1]['jumlah']} booking, gabungan {num(share)}% dari {total}.",
            "implikasi": "Ketersediaan petugas dan perlengkapan kedua layanan ini paling berpengaruh pada antrean.",
            "rekomendasi": "Prioritaskan jadwal petugas serta stok perlengkapan untuk kedua layanan tersebut.",
        })

    week = analytics.by_weekday(df, start, end)
    week = week[week["jumlah_tanggal"] > 0]
    if len(week) == 7:
        busy, quiet = week.loc[week["rata_rata"].idxmax()], week.loc[week["rata_rata"].idxmin()]
        if busy["rata_rata"] >= 1.25 * week["rata_rata"].mean():
            out.append({
                "judul": f"{busy['hari']} adalah hari tersibuk",
                "topik": "Kepadatan hari", "angka": num(busy["rata_rata"]), "keterangan": f"booking rata-rata tiap {busy['hari']}",
                "batang": [[busy["hari"], float(busy["rata_rata"])], ["Rata-rata", round(float(week["rata_rata"].mean()), 1)], [quiet["hari"], float(quiet["rata_rata"])]],
                "temuan": f"Rata-rata booking pada hari {busy['hari']} jauh di atas hari lain.",
                "data": f"{num(busy['rata_rata'])} booking per hari {busy['hari']}, sedangkan {quiet['hari']} {num(quiet['rata_rata'])}.",
                "implikasi": f"Risiko antrean paling besar ada pada hari {busy['hari']}.",
                "rekomendasi": f"Tambah petugas pada hari {busy['hari']} dan arahkan jadwal yang fleksibel ke hari {quiet['hari']}.",
            })

    hours = analytics.by_hour(df)
    peak = hours.nlargest(3, "jumlah")
    # tampil hanya jika tiga jam teratas minimal 25% di atas rata-rata per jam
    if len(hours) > 3 and peak["jumlah"].mean() >= 1.25 * hours["jumlah"].mean():
        out.append({
            "judul": "Jam kedatangan menumpuk pada waktu tertentu",
            "topik": "Jam sibuk", "angka": f"{num(analytics.pct(int(peak['jumlah'].sum()), total))}%", "keterangan": "booking ada di tiga jam terpadat",
            "batang": [[r.jam, int(r.jumlah)] for r in peak.itertuples()],
            "temuan": "Tiga jam terpadat adalah " + ", ".join(peak["jam"]) + ".",
            "data": f"{int(peak['jumlah'].sum())} booking ({num(analytics.pct(int(peak['jumlah'].sum()), total))}%) berada pada tiga jam tersebut.",
            "implikasi": "Antrean dan waktu tunggu cenderung naik pada jam itu.",
            "rekomendasi": "Hindari waktu istirahat petugas pada jam terpadat dan tawarkan jam lain saat konfirmasi.",
        })

    pending = df[(df["status_booking"] == "menunggu") & (df["tanggal"] >= pd.Timestamp(reference_date))]
    if len(pending):
        soon = pending[pending["tanggal"] <= pd.Timestamp(reference_date) + pd.Timedelta(days=7)]
        later = (df["tanggal"] > pd.Timestamp(reference_date)) & (df["status_booking"] != "dibatalkan")
        upcoming = df[later | df.index.isin(pending.index)]
        out.append({
            "judul": "Antrean konfirmasi perlu ditindaklanjuti",
            "topik": "Perlu tindakan", "angka": str(len(pending)), "keterangan": "jadwal mendatang masih menunggu",
            "batang": [["Semua mendatang", len(upcoming)], ["Menunggu", len(pending)], ["Dalam 7 hari", len(soon)]],
            "temuan": "Sebagian jadwal mendatang belum dikonfirmasi.",
            "data": f"{len(pending)} dari {len(upcoming)} jadwal mendatang berstatus menunggu, {len(soon)} di antaranya jatuh dalam 7 hari setelah tanggal acuan.",
            "implikasi": "Jadwal yang belum pasti menyulitkan pengaturan petugas.",
            "rekomendasi": f"Konfirmasi {len(soon)} jadwal terdekat lebih dahulu.",
        })

    eligible = services[services["jumlah"] >= MIN_GROUP]
    if len(eligible) > 1:
        worst = eligible.loc[eligible["persentase_pembatalan"].idxmax()]
        overall = analytics.pct(int((df["status_booking"] == "dibatalkan").sum()), total)
        if worst["persentase_pembatalan"] > overall:
            out.append({
                "judul": f"Pembatalan tertinggi pada {worst['keperluan']}",
                "topik": "Pembatalan", "angka": f"{num(worst['persentase_pembatalan'])}%", "keterangan": f"booking {worst['keperluan']} dibatalkan",
                "batang": [[worst["keperluan"], float(worst["persentase_pembatalan"])], ["Semua layanan", overall]],
                "temuan": f"{worst['keperluan']} lebih sering dibatalkan dibanding rata-rata.",
                "data": f"{worst['dibatalkan']} dari {worst['jumlah']} booking ({num(worst['persentase_pembatalan'])}%), rata-rata keseluruhan {num(overall)}%.",
                "implikasi": "Slot yang batal dapat menjadi waktu kosong. Jumlah kasusnya kecil sehingga perlu dipantau sebelum disimpulkan.",
                "rekomendasi": "Kirim pengingat sehari sebelum jadwal dan catat alasan pembatalan.",
            })
    return out
