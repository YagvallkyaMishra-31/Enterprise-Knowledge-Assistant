import {useEffect, useRef, useState} from 'react'
import {useNavigate} from 'react-router-dom'
import {Command} from 'lucide-react'

export default function Commands() {
  const dialog = useRef()
  const navigate = useNavigate()
  const [query,setQuery] = useState('')
  const [dark,setDark] = useState(()=>localStorage.getItem('appearance')==='dark')
  useEffect(()=>{
    document.documentElement.classList.toggle('night',dark)
    localStorage.setItem('appearance',dark?'dark':'light')
    return ()=>document.documentElement.classList.remove('night')
  },[dark])
  useEffect(()=>{
    function open(e){
      if ((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k') {
        e.preventDefault()
        dialog.current.showModal()
      }
    }
    window.addEventListener('keydown',open)
    return ()=>window.removeEventListener('keydown',open)
  },[])
  const actions = [
    ['Open documents',()=>navigate('/documents')],
    ['Open chat',()=>navigate('/chat')],
    [dark?'Use light theme':'Use dark theme',()=>setDark(!dark)],
  ].filter(([name])=>name.toLowerCase().includes(query.trim().toLowerCase()))
  function run(fn){dialog.current.close();fn()}
  return <>
    <button className="ml-auto text-teal-800 p-1" title="Commands (⌘ / Ctrl K)" aria-label="Commands" onClick={()=>dialog.current.showModal()}><Command size={16}/></button>
    <dialog ref={dialog} aria-label="Workspace commands" onClose={()=>setQuery('')} className="m-auto w-[min(92vw,420px)] rounded-2xl border border-gray-200 bg-white p-4 text-sm shadow-xl backdrop:bg-black/30">
      <div className="flex gap-3 mb-2"><input autoFocus className="p-2 flex-1 min-w-0" aria-label="Find command" placeholder="Find a command…" value={query}
        onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter' && actions.length) run(actions[0][1])}}/>
        <button onClick={()=>dialog.current.close()}>Close</button></div>
      {actions.map(([name,fn])=><button key={name} className="w-full text-left p-3 rounded-lg hover:bg-teal-50" onClick={()=>run(fn)}>{name}</button>)}
      {!actions.length && <p>No matching commands</p>}
    </dialog>
  </>
}
