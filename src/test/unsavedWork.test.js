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

import { setLeaveGuard, confirmLeave } from '../utils/unsavedWork'
describe('confirmLeave', () => {
  it('goes at once with no guard', () => {
    let went = 0
    confirmLeave(() => { went++ })
    expect(went).toBe(1)
  })
  it('the latest guard decides, and gets the reason; removing it restores the one before', () => {
    const seen = []
    const offA = setLeaveGuard((go, reason) => { seen.push(['A', reason]); go() })
    const offB = setLeaveGuard((go, reason) => { seen.push(['B', reason]) })   // asks, never goes
    let went = 0
    confirmLeave(() => { went++ }, 'campus')
    expect(went).toBe(0)
    offB()
    confirmLeave(() => { went++ })
    expect(went).toBe(1)
    expect(seen).toEqual([['B', 'campus'], ['A', 'page']])
    offA()
  })
})
