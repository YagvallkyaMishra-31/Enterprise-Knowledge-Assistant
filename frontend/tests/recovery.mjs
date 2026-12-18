// Disposable local stack only. No real credentials or outbound mail.
import assert from 'node:assert/strict'

const base = 'http://127.0.0.1:10000/workspace/api'
const email = crypto.randomUUID() + '@example.invalid'
const password = crypto.randomUUID()
const next = crypto.randomUUID()
async function request(path, method, token, body, status = 200) {
  const r = await fetch(base + path, {
    method, redirect:'error', signal:AbortSignal.timeout(20000),
    headers:{'Content-Type':'application/json', ...(token && {Authorization:'Bearer '+token})},
    body:JSON.stringify(body),
  })
  assert.equal(r.status,status,path+' returned '+r.status)
  if (r.ok && status !== 204) return r.json()
}
const account = await request('/auth/register','POST',null,{email,password,fullName:'Recovery test',consent:true},201)
const keyPath = '/workspace/security/key'
const reset = (code,status) => request('/auth/reset','POST',null,{email,password:next,code},status)
const token = account.accessToken
await request(keyPath,'POST',null,{password},401)
await request(keyPath,'POST',token,{password:next},403)
const old = await request(keyPath,'POST',token,{password})
const current = await request(keyPath,'POST',token,{password})
assert.ok(current.key.startsWith('rk_') && old.key !== current.key)
assert.ok(!JSON.stringify(await request('/workspace/export','GET',token)).includes(current.key))
await reset(old.key,400)
await reset(current.key,204)
await reset(current.key,400)
await request('/documents','GET',token,undefined,401)
await request('/auth/refresh','POST',null,{refreshToken:account.refreshToken},401)
await request('/auth/login','POST',null,{email,password},401)
const session = await request('/auth/login','POST',null,{email,password:next})
assert.equal((await request('/workspace/email','GET',session.accessToken)).verified,false)
await request('/workspace/security/sessions','DELETE',session.accessToken,undefined,204)
await request('/workspace/security','GET',session.accessToken,undefined,401)
await request('/auth/refresh','POST',null,{refreshToken:session.refreshToken},401)
const final = await request('/auth/login','POST',null,{email,password:next})
await request('/account','DELETE',final.accessToken,undefined,204)
console.log('PASS password check, key rotation, single use, session revocation, verification unchanged and cleanup')
