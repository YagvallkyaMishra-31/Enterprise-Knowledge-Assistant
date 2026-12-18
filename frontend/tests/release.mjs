// Disposable local stack only. No developer or hosted credentials.
import assert from 'node:assert/strict'
import { parseSSEStream } from '../src/api/chat.js'

const base = 'http://localhost:10000/workspace/api'
async function call(token, path, method = 'GET', body, status = 200) {
  const headers = token ? { Authorization: 'Bearer ' + token } : {}
  if (body && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(body)
  }
  const result = await fetch(base + path, { headers, method, body, redirect: 'error', signal: AbortSignal.timeout(120000) })
  assert.equal(result.status, status, method + ' ' + path + ' got ' + result.status)
  if (status === 204 || status >= 400) return
  if (path.endsWith('/ask')) {
    const events = []
    for await (const e of parseSSEStream(result.body)) events.push(e.data)
    assert.equal(events.at(-1).type, 'done')
    return { sources: events[0].sources, answer: events.filter(e => e.type === 'token').map(e => e.text).join(''), id: events.at(-1).answerId }
  }
  return result.json()
}
const register = () => call(null, '/auth/register', 'POST', {
  email: crypto.randomUUID() + '@example.invalid', fullName: 'Release test', password: crypto.randomUUID(), consent: true,
}, 201)
const user = await register()
const other = (await register()).accessToken
let token = user.accessToken
try {
  const payload = { refreshToken: user.refreshToken }
  token = (await call(null, '/auth/refresh', 'POST', payload)).accessToken
  await call(null, '/auth/refresh', 'POST', payload, 401)
  await call(token, '/workspace/operations', 'GET', null, 403)
  console.log('PASS session rotation, replay rejection and operator isolation')
  const ids = []
  for (const [name, days] of [['Northwind', 24], ['Elm', 18]]) {
    const form = new FormData()
    form.append('file', new Blob([name + ' employees receive ' + days + ' days of paid leave each year.']), name + '.txt')
    const doc = await call(token, '/documents', 'POST', form, 201)
    ids.push(doc.id)
    for (let i = 0; i < 80; i++) {
      if ((await call(token, '/documents/' + doc.id)).uploadStatus === 'READY') break
      assert.ok(i < 79)
      await new Promise(resolve => setTimeout(resolve, 1000))
    }
  }
  const folder = '/workspace/documents/' + ids[0] + '/collection'
  await call(other, folder, 'PUT', { name: 'Other' }, 404)
  await call(token, folder, 'PUT', { name: 'Benefits' }, 204)
  assert.equal((await call(token, '/documents/' + ids[0])).collection, 'Benefits')
  const chat = await call(token, '/chat/sessions', 'POST', { title: 'A' }, 201)
  const path = '/workspace/sessions/' + chat.id
  await call(other, path, 'PUT', { title: 'B' }, 404)
  await call(other, path, 'DELETE', null, 404)
  await call(token, path, 'PUT', { title: 'Leave comparison' }, 204)
  assert.equal((await call(token, '/chat/sessions'))[0].title, 'Leave comparison')
  console.log('PASS collection, rename and cross-account write rejection')
  const ask = '/chat/sessions/' + chat.id + '/ask'
  const question = 'How many days of paid leave do employees receive each year?'
  const comparison = await call(token, ask, 'POST', { question, documentIds: ids })
  assert.deepEqual(comparison.sources.map(s => s.documentId), ids)
  assert.match(comparison.answer, /24 days[\s\S]*18 days/)
  const single = await call(token, ask, 'POST', { question, documentIds: ids.slice(1) })
  assert.match(single.answer, /18 days/)
  assert.deepEqual(single.sources.map(s => s.documentId), ids.slice(1))
  const follow = await call(token, ask, 'POST', { question: 'How many days?', followUp: true, documentIds: ids.slice(1) })
  assert.match(follow.answer, /18 days/)
  const stranger = await call(other, '/chat/sessions', 'POST', {}, 201)
  const foreign = await call(other, '/chat/sessions/' + stranger.id + '/ask', 'POST', { question, documentIds: ids })
  assert.deepEqual(foreign.sources, [])
  assert.match(foreign.answer, /enough information/)
  console.log('PASS two sources, one-file answer, follow-up and foreign scope refusal')
  const rating = '/workspace/answers/' + single.id
  await call(other, rating, 'PUT', { helpful: true }, 404)
  await call(token, rating, 'PUT', { helpful: true }, 204)
  const mark = rating + '/bookmark'
  await call(other, mark, 'PUT', { selected: true }, 404)
  await call(token, mark, 'PUT', { selected: true }, 204)
  await call(other, path + '/pin', 'PUT', { selected: true }, 404)
  await call(token, path + '/pin', 'PUT', { selected: true }, 204)
  const saved = await call(token, '/workspace/library')
  assert.deepEqual(saved.pins, [chat.id])
  assert.equal(saved.answers[0].id, single.id)
  assert.deepEqual(await call(other, '/workspace/library'), { pins: [], answers: [] })
  const copy = await call(token, '/workspace/export')
  assert.equal(copy.answers.length, 3)
  assert.equal(copy.documents.length, 2)
  assert.ok(!JSON.stringify(copy).includes('password_hash'))
  assert.equal((await call(other, '/workspace/export')).documents.length, 0)
  console.log('PASS owner-only bookmarks, pins and workspace exports')
  const usage = await call(token, '/workspace/usage')
  assert.equal(usage.helpful, 1)
  assert.equal(usage.today.find(row => row.action === 'ask').requests, 3)
  await call(token, path, 'DELETE', null, 204)
  assert.equal((await call(token, '/workspace/usage')).questions, 0)
  console.log('PASS rating, usage, conversation deletion and cascading answers')
  assert.ok(usage.remaining.questions >= 0 && usage.remaining.questions <= 36)
  assert.ok(usage.remaining.uploads >= 0 && usage.remaining.uploads <= 18)
  const times = []
  for (let i = 0; i < 16; i++) await Promise.all(Array.from({ length: 8 }, async () => {
    const start = performance.now()
    await call(token, '/documents')
    times.push(Math.round(performance.now() - start))
  }))
  times.sort((a,b) => a-b)
  console.log('PASS 128 authenticated reads, concurrency 8, p50', times[63], 'ms, p95', times[121], 'ms')
} finally {
  for (const t of [token, other]) await call(t, '/account', 'DELETE', null, 204)
}
