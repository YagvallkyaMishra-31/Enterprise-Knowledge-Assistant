// Run against a fresh local trial with a dedicated database and native Ollama.
import assert from 'node:assert/strict'
import puppeteer from 'puppeteer'

const base = process.argv.includes('--hosted')
  ? 'https://enterprise-knowledge-assistant-ylhe.onrender.com'
  : 'http://localhost:10000'
for (const path of ['/api/documents', '/api/auth/login', '/internal/query', '/api/chat/sessions']) {
  assert.equal((await fetch(base + path)).status, 404)
}
console.log('PASS private API routes excluded')
const browser = await puppeteer.launch({ headless: true })
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 390, height: 844 })
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('button:enabled', { timeout: 75000 })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  console.log('PASS no horizontal overflow at 390px')
  for (const [index, expected] of [[0, '24'], [1, '800'], [3, "don't have enough"], [2, 'limit']]) {
    const pending = page.waitForResponse(r => r.url().endsWith('/ask/' + index), { timeout: 90000 })
    await (await page.$$('button'))[index].click()
    const response = await pending
    const status = response.status()
    const result = await page.waitForFunction(() => {
      const panel = document.querySelector('[aria-live]')
      if (!panel || document.querySelector('button:disabled')) return false
      return { answer: panel.innerText, cited: !!panel.querySelector('blockquote') }
    }, { timeout: 90000 })
    const data = await result.jsonValue()
    console.log(index, status, data.answer.slice(0, 90), 'cited', data.cited)
    assert.equal(status, index === 2 ? 429 : 200)
    assert.ok(data.answer.includes(expected))
    assert.equal(data.cited, index === 0 || index === 1)
  }
  const approval = await fetch(base + '/api/demo/ask/2', { method: 'POST' })
  assert.equal(approval.status, 200)
  assert.match(await approval.text(), /finance director/i)
  console.log('PASS international approval in a separate session')
  console.log('PASS answers, citations, refusal and session limit')
} finally {
  await browser.close()
}
