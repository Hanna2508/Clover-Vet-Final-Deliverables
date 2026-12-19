import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
    FiActivity, FiCalendar, FiClipboard,
    FiPlus, FiSearch, FiTrash2, FiUser, FiX,
} from 'react-icons/fi'
import LocalizedDateInput from '../components/LocalizedDateInput'
import { formatRupiah } from '../utils/format'
import { getPasienList } from '../services/pasienService'
import { getDokterAktif, getRekamMedisList, tambahRekamMedis } from '../services/rekamMedisService'
import './RekamMedis.css'

const FILTER = [
    { value: 'Semua', label: 'Semua' },
    { value: 'Pemeriksaan Umum', label: 'Pemeriksaan Umum' },
    { value: 'Vaksinasi', label: 'Vaksinasi' },
    { value: 'Tindakan / Bedah', label: 'Tindakan / Bedah' },
]

function formatTanggalJam(tanggal) {
    return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
    }).format(new Date(tanggal))
}

function formatTanggalWaktuRingkas(tanggal) {
    const date = new Date(tanggal)
    const tanggalRingkas = new Intl.DateTimeFormat('id-ID', {
        day: '2-digit', month: 'short', year: 'numeric',
    }).format(date)
    const waktu = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
    return `${tanggalRingkas} · ${waktu}`
}

function formatTanggalRingkas(tanggal) {
    if (!tanggal) return '-'
    const date = tanggal.includes('T') ? new Date(tanggal) : new Date(`${tanggal}T00:00:00`)
    return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit', month: 'short', year: 'numeric',
    }).format(date)
}

function tanggalRekam(record) {
    return record.tanggal
}

