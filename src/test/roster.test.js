import { describe, it, expect, beforeEach } from 'vitest'
import { getSectionRoster, IN_CLASS_STATUSES } from '../utils/rosterBridge'
import { getSectionStudents, getAvailableSections } from '../utils/teacherFormsBridge'

const sub = (id, last, { grade = 'Grade 7', section = 'Grade 7-A', sy = '2026-2027', status = 'approved', campus = 'Carcar City Campus' } = {}) => ({
  id, status,
  student: { lastName: last, firstName: 'X', gender: 'Male' },
  enrollment: { campus, gradeLevel: grade, section, schoolYear: sy },
})

describe('class roster (getSectionRoster)', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('almirene_submissions', JSON.stringify([
      sub('a', 'Aquino'),
      sub('c', 'Castillo'),
      sub('n', 'Navarro', { section: 'Grade 7-B' }),
      sub('g', 'Gonzales', { section: '' }),                       // no section yet
      sub('t', 'Tan', { grade: 'Grade 10', section: 'Grade 7-A' }),  // Grade 10 must never match Grade 1/7
      sub('p', 'Perez', { status: 'for_payment' }),                // not finished enrolling
      sub('o', 'Old', { sy: '2025-2026' }),                        // another school year
      sub('m', 'Moreno', { campus: 'Talisay City Campus' }),       // another campus
      sub('r', 'Ramos', { section: 'Tanzanite' }),                 // assigned under a section's new name
      sub('b', 'Bautista', { grade: 'BS Nursing - 1st Year', section: '' }),
    ]))
  })

  const names = (rows) => rows.map(r => r.student.lastName)

  it('lists only the section, school year, campus and in-class statuses, alphabetical', () => {
    const rows = getSectionRoster({ campus: 'Carcar City Campus', gradeLevel: 'Grade 7', section: 'Grade 7-A', schoolYear: '2026-2027' })
    expect(names(rows)).toEqual(['Aquino', 'Castillo'])
    expect(IN_CLASS_STATUSES).not.toContain('for_payment')
  })

  it('matches grade levels exactly (Grade 1 is not Grade 10)', () => {
    expect(getSectionRoster({ campus: 'Carcar City Campus', gradeLevel: 'Grade 1', section: 'Grade 7-A', schoolYear: '2026-2027' })).toEqual([])
    expect(names(getSectionRoster({ campus: 'Carcar City Campus', gradeLevel: 'Grade 10', section: 'Grade 7-A', schoolYear: '2026-2027' }))).toEqual(['Tan'])
  })

  it("accepts a renamed section's names", () => {
    const rows = getSectionRoster({ campus: 'Carcar City Campus', gradeLevel: 'Grade 7', section: ['Tanzanite', 'Grade 7-A'], schoolYear: '2026-2027' })
    expect(names(rows)).toEqual(['Aquino', 'Castillo', 'Ramos'])
  })

  it('finds the campus by name or key, and a class with no section lists nobody', () => {
    const subs = JSON.parse(localStorage.getItem('almirene_submissions'))
    subs[0].campusKey = 'Carcar'
    localStorage.setItem('almirene_submissions', JSON.stringify(subs))
    expect(names(getSectionRoster({ campus: ['', 'Carcar'], gradeLevel: 'Grade 7', section: 'Grade 7-A', schoolYear: '2026-2027' }))).toEqual(['Aquino'])
    expect(getSectionRoster({ campus: 'Carcar City Campus', gradeLevel: 'Grade 7', section: '', schoolYear: '2026-2027' })).toEqual([])
  })

  it('college classes go by program-year, not section', () => {
    const rows = getSectionRoster({ campus: 'Carcar City Campus', gradeLevel: 'BS Nursing - 1st Year', section: 'whatever', schoolYear: '2026-2027', college: true })
    expect(names(rows)).toEqual(['Bautista'])
  })
})

describe('Teacher Forms uses the same roster', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('almirene_submissions', JSON.stringify([
      sub('a', 'Aquino'), sub('c', 'Castillo'), sub('n', 'Navarro', { section: '' }),
    ]))
    // a students list that disagrees about sections (as old test data did) is ignored for membership,
    // but fills details the enrollment lacks
    localStorage.setItem('almirene_students', JSON.stringify([
      { id: 'S1', enrollmentId: 'a', lastName: 'Aquino', firstName: 'X', lrn: '123456789012', address: 'Purok 1', academic: { gradeLevel: 'Grade 7', section: 'Grade 7-B' } },
      { id: 'S2', enrollmentId: 'n', lastName: 'Navarro', firstName: 'X', academic: { gradeLevel: 'Grade 7', section: 'Grade 7-A' } },
    ]))
  })

  it('lists the enrollment roster and fills blanks from the students list', () => {
    const list = getSectionStudents('Carcar City Campus', 'Grade 7', 'Grade 7-A', '2026-2027')
    expect(list.map(s => s.lastName)).toEqual(['Aquino', 'Castillo'])
    expect(list[0]).toMatchObject({ lrn: '123456789012', address: 'Purok 1', section: 'Grade 7-A' })
  })

  it('offers only sections that have learners', () => {
    expect(getAvailableSections('Carcar City Campus', '2026-2027')).toEqual([{ gradeLevel: 'Grade 7', section: 'Grade 7-A' }])
  })
})
