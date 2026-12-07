import { describe, it, expect } from 'vitest'
import {
  hasDeptStarted, hasStartDatePassed, findLockedChanges, describeLockedChanges,
  frameworksInUse, changedLockedFrameworks, gradingValue, isStatusLocked,
} from '../utils/schoolYearLock'

const TODAY = '2026-12-07'
const sy = (over = {}) => ({
  id: 1, year: '2026-2027', status: 'upcoming', isCurrent: true,
  gradingPeriodType: 'quarterly', gradingFramework: 'do8_2015', collegeGradingFramework: 'ched_standard',
  basicEd: { startDate: '2026-06-01', endDate: '2027-03-31', events: [] },
  college: { startDate: '2026-08-01', endDate: '2027-05-31', events: [] },
  ...over,
})
const future = (over = {}) => sy({
  id: 2, year: '2027-2028', isCurrent: false,
  basicEd: { startDate: '2027-06-01', endDate: '2028-03-31', events: [] },
  college: { startDate: '2027-08-01', endDate: '2028-05-31', events: [] },
  ...over,
})

describe('hasDeptStarted', () => {
  it('start date reached counts (today included)', () => {
    expect(hasDeptStarted(sy(), 'basic_ed', TODAY)).toBe(true)
    expect(hasDeptStarted(sy({ basicEd: { startDate: TODAY } }), 'basic_ed', TODAY)).toBe(true)
  })
  it('a future start date with status Upcoming has not started', () => {
    expect(hasDeptStarted(future(), 'basic_ed', TODAY)).toBe(false)
    expect(hasDeptStarted(future(), 'college', TODAY)).toBe(false)
  })
  it('status Active or Completed counts even before the start date', () => {
    expect(hasDeptStarted(future({ status: 'active' }), 'basic_ed', TODAY)).toBe(true)
    expect(hasDeptStarted(future({ status: 'completed' }), 'college', TODAY)).toBe(true)
  })
  it('departments are separate', () => {
    const y = future({ basicEd: { startDate: '2026-11-01' } })
    expect(hasDeptStarted(y, 'basic_ed', TODAY)).toBe(true)
    expect(hasDeptStarted(y, 'college', TODAY)).toBe(false)
  })
  it('no record / no date', () => {
    expect(hasDeptStarted(null, 'basic_ed', TODAY)).toBe(false)
    expect(hasDeptStarted(sy({ basicEd: {} }), 'basic_ed', TODAY)).toBe(false)
  })
  it('start-date lock follows the date only, not the status', () => {
    expect(hasStartDatePassed(future({ status: 'active' }), 'basic_ed', TODAY)).toBe(false)
    expect(hasStartDatePassed(sy(), 'basic_ed', TODAY)).toBe(true)
  })
})

describe('findLockedChanges', () => {
  it('changing a started year\'s framework or period type is refused', () => {
    const p = findLockedChanges([sy()], [sy({ gradingFramework: 'do015_2026', gradingPeriodType: 'trimester' })], { today: TODAY })
    expect(p.map(x => x.field).sort()).toEqual(['gradingFramework', 'gradingPeriodType'])
  })
  it('changing a started college year\'s framework is refused', () => {
    const p = findLockedChanges([sy()], [sy({ collegeGradingFramework: 'other' })], { today: TODAY })
    expect(p).toEqual([{ year: '2026-2027', dept: 'college', field: 'collegeGradingFramework', label: 'Grading Framework' }])
  })
  it('moving a passed start date is refused', () => {
    const p = findLockedChanges([sy()], [sy({ basicEd: { startDate: '2027-01-15', endDate: '2027-03-31' } })], { today: TODAY })
    expect(p.map(x => x.field)).toEqual(['startDate'])
  })
  it('a future year can still change', () => {
    expect(findLockedChanges([future()], [future({ gradingFramework: 'do015_2026', gradingPeriodType: 'trimester' })], { today: TODAY })).toEqual([])
  })
  it('other edits to a started year are fine (end date, events, current flag)', () => {
    const next = sy({ isCurrent: false, basicEd: { startDate: '2026-06-01', endDate: '2027-04-15', events: [{ id: 9 }] } })
    expect(findLockedChanges([sy()], [next], { today: TODAY })).toEqual([])
  })
  it('a missing value counts as its default, so saving a default never trips the lock', () => {
    const saved = sy(); delete saved.gradingFramework
    expect(findLockedChanges([saved], [sy({ gradingFramework: 'do8_2015' })], { today: TODAY })).toEqual([])
    expect(gradingValue({}, 'gradingPeriodType')).toBe('quarterly')
  })
  it('matching by year (going back to the school-wide list)', () => {
    const wide = [sy({ id: 99, gradingFramework: 'do015_2026' })]
    const p = findLockedChanges([sy()], wide, { matchBy: 'year', today: TODAY })
    expect(p.map(x => x.field)).toEqual(['gradingFramework'])
    expect(findLockedChanges([sy()], [sy({ id: 99 })], { matchBy: 'year', today: TODAY })).toEqual([])
  })
  it('a started year missing from the new list is refused', () => {
    expect(findLockedChanges([sy()], [], { matchBy: 'year', today: TODAY }).length).toBeGreaterThan(0)
  })
  it('describeLockedChanges', () => {
    const p = findLockedChanges([sy()], [sy({ gradingFramework: 'x', collegeGradingFramework: 'y' })], { today: TODAY })
    expect(describeLockedChanges(p)).toBe('2026-2027 Basic Ed: Grading Framework; 2026-2027 College: Grading Framework')
  })
})

