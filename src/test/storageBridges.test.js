import { describe, it, expect, beforeEach, vi } from 'vitest'
import { getCampusCfgKey, loadCampusCfg, saveCampusCfg } from '../utils/campusConfigBridge'
import { getWebsiteContent, saveWebsiteContent } from '../utils/websiteContentBridge'
import { getFormTemplates, saveFormTemplates, getCustomFormTypes, saveCustomFormTypes } from '../utils/teacherFormsBridge'
import { updateSubmissionSections, getWebsiteSubmissions, ENROLLMENT_UPDATED_EVENT } from '../utils/enrollmentBridge'

beforeEach(() => localStorage.clear())

describe('campusConfigBridge', () => {
  it('campus key', () => {
    expect(getCampusCfgKey('Carcar City Campus')).toBe('Carcar')
    expect(getCampusCfgKey('San Fernando Campus')).toBe('SanFernando')
    expect(getCampusCfgKey('')).toBe('all')
    expect(getCampusCfgKey('all')).toBe('all')
  })
  it('save merges into the same key the app already uses', () => {
    localStorage.setItem('almirene_campus_cfg_Carcar', JSON.stringify({ a: 1 }))
    expect(saveCampusCfg('Carcar City Campus', { b: 2 })).toBe(true)
    expect(JSON.parse(localStorage.getItem('almirene_campus_cfg_Carcar'))).toEqual({ a: 1, b: 2 })
    expect(loadCampusCfg('Carcar City Campus')).toEqual({ a: 1, b: 2 })
  })
  it('broken or missing storage reads as {}', () => {
    expect(loadCampusCfg('Talisay City Campus')).toEqual({})
    localStorage.setItem('almirene_campus_cfg_Talisay', '{bad')
    expect(loadCampusCfg('Talisay City Campus')).toEqual({})
  })
})

describe('websiteContentBridge', () => {
  it('reads and saves almirene_website_content', () => {
    expect(getWebsiteContent()).toEqual({})
    saveWebsiteContent({ schoolName: 'Test School' })
    expect(JSON.parse(localStorage.getItem('almirene_website_content'))).toEqual({ schoolName: 'Test School' })
    expect(getWebsiteContent().schoolName).toBe('Test School')
  })
  it('broken storage reads as {}', () => {
    localStorage.setItem('almirene_website_content', 'nope')
    expect(getWebsiteContent()).toEqual({})
  })
})

describe('form templates in teacherFormsBridge', () => {
  it('templates and custom form types use their existing keys', () => {
    expect(getFormTemplates()).toEqual([])
    saveFormTemplates([{ type: 'my-form', fileName: 'a.xlsx' }])
    expect(JSON.parse(localStorage.getItem('almirene_form_templates'))).toEqual([{ type: 'my-form', fileName: 'a.xlsx' }])
    saveCustomFormTypes([{ id: 'x', label: 'X' }])
    expect(getCustomFormTypes()).toEqual([{ id: 'x', label: 'X' }])
    expect(JSON.parse(localStorage.getItem('almirene_custom_form_types'))).toEqual([{ id: 'x', label: 'X' }])
  })
  it('a non-list value reads as []', () => {
    localStorage.setItem('almirene_form_templates', '{"a":1}')
    expect(getFormTemplates()).toEqual([])
  })
})

describe('updateSubmissionSections', () => {
  const seed = () => localStorage.setItem('almirene_submissions', JSON.stringify([
    { id: 'A', referenceNumber: 'A', enrollment: { section: 'Grade 7-A' } },
    { referenceNumber: 'B', enrollment: { section: '', overCapacityOverride: true } },
    { id: 'C', referenceNumber: 'C', enrollment: { section: 'Grade 7-B' } },
  ]))
  it('sets sections in one write, returns the old values, fires the event', () => {
    seed()
    // Watch dispatchEvent itself: in Node the test setup's window ignores listeners
    const spy = vi.spyOn(window, 'dispatchEvent')
    const prev = updateSubmissionSections([{ id: 'A', section: 'Grade 7-C' }, { id: 'B', section: 'Grade 7-A', override: true }])
    const fired = spy.mock.calls.map(([e]) => e.type)
    spy.mockRestore()
    expect(prev).toEqual([{ id: 'A', section: 'Grade 7-A', override: false }, { id: 'B', section: '', override: true }])
    const subs = getWebsiteSubmissions()
    expect(subs[0].enrollment).toEqual({ section: 'Grade 7-C' })
    expect(subs[1].enrollment).toEqual({ section: 'Grade 7-A', overCapacityOverride: true })
    expect(subs[2].enrollment.section).toBe('Grade 7-B')
    expect(fired).toEqual([ENROLLMENT_UPDATED_EVENT])
  })
  it('undo: feeding the old values back restores the records', () => {
    seed()
    const before = getWebsiteSubmissions()
    const prev = updateSubmissionSections([{ id: 'A', section: '' }, { id: 'C', section: 'Grade 7-A', override: true }])
    updateSubmissionSections(prev)
    expect(getWebsiteSubmissions()).toEqual(before)
  })
  it('clearing a section removes the override flag', () => {
    seed()
    updateSubmissionSections([{ id: 'B', section: '' }])
    expect(getWebsiteSubmissions()[1].enrollment).toEqual({ section: '' })
  })
  it('a broken store throws instead of being overwritten', () => {
    localStorage.setItem('almirene_submissions', '{broken')
    expect(() => updateSubmissionSections([{ id: 'A', section: 'X' }])).toThrow()
    expect(localStorage.getItem('almirene_submissions')).toBe('{broken')
  })
})
