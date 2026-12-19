import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { FiArrowLeft, FiLock, FiTrash2 } from 'react-icons/fi'
import {
    getPasienList, getLayananList, getDokterList, getGroomerList, getTagihan, createTagihan, updateTagihan,
    hitungSubtotal, hitungTotal, hitungTotalDiskon, hitungPajak, sudahFinal, STATUS, METODE_BAYAR,
} from '../services/tagihanService'
import { formatRupiah } from '../utils/format'
import { StatusBadge } from './Tagihan'
import './Tagihan.css'

const PILIHAN_BAYAR = [
    { value: 'belum', label: 'Belum Bayar' },
    { value: 'deposit', label: 'Deposit (DP)' },
    { value: 'lunas', label: 'Langsung Lunas' },
]

const KATEGORI_GROOMER = ['Grooming', 'Cukur']

function buatItemLayanan(layanan) {
    return {
        layananId: layanan.id,
        tipe: layanan.tipe,
        harga_layanan_id: layanan.harga_layanan_id,
        layanan_id: layanan.layanan_id,
        barang_id: layanan.barang_id,
        nama: layanan.nama,
        kategori: layanan.kategori,
        harga: layanan.harga,
        qty: 1,
        diskon: 0,
        diskonTipe: '%',
    }
}

function TagihanForm() {
    const navigate = useNavigate()
    const location = useLocation()
    const { id } = useParams()
    const modeEdit = Boolean(id)
    const bookingDraft = location.state?.bookingDraft
    const bookingId = modeEdit ? null : location.state?.bookingId

    const [pasienList, setPasienList] = useState([])
    const [layananList, setLayananList] = useState([])
    const [dokterList, setDokterList] = useState([])
    const [groomerList, setGroomerList] = useState([])
    const [tagihanLama, setTagihanLama] = useState(null)
    const [memuat, setMemuat] = useState(modeEdit)
    const [errorMuat, setErrorMuat] = useState('')

    const [pasienId, setPasienId] = useState(location.state?.pasienId || bookingDraft?.patient?.id || '')
    const [dokterId, setDokterId] = useState(bookingDraft?.dokterId || '')

    const [itemsOverride, setItemsOverride] = useState(null)
    const [modeBayar, setModeBayar] = useState('belum')
    const [jumlahDeposit, setJumlahDeposit] = useState('')
    const [metodeAwal, setMetodeAwal] = useState('cash')

    const [error, setError] = useState('')
    const [menyimpan, setMenyimpan] = useState(false)

    const namaLayananBooking = bookingDraft?.service === 'Grooming' ? 'Grooming Basic' : bookingDraft?.service
    const layananBooking = bookingDraft && layananList.find(
        (item) => item.nama.toLowerCase() === namaLayananBooking?.toLowerCase()
    )
    const errorLayananBooking = bookingDraft && layananList.length > 0 && !layananBooking
        ? `Layanan booking "${bookingDraft.service}" tidak ada di daftar item tagihan. Pilih itemnya secara manual.`
        : ''
    const items = itemsOverride ?? (!modeEdit && layananBooking ? [buatItemLayanan(layananBooking)] : [])

    useEffect(() => {
        Promise.all([getPasienList(), getLayananList(), getDokterList(), getGroomerList()]).then(([pasien, layanan, dokter, groomer]) => {
            setGroomerList(groomer)
            setPasienList(pasien)
            setLayananList(layanan)
            setDokterList(dokter)
        }).catch((err) => setError(err.message))
    }, [])

    useEffect(() => {
        if (!modeEdit) return
        getTagihan(id)
            .then((t) => {
                setTagihanLama(t)
                setPasienId(t.patient_id)
                setDokterId(t.dokter_id)
                setItemsOverride(t.items.map((item, i) => ({ ...item, layananId: item.layananId || `lama-${i}` })))
            })
            .catch((err) => setErrorMuat(err.message))
            .finally(() => setMemuat(false))
    }, [id, modeEdit])

    const groomerOtomatis = groomerList.length === 1 ? groomerList[0].id : ''
    const total = hitungTotal(items)
    const totalDiskon = hitungTotalDiskon(items)
    const subtotalKotor = total + totalDiskon

    function tambahItem(layananId) {
        const layanan = layananList.find((l) => l.id === layananId)
        if (!layanan) return

        const sudahAda = items.find((i) => i.layananId === layananId)
        if (sudahAda) {
            setItemsOverride(items.map((i) => (i.layananId === layananId ? { ...i, qty: Number(i.qty) + 1 } : i)))
            return
        }
        setItemsOverride([...items, buatItemLayanan(layanan)])
    }

    function ubahItem(index, field, value) {
        setItemsOverride(items.map((item, i) => (i === index ? { ...item, [field]: value } : item)))
    }

    function hapusItem(index) {
        setItemsOverride(items.filter((_, i) => i !== index))
    }

    function cekDiskon() {
        for (const item of items) {
            const diskon = Number(item.diskon || 0)
            if (diskon < 0) return `Diskon "${item.nama}" tidak boleh minus`
            if (item.diskonTipe === '%' && diskon > 100) return `Diskon "${item.nama}" maksimal 100%`
            if (item.diskonTipe === 'Rp' && diskon > Number(item.harga) * Number(item.qty)) {
                return `Diskon "${item.nama}" melebihi harga item`
            }
        }
        return ''
    }

    async function handleSubmit(e) {
        e.preventDefault()
        setError('')

        if (!modeEdit && !pasienId && !bookingId) return setError('Pilih pasien terlebih dahulu')
        if (!dokterId) return setError('Pilih dokter yang menangani')
        if (items.length === 0) return setError('Tambahkan minimal 1 item tagihan')
        if (items.some((i) => Number(i.qty) < 1)) return setError('Qty setiap item minimal 1')
        const tanpaGroomer = items.find((i) => KATEGORI_GROOMER.includes(i.kategori) && groomerList.length > 0 && !(i.karyawan_id || groomerOtomatis))
        if (tanpaGroomer) return setError(`Pilih siapa yang mengerjakan "${tanpaGroomer.nama}"`)
        const errDiskon = cekDiskon()
        if (errDiskon) return setError(errDiskon)

        let bayarAwal = 0
        if (!modeEdit && modeBayar === 'deposit') {
            bayarAwal = Number(jumlahDeposit)
            if (!(bayarAwal > 0)) return setError('Isi jumlah deposit')
            if (bayarAwal >= total) return setError('Deposit sama atau lebih dari total. Pilih "Langsung Lunas" saja')
        }
        if (!modeEdit && modeBayar === 'lunas') bayarAwal = total

        const dataItems = items.map((i) => ({
            layananId: i.layananId,
            tipe: i.tipe,
            harga_layanan_id: i.harga_layanan_id,
            layanan_id: i.layanan_id,
            barang_id: i.barang_id,
            nama: i.nama,
            kategori: i.kategori,
            harga: Number(i.harga),
            qty: Number(i.qty),
            diskon: Number(i.diskon || 0),
            diskonTipe: i.diskonTipe,
            karyawan_id: KATEGORI_GROOMER.includes(i.kategori) ? i.karyawan_id || groomerOtomatis : null,
        }))

        setMenyimpan(true)
        try {
            if (modeEdit) {
                const hasil = await updateTagihan(id, { dokter_id: dokterId, items: dataItems })
                navigate('/tagihan', { state: { pesan: `Tagihan ${hasil.invoice_no} berhasil diperbarui` } })
            } else {
                const hasil = await createTagihan({
                    patient_id: pasienId,
                    booking_id: bookingId,
                    dokter_id: dokterId,
                    items: dataItems,
                    bayar_awal: bayarAwal,
                    metode_bayar_awal: metodeAwal,
                })
                navigate('/tagihan', {
                    state: { pesan: `Tagihan ${hasil.invoice_no} berhasil disimpan (${STATUS[hasil.status]})` },
                })
            }
        } catch (err) {
            setError(err.message)
            setMenyimpan(false)
        }
    }

    const kategoriList = [...new Set(layananList.map((l) => l.kategori))]

    if (modeEdit && memuat) {
        return <div className="tagihan-page"><p>Memuat tagihan...</p></div>
    }
    if (modeEdit && (errorMuat || (tagihanLama && sudahFinal(tagihanLama)))) {
        return (
            <div className="tagihan-page">
                <Link to="/tagihan" className="link-kembali"><FiArrowLeft /> Kembali ke daftar tagihan</Link>
                <div className="card info-terkunci">
                    <FiLock />
                    <h2>{errorMuat ? 'Tagihan tidak ditemukan' : 'Tagihan sudah final'}</h2>
                    <p>
                        {errorMuat
                            ? 'Tagihan yang mau diedit tidak ada.'
                            : `Tagihan ${tagihanLama.invoice_no} sudah lunas, jadi tidak bisa diedit lagi.`}
                    </p>
                </div>
            </div>
        )
    }

    const pilihanDokter = tagihanLama && !dokterList.some((d) => d.id === tagihanLama.dokter_id)
        ? [...dokterList, { id: tagihanLama.dokter_id, nama: `${tagihanLama.dokter_nama} (nonaktif)` }]
        : dokterList

    return (
        <div className="tagihan-page">
            <Link to="/tagihan" className="link-kembali"><FiArrowLeft /> Kembali ke daftar tagihan</Link>
            <div className="page-header">
                <div>
                    <h1>{modeEdit ? `Edit Tagihan ${tagihanLama.invoice_no}` : 'Buat Tagihan Baru'}</h1>
                    <p>
                        {modeEdit
                            ? 'Ubah dokter atau item tagihan. Pembayaran dicatat dari halaman detail tagihan'
                            : 'Pilih pasien dan dokter, tambahkan item layanan, lalu simpan'}
                    </p>
                </div>
            </div>

            <form onSubmit={handleSubmit}>
                <div className="form-grid">
                    {/* ===== Informasi Pasien ===== */}
                    <div className="card">
                        <h2 className="card-title">Informasi Pasien</h2>

                        {modeEdit ? (
                            <div className="ringkas-bayar">
                                <div><span>Pasien</span><span className="tebal">{tagihanLama.patient_name}</span></div>
                                <div><span>No. HP</span><span>{tagihanLama.owner_phone}</span></div>
                            </div>
                        ) : bookingId ? (
                            <div className="ringkas-bayar">
                                <div><span>Booking</span><span className="tebal">{bookingId}</span></div>
                                <div><span>Pasien</span><span className="tebal">{bookingDraft?.patient?.name}</span></div>
                                <div><span>No. HP</span><span>{bookingDraft?.patient?.owner_phone}</span></div>
                            </div>
                        ) : (
                            <label className="field">
                                Pilih Pasien *
                                <select value={pasienId} onChange={(e) => setPasienId(e.target.value)}>
                                    <option value="">
                                        {pasienList.length === 0 ? '-- Belum ada data pasien --' : '-- Pilih pasien --'}
                                    </option>
                                    {pasienList.map((p) => (
                                        <option key={p.id} value={p.id}>
                                            {p.name} ({p.species}) · {p.owner_name}, {p.owner_phone}
                                        </option>
                                    ))}
                                </select>
                            </label>
                        )}

                        <label className="field field-dokter">
                            Dokter yang Menangani *
                            <select value={dokterId} onChange={(e) => setDokterId(e.target.value)}>
                                <option value="">-- Pilih dokter --</option>
                                {pilihanDokter.map((d) => (
                                    <option key={d.id} value={d.id}>{d.nama}</option>
                                ))}
                            </select>
                            <small>Hanya dokter aktif yang muncul. Dipakai untuk rekap di Laporan Gaji</small>
                        </label>
                    </div>

                    {/* ===== Pembayaran ===== */}
                    <div className="card">
                        <h2 className="card-title">Pembayaran</h2>
                        {modeEdit ? (
                            <div className="ringkas-bayar">
                                <div><span>Status</span><StatusBadge status={tagihanLama.status} /></div>
                                <div><span>Sudah dibayar</span><span className="tebal">{formatRupiah(tagihanLama.jumlah_dibayar)}</span></div>
                                <div><span>Sisa setelah diedit</span><span className="tebal teks-merah">{formatRupiah(Math.max(0, total - tagihanLama.jumlah_dibayar))}</span></div>
                            </div>
                        ) : (
                            <>
                                <div className="pilihan-bayar" role="radiogroup" aria-label="Pembayaran">
                                    {PILIHAN_BAYAR.map((p) => (
                                        <label key={p.value} className={modeBayar === p.value ? 'aktif' : ''}>
                                            <input
                                                type="radio"
                                                name="modeBayar"
                                                value={p.value}
                                                checked={modeBayar === p.value}
                                                onChange={() => setModeBayar(p.value)}
                                            />
                                            {p.label}
                                        </label>
                                    ))}
                                </div>

                                {modeBayar === 'deposit' && (
                                    <label className="field">
                                        Jumlah Deposit (Rp) *
                                        <input
                                            type="number" min="1"
                                            value={jumlahDeposit}
                                            onChange={(e) => setJumlahDeposit(e.target.value)}
                                        />
                                    </label>
                                )}

                                {modeBayar !== 'belum' && (
                                    <label className="field">
                                        Metode Pembayaran *
                                        <select value={metodeAwal} onChange={(e) => setMetodeAwal(e.target.value)}>
                                            {Object.entries(METODE_BAYAR).map(([value, label]) => (
                                                <option key={value} value={value}>{label}</option>
                                            ))}
                                        </select>
                                        {hitungPajak(modeBayar === 'lunas' ? total : Number(jumlahDeposit || 0), metodeAwal) > 0 && (
                                            <small>
                                                Pajak transaksi {formatRupiah(hitungPajak(modeBayar === 'lunas' ? total : Number(jumlahDeposit || 0), metodeAwal))} (ditanggung klinik)
                                            </small>
                                        )}
                                    </label>
                                )}

                                <div className="ringkas-bayar">
                                    <div><span>Total tagihan</span><span className="tebal">{formatRupiah(total)}</span></div>
                                    <div>
                                        <span>Sisa yang belum dibayar</span>
                                        <span className="tebal teks-merah">
                                            {formatRupiah(
                                                modeBayar === 'lunas' ? 0
                                                    : modeBayar === 'deposit' ? Math.max(0, total - Number(jumlahDeposit || 0))
                                                        : total
                                            )}
                                        </span>
                                    </div>
                                </div>
                                <small className="catatan-bayar">
                                    Kalau pilih "Langsung Lunas", tagihan langsung final dan tidak bisa diedit.
                                    Deposit tambahan / pelunasan bisa dicatat nanti dari detail tagihan.
                                </small>
                            </>
                        )}
                    </div>
                </div>

                {/* ===== Item Tagihan ===== */}
                <div className="card">
                    <div className="card-title-row">
                        <h2 className="card-title">Item Tagihan</h2>
                        <select
                            className="select-tambah"
                            value=""
                            onChange={(e) => tambahItem(e.target.value)}
                        >
                            <option value="">+ Tambah layanan / obat</option>
                            {kategoriList.map((kat) => (
                                <optgroup key={kat} label={kat}>
                                    {layananList.filter((l) => l.kategori === kat).map((l) => (
                                        <option key={l.id} value={l.id}>
                                            {l.nama} ({formatRupiah(l.harga)})
                                        </option>
                                    ))}
                                </optgroup>
                            ))}
                        </select>
                    </div>
                    {errorLayananBooking && <p className="teks-error">{errorLayananBooking}</p>}

                    <div className="table-wrap">
                        <table className="tabel tabel-item">
                            <thead>
                                <tr>
                                    <th>Item</th>
                                    <th>Harga (Rp)</th>
                                    <th>Qty</th>
                                    <th>Diskon</th>
                                    <th className="kanan">Subtotal</th>
                                    <th></th>
                                </tr>
                            </thead>
                            <tbody>
                                {items.length === 0 && (
                                    <tr><td colSpan="6" className="kosong">Belum ada item. Pilih dari menu "Tambah layanan / obat".</td></tr>
                                )}
                                {items.map((item, i) => (
                                    <tr key={item.layananId}>
                                        <td>
                                            <div className="tebal">{item.nama}</div>
                                            <small>{item.kategori}</small>
                                            {KATEGORI_GROOMER.includes(item.kategori) && (
                                                <select
                                                    className="select-filter"
                                                    value={item.karyawan_id || groomerOtomatis}
                                                    onChange={(e) => ubahItem(i, 'karyawan_id', e.target.value)}
                                                    aria-label={`Dikerjakan oleh, ${item.nama}`}
                                                >
                                                    <option value="">-- Dikerjakan oleh --</option>
                                                    {groomerList.map((g) => (
                                                        <option key={g.id} value={g.id}>{g.nama}</option>
                                                    ))}
                                                </select>
                                            )}
                                        </td>
                                        <td>
                                            <input
                                                type="number" min="0" className="input-angka"
                                                value={item.harga}
                                                onChange={(e) => ubahItem(i, 'harga', e.target.value)}
                                            />
                                        </td>
                                        <td>
                                            <input
                                                type="number" min="1" className="input-qty"
                                                value={item.qty}
                                                onChange={(e) => ubahItem(i, 'qty', e.target.value)}
                                            />
                                        </td>
                                        <td>
                                            <div className="diskon-group">
                                                <input
                                                    type="number" min="0" className="input-angka"
                                                    max={item.diskonTipe === '%' ? 100 : undefined}
                                                    value={item.diskon}
                                                    onChange={(e) => ubahItem(i, 'diskon', e.target.value)}
                                                    aria-label={`Diskon ${item.nama}`}
                                                />
                                                <select
                                                    value={item.diskonTipe}
                                                    onChange={(e) => ubahItem(i, 'diskonTipe', e.target.value)}
                                                    aria-label="Jenis diskon"
                                                >
                                                    <option>%</option>
                                                    <option>Rp</option>
                                                </select>
                                            </div>
                                        </td>
                                        <td className="kanan tebal">{formatRupiah(hitungSubtotal(item))}</td>
                                        <td className="kanan">
                                            <button type="button" className="btn-hapus" onClick={() => hapusItem(i)} aria-label="Hapus item">
                                                <FiTrash2 />
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <div className="total-akhir-wrap">
                        {totalDiskon > 0 && (
                            <>
                                <div className="total-baris"><span>Subtotal</span><span>{formatRupiah(subtotalKotor)}</span></div>
                                <div className="total-baris"><span>Diskon</span><span className="teks-hijau">- {formatRupiah(totalDiskon)}</span></div>
                            </>
                        )}
                        <div className="total-akhir">
                            <span>Total</span>
                            <strong>{formatRupiah(total)}</strong>
                        </div>
                    </div>
                </div>

                {error && <p className="teks-error">{error}</p>}

                <div className="aksi-form">
                    <button type="submit" className="btn-primary" disabled={menyimpan}>
                        {menyimpan ? 'Menyimpan...' : modeEdit ? 'Simpan Perubahan' : 'Simpan Tagihan'}
                    </button>
                    <Link to="/tagihan" className="btn-outline">Batal</Link>
                </div>
            </form>
        </div>
    )
}

export default TagihanForm