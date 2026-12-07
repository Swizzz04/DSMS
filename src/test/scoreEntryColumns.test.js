import { describe, it, expect } from 'vitest'
import {
  DEFAULT_GRADING_FRAMEWORKS, computeGradeUniversal, computeGrade,
  getEntryColumns, getAllEntryColumns, sumEntryColumns, buildFrameworkScores,
  getSubjectAreaOptions, frameworkSupportsEntryGrid, saveGradeRecord,
} from '../engines/gradingEngine'

const DO8   = DEFAULT_GRADING_FRAMEWORKS.find(f => f.id === 'do8_2015')
const DO015 = DEFAULT_GRADING_FRAMEWORKS.find(f => f.id === 'do015_2026')

// Two activities per column, scores that differ per column so a mix-up would show.
function sampleEntry(columns, seed = 0) {
  const activities = {}
  const raw = {}
  columns.forEach((c, i) => {
    activities[c.key] = [{ name: `${c.label} A`, maxScore: 20 }, { name: `${c.label} B`, maxScore: 30 }]
    raw[c.key] = [10 + ((i + seed) % 9), 15 + ((i * 3 + seed) % 14)]
  })
  return { activities, raw }
}

function initialFromColumns(columns, totals) {
  return columns.reduce((s, c) => s + (totals[c.key].total > 0 ? (totals[c.key].score / totals[c.key].total) * 100 : 0) * c.weight, 0)
}

describe('getEntryColumns: DO 8 stays one column per component', () => {
  it('keys are ww, pt, qa with the group weights', () => {
    const cols = getEntryColumns(DO8, 'language')
    expect(cols.map(c => c.key)).toEqual(['ww', 'pt', 'qa'])
    const g = DO8.subjectGroups.find(x => x.id === 'language')
    expect(cols.map(c => c.weight)).toEqual([g.weights.ww, g.weights.pt, g.weights.qa])
  })
})

describe('getEntryColumns: DO 015 splits Examinations into its parts', () => {
  it('core: ww, pt, ex.st1, ex.st2, ex.te; weights add up to 1', () => {
    const cols = getEntryColumns(DO015, 'core')
    expect(cols.map(c => c.key)).toEqual(['ww', 'pt', 'ex.st1', 'ex.st2', 'ex.te'])
    expect(cols.reduce((s, c) => s + c.weight, 0)).toBeCloseTo(1, 10)
    expect(cols.find(c => c.key === 'ex.te').weight).toBeCloseTo(0.30 * 0.40, 10)
  })
  it('SHS Field Exposure: Term Exam only', () => {
    expect(getEntryColumns(DO015, 'shs_field_exposure').map(c => c.key)).toEqual(['ww', 'pt', 'ex.te'])
  })
  it('SHS Research and Work Immersion: no exam columns', () => {
    expect(getEntryColumns(DO015, 'shs_research').map(c => c.key)).toEqual(['ww', 'pt'])
    expect(getEntryColumns(DO015, 'shs_work_immersion').map(c => c.key)).toEqual(['ww', 'pt'])
  })
  it('no or unknown group: every component with default parts, no weights', () => {
    const cols = getEntryColumns(DO015, '')
    expect(cols.map(c => c.key)).toEqual(['ww', 'pt', 'ex.st1', 'ex.st2', 'ex.te'])
    expect(cols.every(c => c.weight === null)).toBe(true)
    expect(getEntryColumns(DO015, 'language').map(c => c.key)).toEqual(['ww', 'pt', 'ex.st1', 'ex.st2', 'ex.te'])
  })
  it('getAllEntryColumns covers every group', () => {
    expect(getAllEntryColumns(DO015).map(c => c.key)).toEqual(['ww', 'pt', 'ex.st1', 'ex.st2', 'ex.te'])
    expect(getAllEntryColumns(DO8).map(c => c.key)).toEqual(['ww', 'pt', 'qa'])
  })
  it('no framework', () => {
    expect(getEntryColumns(null, 'core')).toEqual([])
    expect(getAllEntryColumns(undefined)).toEqual([])
  })
})

