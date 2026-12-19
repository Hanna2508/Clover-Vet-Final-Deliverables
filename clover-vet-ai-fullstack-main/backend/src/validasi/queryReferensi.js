import { z } from 'zod';

// Parameter yang dikirim kosong ("") dianggap tidak dikirim
const skema = z.object({
  aktif: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().refine((v) => v === 'true' || v === 'false', 'Harus true atau false').optional(),
  ),
});

// Mengembalikan { ok: true, data: { aktif: true | false | undefined } } atau { ok: false, galat }
export function validasiQueryAktif(query) {
  const hasil = skema.safeParse(query ?? {});
  if (!hasil.success) {
    return {
      ok: false,
      galat: hasil.error.issues.map((i) => ({
        field: i.path.join('.'),
        pesan: i.code === 'invalid_type' ? 'Format salah' : i.message,
      })),
    };
  }
  const { aktif } = hasil.data;
  return { ok: true, data: { aktif: aktif === undefined ? undefined : aktif === 'true' } };
}