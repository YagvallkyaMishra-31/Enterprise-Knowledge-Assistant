import { useEffect, useRef, useState } from 'react'
import { Copy, Check, ArrowDown, ArrowUpRight, BookOpen, FileText, Loader2, MessageCircle, CheckCircle2 } from 'lucide-react'
import Bookplate from '../components/Bookplate'
import { parseSSEStream } from '../api/chat'

export default function DemoPage() {
  const [library, setLibrary] = useState(null)
  const [error, setError] = useState('')
  const [active, setActive] = useState(null)
  const [answer, setAnswer] = useState('')
  const [sources, setSources] = useState([])
  const [question, setQuestion] = useState('')
  const [consent, setConsent] = useState(false)
  const [submitted, setSubmitted] = useState('')
  const panel = useRef(null)
  const [copyLabel, setCopyLabel] = useState('Copy answer')
  async function copyAnswer() {
    try {
      await navigator.clipboard.writeText([submitted, answer, ...sources.map(s => s.filename + '\n' + s.chunkText)].join('\n\n'))
      setCopyLabel('Copied')
    } catch {
      setCopyLabel('Select the text to copy')
    }
  }
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    let timer
    async function load(attempt) {
      if (controller.signal.aborted) return
      try {
        const response = await fetch('/api/demo', { signal: controller.signal })
        if (!response.ok) throw new Error()
        const data = await response.json()
        setLibrary(data)
        if (data.ready) return
      } catch {
        if (controller.signal.aborted) return
      }
      if (attempt < 45) timer = setTimeout(() => load(attempt + 1), 3000)
      else setError('The sample library is unavailable. Reload this page to try again.')
    }
    load(0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [])

  async function ask(index) {
    if (busy) return
    const custom = index === null
    if (custom && (!consent || question.trim().length < 3)) return
    setSubmitted(custom ? question.trim() : library.questions[index])
    setCopyLabel('Copy answer')
    if (window.matchMedia('(max-width: 767px)').matches) {
      requestAnimationFrame(() => panel.current?.scrollIntoView({ block: 'start' }))
    }
    setActive(index)
    setBusy(true)
    setAnswer('')
    setSources([])
    setError('')
    try {
      const options = { method: 'POST', signal: AbortSignal.timeout(120000), redirect: 'error' }
      if (custom) {
        options.headers = { 'Content-Type': 'application/json' }
        options.body = JSON.stringify({ question: question.trim(), consent })
      }
      const res = await fetch(custom ? '/api/demo/ask' : '/api/demo/ask/' + index, options)
      if (res.status === 429) {
        setError('The demo limit has been reached. You can still read the handbook below.')
        return
      }
      if (!res.ok) throw new Error()
      for await (const { event, data } of parseSSEStream(res.body)) {
        if (event === 'sources') setSources(data.sources)
        if (event === 'token') setAnswer(previous => previous + data.text)
        if (event === 'done') return
        if (event === 'error') throw new Error()
      }
      throw new Error()
    } catch {
      setAnswer('')
      setSources([])
      setError('The answer service is unavailable. Please try again later.')
    } finally {
      // The server reserves quota before streaming, including some failed requests.
      try {
        const response = await fetch('/api/demo', { cache: 'no-store', signal: AbortSignal.timeout(5000) })
        if (response.ok) setLibrary(await response.json())
      } catch {
        setLibrary(previous => ({ ...previous, remaining: null }))
      }
      setBusy(false)
    }
  }

  const passages = library?.policy.split('\n') ?? []
  const remaining = library?.remaining
  const status = library?.ready ? 'Ready' : error ? 'Unavailable' : 'Starting'
  return (
    <main className="min-h-screen bg-[#f5f7f4] text-[#172f2d]">
      <header className="bg-[#103d3b] text-white">
        <div className="mx-auto max-w-5xl px-5 sm:px-8 min-h-[68px] py-4 flex items-center justify-between gap-2 sm:gap-5">
          <div className="flex items-center gap-2 text-sm sm:text-base font-semibold">
            <BookOpen className="text-[#bfea9f]" size={22} /> Knowledge Assistant
          </div>
          {library?.workspace && <a href="/workspace/login" className="ml-auto whitespace-nowrap rounded-lg bg-[#d5efbd] text-[#103d3b] px-4 py-2 text-sm font-semibold hover:bg-white">Sign in</a>}
          <a className="text-sm flex items-center gap-1 hover:underline" href="#handbook" aria-label="Handbook"><span className="hidden sm:inline">Handbook</span> <ArrowDown size={15} /></a>
        </div>
      </header>
      <div className="mx-auto max-w-5xl px-5 sm:px-8 py-8 sm:py-10">
        <div className="flex items-center gap-3 text-xs font-semibold text-teal-800">
          <span className="tracking-widest uppercase">Northwind Studio</span>
          <span className="border-l border-gray-300 pl-3">Interactive demo</span>
        </div>
        <h1 className="mt-3 text-3xl sm:text-5xl font-semibold tracking-tight">Ask the employee handbook</h1>
        <p className="mt-3 text-sm sm:text-base text-gray-600">Ask about leave, meals or travel. Check each answer against the original policy.</p>
        <div className="mt-8 grid md:grid-cols-2 gap-5 sm:gap-7">
          <section aria-label="Sample questions">
            <div className="flex justify-between items-center mb-3 text-sm">
              <h2 className="font-semibold">Your question</h2>
              {remaining != null && <span data-remaining={remaining} className="text-xs text-teal-800">{remaining} left this session</span>}
            </div>
            {!library?.ready && !error && <p role="status" className="mb-3 text-sm text-gray-600">Opening the sample library. The free server can take up to two minutes to wake up.</p>}
            <form className="mb-5" onSubmit={event => { event.preventDefault(); ask(null) }}>
              <label className="sr-only" htmlFor="question">Your handbook question</label>
              <div className="rounded-xl border border-gray-300 bg-white p-3 focus-within:border-teal-600">
                <textarea id="question" required maxLength={180} rows={2} value={question}
                  aria-describedby="consent" disabled={busy} placeholder="How much can I spend on meals per day?"
                  onChange={event => setQuestion(event.target.value.replace(/[\r\n]+/g, ' '))}
                  className="block w-full resize-none text-base sm:text-sm leading-6 outline-none" />
                <div className="mt-1 flex items-center justify-between">
                  <span className="text-xs text-gray-500">{question.length}/180</span>
                  <button type="submit" disabled={busy || !library?.ready || !consent || question.trim().length < 3 || remaining === 0}
                    className="flex items-center gap-2 rounded-lg bg-teal-800 px-4 py-2 text-sm font-medium text-white cursor-pointer disabled:cursor-not-allowed disabled:opacity-50">
                    Ask <ArrowUpRight size={16} />
                  </button>
                </div>
              </div>
              <label id="consent" className="mt-3 flex gap-2 text-xs leading-5 text-gray-600">
                <input type="checkbox" required checked={consent} onChange={event => setConsent(event.target.checked)}
                  className="mt-1 shrink-0 self-start accent-teal-700" />
                I agree to send my question to Cloudflare and Groq. I won’t include personal or confidential information.
              </label>
            </form>
            {library && <h3 className="text-sm font-semibold mb-2">Example questions</h3>}
            <div className="grid empty:hidden rounded-xl border border-[#d7e1db] overflow-hidden bg-white divide-y divide-[#e4ebe6]">
              {library?.questions.map((question, i) => (
                <button key={question} disabled={busy || !library.ready} onClick={() => ask(i)}
                  aria-pressed={active === i}
                  className="cursor-pointer px-4 py-3.5 text-sm text-left flex items-center gap-3 hover:bg-[#f0f6ef] focus-visible:-outline-offset-2 aria-pressed:bg-[#e5f3e9] aria-pressed:font-medium disabled:opacity-65 disabled:cursor-wait">
                  <span className="text-xs tabular-nums text-teal-700">0{i + 1}</span>
                  {question}<ArrowUpRight className="ml-auto shrink-0 text-teal-700" size={17} />
                </button>
              ))}
            </div>
          </section>
          <section ref={panel} className="scroll-mt-5 min-w-0 rounded-2xl border border-[#d5e2db] bg-white p-5 sm:p-6 shadow-[0_4px_16px_rgba(16,61,59,0.04)] flex flex-col" aria-live="polite" aria-busy={busy}>
            <div className="flex items-center justify-between pb-4 border-b border-[#e4ebe6]">
              <h2 className="font-semibold flex items-center gap-2"><MessageCircle size={18} /> Answer</h2>
              <span className="text-xs text-teal-800 bg-teal-50 px-3 py-1 rounded-full">{busy ? 'Searching…' : error ? 'Unavailable' : answer ? (sources.length ? 'Source found' : 'No match') : status}</span>
            </div>
            {submitted && <div className="mt-5 text-sm leading-relaxed text-gray-600 break-words">{submitted}</div>}
            {error ? <p className="text-sm mt-5" role="alert">{error}</p> :
              answer ? <p className="mt-3 font-heading text-2xl font-semibold break-words">{answer}</p> :
              <div className="flex-1 flex flex-col items-center justify-center py-7 text-center">
                {busy ? <Loader2 className="animate-spin text-teal-700" aria-label="Searching" /> :
                  <Bookplate className="w-40 sm:w-48 mb-5 text-teal-800" />}
                <h3 className="text-lg font-semibold">{busy ? 'Checking the handbook…' : 'Your answer will appear here'}</h3>
                <p className="mt-2 text-sm text-gray-600 leading-relaxed max-w-[280px]">
                  {busy ? 'Looking for a supporting passage.' : 'Ask a question to see the answer alongside the exact policy passage.'}
                </p>
              </div>}
            {sources.map(source => {
              const index = passages.indexOf(source.chunkText)
              return <div key={source.documentId} className="mt-6">
                <blockquote className="border-l-2 border-teal-600 p-4 bg-[#f3f8f2] rounded-r-lg text-sm leading-relaxed text-gray-700">
                  <strong className="block mb-2 text-teal-800">{source.filename}</strong>{source.chunkText}
                </blockquote>
                {index !== -1 && <a href={'#policy-' + index} className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-teal-700 hover:underline">
                  View in handbook <ArrowDown size={15} /></a>}
              </div>
            })}
            {!busy && answer && !sources.length && <div className="mt-5 text-sm text-gray-600">No supporting passage was found in this handbook.</div>}
            {!busy && answer && <div className="mt-auto pt-6 flex justify-between items-center">
              <button type="button" onClick={copyAnswer} className="inline-flex items-center gap-2 text-sm font-medium text-teal-800 hover:underline">
                {copyLabel === 'Copied' ? <Check size={15} /> : <Copy size={15} />}{copyLabel}
              </button>
              <button className="text-sm md:hidden underline" onClick={() => document.getElementById('question')?.focus()}>Ask another</button>
            </div>}
          </section>
        </div>
        <section id="handbook" className="border-t border-gray-200 mt-10 pt-6">
          <h2 className="font-semibold flex items-center gap-2"><FileText size={18} /> Northwind Handbook</h2>
          <div className="grid sm:grid-cols-3 gap-3 mt-4">
            {passages.map((passage, i) => {
              const cited = sources.some(source => source.chunkText === passage)
              return <article key={passage} id={'policy-' + i} tabIndex={-1}
                className={'scroll-mt-6 rounded-xl border p-4 text-sm ' + (cited ? 'border-teal-600 bg-teal-50' : 'border-gray-200 bg-white')}>
                <h3 className="font-semibold flex items-center justify-between">{library.titles[i]}
                  {cited && <span className="text-teal-800 text-xs flex items-center gap-1"><CheckCircle2 size={14} /> Cited</span>}
                </h3>
                <p className="leading-relaxed text-gray-600 mt-2">{passage}</p>
              </article>
            })}
          </div>
          {library?.workspace && <div className="mt-6 rounded-xl bg-[#103d3b] text-white flex flex-wrap gap-4 items-center justify-between p-6">
            <div><h3 className="text-xl font-semibold">Explore the workspace</h3>
              <p className="mt-1 text-sm text-[#c4d9d1]">Compare two sample files, follow up and save a cited conversation.</p>
            </div>
            <a className="bg-[#d5efbd] text-[#103d3b] rounded-lg px-4 py-2 font-semibold text-sm" href="/workspace/register">Create an account</a>
          </div>}
          <p className="mt-6 text-xs text-gray-600 leading-relaxed">Northwind Studio is fictional. Cloudflare and Groq may process questions and passages. This app does not save guest chat history. This demo accepts no personal documents.</p>
        </section>
      </div>
    </main>
  )
}
