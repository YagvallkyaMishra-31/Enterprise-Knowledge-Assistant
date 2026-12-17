// Run only against a disposable local stack. Creates a user, document and chat.
import assert from 'node:assert/strict'
import puppeteer from 'puppeteer'

const base = 'http://localhost:3000'
const email = `citations-${crypto.randomUUID()}@example.com`
const password = crypto.randomUUID()
const question = 'What is the launch code for Project Juniper?'
const text = 'The launch code for Project Juniper is Emerald-42. ' +
  'This is a fictional demonstration of Project Juniper launch codes and the process for recording the launch code in a project handbook.'
const filename = 'juniper.txt'
let token

async function api(path, body) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {}
  if (body && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(body)
  }
  const response = await fetch(base + '/api' + path, {
    headers, method: body ? 'POST' : 'GET', body,
  })
  assert.ok(response.ok, `${path}: HTTP ${response.status}`)
  return response.json()
}

token = (await api('/auth/register', { email, password, fullName: 'Citation Test' })).accessToken
const form = new FormData()
form.append('file', new Blob([text], { type: 'text/plain' }), filename)
let doc = await api('/documents', form)
for (let i = 0; i < 90 && !['READY', 'FAILED'].includes(doc.uploadStatus); i++) {
  await new Promise(resolve => setTimeout(resolve, 1000))
  doc = await api('/documents/' + doc.id)
}
assert.equal(doc.uploadStatus, 'READY')
console.log('PASS upload and ingestion:', doc.filename, doc.uploadStatus)
const session = await api('/chat/sessions', { title: 'Juniper test' })
const browser = await puppeteer.launch({ headless: true })
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(15000)
  page.on('pageerror', error => console.error(error.message))
  page.on('response', r => {
    if (new URL(r.url()).pathname.startsWith('/api/')) console.log(r.status(), new URL(r.url()).pathname)
  })
  await page.goto(base + '/login')
  await page.waitForSelector('input[type=email]')
  await page.type('input[type=email]', email)
  await page.type('input[type=password]', password)
  await page.click('button[type=submit]')
  await page.locator('::-p-text(Chat)').click()
  await page.locator('::-p-text(Juniper test)').click()
  await page.waitForSelector('input:enabled')
  await page.type('input', question)
  await page.keyboard.press('Enter')
  const excerpt = text.slice(0, 150) + '…'
  async function checkCitation() {
    await page.waitForFunction((name, quote) => [...document.querySelectorAll('li')]
      .some(item => item.textContent.includes(name) && item.textContent.includes(quote)),
      { timeout: 120000 }, filename, excerpt)
  }
  await checkCitation()
  console.log('PASS live React citation:', filename, excerpt)
  await page.waitForSelector('input:enabled', { timeout: 120000 })
  const [message] = await api('/chat/sessions/' + session.id + '/messages')
  assert.equal(message.sources[0].documentId, doc.id)
  assert.equal(message.sources[0].filename, filename)
  assert.equal(message.sources[0].chunkText, excerpt)
  console.log('PASS saved citation and document ID. Answer:', message.answer)
  await page.locator('::-p-text(New conversation)').click()
  await page.waitForFunction(id => !location.pathname.endsWith(id), {}, session.id)
  await page.waitForSelector('li', { hidden: true })
  await page.locator('::-p-text(Juniper test)').click()
  await checkCitation()
  console.log('PASS reopened chat displays the saved citation')
} finally {
  await browser.close()
}
