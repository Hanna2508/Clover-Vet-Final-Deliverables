
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
    FiArrowRight, FiBarChart2, FiCalendar, FiDollarSign,
    FiHeart,
} from 'react-icons/fi'
import { apiFetch } from '../services/apiClient'
import { useAuth } from '../components/useAuth'
import { formatRupiah } from '../utils/format'
import './Dashboard.css'

const STATUS_BOOKING = {
    menunggu: 'Menunggu',
    dikonfirmasi: 'Dikonfirmasi',
    dibatalkan: 'Dibatalkan',
    selesai: 'Selesai',
}

const WAKTU_MUAT = Date.now()
const PERAN_ANALITIK = ['super_admin', 'admin']
const ANALYTICS_URL = import.meta.env.VITE_ANALYTICS_URL

function tanggalHariIni(waktu) {
    return new Intl.DateTimeFormat('id-ID', {
        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    }).format(new Date(waktu))
}

function Dashboard() {
        const { user } = useAuth()
    const bisaLihatAnalitik = PERAN_ANALITIK.includes(user?.role) && Boolean(ANALYTICS_URL)
    const [ringkasan, setRingkasan] = useState(null)
    const [kunjungan, setKunjungan] = useState([])
    const [error, setError] = useState('')
    const [now, setNow] = useState(WAKTU_MUAT)

    useEffect(() => {
        let aktif = true
        let memuat = false

        async function muatRingkasan() {
            if (memuat) return
            memuat = true
            const [hasilRingkasan, hasilKunjungan] = await Promise.allSettled([
                apiFetch('/api/ringkasan'),
                apiFetch('/api/statistik/kunjungan'),
            ])
            if (aktif) {
                const galat = []
                if (hasilRingkasan.status === 'fulfilled') setRingkasan(hasilRingkasan.value)
                else galat.push('Ringkasan dashboard belum dapat dimuat.')
                if (hasilKunjungan.status === 'fulfilled') setKunjungan(hasilKunjungan.value.per_hari)
                else galat.push('Grafik kunjungan belum dapat dimuat.')
                setError(galat.join(' '))
            }
            memuat = false
        }

        muatRingkasan()
        const timer = setInterval(() => {
            if (!document.hidden) {
                muatRingkasan()
                setNow(Date.now())
            }
        }, 15000)
        return () => {
            aktif = false
            clearInterval(timer)
        }
    }, [])

    const bookingHariIni = ringkasan?.antrean_hari_ini || []
    const jumlahBooking = ringkasan?.booking_hari_ini
    const pasien = ringkasan?.pasien
    const dataGrafikKunjungan = useMemo(() => kunjungan.map((item) => ({
        key: item.tanggal,
        tanggal: new Date(`${item.tanggal}T00:00:00`),
        jumlah: item.jumlah,
        rincian: (item.rincian || []).map((rincian) => `${rincian.nama_hewan}: ${rincian.layanan}`),
    })), [kunjungan])
    const tampilkanKeuangan = ringkasan?.pendapatan_bulan_ini !== undefined &&
        ringkasan?.tagihan_menunggu_pembayaran !== undefined

    return (
        <div className="dashboard-page">
            <header className="dashboard-header">
                <div>
                    <h1>Dashboard</h1>
                    <p>Ringkasan operasional Clover Vet · {tanggalHariIni(now)}</p>
                </div>
                {bisaLihatAnalitik && (
                    <a href={ANALYTICS_URL} className="dashboard-analytics-link">
                        <FiBarChart2 aria-hidden="true" />
                        <span>Business Analytics</span>
                        <FiArrowRight aria-hidden="true" />
                    </a>
                )}
            </header>

            {error && <div className="dashboard-error" role="alert">{error}</div>}
            <section className={`dashboard-kpis ${tampilkanKeuangan ? '' : 'dashboard-kpis-operasional'}`} aria-label="Ringkasan klinik">
                <KpiCard
                    icon={<FiCalendar />}
                    label="Booking Hari Ini"
                    value={jumlahBooking ? `${jumlahBooking.total} jadwal` : '—'}
                    caption={<><span className={jumlahBooking?.menunggu ? 'dashboard-pending-text' : ''}>{jumlahBooking?.menunggu ?? 0} menunggu konfirmasi</span> · {jumlahBooking?.dikonfirmasi ?? 0} dikonfirmasi · {jumlahBooking?.selesai ?? 0} selesai</>}
                />
                <KpiCard
                    icon={<FiHeart />}
                    label="Pasien Terdaftar"
                    value={pasien ? `${pasien.total} ekor` : '—'}
                    caption={<span className="dashboard-positive">+{pasien?.baru_bulan_ini ?? 0} pasien baru bulan ini</span>}
                />
                {tampilkanKeuangan && (
                    <KpiCard
                        icon={<FiDollarSign />}
                        label="Pendapatan Bulan Ini"
                        value={formatRupiah(ringkasan.pendapatan_bulan_ini)}
                        caption={`${ringkasan.tagihan_menunggu_pembayaran.jumlah} tagihan menunggu pembayaran`}
                    />
                )}
            </section>

            <VisitChart data={dataGrafikKunjungan} />

            <article className="dashboard-card dashboard-queue">
                <div className="dashboard-card-header dashboard-queue-header">
                    <div className="dashboard-queue-heading">
                        <h2>Jadwal & Antrean Hari Ini</h2>
                        <p>{bookingHariIni.length} jadwal · {jumlahBooking?.menunggu ?? 0} menunggu konfirmasi</p>
                    </div>
                    <Link to="/booking" className="dashboard-text-link">Selengkapnya <FiArrowRight /></Link>
                </div>
                <div className="dashboard-queue-table-wrap">
                    <table className="dashboard-queue-table">
                        <thead>
                            <tr><th>Jam</th><th>Pasien & Pemilik</th><th>Layanan</th><th>Dokter / Petugas</th><th>Status</th></tr>
                        </thead>
                        <tbody>
                            {bookingHariIni.map((booking) => (
                                <tr key={booking.booking_id}>
                                    <td><span className="dashboard-time">{booking.jam}</span></td>
                                    <td><strong>{booking.nama_hewan} · {booking.jenis_hewan}</strong><small>{booking.nama_owner}</small></td>
                                    <td>{booking.keperluan.nama}</td>
                                    <td>{booking.dokter?.nama || 'Belum ditentukan'}</td>
                                    <td><BookingBadge status={booking.status_booking} /></td>
                                </tr>
                            ))}
                            {!bookingHariIni.length && (
                                <tr><td className="dashboard-chart-empty" colSpan="5">Tidak ada booking untuk hari ini.</td></tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </article>

        </div>
    )
}

function VisitChart({ data }) {
    const width = 720
    const height = 250
    const left = 38
    const right = 12
    const top = 14
    const bottom = 38
    const plotWidth = width - left - right
    const plotHeight = height - top - bottom
    const interval = Math.max(5, Math.ceil(Math.max(0, ...data.map((item) => item.jumlah)) / 30) * 5)
    const max = interval * 6
    const steps = 6
    const points = data.map((item, index) => ({
        ...item,
        x: left + (index / Math.max(data.length - 1, 1)) * plotWidth,
        y: top + plotHeight - (item.jumlah / max) * plotHeight,
    }))
    const total = data.reduce((sum, item) => sum + item.jumlah, 0)
    const rentang = data.length
        ? `${new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' }).format(data[0].tanggal)} – ${new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' }).format(data[data.length - 1].tanggal)}`
        : ''
    const labelIndex = new Set([0, ...data.map((_, index) => index).filter((index) => index % 5 === 0), data.length - 1])
    const areaPoints = points.length
        ? `${points[0].x},${top + plotHeight} ${points.map((point) => `${point.x},${point.y}`).join(' ')} ${points[points.length - 1].x},${top + plotHeight}`
        : ''

    return (
        <article className="dashboard-card dashboard-patient-chart">
            <div className="dashboard-card-header">
                <div><h2>Grafik Kunjungan Pasien Per Periode</h2><p>Periode {rentang} · {total} kunjungan</p></div>
            </div>
            <div className="dashboard-chart-wrap">
                <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={`Grafik kunjungan pasien dari tanggal 26 bulan sebelumnya sampai tanggal 25 bulan ini, total ${total} kunjungan`}>
                    <defs>
                        <linearGradient id="dashboard-visit-area" x1="0" x2="0" y1="0" y2="1">
                            <stop offset="0%" stopColor="#3b6249" stopOpacity="0.24" />
                            <stop offset="100%" stopColor="#3b6249" stopOpacity="0.02" />
                        </linearGradient>
                    </defs>
                    {Array.from({ length: steps + 1 }, (_, step) => {
                        const value = max - step * interval
                        const y = top + (step / steps) * plotHeight
                        return (
                            <g key={step}>
                                <line x1={left} x2={width - right} y1={y} y2={y} className="dashboard-chart-gridline" />
                                <text x={left - 10} y={y + 4} className="dashboard-chart-axis-label" textAnchor="end">{value}</text>
                            </g>
                        )
                    })}
                    {areaPoints && <polygon points={areaPoints} className="dashboard-chart-area" />}
                    <polyline points={points.map((point) => `${point.x},${point.y}`).join(' ')} className="dashboard-chart-line" />
                    {points.map((point, index) => (
                        <g
                            key={point.key}
                            className="dashboard-chart-point-group"
                            tabIndex="0"
                            role="img"
                            aria-label={`${new Intl.DateTimeFormat('id-ID', { dateStyle: 'full' }).format(point.tanggal)}: ${point.jumlah} kunjungan`}
                        >
                            <title>{[
                                new Intl.DateTimeFormat('id-ID', { dateStyle: 'full' }).format(point.tanggal),
                                `Total kunjungan: ${point.jumlah}`,
                                'Rincian layanan:',
                                ...(point.rincian.length ? point.rincian : ['Tidak ada rincian layanan']),
                            ].join('\n')}</title>
                            <circle cx={point.x} cy={point.y} r="8" className="dashboard-chart-hit-area" />
                            <circle cx={point.x} cy={point.y} r="3.5" className="dashboard-chart-point" />
                            {labelIndex.has(index) && (
                                <text x={point.x} y={height - 12} className="dashboard-chart-axis-label" textAnchor="middle">
                                    {new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' }).format(point.tanggal)}
                                </text>
                            )}
                        </g>
                    ))}
                </svg>
            </div>
            {!total && <p className="dashboard-chart-empty">Belum ada data kunjungan pada periode ini.</p>}
        </article>
    )
}

function KpiCard({ icon, label, value, caption }) {
    return (
        <article className="dashboard-kpi-card">
            <div className="dashboard-kpi-heading">
                <span className="dashboard-kpi-label">{label}</span>
                <span className="dashboard-kpi-icon">{icon}</span>
            </div>
            <strong className="dashboard-kpi-value">{value}</strong>
            <span className="dashboard-kpi-caption">{caption}</span>
        </article>
    )
}

function BookingBadge({ status }) {
    return <span className={`dashboard-booking-badge ${status}`}>{STATUS_BOOKING[status] || status}</span>
}

export default Dashboard
