import { useEffect, useState } from 'react'
import { ArrowUpRight, BookOpen, FileText, Loader2 } from 'lucide-react'
import { parseSSEStream } from '../api/chat'

export default function DemoPage() {
  const [library, setLibrary] = useState(null)
  const [error, setError] = useState('')
  const [active, setActive] = useState(null)
  const [answer, setAnswer] = useState('')
  const [sources, setSources] = useState([])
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
      if (attempt < 20) timer = setTimeout(() => load(attempt + 1), 3000)
      else setError('The sample library is unavailable. Reload this page to try again.')
    }
    load(0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [])

  async function ask(index) {
    setActive(index)
    setBusy(true)
    setAnswer('')
    setSources([])
    setError('')
    try {
      const res = await fetch('/api/demo/ask/' + index, { method: 'POST', signal: AbortSignal.timeout(120000) })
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
      setBusy(false)
    }
  }

  return (
    <main className="min-h-screen bg-[#f7f8f6] text-[#202723] px-5 py-10">
      <div className="mx-auto max-w-4xl">
        <div className="flex items-center gap-2 text-teal-700 font-semibold"><BookOpen size={22} /> Knowledge Assistant</div>
        <h1 className="mt-12 text-3xl sm:text-4xl font-semibold tracking-tight">Ask the employee handbook</h1>
        <p className="mt-3 text-sm text-gray-600">Choose a question about Northwind Studio, a fictional company. Try up to three per session.</p>
        <div className="mt-8 grid md:grid-cols-2 gap-6">
          <section>
            {!library?.ready && !error && <p role="status">Preparing the sample library…</p>}
            {library?.questions.map((question, i) => (
              <button key={question} disabled={busy || !library.ready} onClick={() => ask(i)}
                aria-pressed={active === i}
                className="w-full mb-3 p-4 text-sm text-left bg-white border border-gray-200 rounded-xl flex items-center justify-between gap-3 hover:border-teal-600 aria-pressed:border-teal-700 aria-pressed:bg-teal-50 disabled:opacity-60">
                {question}<ArrowUpRight className="shrink-0 text-teal-700" size={17} />
              </button>
            ))}
          </section>
          <section className="rounded-xl border border-gray-200 bg-white p-6" aria-live="polite">
            <h2 className="font-semibold text-teal-700">Answer</h2>
            {error ? <p className="text-sm mt-4" role="alert">{error}</p> :
              <p className="mt-4 leading-relaxed">{answer || (busy ? <Loader2 className="animate-spin" aria-label="Searching" /> : 'Select a question to see the answer and its supporting text.')}</p>}
            {sources.map(s => <blockquote key={s.chunkIndex} className="border-l-2 border-teal-600 pl-4 mt-6 text-sm text-gray-600">
              <strong className="block mb-2">{s.filename}</strong>{s.chunkText}
            </blockquote>)}
          </section>
        </div>
        <section className="border-t border-gray-200 mt-8 pt-6">
          <h2 className="font-semibold flex items-center gap-2"><FileText size={18} /> Northwind Handbook</h2>
          <p className="text-sm whitespace-pre-line leading-7 mt-3">{library?.policy}</p>
          <p className="mt-6 text-xs text-gray-500">Sample questions and passages may be processed by Cloudflare and Groq. This demo accepts no personal documents.</p>
        </section>
      </div>
    </main>
  )
}
