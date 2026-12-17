import assert from 'node:assert/strict'
import test from 'node:test'
import { parseSSEStream } from '../src/api/chat.js'

function read(text) {
  const body = new ReadableStream({
    start(controller) {
      // Force a boundary inside every CRLF, event name and multibyte character.
      for (const byte of new TextEncoder().encode(text)) controller.enqueue(Uint8Array.of(byte))
      controller.close()
    },
  })
  return Array.fromAsync(parseSSEStream(body))
}

const token = 'event:token\r\ndata:{"type":"token","text":"₹800"}\r\n\r\n'
const done = 'event:done\ndata:{"type":"done"}\n\n'
test('preserves UTF-8 text and event boundaries through split network reads', async () => {
  const events = await read(': ping\n\n' + token + done)
  assert.deepEqual(events.map(e => e.event), ['token', 'done'])
  assert.equal(events[0].data.text, '₹800')
})
test('rejects early EOF and unfinished final frames', async () => {
  for (const stream of ['', token, token + done.slice(0, -1)]) {
    await assert.rejects(read(stream), /ended early/)
  }
})
test('does not treat malformed or mismatched events as successful completion', async () => {
  await assert.rejects(read('data:invalid\n\n' + done), /invalid data/)
  await assert.rejects(read(token.replace('event:token', 'event:done')), /invalid event/)
})
test('error ends the stream before subsequent done', async () => {
  const events = await read(token + 'event:error\ndata:{"type":"error"}\n\n' + done)
  assert.deepEqual(events.map(e => e.event), ['token', 'error'])
})
