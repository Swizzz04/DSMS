// School-year grading lock (Step 6.3b).
// Pure functions: no React, no storage. Dates are 'YYYY-MM-DD' strings.
//
// Rule: once a school year has started for a department, its grading setup can no longer change,
// for any role (the Technical Admin included):
//   - Basic Ed: Grading Period Type and Grading Framework
//   - College:  College Grading Framework
// A department has started when its start date has been reached, or its status is Active or
// Completed. Its start date also can no longer change once that date has passed (so it can't be
// moved forward to unlock the year), and a year marked Active or Completed can't go back to
// Upcoming (so the status can't be used to unlock it either). A grading framework used by any started year, at any campus,
// can no longer be edited or deleted; changes go into a duplicate assigned to a future year.
//
// Browser storage can still be edited by hand, so the backend must enforce the same rule.

import { todayYMD } from '../config/appConfig'

export const STARTED_STATUSES = ['active', 'completed']

// Department as used in Settings ('basic_ed' | 'college') -> key on the school-year record.
export function deptKey(dept) {
  return dept === 'college' ? 'college' : 'basicEd'
}

// The grading fields each department locks, with the value the app assumes when one is not saved.
export const LOCKED_GRADING_FIELDS = {
  basicEd: [
    { field: 'gradingPeriodType', label: 'Grading Period Type', fallback: 'quarterly' },
    { field: 'gradingFramework',  label: 'Grading Framework',   fallback: 'do8_2015' },
  ],
  college: [
    { field: 'collegeGradingFramework', label: 'Grading Framework', fallback: 'ched_standard' },
  ],
}

export function gradingValue(sy, field) {
  const def = [...LOCKED_GRADING_FIELDS.basicEd, ...LOCKED_GRADING_FIELDS.college].find(f => f.field === field)
  return sy?.[field] || def?.fallback || ''
}

/** The department's start date has been reached (today counts). */
export function hasStartDatePassed(sy, dept, today = todayYMD()) {
  const start = sy?.[deptKey(dept)]?.startDate
  return !!start && start <= today
}

/** The department's school year has started: start date reached, or status Active / Completed. */
export function hasDeptStarted(sy, dept, today = todayYMD()) {
  if (!sy) return false
  if (STARTED_STATUSES.includes(sy.status)) return true
  return hasStartDatePassed(sy, dept, today)
}

/** A year marked Active or Completed can never go back to Upcoming. */
export function isStatusLocked(sy) {
  return !!sy && STARTED_STATUSES.includes(sy.status)
}

/**
 * What a save would change that the lock forbids.
 * @param {Array}  savedYears  the school years as saved now
 * @param {Array}  nextYears   the school years about to be saved
 * @param {object} opts        { matchBy: 'id' | 'year', today }
 *   'id'   compares the same records (editing a campus's own list)
 *   'year' compares by school-year label (replacing the list, e.g. going back to the school-wide one)
 * @returns {{ year: string, dept: 'basic_ed'|'college', field: string, label: string }[]}
 */
export function findLockedChanges(savedYears, nextYears, { matchBy = 'id', today = todayYMD() } = {}) {
  const problems = []
  const next = nextYears || []
  for (const saved of savedYears || []) {
    const match = next.find(n => matchBy === 'year' ? n.year === saved.year : n.id === saved.id)
    if (match && isStatusLocked(saved) && match.status === 'upcoming') {
      problems.push({ year: saved.year, dept: 'basic_ed', field: 'status', label: 'Status (back to Upcoming)' })
    }
    for (const dept of ['basic_ed', 'college']) {
      if (!hasDeptStarted(saved, dept, today)) continue
      const key = deptKey(dept)
      if (!match) {
        problems.push({ year: saved.year, dept, field: 'year', label: 'School year' })
        continue
      }
      for (const f of LOCKED_GRADING_FIELDS[key]) {
        if (gradingValue(saved, f.field) !== gradingValue(match, f.field)) {
          problems.push({ year: saved.year, dept, field: f.field, label: f.label })
        }
      }
      if (hasStartDatePassed(saved, dept, today) && (saved[key]?.startDate || '') !== (match[key]?.startDate || '')) {
        problems.push({ year: saved.year, dept, field: 'startDate', label: 'Start Date' })
      }
    }
  }
  return problems
}

/** One line for a toast: "2026-2027 Basic Ed: Grading Framework, Start Date". */
export function describeLockedChanges(problems) {
  const byYear = new Map()
  for (const p of problems) {
    const k = `${p.year} ${p.dept === 'college' ? 'College' : 'Basic Ed'}`
    if (!byYear.has(k)) byYear.set(k, [])
    if (!byYear.get(k).includes(p.label)) byYear.get(k).push(p.label)
  }
  return [...byYear.entries()].map(([k, labels]) => `${k}: ${labels.join(', ')}`).join('; ')
}

/**
 * Grading frameworks used by a started school year, at any campus.
 * @param {object} params
 *   campuses          [{ key, name }]
 *   schoolWideYears   the school-wide school-year list
 *   campusSchoolYears { [campusKey]: [years] } (a campus without its own list uses the school-wide one)
 *   today
 * @returns {{ basic: Object<string, string[]>, college: Object<string, string[]> }}
 *   framework id -> where it is in use, e.g. ['2026-2027 · Carcar City Campus']
 */
export function frameworksInUse({ campuses, schoolWideYears, campusSchoolYears, today = todayYMD() }) {
  const basic = {}
  const college = {}
  const note = (map, id, where) => {
    if (!map[id]) map[id] = []
    if (!map[id].includes(where)) map[id].push(where)
  }
  const lists = (campuses || []).map(c => ({
    name: c.name || c.key,
    years: campusSchoolYears?.[c.key]?.length ? campusSchoolYears[c.key] : (schoolWideYears || []),
  }))
  if (lists.length === 0) lists.push({ name: 'school-wide', years: schoolWideYears || [] })
  for (const { name, years } of lists) {
    for (const sy of years || []) {
      if (hasDeptStarted(sy, 'basic_ed', today)) note(basic, gradingValue(sy, 'gradingFramework'), `${sy.year} · ${name}`)
      if (hasDeptStarted(sy, 'college', today)) note(college, gradingValue(sy, 'collegeGradingFramework'), `${sy.year} · ${name}`)
    }
  }
  return { basic, college }
}

/**
 * Locked frameworks that a frameworks save would change or remove.
 * @param {Array}  savedFrameworks  as saved now
 * @param {Array}  nextFrameworks   about to be saved
 * @param {Object} inUse            frameworksInUse(...).basic or .college
 * @returns {string[]} labels of the frameworks that would change
 */
export function changedLockedFrameworks(savedFrameworks, nextFrameworks, inUse) {
  const out = []
  for (const saved of savedFrameworks || []) {
    if (!inUse?.[saved.id]) continue
    const next = (nextFrameworks || []).find(f => f.id === saved.id)
    if (!next || JSON.stringify(next) !== JSON.stringify(saved)) out.push(saved.label || saved.id)
  }
  return out
}
