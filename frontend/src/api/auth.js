const BASE = (import.meta.env?.VITE_DEMO === 'true' ? '/workspace' : '') + '/api/auth'

export async function loginUser(email, password) {
  const res = await fetch(`${BASE}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    let msg = err.message || err.error || `Login failed (${res.status})`
    if (err.details && typeof err.details === 'object') {
      const details = Object.entries(err.details).map(([k, v]) => `${k}: ${v}`).join(', ')
      msg += ` - ${details}`
    }
    throw new Error(msg)
  }
  return res.json()
}

export async function registerUser(email, password, fullName, consent, code) {
  const res = await fetch(`${BASE}/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, fullName, consent, code }),
  })
  if (res.status === 429) throw new Error('Signup limit reached. Try again in a minute. If the daily limit is full, try after midnight UTC.')
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    let msg = err.message || err.error || `Registration failed (${res.status})`
    if (err.details && typeof err.details === 'object') {
      const details = Object.entries(err.details).map(([k, v]) => `${k}: ${v}`).join(', ')
      msg += ` - ${details}`
    }
    throw new Error(msg)
  }
  return res.json()
}

export async function revokeSession(refreshToken) {
  const response = await fetch(BASE + '/logout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
    keepalive: true,
    redirect: 'error',
  })
  if (!response.ok) throw new Error('Logout failed')
}

export async function renewSession(refreshToken) {
  const response = await fetch(BASE + '/refresh', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }), redirect: 'error', signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw new Error('Session renewal failed')
  return response.json()
}

export async function mailAction(path, body) {
  const result = await fetch(BASE + '/' + path, {
    method: body ? 'POST' : 'GET', redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(20000),
  })
  if (!result.ok) throw new Error('Check your email and code, or try again later.')
  if (!body) return result.json()
}
