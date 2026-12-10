import { describe, it, expect, beforeEach } from 'vitest'
import { getSubjectLoadData, refreshCampusSections } from '../utils/subjectLoadBridge'

const campus = { key: 'Carcar', name: 'Carcar City Campus', collegePrograms: [] }
const SY = '2026-2027'
const sectionsOf = () => JSON.parse(localStorage.getItem('almirene_subject_loads')).Carcar[SY].basicEdSections['Grade 7'].map(s => s.displayName)
const learners = (n) => Array.from({ length: n }, (_, i) => ({
  id: `s${i}`, status: 'approved', enrollment: { campus: campus.name, gradeLevel: 'Grade 7', schoolYear: SY },
}))

describe('refreshCampusSections', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('almirene_submissions', JSON.stringify(learners(11)))
  })

  it('raising the seats merges the extra section away at once', () => {
    getSubjectLoadData(campus.key, SY, campus.name, [], undefined, () => ['Tanzanite'], () => 10)
    expect(sectionsOf()).toEqual(['Tanzanite', 'Grade 7-B'])
    const cgl = { Carcar: { capacity: { 'Grade 7': 11 }, sections: { 'Grade 7': ['Tanzanite'] } } }
    expect(refreshCampusSections({ campus, schoolYear: SY, campusGradeLevels: cgl })).toBe(true)
    expect(sectionsOf()).toEqual(['Tanzanite'])
  })

  it('lowering the seats opens the next section', () => {
    getSubjectLoadData(campus.key, SY, campus.name, [], undefined, () => [], () => 40)
    expect(sectionsOf()).toEqual(['Grade 7-A'])
    refreshCampusSections({ campus, schoolYear: SY, campusGradeLevels: { Carcar: { capacity: { 'Grade 7': 6 } } } })
    expect(sectionsOf()).toEqual(['Grade 7-A', 'Grade 7-B'])
  })

  it('creates nothing for a school year Subject Load does not hold yet', () => {
    expect(refreshCampusSections({ campus, schoolYear: SY, campusGradeLevels: {} })).toBe(false)
    expect(localStorage.getItem('almirene_subject_loads')).toBeNull()
  })
})
