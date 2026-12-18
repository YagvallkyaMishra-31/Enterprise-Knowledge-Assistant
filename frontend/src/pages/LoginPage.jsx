import EmailCode from '../components/EmailCode'
import { useMailEnabled } from '../components/useMailEnabled'
import WorkspaceIntro from '../components/WorkspaceIntro'
import PasswordField from '../components/PasswordField'
import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { loginUser, mailAction } from '../api/auth'
import { ArrowRight, AlertCircle, Loader2, BookOpen } from 'lucide-react'

const hosted = import.meta.env.VITE_DEMO === 'true'

export default function LoginPage() {
  const [backup, setBackup] = useState(false)
  const [reset, setReset] = useState(false)
  const [changed, setChanged] = useState(false)
  const mail = useMailEnabled() === true
  const [code, setCode] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const { login } = useAuth()
  const navigate = useNavigate()
  const { state } = useLocation()

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      if (reset) {
        await mailAction('reset', { email, password, code })
        setReset(false)
        setBackup(false)
        setChanged(true)
        setPassword('')
        setCode('')
        return
      }
      const data = await loginUser(email, password)
      login(data, { email })
      navigate('/documents')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex w-full bg-[#f7f7f8]">

      {/* ── LEFT: Form ── */}
      <div className="w-full lg:w-[480px] shrink-0 bg-white flex flex-col justify-center px-6 sm:px-14 py-9 border-r border-[#ebebeb]">
        <div className="w-full max-w-[340px] mx-auto">

          {/* Logomark — simple, restrained */}
          <div className="mb-9 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#103d3b] flex items-center justify-center">
              <BookOpen size={18} className="text-[#bfea9f]" strokeWidth={2.2} />
            </div>
            <span className="text-[15px] font-semibold text-[#1a1a1a] tracking-tight">
              Knowledge Assistant
            </span>
          </div>

          <h1 className="text-[26px] font-semibold text-[#1a1a1a] tracking-tight leading-tight mb-2">
            {reset ? 'Reset your password' : 'Sign in to your account'}
          </h1>
          <p className="text-[14px] text-[#737373] leading-relaxed mb-5">
            Access your documents and start asking questions.
          </p>

          {state?.registered && !error && <p role="status" className="text-sm mb-4 bg-teal-50 text-teal-900 p-3 rounded-lg">Account created. Sign in to open your workspace.</p>}
          {error && (
            <div role="alert" className="flex items-start gap-2.5 bg-[#fef2f2] border border-[#fecaca] text-[#b91c1c] text-[13px] px-3.5 py-3 rounded-lg mb-6">
              <AlertCircle size={15} className="mt-0.5 shrink-0" />
              <span className="font-medium leading-snug">{error}</span>
            </div>
          )}

          {hosted && <p className="text-xs text-teal-800 mb-5"><a href="/" className="underline">Public handbook</a> · Use sample files only</p>}
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="login-email" className="block text-[13px] font-medium text-[#525252] mb-2">
                Email
              </label>
              <input
                id="login-email"
                type="email" autoComplete="username"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="input-base"
                placeholder="you@company.com"
              />
            </div>
            <div>
              <label htmlFor="login-password" className="block text-[13px] font-medium text-[#525252] mb-2">
                Password
              </label>
              <PasswordField
                autoComplete={reset ? 'new-password' : 'current-password'}
                maxLength={72}
                id="login-password"
                required
                minLength={8}
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder={reset ? 'New password' : 'Enter your password'}
              />
            </div>
            {reset && !backup && <p className="text-sm text-gray-600">Recovery requires a verified email. If you joined before verification, sign in and open Account security to verify your address.</p>}
            {reset && !backup && <EmailCode email={email} purpose="reset" code={code} setCode={setCode} />}
            {changed && <p role="status">Password changed. Sign in again.</p>}
            {reset && backup && <input type="password" autoComplete="off" aria-label="Recovery key" className="input-base" placeholder="Single-use recovery key"
              required maxLength={51} pattern="rk_[a-f0-9]{48}" value={code} onChange={e=>setCode(e.target.value.trim())}/>}
            {reset && mail && <button className="block text-sm text-teal-800 underline" type="button" onClick={() => {
              setBackup(!backup); setCode(''); setError(null)
            }}>{backup ? 'Use email instead' : 'Use a recovery key'}</button>}
            <button className="text-sm text-teal-800 underline" type="button"
              onClick={() => { setBackup(!mail); setReset(!reset); setPassword(''); setCode(''); setChanged(false); setError(null) }}>
              {reset ? 'Back to sign in' : mail ? 'Forgot your password?' : 'Use a recovery key'}
            </button>
            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full mt-1"
            >
              {loading ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <>
                  {reset ? 'Save new password' : 'Sign in'}
                  <ArrowRight size={15} className="opacity-70" />
                </>
              )}
            </button>
          </form>

          <p className="mt-7 text-[13px] text-[#737373] text-center">
            Don't have an account?{' '}
            <Link to="/register" className="text-[#0f766e] font-medium hover:underline">
              Create one
            </Link>
          </p>
        </div>
      </div>

      <WorkspaceIntro />
    </div>
  )
}
