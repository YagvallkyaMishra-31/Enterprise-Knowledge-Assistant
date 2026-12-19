const samples = [
  ['You get 24 days of paid leave each year.', 'Paid leave.txt', 'Northwind Studio employees receive 24 days of paid leave each year.'],
  ['You can claim up to 800 rupees per day for meals.', 'Meals.txt', 'Employees can claim up to 800 rupees for meals each day.'],
  ['The finance director approves international travel.', 'Travel approval.txt', 'The finance director approves international travel.'],
  ["I don't have enough information in your documents to answer that."]
]
const select = selector => document.querySelector(selector)
const buttons = document.querySelectorAll('.choices button')
buttons.forEach((button, index) => button.onclick = () => {
  buttons.forEach(item => item.setAttribute('aria-pressed', String(item === button)))
  const [answer, file, passage] = samples[index]
  select('#answer').textContent = answer
  select('details').hidden = !file
  select('details').open = true
  select('summary').textContent = file || ''
  select('blockquote').textContent = passage || ''
  select('#missing').hidden = Boolean(file)
})

const site = 'https://enterprise-knowledge-assistant-ylhe.onrender.com'
const launch = select('#launch')
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
async function connect(open = false) {
  launch.disabled = true
  launch.textContent = 'Connecting…'
  select('#status').textContent = 'Connecting to the live demo…'
  select('#note').textContent = 'Startup may take a couple of minutes. The preview works while you wait.'
  const deadline = Date.now() + 150000
  while (Date.now() < deadline) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), Math.min(95000, deadline - Date.now()))
    try {
      const response = await fetch(site + '/preview-ready', {
        signal: controller.signal, credentials: 'omit', cache: 'no-store', redirect: 'error'
      })
      if (response.ok && (await response.json()).ready === true) {
        if (open) return location.assign(site + '/')
        select('#status').textContent = 'Live demo ready'
        select('#note').textContent = 'Ask your own handbook question. Use fictional data only.'
        launch.textContent = 'Open live demo ↗'
        launch.disabled = false
        launch.onclick = () => connect(true)
        return
      }
    } catch {
      // Render may return a gateway page or drop the first request during startup.
    } finally {
      clearTimeout(timer)
    }
    await pause(Math.min(6000, Math.max(0, deadline - Date.now())))
  }
  select('#status').textContent = 'Live demo temporarily unavailable'
  select('#note').textContent = 'You can still explore all four examples above.'
  launch.textContent = 'Try again'
  launch.disabled = false
  launch.onclick = () => connect()
}
connect()
