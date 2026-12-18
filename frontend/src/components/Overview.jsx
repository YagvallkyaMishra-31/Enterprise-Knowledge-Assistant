import { useEffect, useState } from 'react'
import { listSessions } from '../api/chat'
import { listDocuments } from '../api/documents'
import { workspace } from '../api/workspace'

function count(value, noun) {
  return value + ' ' + noun + (value === 1 ? '' : 's')
}

export default function Overview({ token, go }) {
  const [query, setQuery] = useState('')
  const [data, setData] = useState()
  useEffect(() => {
    let active = true
    Promise.all([listDocuments(token), listSessions(token), workspace(token, '/library')])
      .then(([docs, chats, library]) => { if (active) setData({ docs, chats, ...library }) })
      .catch(() => { if (active) setData(null) })
    return () => { active = false }
  }, [token])
  if (!data) return <p role="status">{data === null ? 'Could not load your workspace.' : 'Loading…'}</p>
  const { docs, chats, answers, pins } = data
  const folders = [...new Set(docs.map(d => d.collection).filter(Boolean))]
  const results = [
    ...docs.map(d => ['File', d.filename, '/documents', { file: d.filename }]),
    ...folders.map(name => ['Collection', name, '/documents', { collection: name }]),
    ...answers.map(a => ['Saved', a.question, '/chat/' + a.session + '#answer-' + a.id]),
    ...chats.slice().sort((a,b) => Number(pins.includes(b.id))-Number(pins.includes(a.id)))
      .map(c => [pins.includes(c.id) ? 'Pinned' : 'Chat', c.title || 'Untitled', '/chat/' + c.id]),
  ].filter(([,name]) => name.toLowerCase().includes(query.trim().toLowerCase()))
  return <div className="space-y-3">
    <p>{count(docs.filter(d => d.uploadStatus === 'READY').length, 'ready file')} · {count(chats.length, 'chat')} · {count(answers.length, 'saved answer')}</p>
    <input type="search" aria-label="Search workspace" className="input-base" placeholder="Files, collections, saved questions and chats"
      value={query} onChange={e => setQuery(e.target.value)}/>
    <div className="max-h-[46dvh] overflow-auto">
      {results.map(([type,name,path,state], i) => <button key={type + i} className="flex w-full gap-3 p-2 rounded-lg hover:bg-teal-50 text-left"
        onClick={() => go(path,state)}>
        <span className="w-20 shrink-0 text-xs text-teal-800">{type}</span><span className="truncate">{name}</span>
      </button>)}
      {!results.length && <p className="py-3">{query ? 'No matches found.' : 'Upload a sample file in Documents to get started.'}</p>}
    </div>
  </div>
}
