const BASE = (import.meta.env?.VITE_DEMO === 'true' ? '/workspace' : '') + '/api/documents'

function authHeaders(token) {
  return { Authorization: `Bearer ${token}` }
}

export async function listDocuments(token, signal) {
  const res = await fetch(BASE, { headers: authHeaders(token), signal })
  if (res.status === 401) throw new Error('Your session ended. Sign out and sign in again.')
  if (!res.ok) throw new Error('Could not load your documents. Please try again.')
  return res.json()
}

export function validateUpload(file, hosted) {
  if (!/\.(pdf|txt|md|xlsx|docx|pptx)$/i.test(file.name)) throw new Error('Choose a PDF, TXT, MD, DOCX, XLSX or PPTX file.')
  if (!file.size) throw new Error('Select a non-empty file.')
  if (hosted && file.size > 1048576) throw new Error('Choose a file no larger than 1 MiB.')
}

export async function uploadDocument(token, file) {
  validateUpload(file, import.meta.env?.VITE_DEMO === 'true')
  const form = new FormData()
  form.append('file', file)
  const res = await fetch(BASE, {
    method: 'POST',
    headers: authHeaders(token),
    body: form,
    signal: AbortSignal.timeout(90000),
  })
  if (res.status === 409) throw new Error('This file is already in your documents.')
  if (res.status === 413) throw new Error('The file exceeds the upload size limit.')
  if (res.status === 429) throw new Error('Upload limit reached. Check your file count or try again later.')
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err.message || `Upload failed (${res.status})`)
  }
  return res.json()
}

export async function deleteDocument(token, id) {
  const res = await fetch(`${BASE}/${id}`, {
    method: 'DELETE',
    headers: authHeaders(token),
  })
  if (!res.ok) throw new Error(`Delete failed (${res.status})`)
}

export async function retryDocument(token, id) {
  const res = await fetch(`${BASE}/${id}/retry`, {
    method: 'POST',
    headers: authHeaders(token),
    signal: AbortSignal.timeout(30000),
  })
  if (!res.ok) throw new Error(`Retry failed (${res.status})`)
  return res.json()
}
