import { useEffect, useMemo, useState } from 'react'
import {
    FiActivity, FiBarChart2, FiMessageCircle, FiPlus, FiPlusSquare, FiSearch,
    FiUser, FiX,
} from 'react-icons/fi'
import { MdPets } from 'react-icons/md'
import { useLocation, useNavigate } from 'react-router-dom'
import LocalizedDateInput from '../components/LocalizedDateInput'
import { getPasienDetail, getPasienList, tambahPasien } from '../services/pasienService'
import { formatTanggal, noHpValid, normalisasiNoHp } from '../utils/format'
import './Pasien.css'

const FILTER_SPESIES = ['Semua', 'Kucing', 'Anjing', 'Lainnya']
const FORM_AWAL = {
    owner_name: '', owner_phone: '', owner_email: '', owner_address: '', name: '', species: '',
    breed: '', sex: '', birth_date: '', weight: '', color: '',
    sterilized: '', allergy: '',
}

function usiaPasien(tanggalLahir) {
    if (!tanggalLahir) return 'Usia tidak diketahui'
    const lahir = new Date(tanggalLahir)
    if (Number.isNaN(lahir.getTime())) return 'Usia tidak diketahui'
    const sekarang = new Date()
    let bulan = (sekarang.getFullYear() - lahir.getFullYear()) * 12 + sekarang.getMonth() - lahir.getMonth()
    if (sekarang.getDate() < lahir.getDate()) bulan -= 1
    if (bulan < 0) return 'Usia tidak diketahui'
    const tahun = Math.floor(bulan / 12)
    const sisaBulan = bulan % 12
    if (!tahun) return `${sisaBulan} bln`
    if (!sisaBulan) return `${tahun} thn`
    return `${tahun} thn ${sisaBulan} bln`
}

function pemilikKey(pasien) {
    return `${pasien.owner_phone || ''}:${pasien.owner_name?.toLowerCase() || ''}`
}

function formatNamaDokter(nama) {
    return nama?.replace(/^\s*drh\./i, 'drh.')
}

function kodePasien(pasien) {
    return pasien.patient_no || '-'
}

function isBulanIni(tanggal) {
    if (!tanggal) return false
    const d = new Date(tanggal)
    const sekarang = new Date()
    return d.getMonth() === sekarang.getMonth() && d.getFullYear() === sekarang.getFullYear()
}