function RekamMedis() {
    const navigate = useNavigate()
    const [records, setRecords] = useState([])
    const [pasienList, setPasienList] = useState([])
    const [dokterList, setDokterList] = useState([])
    const [memuat, setMemuat] = useState(true)
    const [keyword, setKeyword] = useState('')
    const [filterKategori, setFilterKategori] = useState('Semua')
    const [detailPasien, setDetailPasien] = useState(null)
    const [detailSesi, setDetailSesi] = useState(null)
    const [modeForm, setModeForm] = useState(false)
    const [formPasienId, setFormPasienId] = useState('')
    const [pesan, setPesan] = useState('')
    const [errorMuat, setErrorMuat] = useState('')

    useEffect(() => {
        let aktif = true
        Promise.all([getRekamMedisList(), getPasienList(), getDokterAktif()])
            .then(([dataRekam, dataPasien, dataDokter]) => {
                if (!aktif) return
                setRecords(dataRekam)
                setPasienList(dataPasien)
                setDokterList(dataDokter)
            })
            .catch((error) => {
                if (aktif) setErrorMuat(error.message || 'Data rekam medis belum dapat dimuat.')
            })
            .finally(() => {
                if (aktif) setMemuat(false)
            })
        return () => { aktif = false }
    }, [])

    const listTampil = useMemo(() => records.filter((record) => {
        const query = keyword.trim().toLowerCase()
        const cocokKata = !query || [
            record.id, record.diagnosis, record.dokter, record.pasien?.id,
            record.pasien?.nama, record.pasien?.pemilik,
        ].some((value) => String(value ?? '').toLowerCase().includes(query))
        return cocokKata && (filterKategori === 'Semua' || record.kategori === filterKategori)
    }), [records, keyword, filterKategori])

    const ringkasan = useMemo(() => {
        const bulanIni = records.filter((record) => {
            const tanggal = new Date(tanggalRekam(record))
            const sekarang = new Date()
            return tanggal.getMonth() === sekarang.getMonth() && tanggal.getFullYear() === sekarang.getFullYear()
        })
        return {
            total: records.length,
            bulanIni: bulanIni.length,
            preventif: bulanIni.filter((record) =>
                ['Vaksinasi', 'Tindakan / Bedah'].includes(record.kategori)
            ).length,
            observasi: records.filter((record) => record.status === 'Kontrol Ulang' || record.status === 'Rawat Inap').length,
        }
    }, [records])

    async function simpanRekamMedis(data, buatTagihan) {
        const record = await tambahRekamMedis(data)
        setRecords((sebelumnya) => [record, ...sebelumnya])
        setModeForm(false)
        setFormPasienId('')
        setPesan(`Rekam medis ${record.id} berhasil disimpan`)
        if (buatTagihan) navigate('/tagihan/baru')
    }

    function bukaForm(pasienId = '') {
        setDetailPasien(null)
        setFormPasienId(pasienId)
        setModeForm(true)
    }

    return (
        <div className="rekam-page">
            <header className="rekam-header">
                <div>
                    <h1>Rekam Medis</h1>
                    <p>Riwayat pemeriksaan klinis, diagnosis, dan tindakan medis pasien</p>
                </div>
                <button className="rekam-primary" onClick={() => bukaForm()}>
                    <FiPlus /> Tambah Rekam Medis
                </button>
            </header>

            {pesan && (
                <div className="rekam-alert" role="status">
                    <span>{pesan}</span>
                    <button onClick={() => setPesan('')} aria-label="Tutup notifikasi"><FiX /></button>
                </div>
            )}
            {errorMuat && <div className="rekam-form-error" role="alert">{errorMuat}</div>}

            <section className="rekam-summary" aria-label="Ringkasan rekam medis">
                <SummaryCard icon={<FiClipboard />} label="Total Rekam Medis" value={ringkasan.total} />
                <SummaryCard icon={<FiCalendar />} label="Pemeriksaan Bulan Ini" value={`${ringkasan.bulanIni} kasus`} />
                <SummaryCard icon={<FiActivity />} label="Vaksinasi & Bedah" value={`${ringkasan.preventif} tindakan`} />
                <SummaryCard icon={<FiUser />} label="Catatan Kontrol / Rawat Inap" value={`${ringkasan.observasi} rekam medis`} />
            </section>

            <section className="rekam-table-card">
                <div className="rekam-toolbar">
                    <label className="rekam-search">
                        <FiSearch aria-hidden="true" />
                        <input
                            value={keyword}
                            onChange={(event) => setKeyword(event.target.value)}
                            placeholder="Cari no. RM, nama hewan, pemilik, ID pasien, atau diagnosis..."
                            aria-label="Cari rekam medis"
                        />
                    </label>
                    <div className="rekam-filters" aria-label="Filter kategori layanan">
                        {FILTER.map((filter) => (
                            <button
                                key={filter.value}
                                className={filterKategori === filter.value ? 'aktif' : ''}
                                onClick={() => setFilterKategori(filter.value)}
                                aria-pressed={filterKategori === filter.value}
                            >
                                {filter.label}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="rekam-table-wrap">
                    <table className="rekam-table">
                        <thead>
                            <tr>
                                <th>Kode Rekam Medis</th>
                                <th>Data Pasien</th>
                                <th>Data Booking Terakhir</th>
                                <th>Dokter Pemeriksa</th>
                                <th>Status</th>
                                <th>Aksi</th>
                            </tr>
                        </thead>
                        <tbody>
                            {listTampil.length === 0 ? (
                                <tr>
                                    <td colSpan="6" className="rekam-empty">
                                        {memuat ? 'Memuat data rekam medis...' : records.length === 0 ? 'Belum ada data rekam medis' : 'Tidak ada rekam medis yang cocok'}
                                    </td>
                                </tr>
                            ) : listTampil.map((record) => {
                                const pasien = pasienList.find((item) => String(item.id) === record.pasienId) || record.pasien
                                return (
                                    <tr key={record.id}>
                                        <td>
                                            <span className="rekam-code">{record.id}</span>
                                        </td>
                                        <td>
                                            <span className="rekam-code">{pasien?.patient_no || pasien?.id}</span>
                                            <small>{pasien?.name || pasien?.nama} · Pemilik {pasien?.owner_name || pasien?.pemilik}</small>
                                        </td>
                                        <td>
                                            <span className={record.booking ? 'rekam-code' : 'rekam-booking-empty'}>
                                                {record.booking?.id || 'Belum terhubung'}
                                            </span>
                                            {record.booking && <small>{formatTanggalWaktuRingkas(record.booking.waktu)}</small>}
                                        </td>
                                        <td>{record.dokter}</td>
                                        <td><StatusBadge status={record.status} /></td>
                                        <td>
                                            <div className="rekam-row-actions">
                                                <button
                                                    className="rekam-outline"
                                                    onClick={() => setDetailPasien(pasien)}
                                                    disabled={!pasien?.id}
                                                >
                                                    Detail
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                </div>
            </section>

            {modeForm && (
                <FormDrawer
                    initialPatientId={formPasienId}
                    patients={pasienList}
                    doctors={dokterList}
                    onClose={() => { setModeForm(false); setFormPasienId('') }}
                    onSave={simpanRekamMedis}
                />
            )}
            {detailPasien && (
                <DetailPasienMedis
                    pasien={detailPasien}
                    records={records.filter((record) => record.pasienId === String(detailPasien.id))}
                    onClose={() => setDetailPasien(null)}
                    onOpenSesi={setDetailSesi}
                    onBukaProfilPasien={() => navigate('/pasien', { state: { patientId: detailPasien.id } })}
                />
            )}
            {detailSesi && (
                <DetailDrawer
                    record={detailSesi}
                    onClose={() => setDetailSesi(null)}
                />
            )}
        </div>
    )
}

function SummaryCard({ icon, label, value }) {
    return (
        <article className="rekam-summary-card">
            <span className="rekam-summary-icon">{icon}</span>
            <span className="rekam-summary-label">{label}</span>
            <strong>{value}</strong>
        </article>
    )
}

function StatusBadge({ status }) {
    const kelas = status === 'Selesai' ? 'selesai' : status === 'Rawat Inap' ? 'rawat-inap' : 'kontrol'
    return <span className={`rekam-badge ${kelas}`}>{status}</span>
}

function Drawer({ title, subtitle, onClose, children, className = '' }) {
    return (
        <div className="rekam-overlay" onMouseDown={onClose}>
            <section
                className={`rekam-drawer ${className}`}
                role="dialog"
                aria-modal="true"
                aria-label={title}
                onMouseDown={(event) => event.stopPropagation()}
            >
                <header className="rekam-drawer-header">
                    <div>
                        <h2>{title}</h2>
                        {subtitle && <p>{subtitle}</p>}
                    </div>
                    <button className="rekam-close" onClick={onClose} aria-label="Tutup drawer"><FiX /></button>
                </header>
                {children}
            </section>
        </div>
    )
}

function DetailPasienMedis({
    pasien,
    records,
    onClose,
    onOpenSesi,
    onBukaProfilPasien,
}) {
    const [tab, setTab] = useState('ringkasan')
    const riwayat = [...records].sort((a, b) => new Date(tanggalRekam(b)) - new Date(tanggalRekam(a)))
    const sesiTerbaru = riwayat[0]
    const hpWhatsApp = (pasien.owner_phone || '').replace(/\D/g, '').replace(/^0/, '62')
    const spesiesIkon = pasien.species === 'Kucing' ? '🐈' : pasien.species === 'Anjing' ? '🐕' : '🐾'
    const tanggalKontrol = sesiTerbaru?.kontrolBerikutnya
        ? formatTanggalRingkas(sesiTerbaru.kontrolBerikutnya)
        : 'Belum dijadwalkan'

    return (
        <Drawer
            title="Profil Medis Pasien"
            subtitle="Ringkasan kondisi dan riwayat kunjungan"
            onClose={onClose}
            className="rekam-master-drawer"
        >
            <div className="rekam-master-content">
                <div className="rekam-master-tabs" role="tablist" aria-label="Riwayat pasien">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === 'ringkasan'}
                        className={tab === 'ringkasan' ? 'aktif' : ''}
                        onClick={() => setTab('ringkasan')}
                    >
                        Data Ringkasan Pasien
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === 'medis'}
                        className={tab === 'medis' ? 'aktif' : ''}
                        onClick={() => setTab('medis')}
                    >
                        Data Riwayat Rekam Medis ({riwayat.length})
                    </button>
                </div>

                {tab === 'ringkasan' ? (
                    <section className="rekam-master-summary" role="tabpanel" aria-label="Ringkasan medis pasien">
                        <div className="rekam-master-profile">
                            <div className="rekam-master-identity">
                                <span className="rekam-master-avatar" aria-hidden="true">{spesiesIkon}</span>
                                <div className="rekam-master-identity-text">
                                    <div className="rekam-master-name">
                                        <h3>{pasien.name || pasien.nama}</h3>
                                    </div>
                                    <p>{pasien.species || pasien.jenis} · {pasien.breed || pasien.ras || 'Ras belum dicatat'} · {pasien.sex || 'Jenis kelamin belum dicatat'}</p>
                                </div>
                            </div>
                            <div className="rekam-master-actions">
                                <button type="button" className="rekam-patient-id" onClick={onBukaProfilPasien}>{pasien.patient_no || pasien.id}</button>
                                {pasien.allergy && (
                                    <span className="rekam-profile-badge alergi">Alergi</span>
                                )}
                            </div>
                        </div>
                        <div className="rekam-profile-summary">
                            <div className="rekam-profile-summary-item">
                                <span>Pemilik</span><strong>{pasien.owner_name || pasien.pemilik}</strong>
                            </div>
                            <div className="rekam-profile-summary-item">
                                <span>WhatsApp</span>
                                {pasien.owner_phone
                                    ? <a href={`https://wa.me/${hpWhatsApp}`} target="_blank" rel="noreferrer">{pasien.owner_phone}</a>
                                    : <strong>Belum dicatat</strong>}
                            </div>
                            <div className="rekam-profile-summary-item">
                                <span>Vital Terakhir</span>
                                <strong>{sesiTerbaru?.berat ?? pasien.weight ?? '-'} kg · {sesiTerbaru?.suhu ?? '-'} °C</strong>
                            </div>
                            <div className="rekam-profile-summary-item">
                                <span>Kunjungan Terakhir</span>
                                <strong>{sesiTerbaru ? formatTanggalRingkas(tanggalRekam(sesiTerbaru)) : 'Belum ada kunjungan'}</strong>
                            </div>
                            <div className="rekam-profile-summary-item">
                                <span>Alergi / Catatan Khusus</span>
                                <strong>{pasien.allergy || 'Tidak ada catatan alergi'}</strong>
                            </div>
                            <div className="rekam-profile-summary-item">
                                <span>Kunjungan & Status Selanjutnya</span>
                                <strong>{riwayat.length} Sesi · Kontrol: {tanggalKontrol}</strong>
                            </div>
                        </div>
                    </section>
                ) : (
                    <section className="rekam-timeline" role="tabpanel">
                        {riwayat.length ? riwayat.map((record) => (
                            <button
                                type="button"
                                className="rekam-timeline-entry"
                                key={record.id}
                                onClick={() => onOpenSesi(record)}
                            >
                                <span className="rekam-timeline-marker" aria-hidden="true" />
                                <span className="rekam-timeline-card">
                                    <span className="rekam-timeline-top">
                                        <span className="rekam-timeline-date">
                                            {formatTanggalRingkas(tanggalRekam(record))}
                                        </span>
                                        <span className="rekam-timeline-status">
                                            <StatusBadge status={record.status} />
                                        </span>
                                    </span>
                                    <strong className="rekam-timeline-diagnosis">{record.diagnosis}</strong>
                                    <span className="rekam-timeline-vitals">{record.berat || '-'} kg · {record.suhu || '-'} °C</span>
                                    <span className="rekam-timeline-footer">
                                        <span>{record.dokter}</span>
                                    </span>
                                </span>
                            </button>
                        )) : (
                            <p className="rekam-timeline-empty">Belum ada riwayat rekam medis pasien ini.</p>
                        )}
                    </section>
                )}
            </div>
        </Drawer>
    )
}

function FormDrawer({ initialPatientId = '', patients, doctors, onClose, onSave }) {
    const [pasienId, setPasienId] = useState(String(initialPatientId))
    const [tanggalKunjungan, setTanggalKunjungan] = useState('')
    const [dokterId, setDokterId] = useState('')
    const [berat, setBerat] = useState('')
    const [suhu, setSuhu] = useState('')
    const [keluhan, setKeluhan] = useState('')
    const [pemeriksaan, setPemeriksaan] = useState('')
    const [diagnosis, setDiagnosis] = useState('')
    const [perawatan, setPerawatan] = useState('')
    const [kategori, setKategori] = useState('')
    const [status, setStatus] = useState('Selesai')
    const [kontrolBerikutnya, setKontrolBerikutnya] = useState('')
    const [items, setItems] = useState([{ nama: '', dosis: '', biaya: '' }])
    const [error, setError] = useState('')
    const pasien = patients.find((item) => String(item.id) === pasienId)

    function ubahItem(index, field, value) {
        setItems((sebelumnya) => sebelumnya.map((item, i) => i === index ? { ...item, [field]: value } : item))
    }

    async function simpan(event, buatTagihan = false) {
        event.preventDefault()
        setError('')
        if (!pasien || !tanggalKunjungan || !kategori || !diagnosis.trim() || !perawatan.trim()) {
            setError('Pilih pasien, tanggal kunjungan, layanan, serta isi diagnosis dan perawatan sebelum menyimpan.')
            return
        }
        const itemValid = items.filter((item) => item.nama.trim())
        try {
            await onSave({
                pasienId,
                dokterId,
                tanggal: tanggalKunjungan,
                berat,
                suhu,
                keluhan,
                pemeriksaan,
                diagnosis: diagnosis.trim(),
                perawatan: perawatan.trim(),
                kategori,
                status,
                kontrolBerikutnya,
                items: itemValid.map((item) => ({ ...item, biaya: Number(item.biaya) || 0 })),
            }, buatTagihan)
        } catch (saveError) {
            setError(saveError.message || 'Rekam medis belum berhasil disimpan.')
        }
    }

    return (
        <Drawer title="Tambah Rekam Medis" subtitle="Catat kunjungan klinis dan rencana perawatan pasien" onClose={onClose} className="rekam-form-drawer">
            <form className="rekam-form" onSubmit={(event) => simpan(event)}>
                <div className="rekam-form-content">
                    <section className="rekam-form-section">
                        <h3>Informasi Kunjungan & Tanda Vital</h3>
                        <div className="rekam-form-grid">
                            <label className="rekam-field">
                                Pilih Pasien *
                                <select
                                    className={pasienId ? '' : 'rekam-placeholder'}
                                    value={pasienId}
                                    onChange={(event) => setPasienId(event.target.value)}
                                    required
                                >
                                    <option value="" disabled>Pilih pasien</option>
                                    {patients.map((item) => (
                                        <option key={item.id} value={item.id}>{item.patient_no} · {item.name} · {item.species} · {item.owner_name}</option>
                                    ))}
                                </select>
                                {pasien && <small>{pasien.species} · Pemilik {pasien.owner_name}</small>}
                            </label>
                            <label className="rekam-field">
                                Tanggal Kunjungan *
                                <LocalizedDateInput
                                    className="rekam-form-date"
                                    value={tanggalKunjungan}
                                    onChange={setTanggalKunjungan}
                                    required
                                    ariaLabel="Tanggal kunjungan"
                                />
                            </label>
                        </div>
                        <label className="rekam-field">
                            Pilih Dokter Pemeriksa
                            <select
                                className={dokterId ? '' : 'rekam-placeholder'}
                                value={dokterId}
                                onChange={(event) => setDokterId(event.target.value)}
                            >
                                <option value="">Dokter tidak ditentukan</option>
                                {doctors.map((dokter) => <option key={dokter.id} value={dokter.id}>{dokter.nama}</option>)}
                            </select>
                        </label>
                        <div className="rekam-form-grid">
                            <label className="rekam-field">Berat Badan (kg)
                                <input type="number" min="0.01" max="999.99" step="0.01" value={berat} onChange={(event) => setBerat(event.target.value)} placeholder={pasien?.weight || 'Contoh: 4.2'} />
                            </label>
                            <label className="rekam-field">Suhu Tubuh (°C)
                                <input type="number" min="30" max="45" step="0.1" value={suhu} onChange={(event) => setSuhu(event.target.value)} placeholder="Contoh: 38.5" />
                            </label>
                        </div>
                    </section>

                    <section className="rekam-form-section">
                        <h3>Catatan Klinis · SOAP</h3>
                        <label className="rekam-field">Keluhan / Anamnesis
                            <textarea rows="2" value={keluhan} onChange={(event) => setKeluhan(event.target.value)} placeholder="Keluhan yang disampaikan pemilik hewan" />
                        </label>
                        <label className="rekam-field">Pemeriksaan Fisik
                            <textarea rows="2" value={pemeriksaan} onChange={(event) => setPemeriksaan(event.target.value)} placeholder="Mukosa, palpasi, auskultasi, dan temuan lainnya" />
                        </label>
                        <label className="rekam-field">Diagnosis *
                            <input value={diagnosis} onChange={(event) => setDiagnosis(event.target.value)} placeholder="Diagnosis utama" required />
                        </label>
                        <label className="rekam-field">Perawatan / Rencana Tindakan *
                            <textarea rows="2" value={perawatan} onChange={(event) => setPerawatan(event.target.value)} placeholder="Ringkasan rencana atau perawatan yang diberikan" required />
                        </label>
                        <label className="rekam-field">Pilih Layanan *
                            <select
                                className={kategori ? '' : 'rekam-placeholder'}
                                value={kategori}
                                onChange={(event) => setKategori(event.target.value)}
                                required
                            >
                                <option value="" disabled>Pilih layanan</option>
                                {FILTER.slice(1).map((filter) => <option key={filter.value}>{filter.value}</option>)}
                            </select>
                        </label>
                        <div className="rekam-form-grid">
                            <label className="rekam-field">Status
                                <select value={status} onChange={(event) => setStatus(event.target.value)}>
                                    <option value="Selesai">Selesai</option>
                                    <option value="Kontrol Ulang">Kontrol Ulang</option>
                                    <option value="Rawat Inap">Rawat Inap</option>
                                </select>
                            </label>
                            <label className="rekam-field">Kontrol Berikutnya
                                <LocalizedDateInput
                                    className="rekam-form-date"
                                    value={kontrolBerikutnya}
                                    onChange={setKontrolBerikutnya}
                                    ariaLabel="Tanggal kontrol berikutnya"
                                />
                            </label>
                        </div>
                        <div className="rekam-items-heading">
                            <h4>Tindakan & Resep Obat</h4>
                            <button
                                type="button"
                                className="rekam-add-item"
                                onClick={() => setItems((sebelumnya) => [...sebelumnya, { nama: '', dosis: '', biaya: '' }])}
                            >
                                <FiPlus /> Tambah Item
                            </button>
                        </div>
                        {items.map((item, index) => (
                            <div className="rekam-item-row" key={index}>
                                <label className="rekam-field">Tindakan / Obat
                                    <input value={item.nama} onChange={(event) => ubahItem(index, 'nama', event.target.value)} placeholder="Nama tindakan atau obat" />
                                </label>
                                <label className="rekam-field">Dosis / Catatan
                                    <input value={item.dosis} onChange={(event) => ubahItem(index, 'dosis', event.target.value)} placeholder="Dosis atau instruksi" />
                                </label>
                                <label className="rekam-field">Estimasi Biaya
                                    <input type="number" min="0" value={item.biaya} onChange={(event) => ubahItem(index, 'biaya', event.target.value)} placeholder="Rp" />
                                </label>
                                {items.length > 1 && (
                                    <button
                                        type="button"
                                        className="rekam-remove-item"
                                        aria-label="Hapus item"
                                        onClick={() => setItems((sebelumnya) => sebelumnya.filter((_, i) => i !== index))}
                                    >
                                        <FiTrash2 />
                                    </button>
                                )}
                            </div>
                        ))}
                    </section>
                    {error && <p className="rekam-form-error" role="alert">{error}</p>}
                </div>
                <footer className="rekam-form-footer">
                    <button type="button" className="rekam-cancel" onClick={onClose}>Batal</button>
                    <button type="submit" className="rekam-outline">Simpan Rekam Medis</button>
                    <button type="button" className="rekam-primary" onClick={(event) => simpan(event, true)}>Simpan & Buat Tagihan</button>
                </footer>
            </form>
        </Drawer>
    )
}

function DetailDrawer({ record, onClose }) {
    return (
        <Drawer
            title="Detail Rekam Medis"
            subtitle={`${record.id} · ${formatTanggalJam(record.tanggal)}`}
            onClose={onClose}
            className="rekam-detail-drawer"
        >
            <div className="rekam-detail-content">
                <section className="rekam-detail-form" aria-label="Detail rekam medis">
                    <div className="rekam-detail-overview">
                        <div className="rekam-detail-overview-item">
                            <span>Dokter Pemeriksa</span>
                            <strong>{record.dokter || 'Belum dicatat.'}</strong>
                        </div>
                        <div className="rekam-detail-overview-item">
                            <span>Status</span>
                            <strong>{record.status || 'Belum dicatat.'}</strong>
                        </div>
                        <div className="rekam-detail-overview-item">
                            <span>Berat</span>
                            <strong>{record.berat || '-'} kg</strong>
                        </div>
                        <div className="rekam-detail-overview-item">
                            <span>Suhu</span>
                            <strong>{record.suhu || '-'} °C</strong>
                        </div>
                    </div>
                    <SoapSection title="Subjective · Keluhan" content={record.keluhan} />
                    <SoapSection title="Objective · Pemeriksaan Fisik" content={record.pemeriksaan} />
                    <SoapSection title="Assessment · Diagnosis" content={record.diagnosis} />
                    <SoapSection title="Plan · Perawatan" content={record.perawatan} />
                    <section className="rekam-soap-section">
                        <h3>Tindakan & Resep</h3>
                        {record.items?.length ? (
                            <div className="rekam-plan-list">
                                {record.items.map((item, index) => (
                                    <div className="rekam-plan-item" key={`${item.nama}-${index}`}>
                                        <div><strong>{item.nama}</strong>{item.dosis && <span>{item.dosis}</span>}</div>
                                        <strong>{formatRupiah(Number(item.biaya) || 0)}</strong>
                                    </div>
                                ))}
                            </div>
                        ) : <p>Tidak ada item tindakan atau resep.</p>}
                    </section>
                </section>
            </div>
        </Drawer>
    )
}

function SoapSection({ title, content }) {
    return (
        <section className="rekam-soap-section">
            <h3>{title}</h3>
            <p>{content || 'Belum ada catatan.'}</p>
        </section>
    )
}

export default RekamMedis
