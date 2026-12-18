import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateUpload } from '../src/api/documents.js'

test('hosted upload accepts all supported extensions up to the exact byte limit', () => {
  for (const name of ['policy.PDF', 'notes.txt', 'manual.Md', 'slides.PPTX', 'workbook.xlsx', 'report.docx']) {
    validateUpload({ name, size: 1048576 }, true)
  }
})

test('reject empty files and unsupported extensions before sending anything', () => {
  assert.throws(() => validateUpload({ name: 'blank.txt', size: 0 }, true), /non-empty/)
  assert.throws(() => validateUpload({ name: 'doc.pdf.exe', size: 10 }, false), /PDF/)
})

test('hosted size cap does not reduce the local upload limit', () => {
  const file = { name: 'large.pdf', size: 1048577 }
  assert.throws(() => validateUpload(file, true), /1 MiB/)
  validateUpload(file, false)
})
