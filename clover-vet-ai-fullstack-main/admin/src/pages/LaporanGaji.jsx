import { useCallback, useEffect, useState } from 'react'
import { FiCheckCircle, FiDownload, FiLock, FiSearch, FiX } from 'react-icons/fi'
import {
    getLaporanGaji, simpanPenyesuaian, simpanPengaturanPeriode, finalisasiPeriode, periodeSekarang,
    PERAN, NAMA_BULAN,
} from '../services/gajiService'
import { semuaPeran, punyaPeran, hanyaGapok } from '../services/karyawanService'
import { getPenggunaAktif } from '../services/authService'
import { formatRupiah, formatTanggal, formatTanggalJam } from '../utils/format'
import { downloadSlipGajiPdf } from '../utils/slipGajiPdf'
import RincianGaji from '../components/RincianGaji'
import './Tagihan.css'
import './Manajemen.css'
import './LaporanGaji.css'
import './SlipGaji.css'

const FILTER_PERAN = [{ value: 'semua', label: 'Semua' }].concat(
    Object.entries(PERAN).map(([value, label]) => ({ value, label }))
)

function daftarTahun() {
    const sekarang = new Date().getFullYear()
    return [sekarang - 1, sekarang, sekarang + 1]
}

function LaporanGaji() {
    const awal = periodeSekarang()
    const [bulan, setBulan] = useState(awal.bulan)
    const [tahun, setTahun] = useState(awal.tahun)

    const [laporan, setLaporan] = useState(null)
    const [loading, setLoading] = useState(true)
    const [errorMuat, setErrorMuat] = useState('')
    const [keyword, setKeyword] = useState('')
    const [filterPeran, setFilterPeran] = useState('semua')
    const [detailId, setDetailId] = useState(null)
    const [konfirmasiFinal, setKonfirmasiFinal] = useState(false)
    const [pesan, setPesan] = useState('')

    const pengguna = getPenggunaAktif()
    const superAdmin = pengguna.hak_akses === 'super_admin'

    const muat = useCallback(() => {
        return getLaporanGaji(bulan, tahun)
            .then((data) => {
                setLaporan(data)
                setErrorMuat('')
            })
            .catch((err) => {
                setLaporan(null)
                setErrorMuat(err.message)
            })
            .finally(() => setLoading(false))
    }, [bulan, tahun])

    useEffect(() => {
        muat()
    }, [muat])

    function gantiPeriode(b, t) {
        setLoading(true)
        setErrorMuat('')
        setBulan(b)
        setTahun(t)
    }

    if (errorMuat) {
        return (
            <div className="tagihan-page">
                <p className="teks-error">Laporan gaji gagal dimuat: {errorMuat}</p>
                <button className="btn-outline" onClick={() => { setLoading(true); setErrorMuat(''); muat() }}>
                    Coba Lagi
                </button>
            </div>
        )
    }

    if (loading || !laporan) {
        return <div className="tagihan-page"><p>Memuat laporan gaji...</p></div>
    }

    const { periode, pengaturan, ringkasan, karyawan } = laporan
    const final = pengaturan.final

    const listTampil = karyawan.filter((k) => {
        const cocokKata = k.nama.toLowerCase().includes(keyword.toLowerCase())
        const cocokPeran = filterPeran === 'semua' || punyaPeran(k, filterPeran)
        return cocokKata && cocokPeran
    })
    const detail = karyawan.find((k) => k.id === detailId)

    async function handleSimpanPenyesuaian(k, data) {
        await simpanPenyesuaian(k.id, bulan, tahun, data)
        await muat()
        setDetailId(null)
        setPesan(`Data ${k.nama} untuk periode ${periode.nama} disimpan`)
    }

    async function handleSimpanPengaturan(data) {
        await simpanPengaturanPeriode(bulan, tahun, data)
        await muat()
        setPesan(`Laba bersih & dana pengembangan periode ${periode.nama} disimpan`)
    }

    async function handleFinalisasi() {
        try {
            await finalisasiPeriode(bulan, tahun)
            await muat()
            setPesan(`Gaji periode ${periode.nama} sudah difinalisasi`)
        } catch (err) {
            window.alert(`Finalisasi gagal: ${err.message}`)
        }
        setKonfirmasiFinal(false)
    }

    return (
        <div className="tagihan-page gaji-page">
            <div className="page-header">
                <div>
                    <h1>Laporan Gaji</h1>
                    <p>
                        Periode {formatTanggal(periode.awal)} – {formatTanggal(periode.akhir)}
                        {' '}
                        <span className={`badge ${final ? 'badge-dibayar' : 'badge-menunggu'}`}>
                            {final ? <><FiLock className="badge-ikon" /> Final</> : 'Draft'}
                        </span>
                    </p>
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

            {pesan && (
                <div className="alert-sukses">
                    <span>{pesan}</span>
                    <button onClick={() => setPesan('')} aria-label="Tutup"><FiX /></button>
                </div>
            )}

            {final && (
                <div className="info-final">
                    <FiLock /> Difinalisasi oleh {pengaturan.difinalkan_oleh} pada {formatTanggalJam(pengaturan.difinalkan_pada)}.
                    Angka gaji periode ini sudah terkunci.
                </div>
            )}

            <div className="ringkasan-grid">
                <div className="ringkasan-card">
                    <span>Total Gaji {periode.nama}</span>
                    <strong>{formatRupiah(ringkasan.total_gaji)}</strong>
                    <small>{ringkasan.jumlah_karyawan} karyawan</small>
                </div>
                <div className="ringkasan-card">
                    <span>Dibayar {formatTanggal(periode.tanggal_bayar_1)}</span>
                    <strong>{formatRupiah(ringkasan.total_tanggal_1)}</strong>
                    <small>Gapok, mesh, lembur, dividen</small>
                </div>
                <div className="ringkasan-card">
                    <span>Dibayar {formatTanggal(periode.tanggal_bayar_15)}</span>
                    <strong>{formatRupiah(ringkasan.total_tanggal_15)}</strong>
                    <small>Semua fee</small>
                </div>
                <div className="ringkasan-card">
                    <span>Uang Masuk Periode Ini</span>
                    <strong>{formatRupiah(ringkasan.uang_masuk)}</strong>
                    <small>Pajak transaksi {formatRupiah(ringkasan.pajak)}</small>
                </div>
            </div>

            <PengaturanPeriode
                key={`${bulan}-${tahun}-${pengaturan.laba_bersih}-${pengaturan.dana_pengembangan}`}
                pengaturan={pengaturan}
                ringkasan={ringkasan}
                final={final}
                superAdmin={superAdmin}
                onSimpan={handleSimpanPengaturan}
                onFinalisasi={() => setKonfirmasiFinal(true)}
            />

            <div className="card">
                <div className="toolbar">
                    <div className="search-box">
                        <FiSearch />
                        <input
                            type="text"
                            placeholder="Cari nama karyawan"
                            value={keyword}
                            onChange={(e) => setKeyword(e.target.value)}
                        />
                    </div>
                    <div className="filter-status">
                        {FILTER_PERAN.map((f) => (
                            <button
                                key={f.value}
                                className={filterPeran === f.value ? 'aktif' : ''}
                                onClick={() => setFilterPeran(f.value)}
                            >
                                {f.label}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="table-wrap">
                    <table className="tabel">
                        <thead>
                            <tr>
                                <th>Karyawan</th>
                                <th className="kanan">Tanggal 1</th>
                                <th className="kanan">Tanggal 15</th>
                                <th className="kanan">Total Gaji</th>
                                <th></th>
                            </tr>
                        </thead>
                        <tbody>
                            {listTampil.length === 0 && (
                                <tr><td colSpan="5" className="kosong">Tidak ada karyawan yang cocok</td></tr>
                            )}
                            {listTampil.map((k) => (
                                <tr key={k.id} className={k.tidak_masuk_laporan ? 'baris-khusus' : ''}>
                                    <td>
                                        <div className="tebal">{k.nama}</div>
                                        <div className="chip-list">
                                            {semuaPeran(k).map((p, i) => (
                                                <span key={p} className={`chip-kategori ${i === 0 ? '' : 'chip-abu'}`}>{PERAN[p]}</span>
                                            ))}
                                        </div>
                                        {k.tidak_masuk_laporan && <small>Tidak masuk laporan keuangan</small>}
                                    </td>
                                    <td className="kanan">{formatRupiah(k.total_tanggal_1)}</td>
                                    <td className="kanan">{formatRupiah(k.total_tanggal_15)}</td>
                                    <td className="kanan tebal">{formatRupiah(k.total)}</td>
                                    <td className="kanan">
                                        <button className="btn-outline" onClick={() => setDetailId(k.id)}>
                                            Detail
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                <p className="catatan-sementara">
                    Gaji Karyawan Khusus tidak dihitung di Total Gaji
                    {ringkasan.total_khusus > 0 && ` (${formatRupiah(ringkasan.total_khusus)})`}.
                    Fee dihitung dari uang yang benar-benar masuk di periode ini, sesuai urutan prioritas pembayaran.
                </p>
            </div>

            {detail && (
                <DetailGaji
                    key={detail.id}
                    karyawan={detail}
                    periode={periode}
                    pengaturan={pengaturan}
                    onClose={() => setDetailId(null)}
                    onSimpan={handleSimpanPenyesuaian}
                />
            )}

            {konfirmasiFinal && (
                <div className="modal-overlay" onClick={() => setKonfirmasiFinal(false)}>
                    <div className="modal modal-kecil" onClick={(e) => e.stopPropagation()}>
                        <h2>Finalisasi gaji {periode.nama}?</h2>
                        <p>
                            Total gaji <strong>{formatRupiah(ringkasan.total_gaji)}</strong> untuk {ringkasan.jumlah_karyawan} karyawan.
                            Setelah difinalisasi, lembur, bonus/potongan, laba bersih, dan dana pengembangan
                            <strong> tidak bisa diubah lagi</strong>, dan slip gaji karyawan berstatus final.
                        </p>
                        <div className="aksi-kanan">
                            <button className="btn-outline" onClick={() => setKonfirmasiFinal(false)}>Batal</button>
                            <button className="btn-primary btn-kecil" onClick={handleFinalisasi}>Ya, Finalisasi</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}

function PengaturanPeriode({ pengaturan, ringkasan, final, superAdmin, onSimpan, onFinalisasi }) {
    const [labaBersih, setLabaBersih] = useState(pengaturan.laba_bersih || '')
    const [dana, setDana] = useState(pengaturan.dana_pengembangan || '')
    const [error, setError] = useState('')
    const [menyimpan, setMenyimpan] = useState(false)

    async function simpan(e) {
        e.preventDefault()
        if (Number(labaBersih) < 0 || Number(dana) < 0) return setError('Angka tidak boleh minus')
        setError('')
        setMenyimpan(true)
        try {
            await onSimpan({ laba_bersih: labaBersih, dana_pengembangan: dana })
        } catch (err) {
            setError(err.message)
        } finally {
            setMenyimpan(false)
        }
    }

    return (
        <form className="card pengaturan-periode" onSubmit={simpan}>
            <div className="pengaturan-isi">
                <h2 className="card-title">Pengaturan Periode</h2>
                <p className="info-bagian">
                    Dipakai untuk fee manajemen dan dividen investor. Sebagai acuan, uang masuk periode ini
                    {' '}{formatRupiah(ringkasan.uang_masuk)} dan total gaji {formatRupiah(ringkasan.total_gaji)}.
                </p>
                <div className="form-row">
                    <label>
                        Laba Bersih (Rp)
                        <input
                            type="number" min="0" disabled={final}
                            value={labaBersih}
                            onChange={(e) => setLabaBersih(e.target.value)}
                            placeholder="0"
                        />
                    </label>
                    <label>
                        Dana Pengembangan (Rp)
                        <input
                            type="number" min="0" disabled={final}
                            value={dana}
                            onChange={(e) => setDana(e.target.value)}
                            placeholder="0"
                        />
                    </label>
                </div>
                {error && <p className="teks-error">{error}</p>}
            </div>
            {!final && (
                <div className="pengaturan-aksi">
                    <button type="submit" className="btn-outline" disabled={menyimpan}>
                        {menyimpan ? 'Menyimpan...' : 'Simpan'}
                    </button>
                    <button
                        type="button"
                        className="btn-primary btn-kecil btn-icon"
                        onClick={onFinalisasi}
                        disabled={!superAdmin}
                        title={superAdmin ? '' : 'Hanya Super Admin yang bisa finalisasi'}
                    >
                        <FiCheckCircle /> Finalisasi Gaji
                    </button>
                    {!superAdmin && <small>Hanya Super Admin yang bisa finalisasi</small>}
                </div>
            )}
        </form>
    )
}

function DetailGaji({ karyawan, periode, pengaturan, onClose, onSimpan }) {
    const final = pengaturan.final
    const p = karyawan.penyesuaian
    const [data, setData] = useState({
        jam_lembur: p.jam_lembur || '',
        jumlah_reservasi: p.jumlah_reservasi || '',
        jumlah_rating: p.jumlah_rating || '',
        bonus: p.bonus || '',
        potongan: p.potongan || '',
        catatan: p.catatan || '',
    })
    const [error, setError] = useState('')
    const [menyimpan, setMenyimpan] = useState(false)
    const [mengunduh, setMengunduh] = useState(false)
    const isAdmin = punyaPeran(karyawan, 'admin')

    function ubah(field, value) {
        setData((prev) => ({ ...prev, [field]: value }))
        setError('')
    }

    async function simpan(e) {
        e.preventDefault()
        const angka = ['jam_lembur', 'jumlah_reservasi', 'jumlah_rating', 'bonus', 'potongan']
        if (angka.some((f) => Number(data[f] || 0) < 0)) return setError('Angka tidak boleh minus')
        setMenyimpan(true)
        try {
            await onSimpan(karyawan, data)
        } catch (err) {
            setError(err.message)
            setMenyimpan(false)
        }
    }

    async function unduhSlip() {
        setMengunduh(true)
        try {
            await downloadSlipGajiPdf({ ...karyawan, periode, pengaturan })
        } finally {
            setMengunduh(false)
        }
    }

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal" onClick={(e) => e.stopPropagation()}>
                <div className="modal-header">
                    <div>
                        <h2>{karyawan.nama}</h2>
                        <small>{semuaPeran(karyawan).map((x) => PERAN[x]).join(', ')} · Periode {periode.nama}</small>
                    </div>
                    <div className="modal-header-aksi">
                        <button className="btn-outline" onClick={unduhSlip} disabled={mengunduh}>
                            <FiDownload /> {mengunduh ? 'Menyiapkan...' : 'Slip Gaji PDF'}
                        </button>
                        <button className="btn-tutup" onClick={onClose} aria-label="Tutup"><FiX /></button>
                    </div>
                </div>

                <RincianGaji data={{ ...karyawan, periode }} />

                <div className="slip-bersih">
                    <span>Total Gaji Diterima</span>
                    <strong>{formatRupiah(karyawan.total)}</strong>
                </div>

                {karyawan.rincian_omzet.length > 0 && <RincianOmzet daftar={karyawan.rincian_omzet} />}

                <form onSubmit={simpan} className="form-penyesuaian">
                    <h3 className="judul-bagian">Isian Manual Periode Ini</h3>
                    {final && <p className="info-bagian"><FiLock /> Periode sudah final, isian tidak bisa diubah.</p>}
                    <div className="form-row">
                        {!hanyaGapok(karyawan) && (
                            <label>
                                Jam Lembur
                                <input type="number" min="0" step="0.5" disabled={final}
                                    value={data.jam_lembur} onChange={(e) => ubah('jam_lembur', e.target.value)} placeholder="0" />
                            </label>
                        )}
                        {isAdmin && (
                            <>
                                <label>
                                    Jumlah Reservasi
                                    <input type="number" min="0" disabled={final}
                                        value={data.jumlah_reservasi} onChange={(e) => ubah('jumlah_reservasi', e.target.value)} placeholder="0" />
                                </label>
                                <label>
                                    Jumlah Ulasan Google Maps
                                    <input type="number" min="0" disabled={final}
                                        value={data.jumlah_rating} onChange={(e) => ubah('jumlah_rating', e.target.value)} placeholder="0" />
                                    <small>Ulasan dengan bukti foto</small>
                                </label>
                            </>
                        )}
                    </div>
                    <div className="form-row">
                        <label>
                            Bonus (Rp)
                            <input type="number" min="0" disabled={final}
                                value={data.bonus} onChange={(e) => ubah('bonus', e.target.value)} placeholder="0" />
                        </label>
                        <label>
                            Potongan (Rp)
                            <input type="number" min="0" disabled={final}
                                value={data.potongan} onChange={(e) => ubah('potongan', e.target.value)} placeholder="0" />
                        </label>
                    </div>
                    <label className="field">
                        Catatan
                        <textarea rows="2" disabled={final}
                            value={data.catatan} onChange={(e) => ubah('catatan', e.target.value)}
                            placeholder="Misal: lembur jaga malam 2x, potongan izin 1 hari" />
                    </label>
                    {error && <p className="teks-error">{error}</p>}

                    <div className="aksi-kanan">
                        <button type="button" className="btn-outline" onClick={onClose} disabled={menyimpan}>Tutup</button>
                        {!final && (
                            <button type="submit" className="btn-primary btn-kecil" disabled={menyimpan}>
                                {menyimpan ? 'Menyimpan...' : 'Simpan & Hitung Ulang'}
                            </button>
                        )}
                    </div>
                </form>
            </div>
        </div>
    )
}

export function RincianOmzet({ daftar }) {
    return (
        <div>
            <h3 className="judul-bagian">Rincian Omzet Tindakan & Operasi</h3>
            <table className="tabel tabel-kecil">
                <thead>
                    <tr>
                        <th>Tanggal</th>
                        <th>No. Tagihan</th>
                        <th>Pasien</th>
                        <th>Item</th>
                        <th className="kanan">Uang Masuk</th>
                    </tr>
                </thead>
                <tbody>
                    {daftar.map((r, i) => (
                        <tr key={i}>
                            <td>{formatTanggal(r.tanggal)}</td>
                            <td className="tebal">{r.invoice_no}</td>
                            <td>{r.pasien}</td>
                            <td>{r.item} <small className="kategori">· {r.kategori}</small></td>
                            <td className="kanan">{formatRupiah(r.jumlah)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    )
}

export default LaporanGaji