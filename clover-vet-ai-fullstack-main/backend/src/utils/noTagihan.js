// Format nomor tagihan: INV-YYYYMMDD-001 (urutan per hari). Tagihan lama berformat TGH-0001 tetap dikenali.
export const POLA_NO_TAGIHAN = /^(TGH-[0-9]{4,}|INV-[0-9]{8}-[0-9]{3,})$/;
