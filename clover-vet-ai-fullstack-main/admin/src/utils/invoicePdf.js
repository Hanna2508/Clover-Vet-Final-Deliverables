import {
    STATUS, KETERANGAN_BAYAR, METODE_BAYAR, hitungKotor, hitungPotongan, hitungSubtotal,
} from '../services/tagihanService'
import { formatRupiah, formatTanggal, formatTanggalJam } from './format'

const KLINIK = {
    nama: 'Clover Vet',
    sub: 'Klinik Hewan',
    alamat: 'Alamat klinik (placeholder)',
    kontak: 'Telp/WA: 08xx-xxxx-xxxx',
}

const HIJAU = [56, 92, 73]
const ABU = [107, 107, 107]

function teksDiskon(item) {
    if (!(Number(item.diskon) > 0)) return '-'
    return item.diskonTipe === '%' ? `${item.diskon}%` : formatRupiah(hitungPotongan(item))
}

export async function downloadInvoicePdf(tagihan) {
    const { jsPDF } = await import('jspdf')
    const { autoTable } = await import('jspdf-autotable')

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
    doc.text([KLINIK.sub, KLINIK.alamat, KLINIK.kontak], kiri, y + 6)

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(16)
    doc.setTextColor(...HIJAU)
    doc.text('INVOICE', kanan, y, { align: 'right' })
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(10)
    doc.setTextColor(60, 60, 60)
    doc.text(tagihan.invoice_no, kanan, y + 6, { align: 'right' })
    doc.text(formatTanggal(tagihan.date), kanan, y + 11, { align: 'right' })
    doc.setFont('helvetica', 'bold')
    doc.text(`Status: ${STATUS[tagihan.status]}`, kanan, y + 16, { align: 'right' })

    y += 26
    doc.setDrawColor(220, 220, 220)
    doc.line(kiri, y, kanan, y)
    y += 7

    const info = [
        ['Pasien', tagihan.patient_name],
        ['Pemilik', tagihan.owner_name || '-'],
        ['No. HP', tagihan.owner_phone || '-'],
        ['Dokter', tagihan.dokter_nama || '-'],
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
        doc.text(String(nilai), x + 22, baris)
    })
    y += 14

    autoTable(doc, {
        startY: y,
        margin: { left: kiri, right: 210 - kanan },
        head: [[
            'Item',
            { content: 'Harga', styles: { halign: 'right' } },
            { content: 'Qty', styles: { halign: 'center' } },
            { content: 'Diskon', styles: { halign: 'right' } },
            { content: 'Subtotal', styles: { halign: 'right' } },
        ]],
        body: tagihan.items.map((item) => [
            `${item.nama}\n${item.kategori}`,
            formatRupiah(item.harga),
            String(item.qty),
            teksDiskon(item),
            formatRupiah(hitungSubtotal(item)),
        ]),
        styles: { fontSize: 9, cellPadding: 2.5, textColor: [50, 50, 50] },
        headStyles: { fillColor: HIJAU, textColor: 255, fontStyle: 'bold' },
        columnStyles: {
            1: { halign: 'right' },
            2: { halign: 'center' },
            3: { halign: 'right' },
            4: { halign: 'right', fontStyle: 'bold' },
        },
        alternateRowStyles: { fillColor: [249, 248, 244] },
    })

    y = doc.lastAutoTable.finalY + 8
    const yRingkasan = y

    const kotor = tagihan.items.reduce((sum, item) => sum + hitungKotor(item), 0)
    const ringkasan = [
        ['Subtotal', formatRupiah(kotor)],
        ['Diskon', tagihan.total_diskon > 0 ? `- ${formatRupiah(tagihan.total_diskon)}` : '-'],
        ['Total', formatRupiah(tagihan.total)],
        ['Sudah Dibayar', formatRupiah(tagihan.jumlah_dibayar)],
        ['Sisa Tagihan', formatRupiah(tagihan.sisa)],
    ]
    ringkasan.forEach(([label, nilai]) => {
        const tebal = label === 'Total' || label === 'Sisa Tagihan'
        doc.setFont('helvetica', tebal ? 'bold' : 'normal')
        doc.setFontSize(tebal ? 11 : 10)
        doc.setTextColor(...(label === 'Sisa Tagihan' && tagihan.sisa > 0 ? [192, 57, 43] : [40, 40, 40]))
        doc.text(label, 130, y)
        doc.text(nilai, kanan, y, { align: 'right' })
        y += 6
    })

    if (tagihan.riwayat_bayar.length > 0) {
        y += 4
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(10)
        doc.setTextColor(...HIJAU)
        doc.text('Riwayat Pembayaran', kiri, y)
        y += 5
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(9)
        doc.setTextColor(60, 60, 60)
        tagihan.riwayat_bayar.forEach((b) => {
            const jenis = KETERANGAN_BAYAR[b.keterangan] || 'Pembayaran'
            const metode = METODE_BAYAR[b.metode] ? `  ·  ${METODE_BAYAR[b.metode]}` : ''
            doc.text(`${formatTanggalJam(b.waktu)}  ·  ${jenis}${metode}`, kiri, y)
            doc.text(formatRupiah(b.jumlah), kanan, y, { align: 'right' })
            y += 5
        })
    }

    if (tagihan.status === 'dibayar') {
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(40)
        doc.setTextColor(46, 125, 79)
        doc.setGState(new doc.GState({ opacity: 0.15 }))
        doc.text('LUNAS', 60, yRingkasan + 20, { align: 'center', angle: 15 })
        doc.setGState(new doc.GState({ opacity: 1 }))
    }

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...ABU)
    doc.text('Terima kasih telah mempercayakan perawatan hewan kesayangan Anda kepada kami.', 105, 285, { align: 'center' })

    doc.save(`${tagihan.invoice_no}.pdf`)
}