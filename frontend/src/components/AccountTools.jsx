import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { workspace } from '../api/workspace'

function download(data, filename) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function AccountTools({ token }) {
  const { logout } = useAuth()
  const [status, setStatus] = useState()
  const [password, setPassword] = useState('')
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    workspace(token, '/security').then(s => { if (active) setStatus(s) })
      .catch(() => { if (active) setError('Could not load security settings.') })
    return () => { active = false }
  }, [token])
  async function run(action) {
    setBusy(true)
    setError('')
    try { await action() }
    catch { setError('Action failed. Check your password or try again later.') }
    finally { setBusy(false); setPassword('') }
  }
  async function generate() {
    if (status?.recovery_created_at && !window.confirm('Replace your current key? It will stop working immediately.')) return
    const data = await workspace(token, '/security/key', 'POST', { password })
    setKey(data.key)
    setStatus({ ...status, recovery_created_at: new Date().toISOString() })
  }
  return <fieldset disabled={busy} className="mt-5 border-t pt-4 space-y-4">
    <h3 className="font-semibold">Recovery key</h3>
    <p>A single-use backup if you forget your password. Store it in a password manager. Anyone with this key and your email can reset your password.</p>
    {status?.password_reset_at && <p>Last reset · {new Date(status.password_reset_at).toLocaleString()}</p>}
    {key && <div role="status" className="rounded-lg bg-teal-50 p-3">
      <p>Save this key now. It appears only once.</p>
      <code className="block break-all select-all my-2">{key}</code>
      <button className="underline" onClick={() => setKey('')}>I saved my key</button>
    </div>}
    {status && !key && <form className="space-y-2" onSubmit={e => { e.preventDefault(); run(generate) }}>
      <input type="password" required autoComplete="current-password" placeholder="Current password" aria-label="Current password"
        className="input-base" maxLength={72} value={password} onChange={e => setPassword(e.target.value)}/>
      <button className="text-teal-800 underline">{status.recovery_created_at ? 'Replace recovery key' : 'Generate recovery key'}</button>
      {status.recovery_created_at && <button type="button" className="ml-4 text-red-700" onClick={() => {
        if (window.confirm('Revoke this recovery key?')) run(async () => {
          await workspace(token, '/security/key', 'DELETE')
          setStatus({ ...status, recovery_created_at: null })
        })
      }}>Revoke key</button>}
    </form>}
    <section className="border-t pt-4 space-y-2">
      <h3 className="font-semibold">Data and sessions</h3>
      <p>Download your profile, document list, chats and citations. Original files are excluded. Keep this copy private.</p>
      <button className="block text-teal-800 underline" onClick={() => run(async () =>
        download(await workspace(token, '/export'), 'workspace.json'))}>Export workspace</button>
      <button className="block text-red-700" onClick={() => {
        if (window.confirm('Sign out on all devices, including this one?')) run(async () => {
          await workspace(token, '/security/sessions', 'DELETE')
          logout()
        })
      }}>Sign out everywhere</button>
    </section>
    {error && <p role="alert">{error}</p>}
  </fieldset>
}
