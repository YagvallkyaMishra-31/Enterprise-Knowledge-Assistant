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

  // Timer and rejected chat requests must share one rotating refresh token.
  const renewing = useRef(null)
  const renew = useCallback(() => {
    const original = refresh.current
    if (!original) return Promise.resolve(null)
    if (renewing.current?.original === original) return renewing.current.promise
    const promise = renewSession(original).then(next => {
      if (refresh.current !== original) {
        void revokeSession(next.refreshToken).catch(() => {})
        return null
      }
      login(next, session.user)
      return next.accessToken
    }).catch(() => null).finally(() => {
      if (renewing.current?.original === original) renewing.current = null
    })
    renewing.current = {original, promise}
    return promise
  }, [login, session])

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
      const token = await renew()
      if (!token && refresh.current === original) logout()
      pending = false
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
  }, [session, renew, logout])

  return (
    <AuthContext.Provider value={{ token: session?.token, user: session?.user, login, logout, renew }}>
      {children}
    </AuthContext.Provider>
  )
}
