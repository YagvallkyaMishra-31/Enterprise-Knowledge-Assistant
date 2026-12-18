import { getDocument, GlobalWorkerOptions, Util } from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = worker
export function openPdf(data) {
  return getDocument({data, isEvalSupported: false, stopAtErrors: true, maxImageSize: 16000000})
}

export async function paint(page, canvas, excerpt = '') {
  const base = page.getViewport({scale:1})
  const viewport = page.getViewport({scale: Math.min(2, 1600 / Math.max(base.width, base.height))})
  canvas.width = viewport.width
  canvas.height = viewport.height
  const ctx = canvas.getContext('2d')
  await page.render({canvasContext:ctx, viewport}).promise
  if (!excerpt) return
  const clean = str => str.toLowerCase().replace(/\s/g,'')
  const items = (await page.getTextContent()).items.filter(i => i.str?.trim())
  const needle = clean(excerpt.replace(/^…|…$/g, ''))
  const start = items.map(i => clean(i.str)).join('').indexOf(needle)
  if (start < 0 || !needle) return
  let offset = 0
  ctx.fillStyle = 'rgba(255,199,0,.35)'
  for (const item of items) {
    const end = offset + clean(item.str).length
    if (offset < start + needle.length && end > start) {
      const [, , , , x,y] = Util.transform(viewport.transform, item.transform)
      const height = item.height * viewport.scale
      ctx.fillRect(x, y-height, item.width * viewport.scale, height*1.25)
    }
    offset = end
  }
}

export async function scan(file, status) {
  if (file.size > 1048576) throw Error('Choose a scanned PDF up to 1 MiB.')
  const task = openPdf(await file.arrayBuffer())
  let reader
  try {
    const pdf = await task.promise
    if (pdf.numPages > 5) throw Error('Scan up to five pages at a time.')
    const { createWorker } = await import('tesseract.js')
    const { default: workerPath } = await import('tesseract.js/dist/worker.min.js?url')
    const { default: corePath } = await import('tesseract.js-core/tesseract-core-lstm.wasm.js?url')
    reader = await createWorker('eng', 1, {workerPath, corePath, langPath: location.origin+'/ocr'})
    const pages = []
    for (let n=1;n<=pdf.numPages;n++) {
      status('Reading page '+n+' of '+pdf.numPages)
      const canvas = document.createElement('canvas')
      await paint(await pdf.getPage(n), canvas)
      const {data} = await reader.recognize(canvas)
      if (data.text.trim()) pages.push('Page '+n+'\n'+data.text)
    }
    if (!pages.length) throw Error('No readable English text detected.')
    return new File([pages.join('\n\n')],file.name.replace(/\.pdf$/i,'-scan.txt'),{type:'text/plain'})
  } finally {
    await reader?.terminate()
    await task.destroy()
  }
}
