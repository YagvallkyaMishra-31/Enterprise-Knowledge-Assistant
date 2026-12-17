// Run with a disposable account only. Never log invitations, credentials or tokens.
import assert from 'node:assert/strict'
import puppeteer from 'puppeteer'
import { parseSSEStream } from '../src/api/chat.js'

const hosted = process.argv.includes('--hosted')
const site = hosted ? 'https://enterprise-knowledge-assistant-ylhe.onrender.com' : 'http://localhost:10000'
const base = site + '/workspace/api'
const disabled = process.argv.includes('--disabled')
const library = await fetch(site + '/api/demo', { redirect: 'error' })
assert.equal((await library.json()).workspace, !disabled)
const email = crypto.randomUUID() + '@example.invalid'
const password = crypto.randomUUID()
const user = { email, password, fullName: 'Workspace verification' }
let token
async function api(path, method = 'GET', body) {
  const headers = token ? { Authorization: 'Bearer ' + token } : {}
  if (body && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(body)
  }
  return fetch(base + path, { method, body, headers, redirect: 'error', signal: AbortSignal.timeout(120000) })
}
assert.equal((await api('/auth/register', 'POST', user)).status, disabled ? 404 : 400)
if (disabled) {
  console.log('PASS workspace disabled')
  process.exit(0)
}
assert.equal((await api('/documents')).status, 401)
console.log('PASS consent required and anonymous documents blocked')

const browser = await puppeteer.launch({ headless: true })
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 390, height: 844 })
  await page.goto(site + '/workspace/register', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#consent')
  assert.equal(await page.$('#invitation'), null)
  for (const [field, value] of Object.entries({
    'reg-name': user.fullName, 'reg-email': email, 'reg-password': password,
  })) await page.type('#' + field, value)
  await page.click('#consent')
  const registration = page.waitForResponse(r => r.url() === base + '/auth/register')
  await page.click('button[type=submit]')
  const registered = await registration
  assert.equal(registered.status(), 201)
  token = (await registered.json()).accessToken
  assert.ok(token)
  await page.waitForSelector('#login-email')
  await page.type('#login-email', email)
  await page.type('#login-password', password)
  const login = page.waitForResponse(r => r.url() === base + '/auth/login')
  await page.click('button[type=submit]')
  const signedIn = await login
  assert.equal(signedIn.status(), 200)
  token = (await signedIn.json()).accessToken
  await page.waitForSelector('input[type=file]')
  const menu = '[aria-controls="workspace-menu"]'
  await page.click(menu)
  await page.waitForSelector('#workspace-menu', { visible: true })
  await page.click(menu)
  await page.waitForSelector('#workspace-menu', { hidden: true })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  console.log('PASS mobile registration without a code, login and workspace menu')
  const form = new FormData()
  form.append('file', new Blob(['Northwind Studio employees receive 24 days of paid leave each year.']), 'sample.txt')
  const upload = await api('/documents', 'POST', form)
  assert.equal(upload.status, 201)
  const document = await upload.json()
  for (let i = 0; i < 60; i++) {
    const current = await (await api('/documents/' + document.id)).json()
    if (current.uploadStatus === 'READY') break
    assert.notEqual(current.uploadStatus, 'FAILED')
    assert.ok(i < 59, 'Indexing timed out')
    await new Promise(resolve => setTimeout(resolve, 1000))
  }
  const session = await (await api('/chat/sessions', 'POST', { title: 'Release check' })).json()
  const path = '/chat/sessions/' + session.id
  const response = await api(path + '/ask', 'POST', { question: 'How many days of paid leave do employees receive each year?' })
  assert.equal(response.status, 200)
  let answer = '', sources
  for await (const { event, data } of parseSSEStream(response.body)) {
    assert.notEqual(event, 'error')
    if (event === 'sources') sources = data.sources
    if (event === 'token') answer += data.text
  }
  assert.match(answer, /\b24 days\b/i)
  assert.equal(sources.length, 1)
  assert.equal(sources[0].documentId, document.id)
  const history = async () => (await (await api(path + '/messages')).json())
  assert.equal((await history()).length, 1)
  console.log('PASS upload, indexing, answer, own source and history')
  assert.equal((await api('/documents/' + document.id, 'DELETE')).status, 204)
  assert.deepEqual(await history(), [])
  console.log('PASS document and cited answer removed')
} finally {
  await browser.close()
  if (token) {
    assert.equal((await api('/account', 'DELETE')).status, 204)
    assert.equal((await api('/documents')).status, 401)
    console.log('PASS disposable account removed and access denied')
  }
}
