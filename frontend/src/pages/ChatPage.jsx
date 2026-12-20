import Reader from '../components/Reader'
import WorkspaceNav from '../components/WorkspaceNav'
import { listDocuments } from '../api/documents'
import { exportChat, workspace } from '../api/workspace'
import Bookplate from '../components/Bookplate'
import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { listSessions, createSession, getSessionMessages, askQuestionStream, parseSSEStream } from '../api/chat'
import {
  Plus, Send, LogOut, MessageSquare, AlertCircle,
  Loader2, BookOpen, ShieldAlert, ChevronRight
} from 'lucide-react'

/* Format session title: strip ugly ISO timestamps into something human */
function formatSessionTitle(title) {
  if (!title) return 'Untitled'
  // If title looks like "New Chat 2026-08-07T09:01:25...", clean it up
  const isoMatch = title.match(/^New Chat\s+(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/)
  if (isoMatch) {
    const d = new Date(`${isoMatch[1]}T${isoMatch[2]}:00`)
    return `Chat · ${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} ${d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`
  }
  return title.length > 30 ? title.slice(0, 30) + '…' : title
}

/* ── Citation Block ── */
function CitationBlock({ sources, open }) {
  if (!sources || (Array.isArray(sources) && sources.length === 0)) return null
  const items = Array.isArray(sources) ? sources : []
  if (items.length === 0) return null

  const fileCount = new Set(items.map(s=>s.documentId)).size
  return (
    <div className="mt-3 border border-[#d1e7dd] bg-[#f0faf6] rounded-lg p-3">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#0f766e] uppercase tracking-wider mb-2">
        <BookOpen size={12} />
        {items.length} {items.length===1?'passage':'passages'} · {fileCount} {fileCount===1?'file':'files'}
      </div>
      <ul className="space-y-1.5">
        {items.map((src, i) => (
          <li key={i} className="text-[13px] text-[#374151] flex items-start gap-1.5">
            <ChevronRight size={11} className="mt-0.5 shrink-0 text-[#0f766e] opacity-60" />
            <span className="min-w-0 break-words">
              <span className="font-medium">{src.filename || src.documentName || 'Document'}</span>
              {src.pageNumber != null && <span> · p. {src.pageNumber}</span>}
              {open && import.meta.env.VITE_DEMO==='true' && src.pageNumber && /[.]pdf$/i.test(src.filename) && <button className="ml-2 underline text-teal-800" onClick={()=>open(src)}>View page</button>}
              {src.chunkText && <span className="block text-[#475952] mt-1">{src.chunkText}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/* ── Honest Fallback ── */
function FallbackIndicator() {
  return (
    <div className="mt-3 border border-[#fde68a] bg-[#fffbeb] rounded-lg p-3 flex items-start gap-2">
      <ShieldAlert size={14} className="text-[#d97706] mt-0.5 shrink-0" />
      <div>
        <p className="text-[12px] font-semibold text-[#92400e]">No verified answer</p>
        <p className="text-[12px] text-[#a16207] mt-0.5">Check the selected file or ask about a specific topic in the document.</p>
      </div>
    </div>
  )
}

/* ── Message Bubble ── */
function MessageBubble({ role, text, sources, isStreaming, open }) {
  const isUser = role === 'user'
  const hasSources = sources && Array.isArray(sources) && sources.length > 0
  const isFallback = text?.includes("I don't have enough information") && !isUser && !isStreaming && sources && Array.isArray(sources) && sources.length === 0

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'} mb-4`}>
      <div className={`max-w-[94%] sm:max-w-[76%] min-w-0 [overflow-wrap:anywhere] ${
        isUser
          ? 'bg-[#0f766e] text-white rounded-2xl rounded-br-md'
          : 'bg-white border border-[#e5e5e5] text-[#1a1a1a] rounded-2xl rounded-bl-md shadow-sm'
      } px-4 py-3 text-[14px] leading-relaxed`}>
        <p className={`whitespace-pre-wrap ${isStreaming ? 'typing-caret' : ''}`}>{text || (isStreaming ? '' : '…')}</p>
        {hasSources && <CitationBlock open={open} sources={sources} />}
        {isFallback && <FallbackIndicator />}
      </div>
    </div>
  )
}

/* ── Main Chat Page ── */
export default function ChatPage() {
  const [menuOpen, setMenuOpen] = useState(false)
  const { token, logout, renew } = useAuth()
  const { hash, state } = useLocation()
  const initialDocument = state?.documentId
  const { sessionId } = useParams()
  const navigate = useNavigate()

  const [documents, setDocuments] = useState([])
  const [source,setSource] = useState(null)
  const [scope, setScope] = useState([])
  const [followUp, setFollowUp] = useState(false)
  const [library, setLibrary] = useState({ pins: [], answers: [] })
  const [savedOnly, setSavedOnly] = useState(false)
  const pinned = library.pins.includes(sessionId)
  const saved = id => library.answers.some(a => a.id === id)
  async function select(kind, id, selected) {
    try {
      await workspace(token, '/' + kind + '/' + id + (kind === 'sessions' ? '/pin' : '/bookmark'), 'PUT', { selected })
      setLibrary(await workspace(token, '/library'))
    } catch (err) { setError(err.message) }
  }
  const [search, setSearch] = useState('')
  const stream = useRef(null)
  const [sessions, setSessions] = useState([])
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [streamText, setStreamText] = useState('')
  const [streamSources, setStreamSources] = useState(null)
  const [loadingSessions, setLoadingSessions] = useState(true)
  const [loadingMessages, setLoadingMessages] = useState(false)
  const [error, setError] = useState(null)
  const [creatingSess, setCreatingSess] = useState(false)

  const historyRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => {
    listDocuments(token).then(rows => setDocuments(rows.filter(d => d.uploadStatus === 'READY')))
      .catch(() => setError('Could not load the document picker.'))
    workspace(token, '/library').then(setLibrary).catch(() => setError('Saved items unavailable.'))
    listSessions(token)
      .then(setSessions)
      .catch(err => setError(err.message))
      .finally(() => setLoadingSessions(false))
  }, [token])

  useEffect(() => {
    setFollowUp(false)
    setSource(null)
    setScope(initialDocument ? [initialDocument] : [])
    setMessages([])
    setInput('')
    setStreaming(false)
    return () => {
      stream.current?.abort()
      stream.current = null
    }
  }, [sessionId, initialDocument])

  useEffect(() => {
    if (stream.current) return
    let stale = false
    if (!sessionId) {
      setMessages([])
      return
    }
    setLoadingMessages(true)
    setError(null)
    getSessionMessages(token, sessionId)
      .then(data => {
        if (stale) return
        const mapped = []
        for (const qa of data) {
          mapped.push({ role: 'user', text: qa.question })
          mapped.push({ role: 'assistant', text: qa.answer, sources: qa.sources, id: qa.id, helpful: qa.helpful })
        }
        setMessages(mapped)
      })
      .catch(err => { if (!stale) setError(err.message) })
      .finally(() => {
        if (stale) return
        setLoadingMessages(false)
      })
    return () => { stale = true }
  }, [sessionId, token])

  useEffect(() => {
    const history = historyRef.current
    if (!history || loadingMessages) return
    const target = hash && !streaming && document.getElementById(hash.slice(1))
    if (target && history.contains(target)) {
      history.scrollTop = target.offsetTop - (history.clientHeight - target.offsetHeight) / 2
      return
    }
    history.scrollTo({
      top: history.scrollHeight,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
  }, [hash, messages, streamText, streaming, loadingMessages])

  async function editChat(remove) {
    const current = sessions.find(s => s.id === sessionId)
    if (!current || streaming) return
    const title = remove ? '' : window.prompt('Conversation title', current.title)?.trim()
    if (remove && !window.confirm('Delete this conversation and its answers permanently?')) return
    if (!remove && !title) return
    if (title?.length > 120) return setError('Use at most 120 characters.')
    try {
      await workspace(token, '/sessions/' + sessionId, remove ? 'DELETE' : 'PUT', remove ? undefined : { title })
      setSessions(list => remove ? list.filter(s => s.id !== sessionId) : list.map(s => s.id === sessionId ? { ...s, title } : s))
      if (remove) { setLibrary(await workspace(token, '/library')); navigate('/chat', { replace: true }) }
    } catch (err) { setError(err.message) }
  }

  async function rate(id, helpful) {
    try {
      await workspace(token, '/answers/' + id, 'PUT', { helpful })
      setMessages(list => list.map(m => m.id === id ? { ...m, helpful } : m))
    } catch (err) { setError(err.message) }
  }

  async function handleNewSession() {
    setError(null)
    setCreatingSess(true)
    try {
      const sess = await createSession(token)
      setSessions(prev => [sess, ...prev])
      navigate(`/chat/${sess.id}`)
    } catch (err) {
      setError(err.message)
    } finally {
      setCreatingSess(false)
    }
  }

  async function handleSend(e, retry) {
    e.preventDefault()
    if (!(retry || input.trim()) || !sessionId || streaming) return

    if (hash) navigate('/chat/' + sessionId, { replace: true, state })
    const question = retry || input.trim()
    setInput('')
    setError(null)
    setMessages(prev => [...prev, { role: 'user', text: question }])
    setStreaming(true)
    setStreamText('')
    setStreamSources(null)

    const controller = new AbortController()
    const timeout = setTimeout(()=>controller.abort('timeout'), 150000)
    try {
      stream.current = controller
      const body = await askQuestionStream(token, sessionId, question, scope, followUp, controller.signal, renew)
      let answerId
      let fullText = ''
      let sources = null

      for await (const { event, data } of parseSSEStream(body)) {
        if (controller.signal.aborted) return
        if (event === 'token') {
          fullText += data.text || ''
          setStreamText(fullText)
        } else if (event === 'sources') {
          sources = data.sources || []
          setStreamSources(sources)
        } else if (event === 'done') {
          answerId = data.answerId
          break
        } else if (event === 'error') {
          throw new Error(data.message || 'An error occurred during generation.')
        }
      }

      setMessages(prev => [...prev, { role: 'assistant', text: fullText, id: answerId, sources: sources || [] }])
    } catch (err) {
      if (stream.current===controller && (!controller.signal.aborted || controller.signal.reason==='timeout')) {
        setError(controller.signal.aborted ? 'This request timed out. Check chat history before retrying.' : err.message)
        setInput(question)
        setMessages(list => list.slice(0, -1))
      }
    } finally {
      clearTimeout(timeout)
      if (stream.current === controller) {
        stream.current = null
        setStreaming(false)
        setStreamText('')
        setStreamSources(null)
        inputRef.current?.focus({preventScroll:true})
      }
    }
  }

  function handleLogout() {
    logout()
    navigate('/login')
  }

  return (
    <div className="chat-workspace h-dvh flex flex-col md:flex-row bg-[#f5f7f4]">
      {/* ── Sidebar ── */}
      <button type="button" className="md:hidden bg-white border-b px-4 py-3 text-left text-sm font-semibold text-teal-800"
        aria-expanded={menuOpen} aria-controls="workspace-menu" onClick={() => setMenuOpen(open => !open)}>
        {menuOpen ? 'Close menu' : '☰  Workspace menu'}
      </button>
      <aside id="workspace-menu" className={`${menuOpen ? 'flex' : 'hidden'} md:flex w-full md:w-[260px] max-h-[65dvh] md:max-h-none overflow-y-auto shrink-0 bg-white border-r border-[#e5e5e5] flex-col`}>
        <WorkspaceNav token={token} current="Chat" close={() => setMenuOpen(false)} />
        {/* New chat button */}
        {sessionId && <div className="px-3 pt-3">
          <button
            onClick={() => { setMenuOpen(false); handleNewSession() }}
            disabled={creatingSess || streaming}
            className="w-full flex items-center justify-center gap-1.5 btn-primary text-[13px] h-[36px]"
          >
            {creatingSess ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
            New conversation
          </button>
        </div>}

        <div className="flex gap-3 px-5 mt-4 text-xs font-medium text-gray-600">
          <button aria-pressed={!savedOnly} className="aria-pressed:text-teal-800 aria-pressed:underline" onClick={()=>{setSavedOnly(false);setSearch('')}}>Conversations</button>
          <button aria-pressed={savedOnly} className="aria-pressed:text-teal-800 aria-pressed:underline" onClick={()=>{setSavedOnly(true);setSearch('')}}>Saved answers</button>
        </div>
        <input type="search" aria-label={savedOnly ? 'Search saved questions' : 'Search conversation titles'} placeholder={savedOnly ? 'Search questions' : 'Search titles'} value={search}
          onChange={e => setSearch(e.target.value)} className="mx-3 mt-3 border border-gray-200 rounded-lg px-3 py-2 text-sm min-w-0" />
        <nav className="chat-history flex-1 min-h-32 overflow-auto custom-scrollbar px-2 py-2 space-y-0.5">
          {savedOnly ? (library.answers.length ? library.answers.filter(a => a.question.toLowerCase().includes(search.toLowerCase())).map(a =>
            <button key={a.id} disabled={streaming} className="block w-full text-left text-sm p-2 truncate" onClick={() => {
              setMenuOpen(false)
              navigate('/chat/' + a.session + '#answer-' + a.id)
            }}>{a.question}</button>) : <p className="p-3 text-xs">Use Save below an answer to find it here.</p>) : loadingSessions ? (
            <div className="space-y-2 px-1 pt-2">{[1, 2, 3].map(i => <div key={i} className="skeleton h-8 w-full" />)}</div>
          ) : sessions.length === 0 ? (
            <p className="text-[12px] text-[#63716d] px-2 pt-4 text-center">No conversations yet</p>
          ) : (
            sessions.slice().sort((a,b)=>Number(library.pins.includes(b.id))-Number(library.pins.includes(a.id))).filter(s => s.title?.toLowerCase().includes(search.toLowerCase())).map(s => (
              <button
                key={s.id} aria-current={s.id === sessionId ? "true" : undefined} disabled={streaming}
                onClick={() => { setMenuOpen(false); navigate(`/chat/${s.id}`) }}
                className={`w-full text-left flex items-center gap-2 px-2.5 py-2 rounded-lg text-[13px] ${
                  s.id === sessionId
                    ? 'bg-[#f0fdfa] text-[#0f766e] font-medium'
                    : 'text-[#525252] hover:bg-[#fafafa]'
                }`}
              >
                <MessageSquare size={13} className="shrink-0 opacity-40" />
                <span className="truncate">{library.pins.includes(s.id) && '★ '}{formatSessionTitle(s.title)}</span>
              </button>
            ))
          )}
        </nav>

        {/* Sidebar footer */}
        <div className="border-t border-[#e5e5e5] px-3 py-2 space-y-0.5">
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 text-[13px] text-[#737373] hover:text-[#dc2626] px-2.5 py-2 rounded-lg hover:bg-red-50"
          >
            <LogOut size={13} className="shrink-0" />
            <span className="font-medium">Sign out</span>
          </button>
        </div>
      </aside>

      {/* ── Main Chat Area ── */}
      <main className="flex-1 flex flex-col min-w-0 min-h-0">
        {!sessionId ? (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center max-w-sm px-5">
              <Bookplate className="w-44 mx-auto text-teal-800 mb-5" />
              <h1 className="text-2xl font-semibold text-[#103d3b]">Ask your documents</h1>
              <p className="mt-2 mb-5 text-sm text-gray-600 leading-relaxed">
                Start a conversation to find answers and check the passages they come from.
              </p>
              {error && <p role="alert" className="mb-4 text-sm text-red-700">{error}</p>}
              <button disabled={creatingSess || streaming} className="btn-primary" onClick={handleNewSession}>
                <Plus size={16} /> New conversation
              </button>
            </div>
          </div>
        ) : (
          <>
            <details className="border-b border-gray-200 bg-white px-5 py-3 text-sm">
              <summary className="cursor-pointer text-teal-900 font-medium truncate">
                {scope.length === 2 ? 'Compare two files' : documents.find(d => d.id === scope[0])?.filename || (scope.length ? 'Selected file unavailable' : 'All ready documents')} · Chat options
              </summary>
              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
                <select aria-label="Search in" disabled={streaming} className="border rounded-md p-2 max-w-full" value={scope[0] || ''}
                  onChange={e => setScope(e.target.value ? [e.target.value] : [])}>
                  <option value="">All ready documents</option>
                  {documents.map(d => <option key={d.id} value={d.id}>{d.filename}</option>)}
                </select>
                {scope.length > 0 && documents.length > 1 && <select aria-label="Compare with" disabled={streaming}
                  className="border rounded-md p-2 max-w-full" value={scope[1] || ''}
                  onChange={e => setScope([scope[0], e.target.value].filter(Boolean))}>
                  <option value="">Compare with…</option>
                  {documents.filter(d => d.id !== scope[0]).map(d => <option key={d.id} value={d.id}>{d.filename}</option>)}
                </select>}
                <button aria-pressed={pinned} onClick={() => select("sessions",sessionId,!pinned)}>{pinned ? "Unpin" : "Pin conversation"}</button>
                <button onClick={() => editChat(false)} disabled={streaming}>Rename</button>
                <button onClick={() => window.print()} disabled={streaming || !messages.length}>Print or save PDF</button>
                <button onClick={() => exportChat(messages)} disabled={streaming || !messages.length}>Export text</button>
                <button onClick={() => editChat(true)} disabled={streaming} className="text-red-700">Delete chat</button>
              </div>
            </details>
            {/* Messages */}
            <div ref={historyRef} className="chat-history relative flex-1 min-h-0 overflow-auto overscroll-contain custom-scrollbar px-4 sm:px-6 py-6">
              {loadingMessages ? (
                <div className="space-y-3">{[1, 2, 3, 4].map(i => <div key={i} className="skeleton h-14 w-3/4" style={{ marginLeft: i % 2 === 0 ? 'auto' : 0 }} />)}</div>
              ) : messages.length === 0 && !streaming ? (
                <div className="flex items-center justify-center h-full">
                  <div className="text-center max-w-sm">
                    <div className="w-12 h-12 rounded-xl bg-white border border-[#e5e5e5] flex items-center justify-center mx-auto mb-4 shadow-sm">
                      <BookOpen size={20} className="text-[#ccc]" />
                    </div>
                    <p className="text-[14px] font-medium text-[#525252] mb-1">Ask a question</p>
                    <p className="text-[13px] text-[#63716d]">The assistant will answer strictly from your uploaded documents, citing its sources.</p>
                    {scope.length<2 && <div className="flex justify-center flex-wrap gap-2 mt-4">
                      {['Summarize it','Key insights','Action items','Suggest questions'].map(q=><button key={q} onClick={()=>{setInput(q);inputRef.current.focus()}} className="border border-teal-200 text-teal-800 bg-white rounded-full px-3 py-2 text-xs">{q}</button>)}
                    </div>}
                  </div>
                </div>
              ) : (
                <>
                  {messages.map((msg, i) => (
                    <div key={msg.id || i} id={msg.id ? "answer-"+msg.id : undefined} className="target:ring-2 target:ring-teal-600 rounded-xl">
                      <MessageBubble role={msg.role} text={msg.text} open={setSource} sources={msg.sources} />
                      {msg.id && <div className="flex flex-wrap gap-3 text-xs text-gray-600 mb-4">
                        {i===messages.length-1 && !input && !streaming && <button title="Ask again using the current file selection" onClick={e=>handleSend(e,messages[i-1]?.text)}>Ask again</button>}
                        <button aria-pressed={saved(msg.id)} onClick={() => select('answers',msg.id,!saved(msg.id))}>{saved(msg.id) ? 'Unsave' : 'Save'}</button>
                        {[true,false].map(value => <button key={String(value)} aria-pressed={msg.helpful === value}
                          className="aria-pressed:text-teal-800 aria-pressed:font-bold hover:underline"
                          onClick={() => rate(msg.id, value)}>{value ? 'Helpful' : 'Not helpful'}</button>)}
                      </div>}
                    </div>
                  ))}
                  <div role="status" className="sr-only">{streaming?'Checking documents…':messages.at(-1)?.role==='assistant'?'Answer ready':''}</div>
                  {streaming && (
                    <MessageBubble role="assistant" text={streamText || 'Checking documents…'} sources={streamSources} isStreaming />
                  )}
                </>
              )}
            </div>

            {/* Error */}
            {error && (
              <div className="px-6 pb-2">
                <div className="flex items-start gap-2 bg-[#fef2f2] border border-[#fecaca] text-[#b91c1c] text-[13px] px-3 py-2 rounded-lg">
                  <AlertCircle size={13} className="mt-0.5 shrink-0" />
                  <span role="alert">{error}</span>
                </div>
              </div>
            )}

            {messages.length >= 2 && <label className="px-5 text-xs text-gray-600">
              <input type="checkbox" checked={followUp} disabled={streaming} onChange={e => setFollowUp(e.target.checked)} /> Include up to 3 recent questions for context
            </label>}
            <form onSubmit={handleSend} className="px-3 sm:px-6 pb-5 pt-2">
              <div className="flex items-center gap-2 bg-white border border-[#d9d9d9] rounded-xl px-4 py-2.5 focus-within:border-[#0f766e] focus-within:shadow-[0_0_0_3px_rgba(15,118,110,0.08)] transition-shadow">
                <input
                  ref={inputRef} maxLength={1500} aria-label="Your question"
                  type="text"
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  placeholder={streaming ? 'Waiting for response…' : 'Ask your documents…'}
                  disabled={streaming}
                  className="min-w-0 flex-1 bg-transparent text-base sm:text-sm text-[#1a1a1a] placeholder-[#687671] outline-none disabled:opacity-50"
                />
                <button
                  type="submit" aria-label="Send question"
                  disabled={!input.trim() || streaming || loadingMessages}
                  className="w-10 h-10 flex items-center justify-center bg-[#0f766e] hover:bg-[#115e59] disabled:opacity-25 disabled:hover:bg-[#0f766e] text-white rounded-lg shrink-0"
                >
                  {streaming ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                </button>
              </div>
            </form>
          </>
        )}
      </main>
      {source && <Reader key={source.documentId+':'+source.chunkIndex+':'+source.chunkText} source={source} token={token} close={()=>setSource(null)}/>}
    </div>
  )
}
