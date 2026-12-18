import Overview from './Overview'
import { useAppearance } from '../context/useAppearance'
import AccountTools from './AccountTools'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LayoutGrid, BookOpen, ChartNoAxesColumn, FileText, MessageSquare, Moon, ShieldCheck, Sun, X } from 'lucide-react'
import { workspace } from '../api/workspace'
import Commands from './Commands'
import Usage from './Usage'

function Security({ token, account, refresh }) {
  const [code, setCode] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  async function verify(confirm) {
    setBusy(true)
    try {
      if (confirm) {
        await workspace(token, '/email', 'PUT', { code })
        refresh({ ...account, verified: true })
        setSent(false)
        setCode('')
        setNotice('Verified. Password recovery is now available.')
      } else {
        await workspace(token, '/email', 'POST')
        setSent(true)
        setNotice('Check your inbox. Use the latest code within ten minutes.')
      }
    } catch {
      setNotice(confirm ? 'Check your code or request a new one.' : 'Could not send a code. Please try again later.')
    } finally { setBusy(false) }
  }
  if (!account) return <p>Account status unavailable. Reload to retry.</p>
  return <form className="space-y-4" onSubmit={e => { e.preventDefault(); verify(true) }}>
    <p className="break-all">{account.email}</p>
    <p>{account.verified ? 'Email verified · Password recovery enabled' : 'Verify your email to enable password recovery.'}</p>
    {account.enabled ? <button type="button" disabled={busy} className="text-teal-800 underline" onClick={() => verify(false)}>
      {sent ? 'Resend code' : account.verified ? 'Verify again' : 'Send verification code'}
    </button> : <p>Email delivery is unavailable.</p>}
    <p role="status">{notice}</p>
    {sent && <>
      <input className="input-base" aria-label="Verification code" placeholder="Verification code" required autoComplete="one-time-code"
        maxLength={64} value={code} onChange={e => setCode(e.target.value.trim())}/>
      <button className="btn-primary px-4 py-2" disabled={busy || !code}>Verify email</button>
    </>}
  </form>
}

export default function WorkspaceNav({ token, current, close }) {
  const navigate = useNavigate()
  const dialog = useRef()
  const [panel, setPanel] = useState('')
  const [account, setAccount] = useState()
  const { dark, setDark } = useAppearance()
  const [update, setUpdate] = useState(false)
  useEffect(() => {
    if (import.meta.env.VITE_DEMO !== 'true') return
    const asset = document.querySelector('script[type=module][src]')?.getAttribute('src')
    let checked = Date.now()
    async function check() {
      if (!asset || document.hidden || Date.now() - checked < 60000) return
      checked = Date.now()
      try {
        const res = await fetch('/workspace/login', { cache: 'no-store', signal: AbortSignal.timeout(10000) })
        const html = await res.text()
        if (res.ok && html.includes('/assets/index-') && !html.includes(asset)) setUpdate(true)
      } catch { /* Offline tabs keep the current workspace. */ }
    }
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [])
  useEffect(() => {
    let active = true
    workspace(token, '/email').then(data => { if (active) setAccount(data) }).catch(() => { if (active) setAccount(null) })
    return () => { active = false }
  }, [token])
  function open(name) {
    setPanel(name)
    dialog.current.showModal()
  }
  return <>
    <div className="h-[52px] shrink-0 flex items-center gap-2.5 px-4 border-b border-[#e5e5e5]">
      <div className="w-7 h-7 rounded-md bg-[#103d3b] grid place-items-center"><BookOpen size={14} className="text-white"/></div>
      <span className="text-[13px] font-semibold tracking-tight">Knowledge Assistant</span>
      <Commands dark={dark} setDark={setDark}/>
    </div>
    {update && <p role="status" className="px-4 py-2 text-xs bg-teal-50">An update is ready. Finish your work, then <button className="underline" onClick={() => location.reload()}>reload and sign in</button>.</p>}
    <nav aria-label="Workspace" className="workspace-nav">
      <button onClick={() => open('Overview')}><LayoutGrid/>Overview</button>
      {[[MessageSquare,'Chat','/chat'],[FileText,'Documents','/documents']].map(([Icon,name,path]) =>
        <button key={name} aria-current={current === name ? 'page' : undefined}
          onClick={() => current === name ? close() : navigate(path)}><Icon/>{name}</button>)}
      <button onClick={() => open('Usage')}><ChartNoAxesColumn/>Usage</button>
      <button onClick={() => open('Account security')}><ShieldCheck/>Account security
        {account?.enabled && !account.verified && <span className="ml-auto text-xs text-teal-800">Verify</span>}
      </button>
      <button onClick={() => setDark(!dark)}>{dark ? <Sun/> : <Moon/>}{dark ? 'Light mode' : 'Dark mode'}</button>
    </nav>
    <dialog ref={dialog} onClose={e => { if (!e.currentTarget.open) setPanel('') }} aria-labelledby="panel-title"
      className="m-auto max-h-[85dvh] overflow-y-auto w-[min(92vw,460px)] rounded-2xl bg-white p-6 text-sm shadow-xl backdrop:bg-black/40">
      <div className="flex items-center justify-between mb-5">
        <h2 id="panel-title" className="font-semibold text-lg">{panel}</h2>
        <button aria-label="Close panel" onClick={() => dialog.current.close()}><X size={18}/></button>
      </div>
      {panel === 'Overview' && <Overview token={token} go={(path,state) => {
        dialog.current.close()
        close()
        navigate(path, { state })
      }}/>}
      {panel === 'Usage' && <Usage token={token}/>}
      {panel === 'Account security' && <><Security token={token} account={account} refresh={setAccount}/><AccountTools token={token}/></>}
    </dialog>
  </>
}
