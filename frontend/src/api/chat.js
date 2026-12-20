const BASE = (import.meta.env?.VITE_DEMO === 'true' ? '/workspace' : '') + '/api/chat/sessions'

function authHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  }
}

export async function listSessions(token) {
  const res = await fetch(BASE, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) throw new Error(`Failed to list sessions (${res.status})`)
  return res.json()
}

export async function createSession(token, title) {
  const res = await fetch(BASE, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ title: title || null }),
  })
  if (res.status===429) throw new Error("Conversation limit reached. Open an existing chat or try later.")
  if (!res.ok) throw new Error(`Failed to create session (${res.status})`)
  return res.json()
}

export async function getSessionMessages(token, sessionId) {
  const res = await fetch(`${BASE}/${sessionId}/messages`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) throw new Error(`Failed to load messages (${res.status})`)
  return res.json()
}

/**
 * Sends a question and returns a ReadableStream reader for SSE consumption.
 * Uses fetch + ReadableStream because EventSource doesn't support custom headers (JWT).
 */
export async function askQuestionStream(token, sessionId, question, documentIds = [], followUp = false, signal, renew) {
  const res = await fetch(`${BASE}/${sessionId}/ask`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ question, documentIds, followUp }), signal,
  })
  if (res.status === 401) {
    const fresh = !signal?.aborted && await renew?.()
    if (fresh && !signal?.aborted) return askQuestionStream(fresh, sessionId, question, documentIds, followUp, signal)
    throw new Error('Session expired. Copy your question and sign in again.')
  }
  if (res.status === 429) throw new Error("Question limit reached. Wait a minute or check daily limits in Documents → View usage.")
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err.message || `Ask failed (${res.status})`)
  }
  return res.body
}

/**
 * Parses an SSE text stream into typed events.
 * Handles the Spring Boot SseEmitter format:
 *   event: token\ndata: {"type":"token","text":"..."}\n\n
 */
export async function* parseSSEStream(body) {
  const reader = body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let buffer = ''
  let event = ''
  let payload = []

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) throw new Error('The answer stream ended early. Please try again.')
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop()
      for (const line of lines) {
        if (line.startsWith('event:')) event = line.slice(6).trim()
        if (line.startsWith('data:')) payload.push(line.slice(5).trimStart())
        if (line !== '') continue
        if (payload.length) {
          let data
          try {
            data = JSON.parse(payload.join('\n'))
          } catch {
            throw new Error('The answer service returned invalid data.')
          }
          if (!data || (event && event !== data.type) ||
              !['token', 'sources', 'done', 'error'].includes(data.type) ||
              (data.type === 'token' && typeof data.text !== 'string') ||
              (data.type === 'sources' && !Array.isArray(data.sources))) {
            throw new Error('The answer service returned an invalid event.')
          }
          yield { event: data.type, data }
          if (data.type === 'done' || data.type === 'error') return
        }
        event = ''
        payload = []
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}
