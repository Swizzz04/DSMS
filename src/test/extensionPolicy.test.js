import { describe, it, expect, beforeEach } from 'vitest'
import {
  sanitizeExtensionPolicy, getExtensionPolicy,
  EXTENSION_REASONS, EXTENSION_QUICK_DAYS, DEFAULT_MAX_EXTENSION_DAYS,
} from '../config/appConfig'

describe('sanitizeExtensionPolicy', () => {
  it('nothing saved: today\'s values', () => {
    const p = sanitizeExtensionPolicy(null)
    expect(p.warnAfterDays).toBe(DEFAULT_MAX_EXTENSION_DAYS)
    expect(p.quickDays).toEqual(EXTENSION_QUICK_DAYS)
    expect(p.reasons).toEqual(EXTENSION_REASONS)
  })
  it('warning limit must be whole days 1–365', () => {
    expect(sanitizeExtensionPolicy({ warnAfterDays: 45 }).warnAfterDays).toBe(45)
    expect(sanitizeExtensionPolicy({ warnAfterDays: '90' }).warnAfterDays).toBe(90)
    for (const bad of [0, -5, 'abc', 400, 2.5, null]) {
      expect(sanitizeExtensionPolicy({ warnAfterDays: bad }).warnAfterDays).toBe(60)
    }
  })
  it('quick days: whole, unique, sorted, at most 4', () => {
    expect(sanitizeExtensionPolicy({ quickDays: [30, 7, '14', 7] }).quickDays).toEqual([7, 14, 30])
    expect(sanitizeExtensionPolicy({ quickDays: [1, 2, 3, 4, 5] }).quickDays).toEqual([1, 2, 3, 4])
    expect(sanitizeExtensionPolicy({ quickDays: [0, -1, 'x', 999] }).quickDays).toEqual([7, 14, 30])
    expect(sanitizeExtensionPolicy({ quickDays: [] }).quickDays).toEqual([7, 14, 30])
    expect(sanitizeExtensionPolicy({ quickDays: [10] }).quickDays).toEqual([10])
  })
  it('reasons: renamed and added ones kept, Other always last', () => {
    const p = sanitizeExtensionPolicy({ reasons: [
      { value: 'other', label: 'Other (specify)' },
      { value: 'financial', label: 'Hirap sa pera' },
      { value: 'custom_1', label: 'Waiting for 13th month pay' },
    ] })
    expect(p.reasons).toEqual([
      { value: 'financial', label: 'Hirap sa pera' },
      { value: 'custom_1', label: 'Waiting for 13th month pay' },
      { value: 'other', label: 'Other (specify)' },
    ])
  })
  it('blank and duplicate labels are dropped; missing or clashing values get their own', () => {
    const p = sanitizeExtensionPolicy({ reasons: [
      { value: 'a', label: '  ' },
      { value: 'b', label: 'Same' },
      { value: 'c', label: 'same' },
      { label: 'No value' },
      { value: 'b', label: 'Clash' },
      { value: 'x', label: 'other (SPECIFY)' },
    ] })
    expect(p.reasons.map(r => r.label)).toEqual(['Same', 'No value', 'Clash', 'Other (specify)'])
    const values = p.reasons.map(r => r.value)
    expect(new Set(values).size).toBe(values.length)
  })
  it('a saved list with only Other stays that way (not the defaults)', () => {
    expect(sanitizeExtensionPolicy({ reasons: [] }).reasons).toEqual([{ value: 'other', label: 'Other (specify)' }])
  })
})

describe('getExtensionPolicy reads the campus, then school-wide, then defaults', () => {
  beforeEach(() => localStorage.clear())
  it('defaults when nothing is saved', () => {
    expect(getExtensionPolicy('Carcar City Campus').quickDays).toEqual([7, 14, 30])
  })
  it('campus setting', () => {
    localStorage.setItem('almirene_campus_cfg_Carcar', JSON.stringify({ extensionPolicy: { warnAfterDays: 30, quickDays: [5, 10] } }))
    const p = getExtensionPolicy('Carcar City Campus')
    expect(p.warnAfterDays).toBe(30)
    expect(p.quickDays).toEqual([5, 10])
    expect(getExtensionPolicy('Talisay City Campus').warnAfterDays).toBe(60)
  })
  it('school-wide setting when the campus has none', () => {
    localStorage.setItem('almirene_campus_cfg_all', JSON.stringify({ extensionPolicy: { warnAfterDays: 90 } }))
    expect(getExtensionPolicy('Talisay City Campus').warnAfterDays).toBe(90)
  })
  it('broken storage falls back to defaults', () => {
    localStorage.setItem('almirene_campus_cfg_Carcar', '{not json')
    expect(getExtensionPolicy('Carcar City Campus').warnAfterDays).toBe(60)
  })
})