describe('entry columns give the same grade as computeGradeUniversal', () => {
  const cases = [
    ...DO015.subjectGroups.map(g => [DO015, g.id]),
    ...DO8.subjectGroups.map(g => [DO8, g.id]),
  ]
  it.each(cases.map(([f, g]) => [f.id, g, f]))('%s / %s', (_id, groupId, framework) => {
    const cols = getEntryColumns(framework, groupId)
    const { activities, raw } = sampleEntry(cols, groupId.length)
    const totals = sumEntryColumns(cols, activities, raw)
    const scores = buildFrameworkScores(framework, groupId, totals)
    const r = computeGradeUniversal(scores, framework, groupId)
    expect(r.initial).toBeCloseTo(Math.round(initialFromColumns(cols, totals) * 100) / 100, 2)
    expect(Object.keys(scores).sort()).toEqual(framework.components.map(c => c.key).sort())
  })

  it('DO 8 result matches the old computeGrade path exactly', () => {
    const cols = getEntryColumns(DO8, 'science_math')
    const { activities, raw } = sampleEntry(cols, 3)
    const totals = sumEntryColumns(cols, activities, raw)
    const universal = computeGradeUniversal(buildFrameworkScores(DO8, 'science_math', totals), DO8, 'science_math')
    const legacy = computeGrade(totals, 'science_math')
    expect(universal.initial).toBe(legacy.initial)
    expect(universal.final).toBe(legacy.transmuted)
  })

  it('a perfect DO 015 core record gives 100 initial', () => {
    const cols = getEntryColumns(DO015, 'core')
    const activities = Object.fromEntries(cols.map(c => [c.key, [{ name: 'x', maxScore: 50 }]]))
    const raw = Object.fromEntries(cols.map(c => [c.key, [50]]))
    const r = computeGradeUniversal(buildFrameworkScores(DO015, 'core', sumEntryColumns(cols, activities, raw)), DO015, 'core')
    expect(r.initial).toBe(100)
    expect(r.final).toBe(100)
  })

  it('exam parts are weighted 30 / 30 / 40 inside Examinations', () => {
    const cols = getEntryColumns(DO015, 'core')
    const activities = Object.fromEntries(cols.map(c => [c.key, [{ name: 'x', maxScore: 100 }]]))
    // only the Term Exam is perfect; everything else is zero
    const raw = Object.fromEntries(cols.map(c => [c.key, [c.key === 'ex.te' ? 100 : 0]]))
    const r = computeGradeUniversal(buildFrameworkScores(DO015, 'core', sumEntryColumns(cols, activities, raw)), DO015, 'core')
    expect(r.breakdown.ex.pct).toBe(40)
    expect(r.initial).toBeCloseTo(12, 2) // 40% of the 30% exam weight
  })
})

describe('sumEntryColumns', () => {
  it('blank entries count as 0, missing columns as 0 of 0', () => {
    const cols = getEntryColumns(DO8, 'language')
    const t = sumEntryColumns(cols, { ww: [{ maxScore: 10 }, { maxScore: 10 }] }, { ww: ['', 7] })
    expect(t.ww).toEqual({ score: 7, total: 20 })
    expect(t.pt).toEqual({ score: 0, total: 0 })
  })
})

describe('subject areas follow the framework', () => {
  it('DO 015 is supported by the entry grid and offers its own groups', () => {
    expect(frameworkSupportsEntryGrid(DO015)).toBe(true)
    const { options, fromFramework } = getSubjectAreaOptions(DO015)
    expect(fromFramework).toBe(true)
    expect(options.map(o => o.id)).toEqual(DO015.subjectGroups.map(g => g.id))
  })
  it('DO 8 unchanged', () => {
    expect(getSubjectAreaOptions(DO8).options.map(o => o.id)).toEqual(DO8.subjectGroups.map(g => g.id))
  })
})

describe('saveGradeRecord stores a DO 015 grade (it used to throw)', () => {
  it('saves with the DO 015 framework and the entered exam parts', () => {
    const cols = getEntryColumns(DO015, 'core')
    const { activities, raw } = sampleEntry(cols, 1)
    const totals = sumEntryColumns(cols, activities, raw)
    const scores = buildFrameworkScores(DO015, 'core', totals)
    const saved = saveGradeRecord({
      studentId: 's1', subjectId: 'Grade 7_Math', sectionId: 'sec1', subjectArea: 'core',
      schoolYear: '2026-2027', period: 'T1', scores, scoresRaw: raw, status: 'draft',
    }, DO015)
    expect(saved.transmuted).toBe(computeGradeUniversal(scores, DO015, 'core').final)
    expect(saved.breakdown.ex).not.toBeNull()
  })
})
