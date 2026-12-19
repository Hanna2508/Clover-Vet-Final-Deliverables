import { useEffect, useMemo, useState } from 'react'
import { FiEdit2, FiPlus, FiSearch, FiUserCheck, FiUserX, FiX } from 'react-icons/fi'
import {
    getSemuaKaryawan, tambahKaryawan, ubahKaryawan, nonaktifkanKaryawan, aktifkanKaryawan,
    PERAN, HAK_AKSES, FIELD_FEE, FEE_BAWAAN, aksesBawaan, semuaPeran, punyaPeran, hanyaGapok,
    getAkunList, simpanAkun,
} from '../services/karyawanService'
import { getPenggunaAktif } from '../services/authService'
import { formatRupiah, formatTanggal, normalisasiNoHp, noHpValid } from '../utils/format'
import LocalizedDateInput from '../components/LocalizedDateInput'
import './Tagihan.css'
import './Manajemen.css'

const FILTER_STATUS = [
    { value: 'aktif', label: 'Aktif' },
    { value: 'nonaktif', label: 'Nonaktif' },
    { value: 'semua', label: 'Semua' },
]

function pad(n) {
    return String(n).padStart(2, '0')
}

function hariIni() {
    const d = new Date()
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function bulanIni(tanggal) {
    return Boolean(tanggal) && tanggal.slice(0, 7) === hariIni().slice(0, 7)
}

const FORM_KOSONG = {
    nama: '', peran: 'dokter', peran_tambahan: [], hak_akses: 'dokter', email: '', no_hp: '',
    tanggal_masuk: hariIni(), gaji_pokok: '', uang_mesh: '', lembur_per_jam: '',
    fee: { ...FEE_BAWAAN },
}

function Karyawan() {
    const superAdmin = getPenggunaAktif().hak_akses === 'super_admin'
    const [list, setList] = useState([])
    const [akunList, setAkunList] = useState([])
    const [pesanError, setPesanError] = useState('')
    const [loading, setLoading] = useState(true)
    const [keyword, setKeyword] = useState('')
    const [filterStatus, setFilterStatus] = useState('aktif')
    const [filterPeran, setFilterPeran] = useState('semua')
    const [pesan, setPesan] = useState('')

    const [formData, setFormData] = useState(null)
    const [keluarData, setKeluarData] = useState(null)

    useEffect(() => {
        Promise.all([getSemuaKaryawan(), superAdmin ? getAkunList() : []])
            .then(([karyawan, akun]) => {
                setList(karyawan)
                setAkunList(akun)
            })
            .catch((err) => setPesanError(err.message))
            .finally(() => setLoading(false))
    }, [superAdmin])

    const akunDari = (id) => (id ? akunList.find((a) => a.karyawan?.id === id) : null) || null

    const ringkasan = useMemo(() => {
        const aktif = list.filter((k) => k.aktif)
        return {
            aktif: aktif.length,
            dokterAktif: aktif.filter((k) => punyaPeran(k, 'dokter')).length,
            dokterNonaktif: list.filter((k) => punyaPeran(k, 'dokter') && !k.aktif).length,
            masuk: list.filter((k) => bulanIni(k.tanggal_masuk)).length,
            keluar: list.filter((k) => bulanIni(k.tanggal_keluar)).length,
        }
    }, [list])

    const listTampil = list
        .filter((k) => {
            const kata = keyword.toLowerCase()
            const cocokKata = k.nama.toLowerCase().includes(kata) || k.email.toLowerCase().includes(kata)
            const cocokStatus = filterStatus === 'semua' || (filterStatus === 'aktif' ? k.aktif : !k.aktif)
            const cocokPeran = filterPeran === 'semua' || punyaPeran(k, filterPeran)
            return cocokKata && cocokStatus && cocokPeran
        })
        .sort((a, b) => Number(b.aktif) - Number(a.aktif) || a.nama.localeCompare(b.nama))

    // Ambil ulang dari server: hak akses & status akun ikut berubah setelah disimpan
    async function muatUlang() {
        const [karyawan, akun] = await Promise.all([getSemuaKaryawan(), getAkunList()])
        setList(karyawan)
        setAkunList(akun)
    }

    async function handleSimpan(data) {
        const tersimpan = data.id
            ? await ubahKaryawan(data.id, data)
            : await tambahKaryawan(data)

        let galatAkun = ''
        if (tersimpan.aktif) {
            try {
                await simpanAkun(tersimpan.id, akunDari(tersimpan.id), {
                    hakAkses: data.hak_akses,
                    namaPengguna: data.nama_pengguna,
                    kataSandi: data.kata_sandi,
                })
            } catch (err) {
                const rinci = err.detail?.fields?.map((f) => f.pesan).join(', ')
                galatAkun = `Data ${tersimpan.nama} tersimpan, tapi akun login gagal: ${rinci || err.message}. Buka Edit untuk mencoba lagi.`
            }
        }

        await muatUlang()
        setFormData(null)
        setPesanError(galatAkun)
        setPesan(galatAkun ? '' : data.id ? `Data ${tersimpan.nama} diperbarui` : `${tersimpan.nama} ditambahkan sebagai ${PERAN[tersimpan.peran]}`)
    }

    async function handleNonaktifkan(karyawan, tanggal) {
        const updated = await nonaktifkanKaryawan(karyawan.id, tanggal)
        await muatUlang()
        setKeluarData(null)
        setPesan(`${updated.nama} dinonaktifkan (keluar ${formatTanggal(tanggal)})`)
    }

    async function handleAktifkan(karyawan) {
        try {
            const updated = await aktifkanKaryawan(karyawan.id)
            await muatUlang()
            setPesan(`${updated.nama} diaktifkan kembali. Kalau perlu login lagi: Edit, pilih Hak Akses, Simpan`)
        } catch (err) {
            setPesanError(err.message)
        }
    }

    return (
        <div className="tagihan-page">
            <div className="page-header">
                <div>
                    <h1>Manajemen Karyawan</h1>
                    <p>Kelola data karyawan, status aktif, dan hak akses akun</p>
                </div>
                {superAdmin && (
                    <button className="btn-primary btn-icon" onClick={() => setFormData(FORM_KOSONG)}>
                        <FiPlus /> Tambah Karyawan
                    </button>
                )}
            </div>

            {pesan && (
                <div className="alert-sukses">
                    <span>{pesan}</span>
                    <button onClick={() => setPesan('')} aria-label="Tutup"><FiX /></button>
                </div>
            )}

            {pesanError && (
                <div className="alert-sukses alert-error">
                    <span>{pesanError}</span>
                    <button onClick={() => setPesanError('')} aria-label="Tutup"><FiX /></button>
                </div>
            )}

            <div className="ringkasan-grid">
                <div className="ringkasan-card">
                    <span>Karyawan Aktif</span>
                    <strong>{ringkasan.aktif}</strong>
                </div>
                <div className="ringkasan-card">
                    <span>Dokter Aktif</span>
                    <strong>{ringkasan.dokterAktif}</strong>
                    <small>{ringkasan.dokterNonaktif} dokter nonaktif</small>
                </div>
                <div className="ringkasan-card">
                    <span>Masuk Bulan Ini</span>
                    <strong>{ringkasan.masuk}</strong>
                </div>
                <div className="ringkasan-card">
                    <span>Keluar Bulan Ini</span>
                    <strong>{ringkasan.keluar}</strong>
                </div>
            </div>

            <div className="card">
                <div className="toolbar">
                    <div className="search-box">
                        <FiSearch />
                        <input
                            type="text"
                            placeholder="Cari nama atau email"
                            value={keyword}
                            onChange={(e) => setKeyword(e.target.value)}
                        />
                    </div>
                    <div className="toolbar-kanan">
                        <div className="filter-status">
                            {FILTER_STATUS.map((f) => (
                                <button
                                    key={f.value}
                                    className={filterStatus === f.value ? 'aktif' : ''}
                                    onClick={() => setFilterStatus(f.value)}
                                >
                                    {f.label}
                                </button>
                            ))}
                        </div>
                        <select
                            className="select-filter"
                            value={filterPeran}
                            onChange={(e) => setFilterPeran(e.target.value)}
                            aria-label="Filter peran"
                        >
                            <option value="semua">Semua Peran</option>
                            {Object.entries(PERAN).map(([value, label]) => (
                                <option key={value} value={value}>{label}</option>
                            ))}
                        </select>
                    </div>
                </div>

                <div className="table-wrap">
                    <table className="tabel">
                        <thead>
                            <tr>
                                <th>Nama</th>
                                <th>Peran</th>
                                <th>Hak Akses</th>
                                <th>Masuk</th>
                                <th>Keluar</th>
                                <th>Status</th>
                                <th></th>
                            </tr>
                        </thead>
                        <tbody>
                            {loading && <tr><td colSpan="7" className="kosong">Memuat data...</td></tr>}
                            {!loading && listTampil.length === 0 && (
                                <tr><td colSpan="7" className="kosong">Tidak ada karyawan yang cocok</td></tr>
                            )}
                            {listTampil.map((k) => (
                                <tr key={k.id} className={k.aktif ? '' : 'baris-nonaktif'}>
                                    <td>
                                        <div className="tebal">{k.nama}</div>
                                        <small>{k.email}</small>
                                    </td>
                                    <td>
                                        <div className="chip-list">
                                            {semuaPeran(k).map((p, i) => (
                                                <span key={p} className={`chip-kategori ${i === 0 ? '' : 'chip-abu'}`}>{PERAN[p]}</span>
                                            ))}
                                        </div>
                                    </td>
                                    <td>{HAK_AKSES[k.hak_akses] || '-'}</td>
                                    <td>{formatTanggal(k.tanggal_masuk)}</td>
                                    <td>{k.tanggal_keluar ? formatTanggal(k.tanggal_keluar) : '-'}</td>
                                    <td>
                                        <span className={`badge ${k.aktif ? 'badge-dibayar' : 'badge-nonaktif'}`}>
                                            {k.aktif ? 'Aktif' : 'Nonaktif'}
                                        </span>
                                    </td>
                                    <td className="kanan">
                                        {superAdmin && <div className="aksi-baris">
                                            <button className="btn-outline" onClick={() => setFormData(k)}>
                                                <FiEdit2 /> Edit
                                            </button>
                                            {k.aktif ? (
                                                <button className="btn-outline btn-merah" onClick={() => setKeluarData(k)}>
                                                    <FiUserX /> Nonaktifkan
                                                </button>
                                            ) : (
                                                <button className="btn-outline" onClick={() => handleAktifkan(k)}>
                                                    <FiUserCheck /> Aktifkan
                                                </button>
                                            )}
                                        </div>}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <p className="catatan-bawah">
                    Karyawan nonaktif tidak bisa login dan tidak muncul di pilihan dokter pada tagihan,
                    tapi datanya tetap tersimpan untuk riwayat tagihan dan laporan gaji.
                </p>
            </div>

            {formData && (
                <FormKaryawan awal={formData} akun={akunDari(formData.id)} onClose={() => setFormData(null)} onSimpan={handleSimpan} />
            )}

            {keluarData && (
                <ModalKeluar
                    karyawan={keluarData}
                    onClose={() => setKeluarData(null)}
                    onSimpan={handleNonaktifkan}
                />
            )}
        </div>
    )
}

function FormKaryawan({ awal, akun, onClose, onSimpan }) {
    const modeEdit = Boolean(awal.id)
    const [data, setData] = useState({
        ...awal,
        nama_pengguna: akun?.nama_pengguna || '',
        kata_sandi: '',
        peran_tambahan: awal.peran_tambahan || [],
        gaji_pokok: teksAngka(awal.gaji_pokok),
        uang_mesh: teksAngka(awal.uang_mesh),
        lembur_per_jam: teksAngka(awal.lembur_per_jam || ''),
        fee: { ...FEE_BAWAAN, ...(awal.fee || {}) },
    })
    const [aksesDiubah, setAksesDiubah] = useState(modeEdit)
    const [error, setError] = useState('')
    const [menyimpan, setMenyimpan] = useState(false)

    const perannya = semuaPeran(data)
    const fieldFee = perannya.flatMap((p) => FIELD_FEE[p] || [])
    // Aturan gaji: paramedis Rp 13.000/jam; dokter, groomer, frontliner = gapok / (30 x 12)
    const tarifAturan = perannya.includes('paramedis')
        ? 13000
        : perannya.some((p) => ['dokter', 'groomer', 'admin'].includes(p))
            ? Math.round(Number(data.gaji_pokok || 0) / 360)
            : 0

    function ubah(field, value) {
        setData((prev) => {
            const baru = { ...prev, [field]: value }
            if (field === 'peran') {
                baru.peran_tambahan = prev.peran_tambahan.filter((p) => p !== value)
                if (!aksesDiubah) baru.hak_akses = aksesBawaan(value)
            }
            return baru
        })
        if (field === 'hak_akses') setAksesDiubah(true)
    }

    function togglePeranTambahan(peran) {
        setData((prev) => ({
            ...prev,
            peran_tambahan: prev.peran_tambahan.includes(peran)
                ? prev.peran_tambahan.filter((p) => p !== peran)
                : [...prev.peran_tambahan, peran],
        }))
    }

    function ubahFee(key, value) {
        setData((prev) => ({ ...prev, fee: { ...prev.fee, [key]: value } }))
    }

    async function submit(e) {
        e.preventDefault()
        if (!data.nama.trim()) return setError('Nama wajib diisi')
        if (!/^\S+@\S+\.\S+$/.test(data.email.trim())) return setError('Email tidak valid')
        const hp = normalisasiNoHp(data.no_hp || '')
        if (!noHpValid(hp)) return setError('No. HP tidak valid. Harus diawali 08 (atau +62) dan berisi 11-13 digit')
        if (!data.tanggal_masuk) return setError('Tanggal masuk wajib diisi')
        if ([data.gaji_pokok, data.uang_mesh, data.lembur_per_jam].some((n) => Number(n) < 0)) {
            return setError('Gaji pokok, uang mesh, dan uang lembur tidak boleh minus')
        }
        for (const f of fieldFee) {
            const nilai = Number(data.fee[f.key])
            if (nilai < 0) return setError(`${f.label} tidak boleh minus`)
            if (f.satuan === '%' && nilai > 100) return setError(`${f.label} maksimal 100%`)
        }

        if (data.hak_akses && !akun) {
            if (!/^[A-Za-z0-9._-]{3,50}$/.test(data.nama_pengguna.trim())) {
                return setError('Nama pengguna 3-50 karakter: huruf, angka, titik, garis bawah, atau strip')
            }
            if (data.kata_sandi.length < 8) return setError('Kata sandi minimal 8 karakter')
        }
        if (data.kata_sandi && data.kata_sandi.length < 8) return setError('Kata sandi minimal 8 karakter')

        setMenyimpan(true)
        try {
            await onSimpan({ ...data, no_hp: hp })
        } catch (err) {
            setError(err.message)
            setMenyimpan(false)
        }
    }

    return (
        <div className="modal-overlay" onClick={onClose}>
            <form className="modal modal-sedang" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
                <div className="modal-header">
                    <h2>{modeEdit ? 'Edit Karyawan' : 'Tambah Karyawan'}</h2>
                    <button type="button" className="btn-tutup" onClick={onClose} aria-label="Tutup"><FiX /></button>
                </div>

                <label className="field">
                    Nama Lengkap *
                    <input maxLength={100} value={data.nama} onChange={(e) => ubah('nama', e.target.value)} autoFocus />
                    {punyaPeran(data, 'dokter') && <small>Untuk dokter, tulis dengan gelar, contoh: drh. Indra Permana</small>}
                </label>

                <div className="form-row">
                    <label>
                        Peran Utama *
                        <select value={data.peran} onChange={(e) => ubah('peran', e.target.value)}>
                            {Object.entries(PERAN).map(([value, label]) => (
                                <option key={value} value={value}>{label}</option>
                            ))}
                        </select>
                    </label>
                    <label>
                        Hak Akses
                        <select value={data.hak_akses} onChange={(e) => ubah('hak_akses', e.target.value)}>
                            <option value="">Tanpa akun login</option>
                            {Object.entries(HAK_AKSES).map(([value, label]) => (
                                <option key={value} value={value}>{label}</option>
                            ))}
                        </select>
                    </label>
                </div>

                <div className="field">
                    Peran Tambahan (kalau merangkap)
                    <div className="pilihan-peran">
                        {Object.entries(PERAN)
                            .filter(([value]) => value !== data.peran && value !== 'finance') // BE belum menyimpan finance sebagai peran tambahan
                            .map(([value, label]) => {
                                const dipilih = data.peran_tambahan.includes(value)
                                return (
                                    <label key={value} className={dipilih ? 'dipilih' : ''}>
                                        <input
                                            type="checkbox"
                                            checked={dipilih}
                                            onChange={() => togglePeranTambahan(value)}
                                        />
                                        {label}
                                    </label>
                                )
                            })}
                    </div>
                    <small>Contoh: dokter yang juga manajemen dan investor</small>
                </div>

                <div className="form-row">
                    <label>
                        Email *
                        <input type="email" value={data.email} onChange={(e) => ubah('email', e.target.value)} />
                    </label>
                    <label>
                        No. HP *
                        <input placeholder="08xxxxxxxxxx" value={data.no_hp} onChange={(e) => ubah('no_hp', e.target.value)} />
                    </label>
                </div>

                {data.hak_akses && (
                    <div className="form-row">
                        <label>
                            Nama Pengguna (untuk login){akun ? '' : ' *'}
                            <input
                                value={data.nama_pengguna}
                                disabled={Boolean(akun)}
                                autoComplete="off"
                                onChange={(e) => ubah('nama_pengguna', e.target.value)}
                            />
                        </label>
                        <label>
                            {akun ? 'Kata Sandi Baru' : 'Kata Sandi *'}
                            <input
                                type="password"
                                value={data.kata_sandi}
                                autoComplete="new-password"
                                placeholder={akun ? 'Kosongkan kalau tidak diganti' : 'Minimal 8 karakter'}
                                onChange={(e) => ubah('kata_sandi', e.target.value)}
                            />
                        </label>
                    </div>
                )}

                <label className="field">
                    Tanggal Masuk *
                    <LocalizedDateInput
                        className="input-tanggal"
                        value={data.tanggal_masuk}
                        onChange={(value) => ubah('tanggal_masuk', value)}
                        ariaLabel="Tanggal masuk"
                    />
                </label>

                <div className="bagian-form">
                    <h3>Komponen Gaji</h3>
                    <p className="info-bagian">Walaupun merangkap peran, tetap hanya 1 gaji pokok, 1 uang mesh, dan 1 uang lembur.</p>
                    <div className="form-row">
                        <label>
                            Gaji Pokok (Rp/bulan)
                            <input type="number" min="0" value={data.gaji_pokok} onChange={(e) => ubah('gaji_pokok', e.target.value)} />
                            {data.gaji_pokok !== '' && <small>{formatRupiah(data.gaji_pokok)}</small>}
                        </label>
                        {!hanyaGapok(data) && (
                            <>
                                <label>
                                    Uang Mesh (Rp/bulan)
                                    <input type="number" min="0" value={data.uang_mesh} onChange={(e) => ubah('uang_mesh', e.target.value)} />
                                    {data.uang_mesh !== '' && <small>{formatRupiah(data.uang_mesh)}</small>}
                                </label>
                                <label>
                                    Uang Lembur (Rp/jam)
                                    <input type="number" min="0" value={data.lembur_per_jam} onChange={(e) => ubah('lembur_per_jam', e.target.value)} />
                                    <small>
                                        {Number(data.lembur_per_jam) > 0
                                            ? formatRupiah(data.lembur_per_jam)
                                            : 'Isi tarifnya, kalau kosong lembur dihitung Rp 0.'}
                                        {tarifAturan > 0 && ` Sesuai aturan: ${formatRupiah(tarifAturan)}/jam`}
                                    </small>
                                </label>
                            </>
                        )}
                    </div>
                </div>

                <div className="bagian-form">
                    <h3>Fee</h3>
                    {punyaPeran(data, 'khusus') && (
                        <p className="info-bagian">
                            Gaji Karyawan Khusus tidak masuk laporan keuangan klinik.
                        </p>
                    )}
                    {fieldFee.length === 0 ? (
                        <p className="info-bagian">Peran ini tidak mendapat fee.</p>
                    ) : (
                        <div className="form-row">
                            {fieldFee.map((f) => (
                                <label key={f.key}>
                                    {f.label} ({f.satuan})
                                    <input
                                        type="number"
                                        min="0"
                                        max={f.satuan === '%' ? 100 : undefined}
                                        step="any"
                                        value={data.fee[f.key]}
                                        onChange={(e) => ubahFee(f.key, e.target.value)}
                                    />
                                    {f.info && <small>{f.info}</small>}
                                </label>
                            ))}
                        </div>
                    )}
                </div>

                {error && <p className="teks-error">{error}</p>}

                <div className="aksi-kanan">
                    <button type="button" className="btn-outline" onClick={onClose}>Batal</button>
                    <button type="submit" className="btn-primary btn-kecil" disabled={menyimpan}>
                        {menyimpan ? 'Menyimpan...' : 'Simpan'}
                    </button>
                </div>
            </form>
        </div>
    )
}

function teksAngka(nilai) {
    return nilai === '' || nilai === undefined || nilai === null ? '' : String(nilai)
}

function ModalKeluar({ karyawan, onClose, onSimpan }) {
    const [tanggal, setTanggal] = useState(hariIni())
    const [error, setError] = useState('')
    const [menyimpan, setMenyimpan] = useState(false)

    async function simpan() {
        if (!tanggal) return setError('Isi tanggal keluar')
        if (tanggal < karyawan.tanggal_masuk) return setError('Tanggal keluar tidak boleh sebelum tanggal masuk')
        setMenyimpan(true)
        try {
            await onSimpan(karyawan, tanggal)
        } catch (err) {
            setError(err.message)
            setMenyimpan(false)
        }
    }

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal modal-kecil" onClick={(e) => e.stopPropagation()}>
                <h2>Nonaktifkan karyawan?</h2>
                <p>
                    <strong>{karyawan.nama}</strong> tidak bisa login lagi
                    {punyaPeran(karyawan, 'dokter') && ' dan tidak muncul di pilihan dokter saat buat tagihan'}.
                    Riwayat tagihan dan gajinya tetap tersimpan.
                </p>
                <label className="field field-inline">
                    Tanggal Keluar
                    <LocalizedDateInput
                        className="input-tanggal"
                        value={tanggal}
                        onChange={(value) => { setTanggal(value); setError('') }}
                        ariaLabel="Tanggal keluar"
                    />
                </label>
                {error && <p className="teks-error">{error}</p>}
                <div className="aksi-kanan">
                    <button className="btn-outline" onClick={onClose} disabled={menyimpan}>Batal</button>
                    <button className="btn-bahaya" onClick={simpan} disabled={menyimpan}>
                        {menyimpan ? 'Menyimpan...' : 'Ya, Nonaktifkan'}
                    </button>
                </div>
            </div>
        </div>
    )
}

export default Karyawan