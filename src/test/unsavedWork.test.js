import { describe, it, expect, beforeEach } from 'vitest'
import { markUnsaved, clearUnsaved, clearUnsavedStartingWith, listUnsaved } from '../utils/unsavedWork'

describe('unsavedWork', () => {
  beforeEach(() => clearUnsavedStartingWith(''))
  it('lists what was marked, once each, in order', () => {
    markUnsaved('settings:fees', 'Settings → Fee Structure')
    markUnsaved('attendance:s1', 'Attendance for Grade 4 – Rizal, Dec 12')
    markUnsaved('settings:fees', 'Settings → Fee Structure')
    expect(listUnsaved()).toEqual(['Settings → Fee Structure', 'Attendance for Grade 4 – Rizal, Dec 12'])
  })
  it('an updated label replaces the old one', () => {
    markUnsaved('attendance:s1', 'Attendance, Dec 12')
    markUnsaved('attendance:s1', 'Attendance, Dec 13')
    expect(listUnsaved()).toEqual(['Attendance, Dec 13'])
  })
  it('clears one entry, or every entry with a prefix', () => {
    markUnsaved('settings:fees', 'A'); markUnsaved('settings:users', 'B'); markUnsaved('attendance:s1', 'C')
    clearUnsaved('settings:fees')
    expect(listUnsaved()).toEqual(['B', 'C'])
    clearUnsavedStartingWith('settings:')
    expect(listUnsaved()).toEqual(['C'])
  })
  it('ignores an empty key', () => {
    markUnsaved('', 'x')
    expect(listUnsaved()).toEqual([])
  })
})
