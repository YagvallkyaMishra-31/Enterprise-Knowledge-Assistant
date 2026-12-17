import { useState, useCallback, useEffect, useRef } from 'react'
import { AuthContext } from './AuthContext'
import { revokeSession } from '../api/auth'

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const refresh = useRef(null)

  const login = useCallback(({ accessToken, refreshToken, expiresIn }, user) => {
    refresh.current = refreshToken
    setSession({ token: accessToken, user, expiresAt: Date.now() + expiresIn })
  }, [])

  const logout = useCallback(() => {
    const token = refresh.current
    refresh.current = null
    setSession(null)
    if (token) void revokeSession(token).catch(() => {
      console.warn('Local session cleared. Server logout could not be confirmed.')
    })
  }, [])

  useEffect(() => {
    if (!session) return
    const checkExpiry = () => {
      if (Date.now() >= session.expiresAt) logout()
    }
    const timer = setTimeout(checkExpiry, Math.max(0, session.expiresAt - Date.now()))
    document.addEventListener('visibilitychange', checkExpiry)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', checkExpiry)
    }
  }, [session, logout])

  return (
    <AuthContext.Provider value={{ token: session?.token, user: session?.user, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}
