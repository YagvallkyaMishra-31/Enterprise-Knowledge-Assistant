import { useState } from 'react'
import { mailAction } from '../api/auth'

export default function EmailCode({ email, purpose, code, setCode }) {
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  async function request() {
    setBusy(true)
    try {
      await mailAction('mail', { email, purpose })
      setNotice('If eligible, check your inbox. Codes expire after ten minutes.')
    } catch (err) { setNotice(err.message) }
    finally { setBusy(false) }
  }
  return <div className="space-y-2 text-sm">
    <button type="button" className="text-teal-800 underline" disabled={busy || !email} onClick={request}>
      {busy ? 'Requesting…' : 'Send email code'}
    </button>
    <p role="status">{notice}</p>
    <input className="input-base" aria-label="Email code" required value={code} onChange={e => setCode(e.target.value.trim())}
      placeholder="Email code" autoComplete="one-time-code" maxLength={64} />
  </div>
}
