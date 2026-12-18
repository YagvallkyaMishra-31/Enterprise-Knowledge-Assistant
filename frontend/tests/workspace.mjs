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
  await page.click('[aria-label="Show password"]')
  assert.equal(await page.$eval('#reg-password', el => el.type), 'text')
  await page.click('[aria-label="Hide password"]')
  assert.equal(await page.$eval('#reg-password', el => el.type), 'password')
  await page.click('#consent')
  const registration = page.waitForResponse(r => r.url() === base + '/auth/register')
  await page.click('button[type=submit]')
  const registered = await registration
  assert.equal(registered.status(), 201)
  token = (await registered.json()).accessToken
  assert.ok(token)
  await page.waitForSelector('#login-email')
  assert.ok(await page.evaluate(() => document.body.innerText.includes('Account created')))
  await page.type('#login-email', email)
  await page.type('#login-password', password)
  let simulateOutage = true
  await page.setRequestInterception(true)
  page.on('request', request => {
    if (simulateOutage && request.method() === 'GET' && request.url() === base + '/documents') {
      return request.respond({ status: 503, body: '' })
    }
    return request.continue()
  })
  const login = page.waitForResponse(r => r.url() === base + '/auth/login')
  await page.click('button[type=submit]')
  const signedIn = await login
  assert.equal(signedIn.status(), 200)
  token = (await signedIn.json()).accessToken
  await page.waitForFunction(() => document.body.innerText.includes('Library unavailable'))
  assert.equal(await page.evaluate(() => document.body.innerText.includes('No documents yet')), false)
  simulateOutage = false
  await page.click('[role="alert"] button')
  await page.waitForFunction(() => document.body.innerText.includes('No documents yet'))
  console.log('PASS simulated outage distinguished from empty library and recovered on retry')
  await page.waitForSelector('input[type=file]')
  const menu = '[aria-controls="workspace-menu"]'
  await page.click(menu)
  await page.waitForSelector('#workspace-menu', { visible: true })
  await page.click(menu)
  await page.waitForSelector('#workspace-menu', { hidden: true })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  console.log('PASS mobile registration without a code, login and workspace menu')
  await page.waitForFunction(() => document.body.innerText.includes('No documents yet'))
  const selectFile = text => page.$eval('input[type=file]', (input, content) => {
    const files = new DataTransfer()
    files.items.add(new File([content], 'sample.txt', { type: 'text/plain' }))
    input.files = files.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }, text)
  await selectFile('')
  await page.waitForFunction(() => document.body.innerText.includes('non-empty'))
  const uploaded = page.waitForResponse(r => r.url() === base + '/documents' && r.request().method() === 'POST')
  const sample = hosted || process.argv.includes('--sample')
  if (sample) await page.click('#upload-sample')
  else await selectFile('Northwind Studio employees receive 24 days of paid leave each year.')
  const upload = await uploaded
  assert.equal(upload.status(), 201)
  const document = await upload.json()
  await page.waitForFunction(() => window.document.body.innerText.includes('1 ready for chat'), { timeout: 120000 })
  assert.equal(document.filename, sample ? 'Sample leave policy.txt' : 'sample.txt')
  const remove = `[aria-label="Delete ${document.filename}"]`
  const dialog = new Promise(resolve => page.once('dialog', async d => {
    await d.dismiss()
    resolve(d.message())
  }))
  await page.click(remove)
  assert.match(await dialog, /Answers citing/)
  assert.ok(await page.$eval(remove, el => el.getBoundingClientRect().right <= innerWidth))
  assert.equal((await api('/documents/' + document.id)).status, 200)
  console.log('PASS empty file rejected, mobile upload ready, deletion cancelled')
  if (!hosted && process.argv.includes('--pause-for-restart')) {
    console.log('REPLACE TEST CONTAINER')
    await new Promise(resolve => process.stdin.once('data', resolve))
    process.stdin.pause()
    assert.equal((await api('/documents')).status, 401)
    token = null
    const fresh = await api('/auth/login', 'POST', { email, password })
    assert.equal(fresh.status, 200)
    token = (await fresh.json()).accessToken
    const restored = await api('/documents/' + document.id)
    assert.equal(restored.status, 200)
    assert.equal((await restored.json()).uploadStatus, 'READY')
    if (process.env.EKA_RESTORE_TEST === '--restore') {
      const response=await api('/workspace/operations')
      assert.equal(response.status,200)
      const ops=await response.json()
      assert.equal(ops.storage.ready,1)
      assert.equal(ops.storage.failed,0)
      assert.ok(ops.accounts>=1)
      assert.equal(ops.feedback.negative,0)
      assert.ok(!JSON.stringify(ops).includes(email))
      console.log('PASS aggregate operator view on isolated restore')
    }
    console.log('PASS old token rejected and indexed document restored after replacement')
  }
  let session
  if (sample && !process.argv.includes('--pause-for-restart')) {
    await page.locator('::-p-text(Ask a question)').click()
    const created = page.waitForResponse(r => r.url() === base + '/chat/sessions' && r.request().method() === 'POST')
    await page.locator('::-p-text(New conversation)').click()
    session = await (await created).json()
    await page.waitForSelector('[aria-label="Send question"]')
    assert.ok(await page.$eval('[aria-label="Send question"]', el => el.getBoundingClientRect().right <= innerWidth))
    await page.click('main details summary')
    await page.waitForFunction(() => document.querySelector('[aria-label="Search in"]').options.length > 1)
    await page.select('[aria-label="Search in"]', document.id)
    await page.click('main details summary')
    console.log('PASS mobile chat shortcut, file selector and composer')
  } else {
    session = await (await api('/chat/sessions', 'POST', { title: 'Release check' })).json()
  }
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
