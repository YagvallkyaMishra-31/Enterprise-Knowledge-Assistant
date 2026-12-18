import { useEffect, useState } from 'react'
import { workspace } from '../api/workspace'

export default function Usage({ token }) {
  const [data, setData] = useState()
  const [ops, setOps] = useState()
  useEffect(() => {
    let active = true
    workspace(token, '/usage').then(async stats => {
      if (!active) return
      setData(stats)
      if (stats.operator) setOps(await workspace(token, '/operations'))
    }).catch(() => { if (active) setData(null) })
    return () => { active = false }
  }, [token])
  if (!data) return <p className="text-sm">{data === null ? 'Usage unavailable' : 'Loading…'}</p>
  return <div className="text-sm space-y-2 text-gray-700">
    <p>{data.questions} saved answers · {data.helpful} rated helpful</p>
    {import.meta.env.VITE_DEMO === 'true' && <>
      <h3 className="font-semibold">Today’s requests · resets at midnight UTC</h3>
      {Object.entries({ ask: ['Questions',12], file: ['File actions',6], chat: ['New conversations',12] }).map(([key,[label,max]]) =>
        <div key={key}>{label} · {data.today.find(x => x.action === key)?.requests || 0} / {max}
          <progress aria-label={label} className="block w-full h-2 accent-teal-700 mt-1" max={max} value={data.today.find(x=>x.action===key)?.requests || 0}/></div>)}
      <p className="text-xs">Shared pool remaining today · {data.remaining?.questions ?? '—'} questions · {data.remaining?.uploads ?? '—'} file actions. Up to four questions per minute across accounts.</p>
    </>}
    {ops && <section className="border-t pt-3">
      <h3 className="font-semibold">Operations · since restart</h3>
      <p>{ops.accounts} accounts · {ops.storage.ready} ready files · {ops.storage.failed} failed files · {ops.storage.stalled} stalled</p>
      <p>{ops.feedback.positive} helpful · {ops.feedback.negative} unhelpful ratings</p>
      <p>{ops.requests.total} requests · {ops.requests.errors} server errors · {ops.requests.throttled} throttled</p>
      <p>Last 512 requests · p50 {ops.requests.p50ms} ms · p95 {ops.requests.p95ms} ms</p>
      <p>{ops.storage.files} stored files · {(ops.storage.bytes / 1048576).toFixed(2)} MiB</p>
      {ops.daily.map(x => <p key={x.bucket}>{x.bucket} · {x.requests} requests today</p>)}
    </section>}
  </div>
}
