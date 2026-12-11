import { describe, it, expect, beforeEach } from 'vitest'
import { FORM_FIELD_LIBRARY, formFieldGroups, formFieldLabel } from '../config/formFieldLibrary'
import { DEFAULT_SF_MAPPINGS, sampleDataFor } from '../config/sfTemplateMappings'
import { buildFormContext, formLists } from '../utils/teacherFormsBridge'

const keysOf = (scope) => FORM_FIELD_LIBRARY.filter(f => f.scope === scope).map(f => f.key)

describe('form field library', () => {
  it('has unique keys, each with a group, label and scope', () => {
    const keys = FORM_FIELD_LIBRARY.map(f => f.key)
    expect(new Set(keys).size).toBe(keys.length)
    for (const f of FORM_FIELD_LIBRARY) {
      expect(['header', 'learner'], f.key).toContain(f.scope)
      expect(f.group && f.label, f.key).toBeTruthy()
      expect('sample' in f, f.key).toBe(true)
    }
  })

  it('covers every field the ready-made mappings use (saved mappings keep working)', () => {
    for (const [id, m] of Object.entries(DEFAULT_SF_MAPPINGS)) {
      for (const key of Object.keys(m.cells)) expect(keysOf('header'), `${id} ${key}`).toContain(key)
      for (const l of m.lists) for (const key of Object.keys(l.columns)) expect(keysOf('learner'), `${id} ${key}`).toContain(key)
    }
  })

  it('groups fields for the picker and leaves out placed ones', () => {
    const groups = formFieldGroups('header', ['schoolId'])
    expect(groups.map(g => g.label)).toEqual(['School', 'Class', 'Attendance', 'Attendance by month'])
    expect(groups[0].options.map(o => o.value)).not.toContain('schoolId')
    expect(formFieldLabel('gwa')).toBe('General average')
    expect(formFieldLabel('gone')).toBe('gone')
  })

  it('sample data has a value for every library field', () => {
    const sample = sampleDataFor(FORM_FIELD_LIBRARY)
    for (const key of keysOf('header')) expect(key in sample.cells, key).toBe(true)
    for (const list of ['all', 'male', 'female']) for (const key of keysOf('learner')) expect(key in sample.lists[list][0], `${list} ${key}`).toBe(true)
  })
})

describe('form data for a section (buildFormContext)', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('almirene_website_content', JSON.stringify({ schoolName: 'Test Academy', schoolId: '987654', region: 'VII' }))
    const sub = (id, first, last, sex, birth) => ({
      id, studentId: id, status: 'officially_enrolled', campusName: 'Main',
      student: { firstName: first, middleName: 'Santos', lastName: last, gender: sex, birthDate: birth, lrn: '1' + id },
      enrollment: { campus: 'Main', gradeLevel: 'Grade 4', section: 'Rizal', schoolYear: '2026-2027' },
    })
    localStorage.setItem('almirene_submissions', JSON.stringify([
      sub('S2', 'Ana', 'Reyes', 'Female', '2016-08-15'),
      sub('S1', 'Juan', 'Cruz', 'Male', '2016-01-02'),
      sub('S3', 'Lee', 'Tan', '', ''),
    ]))
  })

  it('supplies every library value, learners alphabetical', () => {
    const ctx = buildFormContext('Main', 'Grade 4', 'Rizal', '2026-2027', { month: 'June', campusName: 'Main Campus' })
    for (const key of keysOf('header')) expect(key in ctx.cells, key).toBe(true)
    expect(ctx.cells).toMatchObject({ schoolName: 'Test Academy', schoolId: '987654', gradeLevel: 'Grade 4', section: 'Rizal', month: 'June', learnerCount: 3, maleCount: 1, femaleCount: 1 })
    expect(ctx.learners.map(l => l.lastName)).toEqual(['Cruz', 'Reyes', 'Tan'])
    const juan = ctx.learners[0]
    for (const key of keysOf('learner').filter(k => k !== 'rowNo')) expect(key in juan, key).toBe(true)
    expect(juan).toMatchObject({ name: 'Cruz, Juan S.', nameUpper: 'CRUZ, JUAN S.', middleName: 'Santos', sex: 'M', birthdate: '01/02/2016', age: 10 })
  })

  it('makes all / boys / girls lists, numbered, and counts learners with no sex', () => {
    const { learners } = buildFormContext('Main', 'Grade 4', 'Rizal', '2026-2027')
    const { lists, unplaced } = formLists(learners)
    expect(lists.all.map(l => l.rowNo)).toEqual([1, 2, 3])
    expect(lists.male.map(l => [l.lastName, l.rowNo])).toEqual([['Cruz', 1]])
    expect(lists.female.map(l => [l.lastName, l.rowNo])).toEqual([['Reyes', 1]])
    expect(unplaced).toBe(1)
  })
})
