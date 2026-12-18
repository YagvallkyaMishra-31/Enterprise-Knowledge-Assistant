import EmailCode from '../components/EmailCode'
import { useMailEnabled } from '../components/useMailEnabled'
import WorkspaceIntro from '../components/WorkspaceIntro'
import PasswordField from '../components/PasswordField'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { registerUser } from '../api/auth'
import { ArrowRight, AlertCircle, Loader2, BookOpen } from 'lucide-react'

const hosted = import.meta.env.VITE_DEMO === 'true'

export default function RegisterPage() {
  const [consent, setConsent] = useState(false)
  const [name, setName] = useState('')
  const mail = useMailEnabled()
  const [code, setCode] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      await registerUser(email, password, name, consent, code)
      navigate('/login', { replace: true, state: { registered: true } })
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

          {/* Logomark */}
          <div className="mb-9 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#103d3b] flex items-center justify-center">
              <BookOpen size={18} className="text-[#bfea9f]" strokeWidth={2.2} />
            </div>
            <span className="text-[15px] font-semibold text-[#1a1a1a] tracking-tight">
              Knowledge Assistant
            </span>
          </div>

          <h1 className="text-[26px] font-semibold text-[#1a1a1a] tracking-tight leading-tight mb-2">
            Create your account
          </h1>
          <p className="text-[14px] text-[#737373] leading-relaxed mb-5">
            Set up access to start uploading documents and chatting with your knowledge base.
          </p>

          {error && (
            <div role="alert" className="flex items-start gap-2.5 bg-[#fef2f2] border border-[#fecaca] text-[#b91c1c] text-[13px] px-3.5 py-3 rounded-lg mb-6">
              <AlertCircle size={15} className="mt-0.5 shrink-0" />
              <span className="font-medium leading-snug">{error}</span>
            </div>
          )}

          {hosted && <p className="text-xs text-teal-800 mb-5"><a href="/" className="underline">Public handbook</a> · Use sample files only</p>}
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="reg-name" className="block text-[13px] font-medium text-[#525252] mb-2">
                Full name
              </label>
              <input
                id="reg-name"
                type="text"
                required
                value={name}
                onChange={e => setName(e.target.value)}
                className="input-base"
                placeholder="Jane Doe"
              />
            </div>
            <div>
              <label htmlFor="reg-email" className="block text-[13px] font-medium text-[#525252] mb-2">
                Work email
              </label>
              <input
                id="reg-email"
                type="email" autoComplete="username"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="input-base"
                placeholder="you@company.com"
              />
            </div>
            <div>
              <label htmlFor="reg-password" className="block text-[13px] font-medium text-[#525252] mb-2">
                Password
              </label>
              <PasswordField
                autoComplete="new-password"
                maxLength={72}
                id="reg-password"
                required
                minLength={8}
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
              />
            </div>
            {mail === 'error' && <p role="alert">Could not check verification settings. Reload to try again.</p>}
            {mail === true && <EmailCode email={email} purpose="register" code={code} setCode={setCode} />}
            {hosted && <>
              <label className="block text-xs leading-5 text-gray-600">
                <input id="consent" required type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /> I agree to processing by Render, Neon, Cloudflare and Groq. Brevo handles verification and recovery emails. I will use non-sensitive sample files only. Documents and cited answers expire after seven days. Account and other chat data remain until account deletion. Provider retention may differ.
              </label>
            </>}
            <button
              type="submit"
              disabled={loading || mail === null || mail === 'error'}
              className="btn-primary w-full mt-1"
            >
              {loading ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <>
                  Create account
                  <ArrowRight size={15} className="opacity-70" />
                </>
              )}
            </button>
          </form>

          <p className="mt-7 text-[13px] text-[#737373] text-center">
            Already have an account?{' '}
            <Link to="/login" className="text-[#0f766e] font-medium hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>

      <WorkspaceIntro />
    </div>
  )
}
