import { useEffect, useRef, useState } from 'react'

export default function Reader({source, token, close}) {
  const frame = useRef()
  const dismiss = useRef()
  const [status,setStatus] = useState('Opening page…')
  const [page,setPage] = useState(source.pageNumber)
  const [zoom,setZoom] = useState(false)
  const [count,setCount] = useState(0)
  const [pdf,setPdf] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    let task
    dismiss.current.focus()
    async function load() {
      const { openPdf } = await import('../api/pdf')
      const response = await fetch('/workspace/api/workspace/documents/'+source.documentId+'/pdf', {
        headers:{Authorization:'Bearer '+token}, signal:controller.signal, redirect:'error'
      })
      if (!response.ok) throw Error()
      const bytes = await response.arrayBuffer()
      if (controller.signal.aborted) return
      task = openPdf(bytes)
      const doc = await task.promise
      if (!controller.signal.aborted) {
        setPdf(doc)
        setCount(doc.numPages)
      }
    }
    load().catch(()=>{ if (!controller.signal.aborted) setStatus('Original unavailable. See the cited text below.') })
    return () => { controller.abort(); task?.destroy() }
  },[source,token])
  useEffect(()=>{
    if (!pdf) return
    let active = true
    const canvas = document.createElement('canvas')
    setStatus('Opening page…')
    canvas.style.width='100%'
    canvas.style.height='auto'
    canvas.setAttribute('aria-label','PDF page '+page)
    frame.current.replaceChildren()
    async function draw() {
      const {paint} = await import('../api/pdf')
      await paint(await pdf.getPage(page),canvas,page===source.pageNumber ? source.chunkText : '')
      if (active) {
        frame.current.replaceChildren(canvas)
        setStatus('')
      }
    }
    draw().catch(()=>{ if(active) setStatus('Page unavailable.') })
    return ()=>{active=false}
  },[page,pdf,source])
  return <aside aria-label="Source reader" onKeyDown={e=>{if(e.key==='Escape') close()}}
    className="fixed inset-0 z-30 lg:static lg:w-[38%] bg-white border-l border-gray-200 overflow-auto p-4 text-sm">
    <div className="flex justify-between items-center gap-3"><strong className="truncate">{source.filename}</strong>
      <button ref={dismiss} className="text-teal-800 p-2" onClick={close}>Close</button></div>
    <div className="flex justify-between items-center my-2">
      <button className="disabled:opacity-40" disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</button>
      <button className="text-teal-800" onClick={()=>setZoom(!zoom)}>{zoom ? "Fit page" : "Zoom in"}</button>
      <span>Page {page}{count ? ' of '+count : ''}</span>
      <button className="disabled:opacity-40" disabled={page>=count} onClick={()=>setPage(page+1)}>Next</button>
    </div>
    <p role="status">{status}</p><div className="border border-gray-200 overflow-auto bg-white"><div style={{width:zoom?"180%":"100%"}} ref={frame}/></div>
    <blockquote className="mt-4 p-3 border-l-2 border-teal-700 bg-teal-50 break-words">p. {source.pageNumber} · {source.chunkText}</blockquote>
  </aside>
}
