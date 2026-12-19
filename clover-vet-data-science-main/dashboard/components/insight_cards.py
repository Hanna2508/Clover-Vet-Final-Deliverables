from html import escape

import streamlit as st

from analysis.insights import num

ACCENTS = {"Layanan": "#426e55", "Kepadatan hari": "#3b7dd8", "Jam sibuk": "#7a5cc2",
           "Perlu tindakan": "#b07a06", "Pembatalan": "#c8453c"}


def _bars(rows):
    top = max(value for _, value in rows) or 1
    return "".join(
        f'<div class="cv-bar"><span>{escape(str(label))}</span>'
        f'<i><b style="width:{100 * value / top:.0f}%"></b></i><em>{num(value)}</em></div>'
        for label, value in rows)


def _card(item):
    t = {k: escape(str(v)) for k, v in item.items() if k != "batang"}
    return (f'<div class="cv-ins" style="--accent:{ACCENTS.get(item["topik"], "#426e55")}">'
            f'<span class="cv-tag">{t["topik"]}</span><h4>{t["judul"]}</h4>'
            f'<div class="cv-big"><strong>{t["angka"]}</strong><span>{t["keterangan"]}</span></div>'
            f'{_bars(item["batang"])}'
            f'<div class="cv-action"><small>Rekomendasi</small>{t["rekomendasi"]}</div>'
            f'<details><summary>Lihat temuan dan data</summary>'
            f'<p><b>Temuan.</b> {t["temuan"]}</p><p><b>Data pendukung.</b> {t["data"]}</p>'
            f'<p><b>Implikasi.</b> {t["implikasi"]}</p></details></div>')


def render_insights(items):
    st.markdown('<div class="cv-ins-grid">' + "".join(_card(i) for i in items) + "</div>",
                unsafe_allow_html=True)
