import pandas as pd
import plotly.graph_objects as go
import streamlit as st

from config import PRIMARY, STATUS_COLORS, STATUSES

INK, MUTED, GRID = "#1f2933", "#6b7280", "#ececE8"


def _show(fig, height, key):
    fig.update_layout(
        height=height, margin=dict(l=8, r=24, t=8, b=8), paper_bgcolor="white", plot_bgcolor="white",
        font=dict(family="Inter, sans-serif", size=12, color=MUTED), hoverlabel=dict(bgcolor="white"),
        legend=dict(orientation="h", y=1.12, x=0, title=None, traceorder="normal"),
    )
    if fig.data and fig.data[0].type == "pie":
        fig.update_layout(margin=dict(t=28, b=28), legend=dict(orientation="v", y=0.5, x=1, yanchor="middle"))
    st.plotly_chart(fig, width="stretch", config={"displayModeBar": False}, key=key)


def trend_chart(table, grouping, mode="Total", start=None, end=None, reference=None):
    """mode Total: garis total booking. mode Per status: batang bertumpuk."""
    fig = go.Figure()
    if mode == "Per status":
        for status in STATUSES:
            fig.add_bar(x=table["periode"], y=table[status], name=status.capitalize(),
                        marker=dict(color=STATUS_COLORS[status], line=dict(color="white", width=1)))
        fig.update_layout(barmode="stack", hovermode="x unified")
    else:
        x, y = table["periode"], table["total"]
        unit = {"D": "hari", "W": "minggu", "M": "bulan"}[grouping]
        fig.add_scatter(x=x, y=y, name="Total booking", mode="lines+markers",
                        line=dict(color=PRIMARY, width=2.5), marker=dict(size=6, color=PRIMARY),
                        hovertemplate="%{x|%d/%m/%Y}<br>%{y} booking per " + unit + "<extra></extra>")
        if grouping == "D" and len(table) >= 7:
            fig.add_scatter(x=x, y=y.rolling(7).mean().round(1), name="Rata-rata 7 hari", mode="lines",
                            line=dict(color="#3b7dd8", width=2, dash="dot"),
                            hovertemplate="%{x|%d/%m/%Y}<br>rata-rata %{y}<extra></extra>")
        if grouping != "D" and start is not None:
            ends = x + (pd.Timedelta(days=6) if grouping == "W" else pd.offsets.MonthEnd(0))
            partial = (x < pd.Timestamp(start)) | (ends > pd.Timestamp(end))
            if partial.any():
                fig.add_scatter(x=x[partial], y=y[partial], name="Periode tidak lengkap", mode="markers",
                                marker=dict(size=10, color="white", line=dict(color="#c98a0a", width=2.5)),
                                hovertemplate="%{x|%d/%m/%Y}<br>%{y} booking, periode tidak lengkap<extra></extra>")
        fig.update_layout(hovermode="closest")
        fig.update_yaxes(rangemode="tozero")
        if reference is not None and table["periode"].min() <= pd.Timestamp(reference) <= table["periode"].max() + pd.Timedelta(days=31):
            ref = pd.Timestamp(reference)
            fig.add_shape(type="line", x0=ref, x1=ref, y0=0, y1=1, yref="paper",
                          line=dict(color="#c98a0a", width=1.5, dash="dash"))
            fig.add_annotation(x=ref, y=1, yref="paper", text="Tanggal acuan", showarrow=False,
                               xanchor="left", yanchor="bottom", font=dict(size=11, color="#8a6208"))
    fig.update_yaxes(gridcolor=GRID, zeroline=False, title="Booking")
    if grouping == "M":
        fig.update_xaxes(tickvals=table["periode"], tickformat="%m/%Y")
    else:
        fig.update_xaxes(tickformat="%d/%m")
    fig.update_xaxes(hoverformat="%d/%m/%Y")
    _show(fig, 360, "trend")


def hbar(labels, values, key, colors=PRIMARY, suffix="", height=None):
    fig = go.Figure(go.Bar(
        x=values, y=labels, orientation="h", marker=dict(color=colors, cornerradius=6), text=[f"{v}{suffix}" for v in values],
        textposition="outside", textfont=dict(color=INK), cliponaxis=False,
        hovertemplate="%{y}<br>%{x}" + suffix + "<extra></extra>",
    ))
    fig.update_xaxes(visible=False, range=[0, max(list(values) + [1]) * 1.15])
    fig.update_yaxes(autorange="reversed", ticksuffix="  ")
    _show(fig, height or max(180, 36 * len(labels) + 30), key)


def vbar(labels, values, key, unit, colors=PRIMARY):
    fig = go.Figure(go.Bar(x=labels, y=values, marker=dict(color=colors, cornerradius=6),
                           text=values, textposition="outside", cliponaxis=False,
                           hovertemplate="%{x}<br>%{y} " + unit + "<extra></extra>"))
    fig.update_yaxes(gridcolor=GRID, zeroline=False)
    fig.update_xaxes(type="category")
    _show(fig, 280, key)


def highlight(values, top=1, color=PRIMARY, muted="#cfd8d2"):
    """Warna penuh untuk nilai tertinggi, warna pudar untuk lainnya."""
    values = list(values)
    best = set(sorted(range(len(values)), key=lambda i: -values[i])[:top])
    return [color if i in best else muted for i in range(len(values))]


def donut(labels, values, colors, key, height=280):
    total = sum(values)
    fig = go.Figure(go.Pie(
        labels=labels, values=values, hole=0.66, sort=False, direction="clockwise",
        marker=dict(colors=colors, line=dict(color="white", width=3)),
        texttemplate="%{value}", textposition="outside",
        hovertemplate="%{label}<br>%{value} booking (%{percent})<extra></extra>",
    ))
    fig.add_annotation(text=f"<b>{total}</b><br>booking", showarrow=False, font=dict(size=18, color=INK))
    _show(fig, height, key)
