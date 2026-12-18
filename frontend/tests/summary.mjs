import puppeteer from "puppeteer"
import assert from 'node:assert/strict'
import { parseSSEStream } from '../src/api/chat.js'

const base = (process.argv.includes('--hosted') ? 'https://enterprise-knowledge-assistant-ylhe.onrender.com' : 'http://localhost:10000') + '/workspace/api'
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
const browser = await puppeteer.launch()
let pdf
try {
  const page = await browser.newPage()
  await page.setContent('<p>Linux viva questions</p><p>What is a Linux kernel?</p><p style="break-before:page">Which shell is used? Bash is the default shell.</p>')
  pdf = await page.pdf()
} finally {
  await browser.close()
}
const {accessToken: token} = await register()
try {
  const form = new FormData()
  form.append('file', new Blob([pdf], {type:'application/pdf'}), 'Linux_Viva_Questions.pdf')
  const doc = await call(token, '/documents', 'POST', form, 201)
  for (let i = 0; ; i++) {
    const state = await call(token, '/documents/' + doc.id)
    if (state.uploadStatus === 'READY') break
    assert.ok(state.uploadStatus !== 'FAILED' && i < 90, state.failureReason)
    await new Promise(resolve => setTimeout(resolve, 1000))
  }
  const chat = await call(token, '/chat/sessions', 'POST', {title:'PDF test'}, 201)
  const ask = question => call(token, '/chat/sessions/' + chat.id + '/ask', 'POST', {question, documentIds:[doc.id]})
  const result = await ask('summarize it')
  console.log(result.answer)
  assert.match(result.answer, /kernel[\s\S]*Bash/)
  assert.deepEqual([...new Set(result.sources.map(s=>s.pageNumber))], [1,2])
  assert.ok(result.sources.every(s=>s.documentId===doc.id))
  console.log('PASS PDF upload, summary and page citations')
  const fact = await ask('Which shell is the default shell?')
  console.log(fact.answer)
  assert.match(fact.answer, /Bash/)
  assert.ok(fact.sources.some(s=>s.pageNumber===2 && s.documentId===doc.id))
  console.log('PASS factual retrieval')
} finally {
  await call(token, '/account', 'DELETE', null, 204)
  console.log('PASS test account removed')
}
