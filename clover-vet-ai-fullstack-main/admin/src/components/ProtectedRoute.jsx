/* import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from './useAuth'
import { canAccessPath } from '../services/mockAuth'

export function RequireAuth() {
    const { user } = useAuth()
    return user ? <Outlet /> : <Navigate to="/login" replace />
}

export function RequireAuthPage({ children }) {
    const { user } = useAuth()
    return user ? children : <Navigate to="/login" replace />
}

export function RequireRole({ path, children }) {
    const { user } = useAuth()
    if (!user) return <Navigate to="/login" replace />
    return canAccessPath(user.role, path) ? children : <Navigate to="/dashboard" replace />
}
 */

import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from './useAuth'
import { canAccessPath } from '../services/akses'

const gayaTengah = { margin: '120px auto', textAlign: 'center' }

// Menunggu pemeriksaan token ke backend, atau backend tidak bisa dihubungi
function StatusSesi() {
    const { memuat, galat, cobaLagi } = useAuth()
    if (memuat) return <p style={gayaTengah}>Memeriksa sesi...</p>
    return (
        <div style={gayaTengah}>
            <p role="alert">{galat}</p>
            <button type="button" onClick={cobaLagi}>Coba lagi</button>
        </div>
    )
}

export function RequireAuth() {
    const { user, memuat, galat } = useAuth()
    if (user) return <Outlet />
    if (memuat || galat) return <StatusSesi />
    return <Navigate to="/login" replace />
}

export function RequireAuthPage({ children }) {
    const { user, memuat, galat } = useAuth()
    if (user) return children
    if (memuat || galat) return <StatusSesi />
    return <Navigate to="/login" replace />
}

export function RequireRole({ path, children }) {
    const { user } = useAuth()
    if (!user) return <Navigate to="/login" replace />
    return canAccessPath(user.role, path) ? children : <Navigate to="/dashboard" replace />
}