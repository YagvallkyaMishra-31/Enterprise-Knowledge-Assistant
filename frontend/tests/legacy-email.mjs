// Run against a local VITE_DEMO=true preview. Intercept all workspace API calls.
import puppeteer from 'puppeteer'
import assert from 'node:assert/strict'

const browser = await puppeteer.launch({ headless: true })
try {
  const page = await browser.newPage()
  const email = 'legacy@example.invalid'
  let verified = false
  let sent = false
  let renewals = 0
  await page.setRequestInterception(true)
  page.on('request', request => {
    const path = new URL(request.url()).pathname
    if (!path.startsWith('/workspace/api/')) return request.continue()
    function reply(status, body) {
      return request.respond({ status, contentType: 'application/json', body: JSON.stringify(body) })
    }
    if (path.endsWith('/auth/refresh')) {
      renewals++
      assert.equal(JSON.parse(request.postData()).refreshToken, 'first')
      return reply(200, {accessToken:'renewed', refreshToken:'second', expiresIn:900000})
    }
    if (path.endsWith('/one/ask')) {
      if (request.headers().authorization === 'Bearer fixture') return reply(401)
      assert.equal(request.headers().authorization, 'Bearer renewed')
      return request.respond({status:200, contentType:'text/event-stream',
        body:'data: {"type":"token","text":"Renewal succeeded"}\n\ndata: {"type":"done","answerId":"third"}\n\n'})
    }
    if (path.endsWith('/one/messages')) return reply(200, [
      {id:'first', question:'Summarize it', answer:'Project experience and skills.\n'.repeat(60), sources:[]},
      {id:'second', question:'What is the salary?', answer:"I don't have enough information in your documents to answer that.", sources:[]}
    ])
    if (path.endsWith('/auth/mail')) return reply(200, true)
    if (path.endsWith('/auth/login')) return reply(200, {accessToken:'fixture', refreshToken:'first', expiresIn:900000})
    if (path.endsWith('/workspace/library')) return reply(200, { pins:[], answers:[{id:'saved', session:'one', question:'What is due?'}] })
    if (path.endsWith('/chat/sessions')) return reply(200, [{id:'one', title:'My chat'}])
    if (path.endsWith('/workspace/email')) {
      assert.equal(request.headers().authorization, renewals ? 'Bearer renewed' : 'Bearer fixture')
      if (request.method() === 'GET') return reply(200, {email, enabled:true, verified})
      if (request.method() === 'POST') {
        sent = true
        return reply(202)
      }
      if (sent && request.postData() === JSON.stringify({code:'valid'})) {
        verified = true
        return reply(204)
      }
      return reply(400)
    }
    return reply(200, [])
  })
  await page.goto('http://127.0.0.1:4173/workspace/login')
  await page.locator('#login-email').fill(email)
  await page.locator('#login-password').fill('fixture-password')
  await page.click('button[type=submit]')
  const click = text => page.locator('::-p-text(' + text + ')').click()
  await click('Dark mode')
  await page.waitForSelector('html.night')
  assert.equal(await page.$eval('#workspace-menu', el => getComputedStyle(el).backgroundColor), 'rgb(22, 37, 41)')
  await click('Overview')
  await page.waitForFunction(() => document.body.innerText.includes('0 ready files · 1 chat · 1 saved answer'))
  await page.locator('[aria-label="Search workspace"]').fill('due')
  await page.waitForFunction(() => document.querySelector('dialog[open]').innerText.includes('What is due?'))
  await page.click('[aria-label="Close panel"]')
  await click('Usage')
  await page.evaluate(() => {
    document.querySelector('[aria-label="Close panel"]').click()
    Array.from(document.querySelectorAll('.workspace-nav button'))
      .find(button => button.textContent.includes('Account security')).click()
  })
  await click('Send verification code')
  for (const code of ['invalid','valid']) {
    await page.locator('[aria-label="Verification code"]').fill(code)
    await click('Verify email')
    await page.waitForFunction(text => document.body.innerText.includes(text), {}, code === 'valid' ? 'Password recovery enabled' : 'Check your code')
    assert.equal(verified, code === 'valid')
  }
  await page.click('[aria-label="Close panel"]')
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}])
  await click('Chat')
  await page.locator('nav.chat-history button').click()
  await page.waitForFunction(() => document.body.innerText.includes('No verified answer'))
  for (const width of [1280, 390]) {
    await page.setViewport({width, height:680})
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    assert.equal(await page.evaluate(() => window.scrollY), 0)
    assert.ok(await page.$eval('main .chat-history', el => el.scrollTop > 0))
    assert.ok(await page.$eval('[aria-label="Your question"]', el => el.getBoundingClientRect().bottom <= innerHeight))
  }
  console.log('PASS long conversation and refusal stay inside the chat viewport')
  await page.locator('[aria-label="Your question"]').fill("What skills?")
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => document.body.innerText.includes('Renewal succeeded'), {timeout:5000})
  assert.equal(renewals, 1)
  console.log('PASS automatic recovery from rejected access token')
  console.log('PASS legacy account verification UI with mocked API')
} finally {
  await browser.close()
}