function Pasien() {
    const location = useLocation()
    const navigate = useNavigate()
    const pasienTujuan = location.state?.patientId ?? location.state?.patientNo
    const [pasienList, setPasienList] = useState([])
    const [memuat, setMemuat] = useState(true)
    const [keyword, setKeyword] = useState('')
    const [filterSpesies, setFilterSpesies] = useState('Semua')
    const [detail, setDetail] = useState(null)
    const [tambahTerbuka, setTambahTerbuka] = useState(false)
    const [pesan, setPesan] = useState('')

    useEffect(() => {
        let aktif = true
        async function muatPasien() {
            try {
                const data = await getPasienList()
                if (!aktif) return
                setPasienList(data)
                if (pasienTujuan) {
                    const target = data.find((pasien) =>
                        String(pasien.id) === String(pasienTujuan) || pasien.patient_no === pasienTujuan
                    )
                    if (target) {
                        const detailPasien = await getPasienDetail(target.id)
                        if (aktif) setDetail(detailPasien)
                    } else setPesan('Pasien yang diminta tidak ditemukan.')
                    navigate(location.pathname, { replace: true, state: null })
                }
            } catch (error) {
                if (aktif) setPesan(error.message || 'Data pasien belum dapat dimuat.')
            } finally {
                if (aktif) setMemuat(false)
            }
        }
        muatPasien()
        return () => { aktif = false }
    }, [location.pathname, navigate, pasienTujuan])

    const pemilikUnik = useMemo(() => {
        const pemilik = new Map()
        pasienList.forEach((pasien) => {
            if (!pemilik.has(pemilikKey(pasien))) pemilik.set(pemilikKey(pasien), pasien)
        })
        return [...pemilik.values()]
    }, [pasienList])

    const pasienTampil = useMemo(() => pasienList.filter((pasien) => {
        const kata = keyword.trim().toLowerCase()
        const sesuaiKata = !kata || [
            pasien.patient_no, pasien.id?.toString(), pasien.name,
            pasien.owner_name, pasien.owner_phone, pasien.breed,
        ].some((nilai) => nilai?.toLowerCase().includes(kata))
        const sesuaiSpesies = filterSpesies === 'Semua' ||
            (filterSpesies === 'Lainnya' ? !['Kucing', 'Anjing'].includes(pasien.species) : pasien.species === filterSpesies)
        return sesuaiKata && sesuaiSpesies
    }), [pasienList, keyword, filterSpesies])

    const ringkasan = useMemo(() => ({
        total: pasienList.length,
        pemilik: pemilikUnik.length,
        baru: pasienList.filter((pasien) => isBulanIni(pasien.registered_at)).length,
        belumSteril: pasienList.filter((pasien) => !pasien.sterilized).length,
    }), [pasienList, pemilikUnik])

    async function simpanPasien(data) {
        const baru = await tambahPasien(data)
        setPasienList((sebelumnya) => [baru, ...sebelumnya])
        setTambahTerbuka(false)
        setPesan(`Data pasien ${baru.name} berhasil disimpan`)
    }

    async function bukaDetail(pasien) {
        try {
            setDetail(await getPasienDetail(pasien.id))
        } catch (error) {
            setPesan(error.message || 'Detail pasien belum dapat dimuat.')
        }
    }

    return (
        <div className="pasien-page">
            <header className="pasien-header">
                <div>
                    <h1>Pasien</h1>
                    <p>Database hewan peliharaan, informasi pemilik, dan riwayat kesehatan</p>
                </div>
                <button className="pasien-primary" onClick={() => setTambahTerbuka(true)}>
                    <FiPlus /> Tambah Pasien
                </button>
            </header>

            {pesan && (
                <div className="pasien-alert" role="status">
                    <span>{pesan}</span>
                    <button onClick={() => setPesan('')} aria-label="Tutup notifikasi"><FiX /></button>
                </div>
            )}

            <section className="pasien-summary" aria-label="Ringkasan pasien">
                <Summary icon={<MdPets />} label="Total Pasien" value={`${ringkasan.total} ekor`} />
                <Summary icon={<FiUser />} label="Total Pemilik" value={`${ringkasan.pemilik} pemilik`} />
                <Summary icon={<FiBarChart2 />} label="Pasien Baru Bulan Ini" value={`${ringkasan.baru} pasien`} />
                <Summary icon={<FiPlusSquare />} label="Pasien Belum Steril" value={`${ringkasan.belumSteril} ekor`} />
            </section>

            <section className="pasien-directory">
                {memuat && <p role="status">Memuat data pasien...</p>}
                <div className="pasien-toolbar">
                    <label className="pasien-search">
                        <FiSearch aria-hidden="true" />
                        <input
                            value={keyword}
                            onChange={(event) => setKeyword(event.target.value)}
                            placeholder="Cari ID pasien, nama hewan, pemilik, atau no. HP..."
                            aria-label="Cari pasien"
                        />
                    </label>
                    <div className="pasien-filters" aria-label="Filter spesies">
                        {FILTER_SPESIES.map((filter) => (
                            <button
                                key={filter}
                                className={filterSpesies === filter ? 'aktif' : ''}
                                onClick={() => setFilterSpesies(filter)}
                                aria-pressed={filterSpesies === filter}
                            >
                                {filter}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="pasien-table-wrap">
                    <table className="pasien-table">
                        <thead>
                            <tr>
                                <th>ID Pasien</th>
                                <th>Nama Hewan & Spesies</th>
                                <th>Usia & Berat</th>
                                <th>Pemilik & Kontak</th>
                                <th>Status Steril</th>
                                <th>Jumlah Booking</th>
                                <th>Aksi</th>
                            </tr>
                        </thead>
                        <tbody>
                            {pasienTampil.length === 0 ? (
                                <tr>
                                    <td colSpan="7" className="pasien-empty">
                                        {memuat ? 'Memuat data pasien...' : pasienList.length === 0 ? 'Belum ada data pasien. Tambahkan pasien pertama Anda.' : 'Tidak ada pasien yang cocok dengan pencarian.'}
                                    </td>
                                </tr>
                            ) : pasienTampil.map((pasien) => {
                                return (
                                    <tr key={pasien.id}>
                                        <td className="pasien-code">{kodePasien(pasien)}</td>
                                        <td>
                                            <div className="pasien-pet-line">
                                                <strong>{pasien.name}</strong>
                                                <SpeciesBadge species={pasien.species} />
                                            </div>
                                            <small>{pasien.breed || 'Ras belum dicatat'} · {pasien.sex || 'Jenis kelamin belum dicatat'}</small>
                                        </td>
                                        <td>
                                            <strong className="pasien-cell-main">{usiaPasien(pasien.birth_date)}</strong>
                                            <small>{pasien.weight ? `${pasien.weight} kg` : 'Berat belum dicatat'}</small>
                                        </td>
                                        <td>
                                            <strong className="pasien-cell-main">{pasien.owner_name}</strong>
                                            <a className="pasien-phone" href={`https://wa.me/${(pasien.owner_phone || '').replace(/\D/g, '').replace(/^0/, '62')}`} target="_blank" rel="noreferrer">
                                                {pasien.owner_phone || 'No. HP belum dicatat'}
                                            </a>
                                        </td>
                                        <td>
                                            <span className={pasien.sterilized ? 'pasien-verified' : 'pasien-unverified'}>
                                                {pasien.sterilized ? 'Sudah Steril' : 'Belum Steril'}
                                            </span>
                                        </td>
                                        <td>{pasien.jumlah_booking}</td>
                                        <td>
                                            <button className="pasien-outline" onClick={() => bukaDetail(pasien)}>Detail</button>
                                        </td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                </div>
            </section>

            {tambahTerbuka && (
                <TambahPasienDrawer
                    onClose={() => setTambahTerbuka(false)}
                    onSave={simpanPasien}
                />
            )}
            {detail && (
                <DetailPasien
                    pasien={detail}
                    kode={kodePasien(detail)}
                    onClose={() => setDetail(null)}
                />
            )}
        </div>
    )
}

function Summary({ icon, label, value }) {
    return (
        <article className="pasien-summary-card">
            <div className="pasien-summary-heading">
                <span>{label}</span>
                <span className="pasien-summary-icon">{icon}</span>
            </div>
            <strong>{value}</strong>
        </article>
    )
}

function SpeciesBadge({ species }) {
    const kelas = species === 'Kucing' ? 'kucing' : species === 'Anjing' ? 'anjing' : 'lainnya'
    return <span className={`pasien-species ${kelas}`}>{species || 'Lainnya'}</span>
}

function OverlayDrawer({ title, subtitle, onClose, children, className = '' }) {
    return (
        <div className="pasien-overlay" onMouseDown={onClose}>
            <section
                className={`pasien-drawer ${className}`}
                role="dialog"
                aria-modal="true"
                aria-label={title}
                onMouseDown={(event) => event.stopPropagation()}
            >
                <header className="pasien-drawer-header">
                    <div>
                        <h2>{title}</h2>
                        {subtitle && <p>{subtitle}</p>}
                    </div>
                    <button className="pasien-close" onClick={onClose} aria-label="Tutup drawer"><FiX /></button>
                </header>
                {children}
            </section>
        </div>
    )
}

function TambahPasienDrawer({ onClose, onSave }) {
    const [data, setData] = useState(FORM_AWAL)
    const [error, setError] = useState('')
    const [menyimpan, setMenyimpan] = useState(false)

    function ubah(field, value) {
        setData((sebelumnya) => ({ ...sebelumnya, [field]: value }))
    }

    async function submit(event) {
        event.preventDefault()
        setError('')
        const nomorHp = normalisasiNoHp(data.owner_phone.trim())
        if (!data.owner_name.trim() || !data.name.trim() || !nomorHp) {
            setError('Nama pemilik, nomor WhatsApp, dan nama hewan wajib diisi.')
            return
        }
        if (!noHpValid(nomorHp)) {
            setError('Nomor WhatsApp tidak valid. Gunakan format 08xxxxxxxxxx.')
            return
        }

        setMenyimpan(true)
        try {
            await onSave({
                ...data,
                name: data.name.trim(),
                owner_name: data.owner_name.trim(),
                owner_phone: nomorHp,
                owner_email: data.owner_email.trim(),
                weight: data.weight ? Number(data.weight) : null,
                allergy: data.allergy.trim(),
            })
        } catch (saveError) {
            setError(saveError.message || 'Data pasien belum berhasil disimpan. Silakan coba kembali.')
            setMenyimpan(false)
        }
    }

    return (
        <OverlayDrawer title="Tambah Pasien" subtitle="Daftarkan pemilik dan profil hewan peliharaan" onClose={onClose} className="pasien-form-drawer">
            <form className="pasien-form" onSubmit={submit}>
                <div className="pasien-form-content">
                    <section className="pasien-form-section">
                        <div className="pasien-section-heading">
                            <span className="pasien-section-number">01</span>
                            <div><h3>Data Pemilik</h3><p>Informasi kontak untuk booking dan komunikasi klinik</p></div>
                        </div>
                        <div className="pasien-form-grid pasien-owner-fields">
                            <label className="pasien-field pasien-owner-name">
                                Nama Lengkap Pemilik *
                                <input
                                    value={data.owner_name}
                                    onChange={(event) => ubah('owner_name', event.target.value)}
                                    placeholder="Nama pemilik"
                                    required
                                />
                            </label>
                            <label className="pasien-field pasien-owner-phone">
                                Nomor WhatsApp / HP *
                                <input
                                    type="tel"
                                    value={data.owner_phone}
                                    onChange={(event) => ubah('owner_phone', event.target.value)}
                                    placeholder="08xxxxxxxxxx"
                                    required
                                />
                            </label>
                            <label className="pasien-field pasien-owner-email">
                                Email
                                <input
                                    type="email"
                                    value={data.owner_email}
                                    onChange={(event) => ubah('owner_email', event.target.value)}
                                    placeholder="email@contoh.com"
                                />
                            </label>
                            <label className="pasien-field pasien-owner-address">
                                Alamat Singkat
                                <input type="text" value={data.owner_address} onChange={(event) => ubah('owner_address', event.target.value)} placeholder="Alamat pemilik (opsional)" />
                            </label>
                        </div>
                    </section>

                    <section className="pasien-form-section">
                        <div className="pasien-section-heading">
                            <span className="pasien-section-number">02</span>
                            <div><h3>Profil Hewan</h3><p>Identitas dasar dan kondisi medis pasien</p></div>
                        </div>
                        <div className="pasien-form-grid pasien-pet-fields">
                            <div className="pasien-pet-column">
                                <label className="pasien-field">
                                    Nama Hewan *
                                    <input value={data.name} onChange={(event) => ubah('name', event.target.value)} placeholder="Nama hewan" required />
                                </label>
                                <label className="pasien-field">
                                    Spesies *
                                    <select value={data.species} onChange={(event) => ubah('species', event.target.value)} required>
                                        <option value="" disabled>Pilih spesies</option>
                                        <optgroup label="Kucing"><option value="Kucing">Kucing</option></optgroup>
                                        <optgroup label="Anjing"><option value="Anjing">Anjing</option></optgroup>
                                        <optgroup label="Lainnya">
                                            <option value="Kelinci">Kelinci</option>
                                            <option value="Hamster">Hamster</option>
                                            <option value="Lainnya">Lainnya</option>
                                        </optgroup>
                                    </select>
                                </label>
                                <label className="pasien-field">
                                    Jenis Kelamin *
                                    <select value={data.sex} onChange={(event) => ubah('sex', event.target.value)} required>
                                        <option value="" disabled>Pilih jenis kelamin</option>
                                        <option value="Betina">Betina</option>
                                        <option value="Jantan">Jantan</option>
                                    </select>
                                </label>
                                <label className="pasien-field">
                                    Steril *
                                    <select
                                        value={data.sterilized === '' ? '' : data.sterilized ? 'true' : 'false'}
                                        onChange={(event) => ubah('sterilized', event.target.value === 'true')}
                                        required
                                    >
                                        <option value="" disabled>Pilih sterilisasi</option>
                                        <option value="false">Belum Steril</option>
                                        <option value="true">Sudah Steril</option>
                                    </select>
                                </label>
                            </div>
                            <div className="pasien-pet-column">
                                <label className="pasien-field">
                                    Tanggal Lahir
                                    <LocalizedDateInput
                                        className="pasien-date-input"
                                        value={data.birth_date}
                                        onChange={(value) => ubah('birth_date', value)}
                                        ariaLabel="Tanggal lahir"
                                    />
                                </label>
                                <label className="pasien-field">
                                    Berat Badan Awal (kg)
                                    <input type="number" min="0" step="0.01" value={data.weight} onChange={(event) => ubah('weight', event.target.value)} placeholder="Contoh: 4.2" />
                                </label>
                                <label className="pasien-field">
                                    Ras / Breed
                                    <input value={data.breed} onChange={(event) => ubah('breed', event.target.value)} placeholder="Contoh: Domestik" />
                                </label>
                                <label className="pasien-field">
                                    Ciri Khusus
                                    <input value={data.color} onChange={(event) => ubah('color', event.target.value)} placeholder="Contoh: Putih abu-abu" />
                                </label>
                            </div>
                        </div>
                        <label className="pasien-field">
                            Riwayat Alergi / Catatan Khusus
                            <textarea rows="2" value={data.allergy} onChange={(event) => ubah('allergy', event.target.value)} placeholder="Catatan medis penting (opsional)" />
                        </label>
                    </section>
                    {error && <p className="pasien-form-error" role="alert">{error}</p>}
                </div>
                <footer className="pasien-form-footer">
                    <button type="button" className="pasien-cancel" onClick={onClose} disabled={menyimpan}>Batal</button>
                    <button type="submit" className="pasien-primary" disabled={menyimpan}>
                        {menyimpan ? 'Menyimpan...' : 'Simpan Data Pasien'}
                    </button>
                </footer>
            </form>
        </OverlayDrawer>
    )
}

function DetailPasien({ pasien, kode, onClose }) {
    const [tab, setTab] = useState('medis')
    const riwayatMedis = pasien.medical_history || []
    const riwayatAktivitas = pasien.activity_history || []
    const umur = usiaPasien(pasien.birth_date)
    const hpWhatsApp = (pasien.owner_phone || '').replace(/\D/g, '').replace(/^0/, '62')

    return (
        <OverlayDrawer title="Profil Pasien" subtitle="Ringkasan identitas dan riwayat kunjungan" onClose={onClose} className="pasien-detail-drawer">
            <div className="pasien-detail-content">
                <section className="pasien-profile-card">
                    <div className="pasien-pet-avatar" aria-hidden="true">{pasien.species === 'Kucing' ? '🐈' : pasien.species === 'Anjing' ? '🐕' : '🐾'}</div>
                    <div className="pasien-profile-main">
                        <div className="pasien-profile-title">
                            <div><h3>{pasien.name}</h3><span>{kode}</span></div>
                            <span className={pasien.sterilized ? 'pasien-verified' : 'pasien-unverified'}>
                                {pasien.sterilized ? 'Sudah Steril' : 'Belum Steril'}
                            </span>
                        </div>
                        <p>{pasien.species || 'Lainnya'} · {pasien.breed || 'Ras belum dicatat'} · {pasien.sex || 'Jenis kelamin belum dicatat'}</p>
                    </div>
                </section>

                {pasien.allergy && (
                    <div className="pasien-allergy" role="alert">
                        <FiActivity />
                        <div><strong>Perhatian · Riwayat alergi</strong><p>{pasien.allergy}</p></div>
                    </div>
                )}

                <section className="pasien-vitals-grid">
                    <div><span>Pemilik</span><strong>{pasien.owner_name}</strong></div>
                    <div>
                        <span>WhatsApp</span>
                        {pasien.owner_phone
                            ? <a href={`https://wa.me/${hpWhatsApp}`} target="_blank" rel="noreferrer"><FiMessageCircle /> {pasien.owner_phone}</a>
                            : <strong>Belum dicatat</strong>}
                    </div>
                    <div>
                        <span>Email</span>
                        {pasien.owner_email
                            ? <a href={`mailto:${pasien.owner_email}`}>{pasien.owner_email}</a>
                            : <strong>Belum dicatat</strong>}
                    </div>
                    <div><span>Alamat</span><strong>{pasien.owner_address || 'Belum dicatat'}</strong></div>
                    <div><span>Berat terakhir</span><strong>{pasien.weight ? `${pasien.weight} kg` : 'Belum dicatat'}</strong></div>
                    <div><span>Usia</span><strong>{umur}</strong></div>
                    <div className="pasien-vital-extended"><span>Ciri Khusus</span><strong>{pasien.color || 'Belum dicatat'}</strong></div>
                    <div className="pasien-vital-extended"><span>Alergi / Catatan Khusus</span><strong>{pasien.allergy || 'Belum dicatat'}</strong></div>
                </section>

                <div className="pasien-tabs" role="tablist" aria-label="Riwayat pasien">
                    <button role="tab" aria-selected={tab === 'medis'} className={tab === 'medis' ? 'aktif' : ''} onClick={() => setTab('medis')}>Riwayat Rekam Medis</button>
                    <button role="tab" aria-selected={tab === 'aktivitas'} className={tab === 'aktivitas' ? 'aktif' : ''} onClick={() => setTab('aktivitas')}>Riwayat Booking</button>
                </div>
                {tab === 'medis' ? (
                    <section className="pasien-history-list" role="tabpanel">
                        {riwayatMedis.length ? riwayatMedis.map((record, index) => (
                            <article className="pasien-history-item" key={`${record.date}-${index}`}>
                                <span className="pasien-history-dot" />
                                <div><time>{formatTanggal(record.date)}</time><strong>{record.diagnosis}</strong><p>{record.complaint}</p><small>{formatNamaDokter(record.doctor)}</small></div>
                            </article>
                        )) : <p className="pasien-history-empty">
                            {pasien.medical_history_available
                                ? 'Belum ada riwayat rekam medis untuk pasien ini.'
                                : 'Riwayat rekam medis tidak tersedia untuk peran akun ini.'}
                        </p>}
                    </section>
                ) : (
                    <section className="pasien-history-list" role="tabpanel">
                        {riwayatAktivitas.length ? riwayatAktivitas.map((item, index) => (
                            <article className="pasien-activity-item" key={`${item.date}-${index}`}>
                                <div><time>{formatTanggal(item.date)}</time><strong>{item.description}</strong><small>{item.type}</small></div>
                                <span className="pasien-activity-status">{{
                                    menunggu: 'Menunggu',
                                    dikonfirmasi: 'Dikonfirmasi',
                                    selesai: 'Selesai',
                                    dibatalkan: 'Dibatalkan',
                                }[item.status] || item.status}</span>
                            </article>
                        )) : <p className="pasien-history-empty">Belum ada riwayat booking untuk pasien ini.</p>}
                    </section>
                )}
            </div>
        </OverlayDrawer>
    )
}

export default Pasien
