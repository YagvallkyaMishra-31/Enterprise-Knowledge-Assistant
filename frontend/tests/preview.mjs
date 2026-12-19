import assert from 'node:assert/strict'
import puppeteer from 'puppeteer'
import { verifyAnswer } from './handbook.mjs'

const hosted = process.argv.includes('--hosted')
const url = hosted ? 'https://yagvallkyamishra-31.github.io/Enterprise-Knowledge-Assistant/' :
  new URL('../../preview/index.html', import.meta.url).href
const site = 'https://enterprise-knowledge-assistant-ylhe.onrender.com/'
const browser = await puppeteer.launch()
try {
  const page = await browser.newPage()
  const start = Date.now()
  let probes = 0
  page.on('response', r => console.log(Date.now() - start, r.status(), r.url().split('?')[0].slice(0,90)))
  if (!hosted) {
    await page.setRequestInterception(true)
    page.on('request', request => {
      if (request.url() !== site + 'preview-ready') return request.continue()
      return request.respond({status: ++probes === 1 ? 502 : 200,
        headers: {'Access-Control-Allow-Origin': '*'}, body: JSON.stringify({ready: true})})
    })
  }
  const response = await page.goto(url, {waitUntil:'domcontentloaded'})
  assert.equal(response.status(), 200)
  for (const width of [375, 1280]) {
    await page.setViewport({width, height: 800})
    for (const [index, button] of (await page.$$('.choices button')).entries()) {
      await button.click()
      verifyAnswer(index, await page.evaluate(() => ({
        answer: document.querySelector('#answer').innerText,
        sources: document.querySelector('details').hidden ? [] : [{
          filename: document.querySelector('summary').innerText,
          passage: document.querySelector('blockquote').innerText
        }]
      })))
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    }
    assert.equal((await page.$$('.choices button')).length, 4)
    console.log('PASS sample answers, citations and layout',width)
  }
  await page.waitForSelector('#launch:enabled',{timeout:155000})
  assert.equal(await page.$eval('#status', el => el.innerText), 'Live demo ready')
  if (!hosted) assert.equal(probes, 2)
  console.log('PASS ready', Date.now()-start)
  if (hosted) {
    await Promise.all([page.waitForNavigation({timeout:160000}),page.click('#launch')])
    assert.equal(page.url(),site)
    await page.waitForSelector('button[aria-pressed]:enabled',{timeout:30000})
    console.log('PASS live handoff',Date.now()-start)
  }
} finally {
  await browser.close()
}