describe('frameworksInUse', () => {
  const campuses = [{ key: 'Carcar', name: 'Carcar City Campus' }, { key: 'Talisay', name: 'Talisay City Campus' }]
  it('lists started years per campus; a campus without its own list uses the school-wide one', () => {
    const r = frameworksInUse({
      campuses,
      schoolWideYears: [sy(), future({ gradingFramework: 'do015_2026' })],
      campusSchoolYears: { Talisay: [sy({ gradingFramework: 'custom_fw' })] },
      today: TODAY,
    })
    expect(r.basic).toEqual({ do8_2015: ['2026-2027 · Carcar City Campus'], custom_fw: ['2026-2027 · Talisay City Campus'] })
    expect(r.basic.do015_2026).toBeUndefined()
    expect(r.college.ched_standard).toEqual(['2026-2027 · Carcar City Campus', '2026-2027 · Talisay City Campus'])
  })
  it('no campuses: the school-wide list', () => {
    const r = frameworksInUse({ campuses: [], schoolWideYears: [sy()], campusSchoolYears: {}, today: TODAY })
    expect(r.basic.do8_2015).toEqual(['2026-2027 · school-wide'])
  })
})

describe('changedLockedFrameworks', () => {
  const fw = (id, w = 0.3) => ({ id, label: id.toUpperCase(), subjectGroups: [{ id: 'g', weights: { ww: w } }] })
  it('editing or deleting a framework in use is caught; others are free', () => {
    const inUse = { a: ['2026-2027 · X'] }
    expect(changedLockedFrameworks([fw('a'), fw('b')], [fw('a', 0.4), fw('b', 0.9)], inUse)).toEqual(['A'])
    expect(changedLockedFrameworks([fw('a')], [], inUse)).toEqual(['A'])
    expect(changedLockedFrameworks([fw('a')], [fw('a'), fw('c')], inUse)).toEqual([])
  })
})

describe('status can\'t go back to Upcoming once Active or Completed', () => {
  it('Active -> Upcoming is refused even when the start date is still in the future', () => {
    const saved = future({ status: 'active' })
    const p = findLockedChanges([saved], [{ ...saved, status: 'upcoming' }], { today: TODAY })
    expect(p.map(x => x.field)).toContain('status')
  })
  it('Completed -> Upcoming is refused', () => {
    const p = findLockedChanges([sy({ status: 'completed' })], [sy({ status: 'upcoming' })], { today: TODAY })
    expect(p.map(x => x.field)).toContain('status')
  })
  it('Active <-> Completed is fine, and an Upcoming year stays free', () => {
    expect(findLockedChanges([sy({ status: 'active' })], [sy({ status: 'completed' })], { today: TODAY })).toEqual([])
    expect(findLockedChanges([future()], [future({ status: 'active' })], { today: TODAY })).toEqual([])
  })
  it('isStatusLocked', () => {
    expect(isStatusLocked(sy({ status: 'active' }))).toBe(true)
    expect(isStatusLocked(future())).toBe(false)
    expect(isStatusLocked(null)).toBe(false)
  })
})
