import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { FiDownload, FiEdit2, FiLock, FiPlus, FiSearch, FiX } from 'react-icons/fi'
import {
    getTagihanList, getTagihan, tambahPembayaran, hitungKotor, hitungPotongan, hitungSubtotal, hitungPajak,
    tebakKeterangan, sudahFinal, STATUS, METODE_BAYAR, KETERANGAN_BAYAR,
} from '../services/tagihanService'
import { downloadInvoicePdf } from '../utils/invoicePdf'
import { formatRupiah, formatTanggal, formatTanggalJam } from '../utils/format'
import './Tagihan.css'

const FILTER = [
    { value: 'semua', label: 'Semua' },
    { value: 'menunggu_pembayaran', label: STATUS.menunggu_pembayaran },
    { value: 'deposit', label: STATUS.deposit },
    { value: 'lunas_bersyarat', label: STATUS.lunas_bersyarat },
    { value: 'dibayar', label: STATUS.dibayar },
]

function Tagihan() {
    const location = useLocation()
    const navigate = useNavigate()

    const [list, setList] = useState([])
    const [loading, setLoading] = useState(true)
    const [keyword, setKeyword] = useState('')
    const [filterStatus, setFilterStatus] = useState('semua')
    const [detail, setDetail] = useState(null)
    const [pesan, setPesan] = useState(location.state?.pesan || '')

    useEffect(() => {
        getTagihanList()
            .then((data) => setList(data))
            .catch((err) => setPesan(err.message))
            .finally(() => setLoading(false))
    }, [])

    async function bukaDetail(noTagihan) {
        try {
            const data = await getTagihan(noTagihan)
            setDetail(data)
        } catch (err) {
            setPesan(err.message)
        }
    }

    useEffect(() => {
        if (location.state?.pesan) navigate(location.pathname, { replace: true })
    }, [location, navigate])

    const ringkasan = useMemo(() => {
        const deposit = list.filter((t) => t.status === 'deposit')
        return {
            jumlah: list.length,
            uangMasuk: list.reduce((sum, t) => sum + t.jumlah_dibayar, 0),
            jumlahDeposit: deposit.length,
            totalDeposit: deposit.reduce((sum, t) => sum + t.jumlah_dibayar, 0),
            belumDibayar: list.reduce((sum, t) => sum + t.sisa, 0),
        }
    }, [list])

    const listTampil = list.filter((t) => {
        const kata = keyword.toLowerCase()
        const cocokKata =
            t.invoice_no.toLowerCase().includes(kata) ||
            t.patient_name.toLowerCase().includes(kata) ||
            t.owner_phone.includes(kata) ||
            (t.dokter_nama || '').toLowerCase().includes(kata)
        const cocokStatus = filterStatus === 'semua' || t.status === filterStatus
        return cocokKata && cocokStatus
    })

    function perbarui(updated, teks) {
        setList((prev) => prev.map((t) => (t.id === updated.id ? updated : t)))
        setDetail(updated)
        setPesan(teks)
    }

    async function handleBayar(id, jumlah, opsi) {
        const updated = await tambahPembayaran(id, jumlah, opsi)
        const terakhir = updated.riwayat_bayar[updated.riwayat_bayar.length - 1]
        const jenis = KETERANGAN_BAYAR[terakhir.keterangan]
        perbarui(updated, updated.status === 'dibayar'
            ? `${jenis} ${formatRupiah(terakhir.jumlah)} dicatat. Tagihan ${updated.invoice_no} lunas`
            : `${jenis} ${formatRupiah(terakhir.jumlah)} untuk ${updated.invoice_no} dicatat. Sisa ${formatRupiah(updated.sisa)}`)
    }

    return (
        <div className="tagihan-page">
            <div className="page-header">
                <div>
                    <h1>Tagihan</h1>
                    <p>Kelola tagihan dan status pembayaran pasien</p>
                </div>
                <Link to="/tagihan/baru" className="btn-primary btn-icon">
                    <FiPlus /> Buat Tagihan
                </Link>
            </div>

            {pesan && (
                <div className="alert-sukses">
                    <span>{pesan}</span>
                    <button onClick={() => setPesan('')} aria-label="Tutup"><FiX /></button>
                </div>
            )}

            <div className="ringkasan-grid">
                <div className="ringkasan-card">
                    <span>Total Tagihan</span>
                    <strong>{ringkasan.jumlah}</strong>
                </div>
                <div className="ringkasan-card">
                    <span>Uang Masuk</span>
                    <strong>{formatRupiah(ringkasan.uangMasuk)}</strong>
                </div>
                <div className="ringkasan-card">
                    <span>Tagihan Deposit</span>
                    <strong>{ringkasan.jumlahDeposit} tagihan</strong>
                    <small>{formatRupiah(ringkasan.totalDeposit)} sudah masuk</small>
                </div>
                <div className="ringkasan-card">
                    <span>Total Belum Dibayar</span>
                    <strong className="teks-merah">{formatRupiah(ringkasan.belumDibayar)}</strong>
                </div>
            </div>

            <div className="card">
                <div className="toolbar">
                    <div className="search-box">
                        <FiSearch />
                        <input
                            type="text"
                            placeholder="Cari no. tagihan, nama hewan, no. HP, atau dokter"
                            value={keyword}
                            onChange={(e) => setKeyword(e.target.value)}
                        />
                    </div>
                    <div className="filter-status">
                        {FILTER.map((f) => (
                            <button
                                key={f.value}
                                className={filterStatus === f.value ? 'aktif' : ''}
                                onClick={() => setFilterStatus(f.value)}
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
                                <th>No. Tagihan</th>
                                <th>Tanggal</th>
                                <th>Pasien</th>
                                <th>Dokter</th>
                                <th className="kanan">Total</th>
                                <th className="kanan">Sisa</th>
                                <th>Status</th>
                                <th></th>
                            </tr>
                        </thead>
                        <tbody>
                            {loading && (
                                <tr><td colSpan="8" className="kosong">Memuat data...</td></tr>
                            )}
                            {!loading && listTampil.length === 0 && (
                                <tr><td colSpan="8" className="kosong">
                                    {list.length === 0 ? 'Belum ada tagihan' : 'Tidak ada tagihan yang cocok'}
                                </td></tr>
                            )}
                            {listTampil.map((t) => (
                                <tr key={t.id}>
                                    <td className="tebal">{t.invoice_no}</td>
                                    <td>{formatTanggal(t.date)}</td>
                                    <td>
                                        <div className="tebal">{t.patient_name}</div>
                                        <small>{t.owner_phone}</small>
                                    </td>
                                    <td>{t.dokter_nama || '-'}</td>
                                    <td className="kanan">{formatRupiah(t.total)}</td>
                                    <td className={`kanan ${t.sisa > 0 ? 'teks-merah' : ''}`}>
                                        {t.sisa > 0 ? formatRupiah(t.sisa) : '-'}
                                    </td>
                                    <td><StatusBadge status={t.status} /></td>
                                    <td className="kanan">
                                        <button className="btn-outline" onClick={() => bukaDetail(t.id)}>
                                            Detail
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            {detail && (
                <DetailTagihan
                    key={detail.id + detail.status + detail.jumlah_dibayar}
                    tagihan={detail}
                    onClose={() => setDetail(null)}
                    onBayar={handleBayar}
                    onEdit={() => navigate(`/tagihan/${detail.id}/edit`)}
                />
            )}
        </div>
    )
}

export function StatusBadge({ status }) {
    const kelas = {
        dibayar: 'badge-dibayar',
        deposit: 'badge-deposit',
        lunas_bersyarat: 'badge-bersyarat',
        menunggu_pembayaran: 'badge-menunggu',
    }[status]
    return (
        <span className={`badge ${kelas}`}>
            {status === 'dibayar' && <FiLock className="badge-ikon" />}
            {STATUS[status]}
        </span>
    )
}

function DetailTagihan({ tagihan, onClose, onBayar, onEdit }) {
    const final = sudahFinal(tagihan)
    const [membayar, setMembayar] = useState(false)
    const [jumlah, setJumlah] = useState(String(tagihan.sisa))
    const [metode, setMetode] = useState('cash')
    const [bersyarat, setBersyarat] = useState(false)
    const [catatan, setCatatan] = useState('')
    const [error, setError] = useState('')
    const [menyimpan, setMenyimpan] = useState(false)
    const [mengunduh, setMengunduh] = useState(false)

    const kotor = tagihan.items.reduce((sum, item) => sum + hitungKotor(item), 0)
    const nominal = Math.min(Number(jumlah || 0), tagihan.sisa)
    const pajak = hitungPajak(nominal, metode)
    const bisaBersyarat = nominal > 0 && nominal < tagihan.sisa && tagihan.status !== 'lunas_bersyarat'
    const keterangan = tebakKeterangan(tagihan, nominal, bisaBersyarat && bersyarat)

    function batal() {
        setMembayar(false)
        setJumlah(String(tagihan.sisa))
        setBersyarat(false)
        setCatatan('')
        setError('')
    }

    async function simpanBayar() {
        const n = Number(jumlah)
        if (!(n > 0)) return setError('Isi jumlah pembayaran')
        if (n > tagihan.sisa) return setError(`Jumlah melebihi sisa tagihan (${formatRupiah(tagihan.sisa)})`)
        const pakaiSyarat = bisaBersyarat && bersyarat
        if (pakaiSyarat && !catatan.trim()) return setError('Tulis syarat / catatan untuk lunas bersyarat')
        setMenyimpan(true)
        try {
            await onBayar(tagihan.id, n, { metode, bersyarat: pakaiSyarat, catatan })
        } catch (err) {
            setError(err.message)
            setMenyimpan(false)
        }
    }

    async function unduh() {
        setMengunduh(true)
        try {
            await downloadInvoicePdf(tagihan)
        } finally {
            setMengunduh(false)
        }
    }

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal" onClick={(e) => e.stopPropagation()}>
                <div className="modal-header">
                    <div>
                        <h2>{tagihan.invoice_no}</h2>
                        <small>{formatTanggal(tagihan.date)}</small>
                    </div>
                    <div className="modal-header-aksi">
                        <button className="btn-outline" onClick={unduh} disabled={mengunduh}>
                            <FiDownload /> {mengunduh ? 'Menyiapkan...' : 'Download PDF'}
                        </button>
                        {!final && (
                            <button className="btn-outline" onClick={onEdit}>
                                <FiEdit2 /> Edit
                            </button>
                        )}
                        <button className="btn-tutup" onClick={onClose} aria-label="Tutup"><FiX /></button>
                    </div>
                </div>

                {final && (
                    <div className="info-final">
                        <FiLock /> Tagihan sudah lunas dan final, jadi tidak bisa diedit lagi.
                    </div>
                )}

                <div className="detail-pasien">
                    <div>
                        <small>Pasien</small>
                        <p className="tebal">{tagihan.patient_name}</p>
                    </div>
                    <div>
                        <small>Pemilik · No. HP</small>
                        <p className="tebal">{tagihan.owner_name ? `${tagihan.owner_name} · ` : ''}{tagihan.owner_phone}</p>
                    </div>
                    <div>
                        <small>Dokter yang Menangani</small>
                        <p className="tebal">{tagihan.dokter_nama || '-'}</p>
                    </div>
                    <div>
                        <small>Status</small>
                        <p><StatusBadge status={tagihan.status} /></p>
                    </div>
                </div>

                <table className="tabel tabel-kecil">
                    <thead>
                        <tr>
                            <th>Item</th>
                            <th className="kanan">Harga</th>
                            <th className="kanan">Qty</th>
                            <th className="kanan">Diskon</th>
                            <th className="kanan">Subtotal</th>
                        </tr>
                    </thead>
                    <tbody>
                        {tagihan.items.map((item, i) => (
                            <tr key={i}>
                                <td>
                                    {item.nama}
                                    <small className="kategori"> · {item.kategori}</small>
                                </td>
                                <td className="kanan">{formatRupiah(item.harga)}</td>
                                <td className="kanan">{item.qty}</td>
                                <td className="kanan">
                                    {Number(item.diskon) > 0
                                        ? item.diskonTipe === '%'
                                            ? `${item.diskon}% (${formatRupiah(hitungPotongan(item))})`
                                            : formatRupiah(hitungPotongan(item))
                                        : '-'}
                                </td>
                                <td className="kanan">{formatRupiah(hitungSubtotal(item))}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>

                <div className="total-box">
                    <div><span>Subtotal</span><span>{formatRupiah(kotor)}</span></div>
                    {tagihan.total_diskon > 0 && (
                        <div><span>Diskon</span><span className="teks-hijau">- {formatRupiah(tagihan.total_diskon)}</span></div>
                    )}
                    <div className="garis-atas"><span>Total</span><strong>{formatRupiah(tagihan.total)}</strong></div>
                    <div><span>Sudah Dibayar</span><span>{formatRupiah(tagihan.jumlah_dibayar)}</span></div>
                    <div>
                        <span className="tebal">Sisa Tagihan</span>
                        <strong className={tagihan.sisa > 0 ? 'teks-merah' : ''}>{formatRupiah(tagihan.sisa)}</strong>
                    </div>
                </div>

                {tagihan.riwayat_bayar.length > 0 && (
                    <div className="riwayat-bayar">
                        <small className="tebal">Riwayat Pembayaran</small>
                        {tagihan.riwayat_bayar.map((b, i) => (
                            <div key={i} className="riwayat-baris">
                                <div>
                                    <span className="tebal">{KETERANGAN_BAYAR[b.keterangan] || 'Pembayaran'}</span>
                                    <small>
                                        {formatTanggalJam(b.waktu)} · {METODE_BAYAR[b.metode] || '-'}
                                        {b.pajak > 0 && ` · pajak ${formatRupiah(b.pajak)}`}
                                    </small>
                                    {b.catatan && <small className="riwayat-catatan">Syarat: {b.catatan}</small>}
                                </div>
                                <span className="tebal">{formatRupiah(b.jumlah)}</span>
                            </div>
                        ))}
                        {tagihan.total_pajak > 0 && (
                            <div className="riwayat-pajak">
                                <span>Total pajak transaksi (ditanggung klinik)</span>
                                <span>{formatRupiah(tagihan.total_pajak)}</span>
                            </div>
                        )}
                    </div>
                )}

                {!final && (
                    <div className="aksi-bayar">
                        {!membayar ? (
                            <div className="aksi-kanan">
                                <button className="btn-primary btn-kecil" onClick={() => setMembayar(true)}>
                                    Catat Pembayaran
                                </button>
                            </div>
                        ) : (
                            <div className="konfirmasi-box form-bayar">
                                <div className="form-row">
                                    <label>
                                        Jumlah dibayar (Rp)
                                        <input
                                            type="number" min="1" max={tagihan.sisa} autoFocus
                                            value={jumlah}
                                            onChange={(e) => { setJumlah(e.target.value); setError('') }}
                                        />
                                        <small>Sisa saat ini {formatRupiah(tagihan.sisa)}</small>
                                    </label>
                                    <label>
                                        Metode Pembayaran
                                        <select value={metode} onChange={(e) => setMetode(e.target.value)}>
                                            {Object.entries(METODE_BAYAR).map(([value, label]) => (
                                                <option key={value} value={value}>{label}</option>
                                            ))}
                                        </select>
                                        {pajak > 0 && <small>Pajak transaksi {formatRupiah(pajak)}</small>}
                                    </label>
                                </div>

                                {bisaBersyarat && (
                                    <label className="cek-bersyarat">
                                        <input
                                            type="checkbox"
                                            checked={bersyarat}
                                            onChange={(e) => { setBersyarat(e.target.checked); setError('') }}
                                        />
                                        Tandai sebagai Lunas Bersyarat
                                    </label>
                                )}
                                {bisaBersyarat && bersyarat && (
                                    <label className="field">
                                        Syarat / catatan *
                                        <input
                                            maxLength={120}
                                            placeholder="Contoh: sisa dibayar saat kontrol tanggal 5"
                                            value={catatan}
                                            onChange={(e) => { setCatatan(e.target.value); setError('') }}
                                        />
                                    </label>
                                )}

                                <p className="info-keterangan">
                                    Dicatat sebagai: <strong>{KETERANGAN_BAYAR[keterangan]}</strong>
                                    {nominal >= tagihan.sisa && ' (tagihan jadi final dan tidak bisa diedit lagi)'}
                                </p>

                                {error && <p className="teks-error">{error}</p>}
                                <div className="aksi-kanan">
                                    <button className="btn-outline" onClick={batal} disabled={menyimpan}>
                                        Batal
                                    </button>
                                    <button className="btn-primary btn-kecil" onClick={simpanBayar} disabled={menyimpan}>
                                        {menyimpan ? 'Menyimpan...' : 'Simpan Pembayaran'}
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    )
}

export default Tagihan