import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { escapeHtml } from '../utils/escapeHtml'

describe('escapeHtml', () => {
  it('turns HTML characters into plain text', () => {
    expect(escapeHtml('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(escapeHtml('<img src=x onerror="steal()">')).toBe('&lt;img src=x onerror=&quot;steal()&quot;&gt;')
    expect(escapeHtml("O'Brien & Sons")).toBe('O&#39;Brien &amp; Sons')
  })

  it('leaves ordinary names alone and handles empty values', () => {
    expect(escapeHtml('DELA CRUZ, Juan Ñ.')).toBe('DELA CRUZ, Juan Ñ.')
    expect(escapeHtml(null)).toBe('')
    expect(escapeHtml(undefined)).toBe('')
    expect(escapeHtml(2026)).toBe('2026')
  })
})

describe('statement of account print (Payments.jsx)', () => {
  // The print is built as one HTML string. Guard that saved text values stay escaped there.
  const src = readFileSync(resolve(process.cwd(), 'src/pages/Payments.jsx'), 'utf8')
  const start = src.indexOf('const handlePrint = () => {')
  const end = src.indexOf("addToast('SOA sent to printer!'", start)
  const body = src.slice(start, end)

  it('escapes every saved text value', () => {
    for (const v of ['p.studentName', 'p.studentId', 'p.gradeLevel', 'p.studentType', 'p.semester',
                     'h.orNumber', 'h.method', 'h.notes', 'schoolName', 'schoolYear', 'campusName', 'cashierName']) {
      // printed straight out: ${value} or ${value||'—'} (conditions like ${p.semester ? … } are fine)
      const raw = new RegExp('\\$\\{\\s*' + v.replace('.', '\\.') + "\\s*(\\|\\|[^}]*)?\\}")
      expect(body, v).not.toMatch(raw)
    }
  })
})
