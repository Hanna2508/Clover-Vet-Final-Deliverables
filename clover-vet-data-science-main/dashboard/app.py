import html
import re
from datetime import datetime
from zoneinfo import ZoneInfo

import streamlit as st

from analysis import analytics
from analysis.data_loader import REQUIRED, DataError, load_bookings
from analysis.insights import MIN_SAMPLE, build_insights
from components import charts
from components.insight_cards import render_insights
from components.metrics import render_kpis, render_pets
from components.tables import render_table
from config import (ADMIN_DASHBOARD_URL, BASE_DIR, DATA_IS_DUMMY, DATA_PATH,
                    STATUS_COLORS, STATUSES, reference_date)

st.set_page_config(page_title="Business Analytics · Clover Vet", page_icon=str(BASE_DIR / "assets" / "favicon.png"), layout="wide")
st.markdown(f"<style>{(BASE_DIR / 'assets' / 'style.css').read_text()}</style>", unsafe_allow_html=True)


@st.cache_data
def load_default(mtime):
    return load_bookings(DATA_PATH)


def updated_at(timestamp):
    return datetime.fromtimestamp(timestamp, ZoneInfo("Asia/Jakarta")).strftime("%d-%m-%Y %H.%M WIB")


with st.sidebar:
    st.markdown('<div class="cv-brand">Clover Vet</div><div class="cv-sub">Business Analytics</div>',
                unsafe_allow_html=True)
    st.markdown(f'<a class="cv-back" target="_self" href="{html.escape(ADMIN_DASHBOARD_URL)}">← Kembali ke Admin Dashboard</a>',
                unsafe_allow_html=True)

    with st.expander("Perbarui data (unggah CSV)"):
        st.caption("Kolom wajib " + ", ".join(REQUIRED) + ". Data hanya dipakai selama sesi ini.")
        upload = st.file_uploader("File CSV", type="csv", label_visibility="collapsed")
        data_is_dummy = st.checkbox("File ini data simulasi", value=True, disabled=upload is None)

df, source_note, is_dummy = None, "", DATA_IS_DUMMY
if upload is not None:
    try:
        with st.spinner("Memproses file..."):
            df = load_bookings(upload)
        if st.session_state.get("upload_id") != upload.file_id:
            st.session_state.upload_id = upload.file_id
            st.session_state.upload_time = datetime.now().timestamp()
        st.sidebar.success(f"Berhasil memuat {len(df)} booking.")
        source_note = f"Unggahan {upload.name}, {updated_at(st.session_state.upload_time)}"
        is_dummy = data_is_dummy
    except DataError as exc:
        st.sidebar.error(str(exc))
        st.sidebar.warning("Dashboard tetap menampilkan data bawaan.")

if df is None:
    try:
        df = load_default(DATA_PATH.stat().st_mtime)
    except (DataError, OSError) as exc:
        st.error(f"Data bawaan gagal dimuat. {exc}")
        st.stop()
    source_note = f"{DATA_PATH.name}, diperbarui {updated_at(DATA_PATH.stat().st_mtime)}"

reference = reference_date(is_dummy)
data_start, data_end = df["tanggal"].min().date(), df["tanggal"].max().date()

with st.sidebar:
    st.markdown("**Filter**")
    period = st.date_input("Periode jadwal", (data_start, data_end), min_value=data_start,
                           max_value=data_end, format="DD/MM/YYYY", key=f"p-{data_start}-{data_end}")
    services = st.multiselect("Layanan", sorted(df["keperluan"].unique()), placeholder="Semua layanan")
    statuses = st.multiselect("Status", STATUSES, placeholder="Semua status", format_func=str.capitalize)
    pets = st.multiselect("Jenis hewan", sorted(df["jenis_hewan"].unique()), placeholder="Semua jenis")
    reference = st.date_input("Tanggal acuan status", reference, format="DD/MM/YYYY",
                              key=f"ref-{reference}",
                              help="Jadwal sampai tanggal ini dianggap sudah jatuh tempo.")

# Selama rentang baru dipilih sebagian, date_input hanya berisi satu tanggal
start, end = (period[0], period[-1]) if period else (data_start, data_end)
mask = df["tanggal"].dt.date.between(start, end)
for column, chosen in (("keperluan", services), ("status_booking", statuses), ("jenis_hewan", pets)):
    if chosen:
        mask &= df[column].isin(chosen)
data = df[mask]

st.markdown(
    '<div class="cv-hero"><div><h1 class="cv-title">Business Analytics</h1>'
    f'<div class="cv-desc">Ringkasan aktivitas booking Clover Vet Pamulang</div>'
    f'<div class="cv-chips"><span>Periode {start:%d-%m-%Y} sampai {end:%d-%m-%Y}</span>'
    f'<span>{html.escape(source_note)}</span></div></div></div>',
    unsafe_allow_html=True)
if is_dummy:
    st.markdown(
        f'<div class="cv-notice"><b>Data simulasi.</b> Angka di halaman ini bukan catatan booking aktual '
        f'Clover Vet. Status dibaca per {reference:%d-%m-%Y}.</div>', unsafe_allow_html=True)

if data.empty:
    st.info("Tidak ada data untuk filter ini. Ubah periode atau pilihan filter.")
    st.stop()

