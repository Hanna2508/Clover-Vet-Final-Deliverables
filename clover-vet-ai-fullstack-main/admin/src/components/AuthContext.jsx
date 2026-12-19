/* import { useState } from 'react'
import { clearAdminSession, loadAdminSession } from '../services/mockAuth'
import { AuthContext } from './authContext'

export function AuthProvider({ children }) {
    const [user] = useState(loadAdminSession)

    function logout() {
        clearAdminSession()
    }

    return (
        <AuthContext.Provider value={{ user, logout }}>
            {children}
        </AuthContext.Provider>
    )
}
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { pulihkanSesi, keluar } from '../services/authService'
import { EVENT_SESI_HABIS } from '../services/apiClient'
// import { AuthContext } from './authContext'
import { AuthContext } from './authContextValue'

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null)
    const [memuat, setMemuat] = useState(true)
    const [galat, setGalat] = useState('')
    const [percobaan, setPercobaan] = useState(0)

    useEffect(() => {
        let batal = false
        pulihkanSesi()
            .then((pengguna) => {
                if (batal) return
                setUser(pengguna)
                setGalat('')
            })
            .catch((error) => {
                if (!batal) setGalat(error.message)
            })
            .finally(() => {
                if (!batal) setMemuat(false)
            })
        return () => { batal = true }
    }, [percobaan])

    // Token ditolak backend di tengah pemakaian: kembali ke halaman login
    useEffect(() => {
        function sesiHabis() {
            keluar()
            setUser(null)
        }
        window.addEventListener(EVENT_SESI_HABIS, sesiHabis)
        return () => window.removeEventListener(EVENT_SESI_HABIS, sesiHabis)
    }, [])

    const logout = useCallback(() => {
        keluar()
        setUser(null)
    }, [])

    const cobaLagi = useCallback(() => {
        setMemuat(true)
        setPercobaan((n) => n + 1)
    }, [])

    const value = useMemo(
        () => ({ user, memuat, galat, logout, cobaLagi }),
        [user, memuat, galat, logout, cobaLagi],
    )

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}