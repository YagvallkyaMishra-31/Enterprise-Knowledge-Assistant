import test from 'node:test'
import assert from 'node:assert/strict'
import { verifyAnswer } from './handbook.mjs'

const source = {
  filename: 'Paid leave.txt',
  passage: 'Northwind Studio employees receive 24 days of paid leave each year.',
}
test('accepts supported leave answer', () => {
  verifyAnswer(0, { answer: '24 days.', sources: [source] })
})
test('a matching quote cannot rescue a wrong answer', () => {
  assert.throws(() => verifyAnswer(0, { answer: '124 days.', sources: [source] }), assert.AssertionError)
})
test('rejects missing, duplicate, misattributed or altered evidence', () => {
  for (const sources of [[], [source, source], [{ ...source, filename: 'Meals.txt' }], [{ ...source, passage: '20 days' }]]) {
    assert.throws(() => verifyAnswer(0, { answer: '24 days.', sources }), assert.AssertionError)
  }
})
test('rejects citations and invented facts on a refusal', () => {
  const answer = "I don't have enough information in your documents to answer that."
  verifyAnswer(3, { answer, sources: [] })
  assert.throws(() => verifyAnswer(3, { answer, sources: [source] }), assert.AssertionError)
  assert.throws(() => verifyAnswer(3, { answer: answer + ' Paris.', sources: [] }), assert.AssertionError)
})