render_kpis(analytics.kpis(data, reference))
late = analytics.overdue(data, reference)
if len(late):
    st.warning(f"**{len(late)} jadwal sudah lewat tetapi masih menunggu.** "
               "Mohon perbarui statusnya menjadi selesai atau dibatalkan.")
    with st.expander("Lihat daftar jadwal tersebut"):
        st.dataframe(late[["booking_id", "tanggal", "jam_final", "keperluan", "jenis_hewan"]].rename(columns={
            "booking_id": "ID Booking", "tanggal": "Tanggal", "jam_final": "Jam",
            "keperluan": "Layanan", "jenis_hewan": "Jenis Hewan"}),
            width="stretch", hide_index=True,
            column_config={"Tanggal": st.column_config.DateColumn(format="DD/MM/YYYY")})
overview, detail, insight_tab, table_tab = st.tabs(
    ["Ringkasan", "Layanan & Hewan", "Business Insights", "Data Booking"])


def panel(title, note="", headline=""):
    box = st.container(border=True, key="panel-" + re.sub(r"\W+", "-", title.lower()))
    badge = f'<span class="cv-badge">{html.escape(headline)}</span>' if headline else ""
    box.markdown(f'<div class="cv-head"><div><div class="cv-h">{title}</div>'
                 f'<div class="cv-note">{note}</div></div>{badge}</div>', unsafe_allow_html=True)
    return box


with overview:
    with panel("Tren booking", "Berdasarkan tanggal jadwal kedatangan"):
        c1, c2 = st.columns(2)
        label = c1.radio("Kelompokkan", ["Harian", "Mingguan", "Bulanan"], index=1, horizontal=True)
        mode = c2.radio("Tampilan", ["Total", "Per status"], horizontal=True)
        freq = {"Harian": "D", "Mingguan": "W", "Bulanan": "M"}[label]
        charts.trend_chart(analytics.trend(data, freq), freq, mode, start, end, reference if is_dummy else None)
        if mode == "Per status":
            st.caption(f"Status dibaca per {reference:%d-%m-%Y}. Jadwal setelah tanggal itu belum dapat berstatus "
                       "selesai, sehingga warna pada bulan terakhir tidak menunjukkan penurunan penyelesaian.")
        elif is_dummy and end > reference:
            st.caption(f"Setelah tanggal acuan ({reference:%d-%m-%Y}) hanya jadwal yang sudah masuk saat itu yang tercatat, "
                       "sehingga turunnya garis di bagian kanan bukan penurunan permintaan.")
        if mode == "Total" and freq != "D":
            st.caption("Lingkaran kosong menandai periode yang tidak penuh (awal atau akhir rentang), "
                       "sehingga totalnya lebih rendah.")
    left, right = st.columns(2)
    counts = data["status_booking"].value_counts().reindex(STATUSES, fill_value=0)
    hours = analytics.by_hour(data)
    with left, panel("Status booking", "Jumlah booking per status"):
        charts.donut([s.capitalize() for s in STATUSES], counts.tolist(),
                     [STATUS_COLORS[s] for s in STATUSES], "status")
    with right, panel("Jam kedatangan", "Tiga jam terpadat disorot",
                      f"Puncak {hours.loc[hours['jumlah'].idxmax(), 'jam']}"):
        charts.vbar(hours["jam"], hours["jumlah"], "hours", "booking",
                    charts.highlight(hours["jumlah"], 3, "#7a5cc2", "#ddd5f0"))
    week = analytics.by_weekday(data, start, end)
    with panel("Kepadatan per hari", "Rata-rata booking per tanggal",
               f"{week.loc[week['rata_rata'].idxmax(), 'hari']} paling ramai"):
        charts.vbar(week["hari"], week["rata_rata"], "week", "booking per hari",
                    charts.highlight(week["rata_rata"], 1, "#3b7dd8", "#cfe0f6"))

with detail:
    service_table = analytics.breakdown(data, "keperluan")
    pet_table = analytics.breakdown(data, "jenis_hewan")
    with panel("Jenis hewan", "Jumlah booking per jenis"):
        render_pets(pet_table)
    with panel("Popularitas layanan", "Dua layanan teratas disorot",
               f"Teratas: {service_table.iloc[0]['keperluan']}"):
        charts.hbar(service_table["keperluan"], service_table["jumlah"].tolist(), "services",
                    charts.highlight(service_table["jumlah"], 2))
    with panel("Rincian per layanan", "Klik judul kolom untuk mengurutkan"):
        percent = lambda label, top: st.column_config.ProgressColumn(label, format="%.1f%%", min_value=0, max_value=top)
        st.dataframe(service_table, width="stretch", hide_index=True, column_config={
            "keperluan": "Layanan", "jumlah": "Booking", "dibatalkan": "Dibatalkan",
            "persentase": percent("Porsi", 100), "persentase_pembatalan": percent("Pembatalan", 100)})

with insight_tab:
    found = build_insights(data, reference, start, end)
    if not found:
        st.info(f"Insight memerlukan minimal {MIN_SAMPLE} booking pada filter aktif.")
    if found:
        render_insights(found)

with table_tab:
    with panel("Data booking", "Informasi pribadi pemilik tidak ditampilkan"):
        render_table(data)
