const base = (import.meta.env?.VITE_DEMO === 'true' ? '/workspace' : '') + '/api/workspace'

export async function workspace(token, path, method = 'GET', data) {
  const response = await fetch(base + path, {
    method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(data), redirect: 'error', signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw new Error(response.status === 401 ? 'Please sign in again.' :
    response.status === 404 ? 'This item is no longer available.' : 'Could not complete this action. Please retry.')
  if (response.status !== 204 && response.status !== 202) return response.json()
}

export function exportChat(messages) {
  const text = messages.map(m => [
    m.role === 'user' ? 'Question' : 'Answer', m.text,
    ...(m.sources || []).map(s => [s.filename, s.pageNumber && 'Page ' + s.pageNumber, s.chunkText].filter(Boolean).join(' · ')),
  ].join('\n')).join('\n\n')
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.download = 'conversation.txt'
  link.href = url
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
