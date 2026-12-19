import PDFDocument from 'pdfkit';

const rupiah = (n) => `Rp ${new Intl.NumberFormat('id-ID').format(Math.round(n))}`;
const tanggal = (t) => (t
  ? new Date(t).toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })
  : '-');
const STATUS = {
  menunggu_pembayaran: 'Menunggu pembayaran',
  deposit: 'Deposit (belum lunas)',
  sudah_dibayar: 'Lunas',
};

// t = keluaran detailTagihan; aliran = res (atau stream tulis lain)
export function tulisPdfTagihan(t, aliran) {
  const doc = new PDFDocument({ size: 'A4', margin: 50 });
  doc.pipe(aliran);

  // Kepala
  doc.font('Helvetica-Bold').fontSize(18).fillColor('#000').text('Clover Vet', 50, 50);
  doc.font('Helvetica').fontSize(10).fillColor('#555').text('Klinik Hewan', 50, 72);
  doc.font('Helvetica-Bold').fontSize(20).fillColor('#000').text('INVOICE', 350, 50, { width: 195, align: 'right' });
  doc.font('Helvetica').fontSize(10).fillColor('#555').text(t.no_tagihan, 350, 76, { width: 195, align: 'right' });

  // Info pemilik, pasien, dan tagihan
  doc.fillColor('#000').fontSize(10);
  doc.font('Helvetica-Bold').text('Pemilik', 50, 110).font('Helvetica')
    .text(t.nama_owner, 50, 124).text(t.no_hp, 50, 138);
  doc.font('Helvetica-Bold').text('Pasien', 200, 110).font('Helvetica').text(t.nama_hewan, 200, 124);
  doc.font('Helvetica-Bold').text('Tanggal', 350, 110).font('Helvetica')
    .text(tanggal(t.tanggal_tagihan), 350, 124);
  doc.font('Helvetica-Bold').text('Dokter', 350, 142).font('Helvetica')
    .text(t.dokter ? t.dokter.nama : '-', 350, 156);
  doc.font('Helvetica-Bold').text('Status', 460, 110).font('Helvetica')
    .text(STATUS[t.status_tagihan] ?? t.status_tagihan, 460, 124, { width: 85 });

  // Tabel item
  const X = { item: 50, qty: 265, harga: 300, diskon: 390, subtotal: 460 };
  let y = 190;
  const kepalaTabel = () => {
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#000');
    doc.text('Item', X.item, y, { width: 210 });
    doc.text('Qty', X.qty, y, { width: 30, align: 'right' });
    doc.text('Harga', X.harga, y, { width: 85, align: 'right' });
    doc.text('Diskon', X.diskon, y, { width: 65, align: 'right' });
    doc.text('Subtotal', X.subtotal, y, { width: 85, align: 'right' });
    y += 14;
    doc.moveTo(50, y).lineTo(545, y).strokeColor('#999').stroke();
    y += 6;
  };
  kepalaTabel();

  doc.font('Helvetica').fontSize(9);
  for (const i of t.items) {
    const tinggi = Math.max(doc.heightOfString(i.nama_item, { width: 210 }), 12);
    if (y + tinggi > 740) { doc.addPage(); y = 50; kepalaTabel(); doc.font('Helvetica').fontSize(9); }
    doc.text(i.nama_item, X.item, y, { width: 210 });
    doc.text(String(i.jumlah), X.qty, y, { width: 30, align: 'right' });
    doc.text(rupiah(i.harga_satuan), X.harga, y, { width: 85, align: 'right' });
    doc.text(i.diskon > 0 ? `- ${rupiah(i.diskon)}` : '-', X.diskon, y, { width: 65, align: 'right' });
    doc.text(rupiah(i.subtotal_bersih), X.subtotal, y, { width: 85, align: 'right' });
    y += tinggi + 6;
  }
  doc.moveTo(50, y).lineTo(545, y).strokeColor('#999').stroke();
  y += 10;

  // Ringkasan total
  if (y > 650) { doc.addPage(); y = 50; }
  const baris = (label, nilai, tebal = false) => {
    doc.font(tebal ? 'Helvetica-Bold' : 'Helvetica').fontSize(10).fillColor('#000');
    doc.text(label, 330, y, { width: 120 });
    doc.text(nilai, 450, y, { width: 95, align: 'right' });
    y += 16;
  };
  baris('Subtotal', rupiah(t.subtotal_kotor));
  if (t.total_diskon > 0) baris('Diskon', `- ${rupiah(t.total_diskon)}`);
  baris('Total', rupiah(t.total), true);
  baris('Sudah dibayar', rupiah(t.total_dibayar));
  baris('Belum dibayar', rupiah(t.sisa_tagihan), true);

  // Riwayat pembayaran
  if (t.pembayaran.length > 0) {
    y += 10;
    if (y > 700) { doc.addPage(); y = 50; }
    doc.font('Helvetica-Bold').fontSize(10).text('Riwayat pembayaran', 50, y);
    y += 16;
    doc.font('Helvetica').fontSize(9);
    for (const p of t.pembayaran) {
      if (y > 760) { doc.addPage(); y = 50; }
      const jenis = p.jenis === 'deposit' ? 'Deposit' : 'Pelunasan';
      const metode = p.metode ? ` (${p.metode})` : '';
      doc.text(`${tanggal(p.dibayar_pada)}  -  ${jenis}${metode}`, 50, y, { width: 330 });
      doc.text(rupiah(p.jumlah), 400, y, { width: 145, align: 'right' });
      y += 14;
    }
  }

  doc.font('Helvetica').fontSize(8).fillColor('#777')
    .text('Terima kasih telah mempercayakan hewan kesayangan Anda kepada kami.', 50, 790, { width: 495, align: 'center' });
  doc.end();
}