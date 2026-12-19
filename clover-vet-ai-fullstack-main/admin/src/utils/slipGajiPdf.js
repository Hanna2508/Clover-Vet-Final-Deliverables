import { PERAN } from '../services/gajiService'
import { semuaPeran } from '../services/karyawanService'
import { formatRupiah, formatTanggal, formatTanggalJam } from './format'

const KLINIK = {
    nama: 'Clover Vet',
    sub: 'Klinik Hewan',
    alamat: 'Alamat klinik (placeholder)',
}

const HIJAU = [56, 92, 73]
const ABU = [107, 107, 107]

export function nomorSlip(slip) {
    const [tahun, bulan] = slip.periode.akhir.split('-')
    return `SG-${tahun}${bulan}-${slip.id}`
}

function barisRincian(daftar) {
    return daftar.map((x) => [
        x.rumus ? `${x.label}\n${x.rumus}` : x.label,
        formatRupiah(x.jumlah),
    ])
}

function tabel(doc, autoTable, y, kiri, kanan, judul, warna, body, total) {
    autoTable(doc, {
        startY: y,
        margin: { left: kiri, right: 210 - kanan },
        head: [[judul, { content: 'Jumlah', styles: { halign: 'right' } }]],
        body: [
            ...(body.length ? body : [['Tidak ada', '-']]),
            [
                { content: 'Total', styles: { fontStyle: 'bold' } },
                { content: formatRupiah(total), styles: { fontStyle: 'bold' } },
            ],
        ],
        styles: { fontSize: 9.5, cellPadding: 2.4, textColor: [50, 50, 50] },
        headStyles: { fillColor: warna, textColor: 255, fontStyle: 'bold' },
        columnStyles: { 1: { halign: 'right', cellWidth: 45 } },
    })
    return doc.lastAutoTable.finalY
}

export async function downloadSlipGajiPdf(slip) {
    const { jsPDF } = await import('jspdf')
    const { autoTable } = await import('jspdf-autotable')

    const { periode, pengaturan = {} } = slip
    const doc = new jsPDF({ unit: 'mm', format: 'a4' })
    const kiri = 15
    const kanan = 195
    let y = 18

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(18)
    doc.setTextColor(...HIJAU)
    doc.text(KLINIK.nama, kiri, y)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(...ABU)
    doc.text([KLINIK.sub, KLINIK.alamat], kiri, y + 6)

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(16)
    doc.setTextColor(...HIJAU)
    doc.text('SLIP GAJI', kanan, y, { align: 'right' })
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(10)
    doc.setTextColor(60, 60, 60)
    doc.text(nomorSlip(slip), kanan, y + 6, { align: 'right' })
    doc.text(`Periode ${periode.nama}`, kanan, y + 11, { align: 'right' })
    doc.setFontSize(8.5)
    doc.setTextColor(...ABU)
    doc.text(`${formatTanggal(periode.awal)} - ${formatTanggal(periode.akhir)}`, kanan, y + 15.5, { align: 'right' })

    y += 22
    doc.setDrawColor(220, 220, 220)
    doc.line(kiri, y, kanan, y)
    y += 7

    const info = [
        ['Nama', slip.nama],
        ['Email', slip.email || '-'],
        ['Tgl. Masuk', slip.tanggal_masuk ? formatTanggal(slip.tanggal_masuk) : '-'],
        ['ID', slip.id],
    ]
    doc.setFontSize(10)
    info.forEach(([label, nilai], i) => {
        const x = i % 2 === 0 ? kiri : 110
        const baris = y + Math.floor(i / 2) * 6
        doc.setFont('helvetica', 'normal')
        doc.setTextColor(...ABU)
        doc.text(label, x, baris)
        doc.setFont('helvetica', 'bold')
        doc.setTextColor(40, 40, 40)
        doc.text(String(nilai), x + 24, baris)
    })
    y += 12

    const jabatan = doc.splitTextToSize(semuaPeran(slip).map((p) => PERAN[p] || p).join(', '), kanan - kiri - 24)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(...ABU)
    doc.text('Jabatan', kiri, y)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(40, 40, 40)
    doc.text(jabatan, kiri + 24, y)
    y += jabatan.length * 5 + 4

    const body1 = barisRincian(slip.tanggal1)
    if (slip.potongan > 0) body1.push(['Potongan', `- ${formatRupiah(slip.potongan)}`])
    y = tabel(doc, autoTable, y, kiri, kanan,
        `Dibayar ${formatTanggal(periode.tanggal_bayar_1)} (gaji pokok, mesh, lembur, dividen)`,
        HIJAU, body1, slip.total_tanggal_1) + 6

    y = tabel(doc, autoTable, y, kiri, kanan,
        `Dibayar ${formatTanggal(periode.tanggal_bayar_15)} (fee)`,
        [90, 120, 100], barisRincian(slip.tanggal15), slip.total_tanggal_15) + 10

    doc.setFillColor(233, 241, 231)
    doc.roundedRect(kiri, y - 6, kanan - kiri, 12, 2, 2, 'F')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(12)
    doc.setTextColor(...HIJAU)
    doc.text('TOTAL GAJI DITERIMA', kiri + 4, y + 1.5)
    doc.text(formatRupiah(slip.total), kanan - 4, y + 1.5, { align: 'right' })
    y += 12

    if (slip.rincian_omzet?.length) {
        autoTable(doc, {
            startY: y,
            margin: { left: kiri, right: 210 - kanan },
            head: [['Tanggal', 'No. Tagihan', 'Pasien', 'Item', { content: 'Uang Masuk', styles: { halign: 'right' } }]],
            body: slip.rincian_omzet.map((r) => [
                formatTanggal(r.tanggal), r.invoice_no, r.pasien, `${r.item} (${r.kategori})`, formatRupiah(r.jumlah),
            ]),
            styles: { fontSize: 8, cellPadding: 1.8, textColor: [60, 60, 60] },
            headStyles: { fillColor: [235, 238, 235], textColor: [60, 60, 60], fontStyle: 'bold' },
            columnStyles: { 4: { halign: 'right' } },
        })
        y = doc.lastAutoTable.finalY + 8
    }

    if (slip.catatan) {
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(9)
        doc.setTextColor(...ABU)
        doc.text(doc.splitTextToSize(`Catatan: ${slip.catatan}`, kanan - kiri), kiri, y)
        y += 8
    }

    doc.setFont('helvetica', 'italic')
    doc.setFontSize(8)
    doc.setTextColor(...ABU)
    doc.text(
        pengaturan.final
            ? `Status: FINAL (difinalisasi ${pengaturan.difinalkan_oleh || 'Super Admin'}${pengaturan.difinalkan_pada ? ', ' + formatTanggalJam(pengaturan.difinalkan_pada) : ''}).`
            : 'Status: belum difinalisasi Super Admin (angka bisa berubah).',
        kiri, y
    )

    doc.setFont('helvetica', 'normal')
    doc.text(`Dicetak ${formatTanggal(new Date())}`, 105, 285, { align: 'center' })

    doc.save(`${nomorSlip(slip)}.pdf`)
}