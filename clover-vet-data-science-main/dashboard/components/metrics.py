from html import escape

import streamlit as st


def _card(label, value, note, accent, share):
    return (f'<div class="cv-card" style="--accent:{accent}"><div class="cv-top">'
            f'<span class="cv-label">{label}</span></div>'
            f'<div class="cv-value">{value}</div><i class="cv-meter"><b style="width:{share:.0f}%"></b></i>'
            f'<div class="cv-note">{note}</div></div>')


def render_kpis(k: dict):
    fmt = lambda v: "–" if v is None else f"{v:.1f}%".replace(".", ",")
    total = k["total_booking"] or 1
    part = lambda status: 100 * k[status] / total
    cards = [
        ("Total Booking", k["total_booking"], "sesuai filter aktif", "#426e55", 100),
        ("Selesai", k["selesai"], f"{fmt(k['persentase_penyelesaian'])} dari jadwal yang sudah jatuh tempo",
         "#2e7d4f", part("selesai")),
        ("Dikonfirmasi", k["dikonfirmasi"], "sudah disetujui", "#3b7dd8", part("dikonfirmasi")),
        ("Menunggu", k["menunggu"], "perlu konfirmasi", "#b07a06", part("menunggu")),
        ("Dibatalkan", k["dibatalkan"], f"{fmt(k['persentase_pembatalan'])} dari total", "#c8453c",
         part("dibatalkan")),
    ]
    st.markdown('<div class="cv-grid">' + "".join(_card(*c) for c in cards) + "</div>",
                unsafe_allow_html=True)


def render_pets(table):
    """Jenis hewan baru pada data otomatis mendapat kartu."""
    tiles = "".join(
        f'<div class="cv-pet"><div>'
        f'<small>{escape(r.jenis_hewan)}</small><strong>{r.jumlah}</strong>'
        f'<em>{f"{r.persentase:.1f}".replace(".", ",")}% booking</em></div></div>'
        for r in table.itertuples())
    st.markdown(f'<div class="cv-pets">{tiles}</div>', unsafe_allow_html=True)
