import math

import streamlit as st

COLUMNS = {"booking_id": "ID Booking", "tanggal": "Tanggal", "jam_final": "Jam", "keperluan": "Layanan",
           "jenis_hewan": "Jenis Hewan", "ras_hewan": "Ras", "status_booking": "Status"}


def render_table(df):
    left, right = st.columns([3, 1])
    query = left.text_input("Cari", placeholder="ID booking, layanan, jenis hewan, atau ras")
    size = right.selectbox("Baris per halaman", [10, 25, 50, 100], index=1)

    view = df[[c for c in COLUMNS if c in df.columns]].copy()
    view["tanggal"] = view["tanggal"].dt.strftime("%Y-%m-%d")
    if query:
        hit = view.astype(str).apply(lambda c: c.str.contains(query, case=False, regex=False)).any(axis=1)
        view = view[hit]
    if view.empty:
        st.info("Tidak ada booking yang cocok.")
        return

    pages = math.ceil(len(view) / size)
    # key berubah saat jumlah halaman berubah, sehingga halaman kembali ke 1
    page = st.number_input(f"Halaman (dari {pages})", 1, pages, 1, key=f"page-{pages}-{size}")
    shown = view.iloc[(page - 1) * size: page * size].rename(columns=COLUMNS)
    st.dataframe(shown, width="stretch", hide_index=True)
    st.caption(f"{len(view)} booking ditemukan")
    st.download_button("Unduh hasil (CSV)", view.to_csv(index=False).encode("utf-8"),
                       "booking_terfilter.csv", "text/csv")
