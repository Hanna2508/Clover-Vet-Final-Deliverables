UPDATE layanan
   SET nama = 'Grooming/Cukur'
 WHERE kode = 'grooming'
   AND nama = 'Grooming';

-- Retain the legacy row for invoices and payroll history, but stop offering it as a service.
UPDATE layanan
   SET aktif = FALSE,
       bisa_dibooking = FALSE
 WHERE kode = 'cukur';
