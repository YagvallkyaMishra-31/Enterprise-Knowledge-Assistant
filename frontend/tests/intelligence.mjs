// Run with a disposable account only. Never log invitations, credentials or tokens.
import assert from 'node:assert/strict'
import puppeteer from 'puppeteer'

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
  const issues=[]
  page.on('pageerror', e=>issues.push(e.message.slice(0,160)))
  page.on('console',event=>{if(event.type()==='error' && /Content Security Policy/i.test(event.text())) issues.push(event.text().slice(0,160))})
  page.on('response',r=>{if(r.status()>=400) console.log(r.status(),new URL(r.url()).pathname)})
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
  await page.setViewport({width:1280,height:820})
  await page.click('[aria-label="Commands"]')
  await page.locator('::-p-text(Use dark theme)').click()
  assert.ok(await page.$('html.night'))
  await page.keyboard.down('Control')
  await page.keyboard.press('k')
  await page.keyboard.up('Control')
  await page.locator('::-p-text(Use light theme)').click()
  console.log('PASS commands and themes')
  const generator = await browser.newPage()
  await generator.setContent('<p style="font:26px Arial">Team members must submit reports on Friday.</p>')
  const bytes = await generator.pdf()
  await generator.evaluate(()=>{
    const canvas=document.createElement('canvas')
    canvas.width=700
    canvas.height=110
    const ctx=canvas.getContext('2d')
    ctx.font='30px Arial'
    ctx.fillText('Review your travel documents by Friday.',15,60)
    document.body.replaceChildren(canvas)
  })
  const raster=await generator.pdf()
  await generator.close()
  async function upload(index,filename) {
    const response = page.waitForResponse(r=>r.url()===base+'/documents' && r.request().method()==='POST',{timeout:90000})
    await page.evaluate((index,name,bytes)=>{
      const input = document.querySelectorAll('input[type=file]')[index]
      const transfer = new DataTransfer()
      transfer.items.add(new File([new Uint8Array(bytes)],name,{type:'application/pdf'}))
      input.files=transfer.files
      input.dispatchEvent(new Event('change',{bubbles:true}))
    },index,filename,Array.from(index ? raster : bytes))
    const r=await response
    assert.equal(r.status(),201)
    return r.json()
  }
  const doc=await upload(0,'Team.pdf')
  await page.waitForFunction(()=>document.body.innerText.includes('1 ready for chat'),{timeout:90000})
  const path='/workspace/documents/'+doc.id+'/pdf'
  assert.equal((await api(path)).status,200)
  if(!hosted) {
    const other=await fetch(base+'/auth/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...user,consent:true,email:crypto.randomUUID()+'@example.invalid'})})
    assert.equal(other.status,201)
    const headers={Authorization:'Bearer '+(await other.json()).accessToken}
    try {assert.equal((await fetch(base+path,{headers})).status,404)}
    finally {await fetch(base+'/account',{method:'DELETE',headers})}
    console.log('PASS foreign PDF denied')
  }
  const retention='/workspace/documents/'+doc.id+'/retention'
  assert.equal((await api(retention,'PUT')).status,204)
  const refreshed=await (await api('/documents/'+doc.id)).json()
  assert.ok(Math.abs(Date.parse(refreshed.deleteAfter)-Date.now()-86400000)<300000)
  console.log('PASS shorter retention deadline')
  const ocr=await upload(1,'Scan.pdf')
  assert.equal(ocr.filename,'Scan-scan.txt')
  await page.waitForFunction(()=>document.body.innerText.includes('2 ready for chat'),{timeout:90000})
  console.log('PASS OCR and indexing')
  await page.type('[aria-label="Search files"]','no-match')
  await page.locator('::-p-text(Clear filters)').click()
  await page.locator('::-p-text(View usage)').click()
  await page.waitForFunction(()=>document.body.innerText.includes('Shared pool remaining today'))
  await page.click('[aria-label="Chat with Team.pdf"]')
  await page.waitForFunction(id=>document.querySelector('[aria-label="Search in"]')?.value===id, {timeout:20000}, doc.id)
  console.log('PASS search, usage, direct chat scoped to selected file')
  await page.locator('::-p-text(Action items)').click()
  await page.click('[aria-label="Send question"]')
  await page.waitForFunction(()=>document.body.innerText.includes('submit reports'))
  await page.locator('::-p-text(View page)').click()
  await page.waitForSelector('aside canvas',{timeout:30000})
  assert.ok(await page.$eval('aside canvas',canvas=>canvas.width>100))
  assert.ok(await page.$eval('aside canvas',canvas=>{
    const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data
    for(let i=0;i<data.length;i+=4) if(data[i]-data[i+2]>40) return true
    return false
  }))
  console.log('PASS action extraction and highlighted page')
  assert.ok(await page.$eval('aside[aria-label="Source reader"]',el=>el.scrollWidth<=el.clientWidth))
  if(process.env.READER_SCREENSHOT) await page.screenshot({path:process.env.READER_SCREENSHOT})
  await page.setViewport({width:390,height:844})
  assert.ok(await page.$eval('aside[aria-label="Source reader"]',el=>el.scrollWidth<=el.clientWidth))
  await page.locator('::-p-text(Zoom in)').click()
  await page.locator('::-p-text(Fit page)').click()
  assert.deepEqual(issues,[])
  console.log('PASS mobile reader, zoom and content policy')
} finally {
  await browser.close()
  if (token) {
    assert.equal((await api('/account', 'DELETE')).status, 204)
    assert.equal((await api('/documents')).status, 401)
    console.log('PASS disposable account removed and access denied')
  }
}
