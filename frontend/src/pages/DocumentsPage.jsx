import Commands from '../components/Commands'
import { createSession } from '../api/chat'
import Usage from '../components/Usage'
import { workspace } from '../api/workspace'
import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { listDocuments, uploadDocument, retryDocument, deleteDocument } from '../api/documents'
import {
  Trash2, FileText, CheckCircle2, Clock, AlertCircle,
  Loader2, LogOut, MessageSquare, XCircle, BookOpen, Plus
} from 'lucide-react'

const STATUS_CONFIG = {
  READY: { label: 'Ready', icon: CheckCircle2, bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
  PENDING: { label: 'Queued', icon: Clock, bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200' },
  PROCESSING: { label: 'Processing', icon: Loader2, bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200', spin: true },
  FAILED: { label: 'Failed', icon: XCircle, bg: 'bg-red-50', text: 'text-red-700', border: 'border-red-200' },
}

function StatusBadge({ status }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.PENDING
  const Icon = cfg.icon
  return (
    <span className={`inline-flex items-center gap-1.5 text-[12px] font-medium px-2 py-[3px] rounded-md border ${cfg.bg} ${cfg.text} ${cfg.border}`}>
      <Icon size={12} className={cfg.spin ? 'animate-spin' : ''} />
      {cfg.label}
    </span>
  )
}

function formatSize(bytes) {
  if (!bytes) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1048576).toFixed(1)} MB`
}

function formatDate(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export default function DocumentsPage() {
  const [menuOpen, setMenuOpen] = useState(false)
  const { token, logout } = useAuth()
  const navigate = useNavigate()
  const [showUsage, setShowUsage] = useState(false)
  const [collection, setCollection] = useState('')
  const [docs, setDocs] = useState([])
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState(null)
  const [retryId, setRetryId] = useState(null)
  const [deleteId, setDeleteId] = useState(null)
  const fileRef = useRef(null)
  const [loadError, setLoadError] = useState(null)
  const [revision, setRevision] = useState(0)
  const refresh = useCallback(() => setRevision(n => n + 1), [])
  const ready = docs.filter(d => d.uploadStatus === 'READY').length
  const hosted = import.meta.env.VITE_DEMO === 'true'
  const [filter,setFilter] = useState('')
  const [opening,setOpening] = useState(null)
  const matches = docs.filter(doc => (!collection || doc.collection===collection)
    && doc.filename.toLowerCase().includes(filter.trim().toLowerCase()))

  async function openFile(doc) {
    if (opening) return
    setOpening(doc.id)
    setError(null)
    try {
      const session = await createSession(token)
      navigate('/chat/'+session.id, {state:{documentId:doc.id}})
    } catch (err) { setError(err.message) }
    finally { setOpening(null) }
  }

  const full = hosted && docs.length >= 5

  useEffect(() => {
    let stopped = false
    let timer
    let request
    async function load() {
      if (document.hidden || stopped || request) return
      request = new AbortController()
      const timeout = setTimeout(() => request.abort(), 30000)
      try {
        const data = await listDocuments(token, request.signal)
        if (stopped) return
        setDocs(data)
        setLoadError(null)
        if (data.some(d => ['PENDING', 'PROCESSING'].includes(d.uploadStatus) && !d.retryable)) {
          timer = setTimeout(load, 4000)
        }
      } catch (err) {
        if (!stopped) setLoadError(err.name === 'AbortError' ? 'The server took too long to respond.' : err.message)
      } finally {
        clearTimeout(timeout)
        request = null
        if (!stopped) setLoading(false)
      }
    }
    function resume() {
      clearTimeout(timer)
      if (!document.hidden) load()
    }
    load()
    document.addEventListener('visibilitychange', resume)
    return () => {
      stopped = true
      request?.abort()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [token, revision])

  async function shorten(doc) {
    if (!confirm('Schedule this file and answers citing it for deletion in 24 hours, or sooner if already expiring? This cannot be extended.')) return
    try {
      await workspace(token, '/documents/'+doc.id+'/retention','PUT')
      refresh()
    } catch (err) { setError(err.message) }
  }

  async function fileIn(doc) {
    const name = window.prompt('Collection name (leave blank to remove)', doc.collection || '')
    if (name === null) return
    if (name.trim().length > 60) return setError('Use at most 60 characters for the collection.')
    try {
      await workspace(token, '/documents/' + doc.id + '/collection', 'PUT', { name: name.trim() })
      setCollection('')
      refresh()
    } catch (err) { setError(err.message) }
  }

  const scanRef = useRef()
  const [progress,setProgress] = useState('')
  const [drag,setDrag] = useState(false)
  async function handleUpload(file, ocr=false) {
    if (uploading || full || loading || loadError) return
    if (!file) return
    setUploading(true)
    setError(null)
    try {
      if (ocr) {
        setProgress('Preparing English OCR…')
        const {scan} = await import('../api/pdf')
        file = await scan(file,setProgress)
        setProgress('Uploading recognized text…')
      }
      await uploadDocument(token, file)
      setCollection('')
      setFilter('')
      refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setProgress('')
      if (scanRef.current) scanRef.current.value = ''
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function handleRetry(id) {
    setError(null)
    setRetryId(id)
    try {
      await retryDocument(token, id)
      refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setRetryId(null)
    }
  }

  async function handleDelete({ id, filename }) {
    const warning = hosted ? ' Answers citing this file will also be removed.' : ''
    if (!window.confirm(`Delete “${filename}” permanently?${warning}`)) return
    setError(null)
    setDeleteId(id)
    try {
      await deleteDocument(token, id)
      setCollection('')
      setDocs(prev => prev.filter(d => d.id !== id))
      refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setDeleteId(null)
    }
  }

  async function removeAccount() {
    if (!window.confirm('Permanently delete this beta account, documents and all chat history?')) return
    try {
      const response = await fetch('/workspace/api/account', { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } })
      if (response.status !== 204) throw new Error()
      handleLogout()
    } catch {
      setError('Could not confirm account deletion. Try signing in again.')
    }
  }

  function handleLogout() {
    logout()
    navigate('/login')
  }

  return (
    <div className="h-dvh flex flex-col md:flex-row bg-[#f5f7f4]">
      {/* ── Sidebar ── */}
      <button type="button" className="md:hidden bg-white border-b px-4 py-3 text-left text-sm font-semibold text-teal-800"
        aria-expanded={menuOpen} aria-controls="workspace-menu" onClick={() => setMenuOpen(open => !open)}>
        {menuOpen ? 'Close menu' : '☰  Workspace menu'}
      </button>
      <aside id="workspace-menu" className={`${menuOpen ? 'flex' : 'hidden'} md:flex w-full md:w-[260px] max-h-[65dvh] md:max-h-none overflow-y-auto shrink-0 bg-white border-r border-[#e5e5e5] flex-col`}>
        {/* Sidebar header */}
        <div className="h-[52px] shrink-0 flex items-center gap-2.5 px-4 border-b border-[#e5e5e5]">
          <div className="w-7 h-7 rounded-md bg-[#103d3b] flex items-center justify-center">
            <BookOpen size={14} className="text-white" strokeWidth={2.2} />
          </div>
          <span className="text-[13px] font-semibold text-[#1a1a1a] tracking-tight">
            Knowledge Assistant
          </span><Commands />
        </div>

        {/* Main Nav */}
        <nav className="flex-1 px-3 py-3 space-y-0.5">
          <button
            onClick={() => navigate('/chat')}
            className="w-full text-left flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] text-[#525252] hover:bg-[#fafafa] transition-colors"
          >
            <MessageSquare size={14} className="opacity-60 shrink-0" />
            <span className="font-medium">Chat</span>
          </button>
          <button
            onClick={() => navigate('/documents')}
            className="w-full text-left flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] text-[#0f766e] bg-[#f0fdfa] transition-colors"
          >
            <FileText size={14} className="opacity-80 shrink-0" />
            <span className="font-medium">Documents</span>
          </button>
        </nav>

        {/* Sidebar footer */}
        <div className="border-t border-[#e5e5e5] px-3 py-2 space-y-0.5">
          {import.meta.env.VITE_DEMO === 'true' && <button onClick={removeAccount} className="text-xs px-2 py-2 text-red-700">Delete beta account</button>}
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-2 text-[13px] text-[#737373] hover:text-[#dc2626] px-2 py-1.5 rounded-md hover:bg-red-50 transition-colors"
          >
            <LogOut size={13} /> Sign out
          </button>
        </div>
      </aside>

      {/* ── Main ── */}
      <main className="flex-1 min-w-0 overflow-auto p-4 md:p-8">
        <div className="max-w-4xl mx-auto">
          {/* Page header */}
          <div className="flex flex-wrap gap-3 items-end justify-between mb-6">
            <div>
              <h1 className="text-3xl font-semibold text-[#103d3b] tracking-tight">Documents</h1>
              <p className="text-[13px] text-[#737373] mt-1">PDF, TXT, Markdown, Word, Excel and PowerPoint · modern formats only</p>
            </div>
            <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading || full || loading || !!loadError}
              className="btn-primary text-[13px] disabled:opacity-50">
              {uploading ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
              {uploading ? 'Uploading…' : full ? 'File limit reached' : 'Upload file'}
            </button>
            <input ref={fileRef} type="file" accept=".pdf,.txt,.md,.docx,.xlsx,.pptx" onChange={e => handleUpload(e.target.files?.[0])} className="hidden" />
          </div>

          <div className={`mb-4 flex items-center flex-wrap gap-3 rounded-xl border border-dashed p-4 text-sm ${drag?'bg-teal-50 border-teal-700':'bg-white border-gray-300'}`}
            onDragOver={e=>{e.preventDefault(); setDrag(true)}} onDragLeave={()=>setDrag(false)}
            onDrop={e=>{e.preventDefault(); setDrag(false); if(e.dataTransfer.files.length!==1) setError('Drop one file at a time.'); else handleUpload(e.dataTransfer.files[0])}}>
            <div className="flex-1 min-w-44"><strong role="status" className="text-teal-900">{progress || 'Drop one file here'}</strong>
              <p className="mt-1 text-xs text-gray-600">Scan English PDFs on this device. Only recognized text is uploaded. Check for OCR errors.</p></div>
            <button className="font-semibold text-teal-800" disabled={!!loadError || uploading || full || loading} onClick={()=>scanRef.current.click()}>Scan PDF · 5 pages</button>
            <input hidden type="file" ref={scanRef} accept=".pdf" onChange={e=>handleUpload(e.target.files?.[0],true)}/>
          </div>
          {hosted && <details className="rounded-xl border border-[#d3e4d9] bg-[#edf5ee] text-teal-900 px-4 py-3 text-sm mb-5">
            <summary className="cursor-pointer font-medium">Sample files only · Limits and privacy</summary>
            <p className="mt-2 leading-relaxed">Up to 1 MiB per file. Files expire after seven days or earlier if scheduled. Cleanup runs hourly while the service is awake. Cloudflare and Groq may process documents and questions. Limit of five files and 20 pages per PDF. Up to 24,000 extracted characters and 24 passages per file. Office imports use text and saved cell values only. Deleting a file also removes answers citing it.</p>
          </details>}
          <div className="flex flex-wrap gap-3 justify-between items-center mb-4 text-sm">
            {docs.length>0 && <input type="search" aria-label="Search files" placeholder="Search files…" value={filter}
              onChange={e=>setFilter(e.target.value)} className="flex-1 min-w-40 px-3 py-2 border border-gray-200 bg-white rounded-lg"/>}
            <select className="p-2 border border-gray-200 bg-white rounded-lg max-w-[65%]" value={collection}
              aria-label="Filter collection" onChange={e => setCollection(e.target.value)}>
              <option value="">All collections</option>
              {[...new Set(docs.map(d => d.collection).filter(Boolean))].map(name => <option key={name}>{name}</option>)}
            </select>
            <button className="text-teal-800 font-medium" aria-expanded={showUsage} onClick={() => setShowUsage(!showUsage)}>
              {showUsage ? 'Hide usage' : 'View usage'}
            </button>
          </div>
          {showUsage && <div className="bg-white border border-gray-200 rounded-xl p-4 mb-4"><Usage token={token} /></div>}
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 text-sm text-gray-600 mb-4">
            {loading ? 'Loading documents…' : loadError && !docs.length ? 'Library unavailable' :
              <span>{docs.length}{hosted && ' / 5'} files · {ready} ready for chat</span>}
            {ready > 0 && <button onClick={() => navigate('/chat')} className="text-teal-700 font-semibold">Ask a question →</button>}
          </div>
          {loadError && <div role="alert" className="mb-4 p-3 text-sm rounded-lg bg-amber-50 text-amber-900">
            {loadError} {docs.length > 0 && 'Showing the last known status.'}
            <button className="ml-2 underline" onClick={refresh}>Try again</button>
          </div>}
          {error && (
            <div role="alert" className="flex items-start gap-2 bg-[#fef2f2] border border-[#fecaca] text-[#b91c1c] text-[13px] px-3.5 py-2.5 rounded-lg mb-4">
              <AlertCircle size={14} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Content card */}
          <div className="bg-white rounded-xl border border-[#e5e5e5] overflow-x-auto">
            {loading ? (
              <div className="p-6 space-y-3">
                {[1, 2, 3].map(i => <div key={i} className="skeleton h-10 w-full" />)}
              </div>
            ) : loadError && !docs.length ? null : docs.length === 0 ? (
              <div className="py-12 px-5 text-center">
                <div className="w-14 h-14 rounded-2xl bg-[#edf5ee] flex items-center justify-center mx-auto mb-4">
                  <FileText size={26} strokeWidth={1.6} className="text-teal-800" />
                </div>
                <h2 className="text-lg font-semibold text-[#103d3b] mb-2">No documents yet</h2>
                <p className="text-sm text-[#52655e] max-w-sm mx-auto leading-relaxed">
                  Upload your first file or try a fictional leave policy. Once it’s ready, ask how many days of leave employees receive.
                </p>
                <button id="upload-sample" type="button" disabled={uploading} className="mt-5 text-sm font-semibold text-teal-800 border border-teal-800/30 hover:bg-teal-50 rounded-lg px-4 py-2.5 disabled:opacity-50"
                  onClick={() => handleUpload(new File(['Northwind Studio employees receive 24 days of paid leave each year.'], 'Sample leave policy.txt', { type: 'text/plain' }))}>
                  Upload sample policy
                </button>
              </div>
            ) : (
              matches.length===0 ? <div className="p-6 text-sm text-center" role="status">No files match. <button className="underline text-teal-800" onClick={()=>{setFilter('');setCollection('')}}>Clear filters</button></div> :
              <table className="block md:table w-full text-[13px]">
                <thead className="hidden md:table-header-group">
                  <tr className="text-left text-[11px] font-medium text-[#63716d] uppercase tracking-wider border-b border-[#f0f0f0]">
                    <th className="px-5 py-3">Name</th>
                    <th className="px-5 py-3">Size</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Uploaded</th>
                    <th className="px-5 py-3 w-10"></th>
                  </tr>
                </thead>
                <tbody className="block md:table-row-group">
                  {matches.map((doc, i) => (
                    <tr key={doc.id} className={`grid grid-cols-[1fr_auto] md:table-row items-center border-b border-[#f5f5f5] last:border-0 hover:bg-[#fafafa] transition-colors ${i % 2 === 0 ? '' : 'bg-[#fcfcfc]'}`}>
                      <td className="col-span-2 px-5 py-3 flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-md bg-[#f5f7f4] flex items-center justify-center shrink-0">
                          <FileText size={13} className="text-[#63716d]" />
                        </div>
                        <div className="min-w-0"><span className="block text-[#1a1a1a] font-medium truncate max-w-xs">{doc.filename}</span>
                          <button onClick={() => fileIn(doc)} className="block truncate max-w-full text-xs text-teal-800 hover:underline">
                            {doc.collection || 'Add to collection'}
                          </button></div>
                      </td>
                      <td className="px-5 py-1 md:py-3 text-[#63716d]">{formatSize(doc.fileSizeBytes)}</td>
                      <td className="px-5 py-1 md:py-3" aria-live="polite">
                        <StatusBadge status={doc.uploadStatus} />
                        {doc.uploadStatus==='READY' && <button className="ml-2 text-xs text-teal-800 font-semibold hover:underline disabled:opacity-50" disabled={!!opening}
                          aria-label={'Chat with '+doc.filename} onClick={()=>openFile(doc)}>{opening===doc.id?'Opening…':'Chat →'}</button>}
                        {doc.pageCount && <span className="ml-2 text-xs">{doc.pageCount} pages</span>}
                        {doc.failureReason && <p className="mt-1 text-xs text-red-700 max-w-[150px] md:max-w-none">{doc.failureReason}</p>}
                        {doc.retryable && (
                          <button onClick={() => handleRetry(doc.id)} disabled={retryId !== null}
                            className="mt-1 block text-xs font-medium text-[#0f766e] hover:underline">
                            {retryId === doc.id ? 'Retrying…' : 'Retry processing'}
                          </button>
                        )}
                      </td>
                      <td className="px-5 py-3 text-[#737373]">{formatDate(doc.createdAt)}
                        {hosted && (doc.deleteAfter ? <small className="block">Deletion scheduled · {formatDate(doc.deleteAfter)}</small> :
                          <button className="block text-xs mt-1 text-teal-800 hover:underline" onClick={()=>shorten(doc)}>Expire within 24h</button>)}</td>
                      <td className="px-5 py-1 md:py-3 text-right">
                        <button
                          onClick={() => handleDelete(doc)}
                          disabled={deleteId !== null}
                          aria-label={`Delete ${doc.filename}`}
                          className="text-gray-500 hover:text-[#dc2626] disabled:opacity-30 transition-colors p-3 md:p-2 rounded-lg hover:bg-red-50"
                          title="Delete document"
                        >
                          {deleteId === doc.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}
