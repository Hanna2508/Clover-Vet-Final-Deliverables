import { formatRupiah, formatTanggal } from '../utils/format'

function RincianGaji({ data }) {
    const { periode } = data
    return (
        <div className="rincian-dua">
            <BagianRincian
                judul="Dibayar Tanggal 1"
                tanggal={periode?.tanggal_bayar_1}
                keterangan="Gaji pokok, uang mesh, lembur, dividen"
                daftar={data.tanggal1}
                potongan={data.potongan}
                total={data.total_tanggal_1}
            />
            <BagianRincian
                judul="Dibayar Tanggal 15"
                tanggal={periode?.tanggal_bayar_15}
                keterangan="Semua fee"
                daftar={data.tanggal15}
                total={data.total_tanggal_15}
            />
        </div>
    )
}

function BagianRincian({ judul, tanggal, keterangan, daftar, potongan = 0, total }) {
    return (
        <div className="rincian-bagian">
            <div className="rincian-judul">
                <h3>{judul}</h3>
                <small>{tanggal ? formatTanggal(tanggal) : ''} · {keterangan}</small>
            </div>
            {daftar.length === 0 && <p className="rincian-kosong">Tidak ada</p>}
            {daftar.map((x) => (
                <div key={x.label} className="rincian-baris">
                    <div>
                        <span>{x.label}</span>
                        {x.rumus && <small>{x.rumus}</small>}
                    </div>
                    <span>{formatRupiah(x.jumlah)}</span>
                </div>
            ))}
            {potongan > 0 && (
                <div className="rincian-baris teks-merah">
                    <span>Potongan</span>
                    <span>- {formatRupiah(potongan)}</span>
                </div>
            )}
            <div className="rincian-total">
                <span>Total</span>
                <strong>{formatRupiah(total)}</strong>
            </div>
        </div>
    )
}

export default RincianGaji