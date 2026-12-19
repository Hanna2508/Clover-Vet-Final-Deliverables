import { useEffect, useState } from 'react'
import { FiDownload, FiLock } from 'react-icons/fi'
import { getSlipGaji, periodeSekarang, PERAN, NAMA_BULAN } from '../services/gajiService'
import { semuaPeran } from '../services/karyawanService'
import { getPenggunaAktif } from '../services/authService'
import { downloadSlipGajiPdf, nomorSlip } from '../utils/slipGajiPdf'
import { formatRupiah, formatTanggal, formatTanggalJam } from '../utils/format'
import RincianGaji from '../components/RincianGaji'
import { RincianOmzet } from './LaporanGaji'
import './Tagihan.css'
import './Manajemen.css'
import './LaporanGaji.css'
import './SlipGaji.css'

function daftarTahun() {
    const sekarang = new Date().getFullYear()
    return [sekarang - 1, sekarang, sekarang + 1]
}

function SlipGaji() {
    const user = getPenggunaAktif()
    const awal = periodeSekarang()
    const [bulan, setBulan] = useState(awal.bulan)
    const [tahun, setTahun] = useState(awal.tahun)
    const [slip, setSlip] = useState(null)
    const [loading, setLoading] = useState(true)
    const [mengunduh, setMengunduh] = useState(false)
    const [error, setError] = useState('')

    useEffect(() => {
        let batal = false
        getSlipGaji(bulan, tahun)
            .then((data) => {
                if (batal) return
                setSlip(data)
                setError('')
                setLoading(false)
            })
            .catch((err) => {
                if (batal) return
                setSlip(null)
                setError(err.message)
                setLoading(false)
            })
        return () => { batal = true }
    }, [bulan, tahun])

    function gantiPeriode(b, t) {
        setLoading(true)
        setBulan(b)
        setTahun(t)
    }

    async function unduh() {
        setMengunduh(true)
        try {
            await downloadSlipGajiPdf(slip)
        } finally {
            setMengunduh(false)
        }
    }

    return (
        <div className="tagihan-page">
            <div className="page-header">
                <div>
                    <h1>Slip Gaji</h1>
                    <p>Slip gaji {user.nama}</p>
                </div>
                <div className="filter-periode">
                    <select value={bulan} onChange={(e) => gantiPeriode(Number(e.target.value), tahun)} aria-label="Bulan">
                        {NAMA_BULAN.map((nama, i) => (
                            <option key={nama} value={i + 1}>{nama}</option>
                        ))}
                    </select>
                    <select value={tahun} onChange={(e) => gantiPeriode(bulan, Number(e.target.value))} aria-label="Tahun">
                        {daftarTahun().map((t) => (
                            <option key={t} value={t}>{t}</option>
                        ))}
                    </select>
                </div>
            </div>

            {loading && <div className="card"><p>Memuat slip gaji...</p></div>}

            {!loading && error && <div className="card"><p className="teks-error">Slip gaji gagal dimuat: {error}</p></div>}

            {!loading && !error && !slip && (
                <div className="card slip-kosong">
                    Belum ada slip gaji untuk {NAMA_BULAN[bulan - 1]} {tahun}.
                </div>
            )}

            {!loading && slip && <KartuSlip slip={slip} onUnduh={unduh} mengunduh={mengunduh} />}
        </div>
    )
}

function KartuSlip({ slip, onUnduh, mengunduh }) {
    const { periode, pengaturan } = slip

    return (
        <div className="card slip-card">
            <div className="slip-atas">
                <div>
                    <small>{nomorSlip(slip)}</small>
                    <h2>{slip.nama}</h2>
                    <p>
                        {semuaPeran(slip).map((p) => PERAN[p]).join(', ')} · Periode {periode.nama}
                        <small className="slip-rentang"> ({formatTanggal(periode.awal)} – {formatTanggal(periode.akhir)})</small>
                    </p>
                </div>
                <button className="btn-outline" onClick={onUnduh} disabled={mengunduh}>
                    <FiDownload /> {mengunduh ? 'Menyiapkan...' : 'Download PDF'}
                </button>
            </div>

            <RincianGaji data={slip} />

            <div className="slip-bersih">
                <span>Total Gaji Diterima</span>
                <strong>{formatRupiah(slip.total)}</strong>
            </div>

            {slip.rincian_omzet.length > 0 && <RincianOmzet daftar={slip.rincian_omzet} />}

            {slip.catatan && <p className="slip-catatan">Catatan: {slip.catatan}</p>}
            <small className="slip-status">
                {pengaturan.final
                    ? (
                        <>
                            <FiLock /> Final.
                            {pengaturan.difinalkan_pada && ` Difinalisasi pada ${formatTanggalJam(pengaturan.difinalkan_pada)}.`}
                        </>
                    )
                    : 'Belum difinalisasi Super Admin, angka masih bisa berubah.'}
                {' '}Dicetak {formatTanggal(new Date())}.
            </small>
        </div>
    )
}

export default SlipGaji