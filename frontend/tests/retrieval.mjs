// Measure the same public synthetic fixtures in either deployment, without keys.
import assert from 'node:assert/strict'
import { parseSSEStream } from '../src/api/chat.js'
import { verifyAnswer } from './handbook.mjs'

const hosted = process.argv.includes('--hosted')
const base = hosted ? 'https://enterprise-knowledge-assistant-ylhe.onrender.com' : 'http://localhost:10000'
const get = (path, method = 'GET') => fetch(base + path, {
  method, redirect: 'error', signal: AbortSignal.timeout(150000),
})
const library = await get('/api/demo')
assert.equal(library.status, 200)
const { ready, questions } = await library.json()
assert.equal(ready, true)
assert.equal(questions.length, 4)

for (const index of [0, 1, 2, 3]) {
  const start = performance.now()
  const response = await get('/api/demo/ask/' + index, 'POST')
  assert.equal(response.status, 200, 'Stopped on HTTP ' + response.status)
  let sources, firstTextMs, finished = false
  let answer = ''
  for await (const { event, data } of parseSSEStream(response.body)) {
    if (event === 'error') throw new Error('Provider failed on sample ' + index)
    if (event === 'sources') {
      assert.equal(sources, undefined)
      sources = data.sources
    }
    if (event === 'token') {
      firstTextMs ??= Math.round(performance.now() - start)
      answer += data.text
    }
    if (event === 'done') finished = true
  }
  const elapsedMs = Math.round(performance.now() - start)
  assert.ok(finished && Array.isArray(sources))
  verifyAnswer(index, {
    answer: answer.trim(),
    sources: sources.map(({ filename, chunkText }) => ({ filename, passage: chunkText })),
  })
  const distance = sources[0]?.distance ?? null
  if (index !== 3) assert.ok(Number.isFinite(distance) && distance >= 0 && distance <= 0.4)
  console.log(JSON.stringify({ hosted, index, distance, firstTextMs, elapsedMs, answer }))
}
