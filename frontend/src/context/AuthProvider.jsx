import { useState, useCallback, useEffect, useRef } from 'react'
import { AuthContext } from './AuthContext'
import { renewSession, revokeSession } from '../api/auth'

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const refresh = useRef(null)
  const activity = useRef(0)

  const login = useCallback(({ accessToken, refreshToken, expiresIn }, user) => {
    if (!refresh.current) activity.current = Date.now()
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
    let pending = false
    const touch = () => { activity.current = Date.now() }
    const checkExpiry = async () => {
      if (pending || document.hidden || Date.now() < session.expiresAt - 60000) return
      if (Date.now() - activity.current >= 15 * 60 * 1000) return logout()
      const original = refresh.current
      if (!original) return
      pending = true
      try {
        const next = await renewSession(original)
        if (refresh.current === original) login(next, session.user)
        else void revokeSession(next.refreshToken).catch(() => {})
      } catch {
        if (refresh.current === original) logout()
      }
    }
    const timer = setTimeout(checkExpiry, Math.max(1000, session.expiresAt - Date.now() - 60000))
    document.addEventListener('visibilitychange', checkExpiry)
    document.addEventListener('pointerdown', touch)
    document.addEventListener('keydown', touch)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', checkExpiry)
      document.removeEventListener('pointerdown', touch)
      document.removeEventListener('keydown', touch)
    }
  }, [session, login, logout])

  return (
    <AuthContext.Provider value={{ token: session?.token, user: session?.user, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}
