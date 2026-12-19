// Hak akses halaman per peran. Kunci peran di sini memakai penulisan FE (super_admin);
// peran dari backend (superadmin) dipetakan lewat PERAN_BACKEND di authService.js.
export const ROLE_ACCESS = {
    super_admin: ['*'],
    dokter: ['/dashboard', '/pasien', '/booking', '/rekam-medis', '/tagihan', '/chatbot', '/slip-gaji', '/layanan', '/karyawan'],
    admin: ['/dashboard', '/pasien', '/booking', '/tagihan', '/chatbot', '/slip-gaji', '/layanan'],
}

export function canAccessPath(role, path) {
    const allowed = ROLE_ACCESS[role]
    return Boolean(allowed && (allowed.includes('*') || allowed.includes(path)))
}

export function getCustomerUrl() {
    return import.meta.env.VITE_CUSTOMER_URL || `${window.location.protocol}//${window.location.hostname}:5173`
}