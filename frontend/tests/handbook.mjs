import assert from 'node:assert/strict'

const facts = [
  [/\b24 (?:working |calendar )?days\b/i, 'Paid leave.txt', 'Northwind Studio employees receive 24 days of paid leave each year.'],
  [/\b800 rupees\b/i, 'Meals.txt', 'Employees can claim up to 800 rupees for meals each day.'],
  [/\bfinance director\b/i, 'Travel approval.txt', 'The finance director approves international travel.'],
]

export function verifyAnswer(index, { answer, sources }) {
  if (index === 3) {
    assert.equal(answer, "I don't have enough information in your documents to answer that.")
    assert.deepEqual(sources, [])
    return
  }
  const [expected, filename, passage] = facts[index]
  assert.match(answer, expected)
  assert.deepEqual(sources, [{ filename, passage }])
}
