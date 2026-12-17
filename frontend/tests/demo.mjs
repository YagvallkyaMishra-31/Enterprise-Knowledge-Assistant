import { verifyAnswer } from './handbook.mjs'
import assert from 'node:assert/strict'
import puppeteer from 'puppeteer'

const base = process.argv.includes('--hosted')
  ? 'https://enterprise-knowledge-assistant-ylhe.onrender.com'
  : 'http://localhost:10000'
for (const path of ['/api/documents', '/api/auth/login', '/internal/query', '/api/chat/sessions']) {
  for (const method of ['GET', 'POST']) {
    const response = await fetch(base + path, { method, redirect: 'manual' })
    assert.equal(response.status, 404, method + ' ' + path)
  }
}
console.log('PASS private API routes excluded')

const noConsent = await fetch(base + '/api/demo/ask', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ question: 'What is the meal allowance?', consent: false }),
})
assert.equal(noConsent.status, 400)
console.log('PASS missing consent rejected')

async function checkSession(browser, questions) {
  const context = await browser.createBrowserContext()
  try {
    const page = await context.newPage()
    await page.setViewport({ width: 390, height: 844 })
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('button[aria-pressed]:enabled', { timeout: 75000 })
    for (const [position, index] of questions.entries()) {
      const custom = index === 1
      if (custom) {
        await page.type('#question', 'How much can I claim for meals per day?')
        assert.ok(await page.$eval('button[type=submit]', el => el.disabled))
        await page.click('input[type=checkbox]')
      }
      const start = performance.now()
      const endpoint = base + '/api/demo/ask' + (custom ? '' : '/' + index)
      const pending = page.waitForResponse(r => r.url() === endpoint, { timeout: 90000 })
      if (custom) await page.click('button[type=submit]')
      else await (await page.$$('button[aria-pressed]'))[index].click()
      const response = await pending
      const limited = position === 3
      assert.equal(response.status(), limited ? 429 : 200)
      if (!limited) assert.match(response.headers()['content-type'], /^text\/event-stream/)
      await page.waitForSelector(custom ? 'button[type=submit]:enabled' : 'button[aria-pressed="true"]:enabled', { timeout: 90000 })
      const result = await page.$eval('[aria-live]', panel => ({
        answer: panel.querySelector('p').innerText.trim(),
        sources: Array.from(panel.querySelectorAll('blockquote'), quote => ({
          filename: quote.querySelector('strong').innerText.trim(),
          passage: quote.innerText.slice(quote.querySelector('strong').innerText.length).trim(),
        })),
      }))
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      console.log({ index, status: response.status(), elapsedMs: Math.round(performance.now() - start), ...result })
      assert.equal(await page.$eval('[data-remaining]', el => Number(el.dataset.remaining)), Math.max(0, 2 - position))
      if (limited) {
        assert.match(result.answer, /limit has been reached/)
        assert.deepEqual(result.sources, [])
      } else {
        verifyAnswer(index, result)
        const link = await page.$('[aria-live] a')
        if (index === 3) {
          assert.equal(link, null)
        } else {
          assert.ok(link)
          await link.click()
          await page.waitForSelector('#policy-' + index + ':target')
          assert.equal(await page.$eval('article:target p', el => el.innerText), result.sources[0].passage)
        }
      }
    }
  } finally {
    await context.close()
  }
}

const browser = await puppeteer.launch({ headless: true })
try {
  await checkSession(browser, [0, 1, 3, 2])
  await checkSession(browser, [2])
  console.log('PASS mobile layout, answers, exact citations, refusal, session limit and session isolation')
} finally {
  await browser.close()
}
