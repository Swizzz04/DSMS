import { describe, it, expect, beforeEach } from 'vitest'
import { normaliseStudent, normaliseSex, buildSF1Data } from '../utils/teacherFormsBridge'

// The three shapes a student can arrive in
const FROM_ENROLLMENT = {
  id: 'ENR-1', referenceNumber: 'ENR-1', status: 'approved',
  student: { firstName: 'Ana', middleName: 'Cruz', lastName: 'Reyes', birthDate: '2013-08-15', gender: 'Female',
             religion: 'Catholic', address: 'Purok 1, Carcar', contactNumber: '0917' },
  father: { name: 'Pedro Reyes' }, mother: { name: 'Maria Reyes' },
  enrollment: { campus: 'Carcar City Campus', gradeLevel: 'Grade 7', section: 'A', schoolYear: '2026-2027' },
}
const FROM_STUDENTS_STORE = {
  id: 'stu-1', studentId: '2026000001', firstName: 'Ben', lastName: 'Lim', birthDate: '2012-02-01T00:00:00.000Z', gender: 'Male',
  gradeLevel: 'Grade 7', section: 'A', campusName: 'Carcar City Campus', schoolYear: '2026-2027',
}
const OLD_FLAT = { id: 'x', firstName: 'Cy', lastName: 'Go', sex: 'F', birthdate: '2011-05-05', gradeLevel: 'Grade 7', section: 'A' }

describe('normaliseSex', () => {
  it.each([['Male', 'M'], ['female', 'F'], ['M', 'M'], ['f', 'F'], [' MALE ', 'M']])('%s -> %s', (i, o) => {
    expect(normaliseSex(i)).toBe(o)
  })
  it('is blank when unknown, never a guess', () => {
    expect(normaliseSex('')).toBe('')
    expect(normaliseSex(null)).toBe('')
    expect(normaliseSex('other')).toBe('')
  })
})

describe('normaliseStudent reads sex and birthdate from every store (5.5)', () => {
  it('enrollment submission: student.gender and student.birthDate', () => {
    const n = normaliseStudent(FROM_ENROLLMENT)
    expect(n.sex).toBe('F')
    expect(n.birthdate).toBe('2013-08-15')
    expect(n.fatherName).toBe('Pedro Reyes')
    expect(n.motherName).toBe('Maria Reyes')
    expect(n.religion).toBe('Catholic')
    expect(n.address).toBe('Purok 1, Carcar')
  })
  it('students store: top-level gender and birthDate, time part dropped', () => {
    const n = normaliseStudent(FROM_STUDENTS_STORE)
    expect(n.sex).toBe('M')
    expect(n.birthdate).toBe('2012-02-01')
  })
  it('older flat records keep working', () => {
    const n = normaliseStudent(OLD_FLAT)
    expect(n.sex).toBe('F')
    expect(n.birthdate).toBe('2011-05-05')
  })
  it('a record with neither field gives blanks, not a crash', () => {
    const n = normaliseStudent({ id: 'z', firstName: 'No', lastName: 'Data' })
    expect(n.sex).toBe('')
    expect(n.birthdate).toBe('')
  })
})

describe('SF1 end to end', () => {
  it('prints sex and birthdate for an approved enrollment', () => {
    localStorage.setItem('almirene_submissions', JSON.stringify([FROM_ENROLLMENT]))
    const sf1 = buildSF1Data('Carcar City Campus', 'Grade 7', 'A', '2026-2027')
    expect(sf1.students).toHaveLength(1)
    expect(sf1.students[0]).toMatchObject({ name: 'Reyes, Ana C.', sex: 'F', birthdate: '2013-08-15', fatherName: 'Pedro Reyes' })
    expect(sf1.students[0].age).not.toBe('')
  })
})

describe('SF9 wording follows the school year setting', () => {
  it('says term grades for a three-term year and quarterly grades otherwise', async () => {
    const { FORM_TYPES, describeForm, getPeriodTypeForSchoolYear } = await import('../utils/teacherFormsBridge')
    const sf9 = FORM_TYPES.find(f => f.id === 'sf9')
    expect(describeForm(sf9, 'trimester')).toMatch(/term grades/)
    expect(describeForm(sf9, 'quarterly')).toMatch(/quarterly grades/)
    // forms without period wording keep their description
    const sf1 = FORM_TYPES.find(f => f.id === 'sf1')
    expect(describeForm(sf1, 'trimester')).toBe(sf1.description)

    localStorage.setItem('almirene_app_config', JSON.stringify({
      schoolYears: [{ year: '2026-2027', gradingPeriodType: 'trimester' }, { year: '2025-2026', gradingPeriodType: 'quarterly' }],
    }))
    expect(getPeriodTypeForSchoolYear('2026-2027', '')).toBe('trimester')
    expect(getPeriodTypeForSchoolYear('2025-2026', '')).toBe('quarterly')
    expect(getPeriodTypeForSchoolYear('1999-2000', '')).toBe('quarterly')   // unknown year: quarterly
    localStorage.removeItem('almirene_app_config')
  })
})

// ── A teacher sees only their own classes ─────────────────────────────────────
import { getTeacherSections } from '../utils/teacherFormsBridge'

describe('getTeacherSections', () => {
  const SY = '2026-2027'
  const sec = (id, name) => ({ id, defaultName: name, displayName: name, studentCount: 5 })
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('almirene_subject_loads', JSON.stringify({ Carcar: { [SY]: {
      basicEdSections: { 'Grade 7': [sec('a', 'Grade 7-A'), sec('b', 'Grade 7-B')], 'Grade 8': [sec('c', 'Grade 8-A')], 'Grade 9': [sec('d', 'Emerald')] },
      basicEdLoads: [
        { gradeLevel: 'Grade 7', subject: 'Math', teacherId: 't1', teacherName: 'Ana' },
        { gradeLevel: 'Grade 8', subject: 'Math', teacherId: 't2', teacherName: 'Ben' },
      ],
      basicEdAdvisers: [{ sectionId: 'd', gradeLevel: 'Grade 9', teacherId: 't1', teacherName: 'Ana' }],
    } } }))
  })
  it('every section of a grade the teacher has a load in, plus the class they advise', () => {
    expect(getTeacherSections('Carcar', SY, { id: 't1' })).toEqual([
      { gradeLevel: 'Grade 7', section: 'Grade 7-A' }, { gradeLevel: 'Grade 7', section: 'Grade 7-B' },
      { gradeLevel: 'Grade 9', section: 'Emerald' },
    ])
  })
  it('matches by name when the load has no id', () => {
    expect(getTeacherSections('Carcar', SY, { id: 'x', name: 'Ben' })).toEqual([{ gradeLevel: 'Grade 8', section: 'Grade 8-A' }])
  })
  it('a teacher with no load and no advisory gets nothing, not every section', () => {
    expect(getTeacherSections('Carcar', SY, { id: 'nobody', name: 'Nobody' })).toEqual([])
  })
  it('another school year or campus gives nothing', () => {
    expect(getTeacherSections('Carcar', '2025-2026', { id: 't1' })).toEqual([])
    expect(getTeacherSections('Talisay', SY, { id: 't1' })).toEqual([])
  })
})

// ── SF2 attendance: records are saved by section id, and the month must be the right one (2c-3a) ──
import { monthOfSchoolYear, getSectionIds, getAttendanceForMonth, buildSF2Data } from '../utils/teacherFormsBridge'

describe('monthOfSchoolYear', () => {
  it.each([
    ['June', '2026-06'], ['July', '2026-07'], ['December', '2026-12'],
    ['January', '2027-01'], ['March', '2027-03'], ['May', '2027-05'],
  ])('%s of 2026-2027 is %s', (m, ym) => {
    expect(monthOfSchoolYear('2026-2027', m)).toBe(ym)
  })
  it('is blank for an unknown month or year', () => {
    expect(monthOfSchoolYear('2026-2027', 'Juneish')).toBe('')
    expect(monthOfSchoolYear('', 'June')).toBe('')
  })
})

describe('getAttendanceForMonth reads what Attendance saves', () => {
  const SY = '2026-2027'
  // Attendance saves campusKey (the key), sectionId, date and status: no grade or section name
  const rec = (studentId, date, status, extra = {}) => ({ studentId, date, status, campusKey: 'Carcar', schoolYear: SY, sectionId: 'sec-7a', department: 'basicEd', ...extra })
  beforeEach(() => {
    localStorage.setItem('almirene_subject_loads', JSON.stringify({
      Carcar: { [SY]: { basicEdSections: {
        'Grade 7': [{ id: 'sec-7a', defaultName: 'Grade 7-A', displayName: 'Tanzanite' }, { id: 'sec-7b', defaultName: 'Grade 7-B' }],
      } } },
    }))
    localStorage.setItem('almirene_attendance', JSON.stringify([
      rec('s1', '2026-06-08', 'absent'),
      rec('s1', '2026-06-09', 'late'),
      rec('s2', '2026-06-08', 'present'),
      rec('s1', '2026-07-01', 'absent'),                         // July: not in June
      rec('s3', '2026-06-08', 'absent', { sectionId: 'sec-7b' }), // another section
      rec('s1', '2026-06-10', 'absent', { schoolYear: '2025-2026' }),
    ]))
  })

  it('finds the section by its name, given the campus name (as Teacher Forms passes it)', () => {
    expect(getSectionIds('Carcar City Campus', 'Grade 7', 'Tanzanite', SY)).toEqual(['sec-7a'])
    expect(getSectionIds('Carcar', 'Grade 7', 'Grade 7-A', SY)).toEqual(['sec-7a'])
    expect(getSectionIds('Carcar', 'Grade 8', 'Tanzanite', SY)).toEqual([])
  })

  it('June gives June only, for that section and school year', () => {
    expect(getAttendanceForMonth('Carcar City Campus', 'Grade 7', 'Tanzanite', SY, 'June')).toEqual({
      s1: { '2026-06-08': 'absent', '2026-06-09': 'late' },
      s2: { '2026-06-08': 'present' },
    })
  })

  it('July gives July', () => {
    expect(getAttendanceForMonth('Carcar', 'Grade 7', 'Tanzanite', SY, 'July')).toEqual({ s1: { '2026-07-01': 'absent' } })
  })

  it('still reads older records that carry the grade and section name', () => {
    localStorage.setItem('almirene_attendance', JSON.stringify([
      { studentId: 's9', date: '2026-06-15', status: 'absent', campusKey: 'Carcar', gradeLevel: 'Grade 7', section: 'Tanzanite' },
    ]))
    expect(getAttendanceForMonth('Carcar', 'Grade 7', 'Tanzanite', SY, 'June')).toEqual({ s9: { '2026-06-15': 'absent' } })
  })

  it('SF2 totals count the absences and lates', () => {
    localStorage.setItem('almirene_submissions', JSON.stringify([
      { id: 's1', status: 'approved', student: { firstName: 'Ana', lastName: 'Reyes', gender: 'Female' },
        enrollment: { campus: 'Carcar City Campus', gradeLevel: 'Grade 7', section: 'Tanzanite', schoolYear: SY } },
    ]))
    const data = buildSF2Data('Carcar City Campus', 'Grade 7', 'Tanzanite', SY, 'June')
    expect(data.students[0]).toMatchObject({ totalAbsent: 1, totalTardy: 1 })
  })
})

// ── SF2 school days and subjects (2c-3b) ──
import { schoolDaysOfMonth, getSubjectsForSection, buildFormContext } from '../utils/teacherFormsBridge'

describe('schoolDaysOfMonth', () => {
  it('June 2026: every Monday–Friday, no Saturdays or Sundays when none were held', () => {
    const days = schoolDaysOfMonth('2026-2027', 'June')
    expect(days.length).toBe(22)
    expect(days[0]).toBe('2026-06-01')
    expect(days).not.toContain('2026-06-06')                 // Saturday
    expect(days).not.toContain('2026-06-07')                 // Sunday
    expect(days.at(-1)).toBe('2026-06-30')
  })
  it('a Saturday make-up class is included, in date order; a Sunday never is', () => {
    const days = schoolDaysOfMonth('2026-2027', 'June', ['2026-06-13', '2026-06-14'])
    expect(days.length).toBe(23)
    expect(days.indexOf('2026-06-13')).toBe(days.indexOf('2026-06-12') + 1)
    expect(days).not.toContain('2026-06-14')
  })
  it('January belongs to the second year; an unknown month gives nothing', () => {
    expect(schoolDaysOfMonth('2026-2027', 'January')[0]).toBe('2027-01-01')
    expect(schoolDaysOfMonth('2026-2027', 'Nope')).toEqual([])
  })
})

describe('buildFormContext: daily attendance', () => {
  const SY = '2026-2027'
  beforeEach(() => {
    localStorage.setItem('almirene_subject_loads', JSON.stringify({
      Carcar: { [SY]: { basicEdSections: { 'Grade 7': [{ id: 'sec-7a', defaultName: 'Grade 7-A', displayName: 'Tanzanite' }] } } },
    }))
    localStorage.setItem('almirene_submissions', JSON.stringify([
      { id: 's1', status: 'approved', student: { firstName: 'Ana', lastName: 'Reyes', gender: 'Female' },
        enrollment: { campus: 'Carcar City Campus', gradeLevel: 'Grade 7', section: 'Tanzanite', schoolYear: SY } },
    ]))
    const rec = (date, status) => ({ studentId: 's1', date, status, campusKey: 'Carcar', schoolYear: SY, sectionId: 'sec-7a' })
    localStorage.setItem('almirene_attendance', JSON.stringify([
      rec('2026-06-01', 'present'), rec('2026-06-02', 'absent'), rec('2026-06-03', 'late'), rec('2026-06-13', 'present'),
    ]))
  })

  it('gives the school days, the days of classes and each learner\'s days', () => {
    const ctx = buildFormContext('Carcar City Campus', 'Grade 7', 'Tanzanite', SY, { month: 'June' })
    expect(ctx.days.length).toBe(23)                         // 22 weekdays + the Saturday class
    expect(ctx.cells.schoolDays).toBe(4)                     // days attendance was taken
    expect(ctx.learners[0]).toMatchObject({ totalPresent: 3, totalAbsent: 1, totalTardy: 1 })
    expect(ctx.learners[0].attendance['2026-06-02']).toBe('absent')
  })

  it('with no month there are no daily columns', () => {
    const ctx = buildFormContext('Carcar City Campus', 'Grade 7', 'Tanzanite', SY)
    expect(ctx.days).toEqual([])
    expect(ctx.cells.schoolDays).toBe('')
  })
})

describe('getSubjectsForSection reads Subject Load as it is stored', () => {
  const SY = '2026-2027'
  beforeEach(() => {
    localStorage.setItem('almirene_subject_loads', JSON.stringify({
      Carcar: { [SY]: {
        basicEdSubjects: { 'Grade 7': ['Filipino', 'English', 'Mathematics'], 'Grade 1': ['Language'] },
        basicEdLoads: [{ gradeLevel: 'Grade 7', subject: 'Mathematics' }, { gradeLevel: 'Grade 7', subject: 'Science' }],
      } },
    }))
  })
  it('lists the grade\'s subjects in Subject Load order, given the campus name or key', () => {
    const expected = ['Filipino', 'English', 'Mathematics', 'Science']
    expect(getSubjectsForSection('Carcar City Campus', 'Grade 7', 'Tanzanite', SY)).toEqual(expected)
    expect(getSubjectsForSection('Carcar', 'Grade 7', 'Tanzanite', SY)).toEqual(expected)
  })
  it('exact grade match: Grade 1 is not Grade 10', () => {
    expect(getSubjectsForSection('Carcar', 'Grade 1', 'A', SY)).toEqual(['Language'])
    expect(getSubjectsForSection('Carcar', 'Grade 10', 'A', SY)).toEqual([])
  })
  it('another school year gives nothing', () => {
    expect(getSubjectsForSection('Carcar', 'Grade 7', 'A', '2025-2026')).toEqual([])
  })
})

// ── Excused removed: older records read as present (2c-3b) ──
import { normaliseStatus, computeStudentAttendance, generateSF2, ATTENDANCE_STATUSES, DEFAULT_ATTENDANCE_CONFIG } from '../engines/attendanceEngine'
import { getAttendance } from '../utils/attendanceBridge'

describe('no excused status', () => {
  it('the statuses are present, absent and late; a saved excused counts as present', () => {
    expect(ATTENDANCE_STATUSES).toEqual(['present', 'absent', 'late'])
    expect(normaliseStatus('excused')).toBe('present')
    expect(normaliseStatus('absent')).toBe('absent')
    expect('excusedAbsenceCounts' in DEFAULT_ATTENDANCE_CONFIG).toBe(false)
  })
  it('the engine counts an old excused record as present, never as an absence', () => {
    const recs = [{ date: '2026-06-01', status: 'excused' }, { date: '2026-06-02', status: 'excused' }, { date: '2026-06-03', status: 'excused' }, { date: '2026-06-04', status: 'absent' }]
    const st = computeStudentAttendance(recs, {})
    expect(st).toMatchObject({ present: 3, absent: 1, absenceEquivalent: 1, consecutiveAbsences: 1 })
    expect('excused' in st).toBe(false)
    const sf2 = generateSF2(recs.map(r => ({ ...r, studentId: 's1', studentName: 'Ana' })), '2026-06', {})
    expect(sf2.students[0].totals).toEqual({ present: 3, absent: 1, late: 0, daysOfClass: 4 })
  })
  it('the attendance bridge and SF2 read an old excused record as present', () => {
    const SY = '2026-2027'
    localStorage.setItem('almirene_subject_loads', JSON.stringify({
      Carcar: { [SY]: { basicEdSections: { 'Grade 7': [{ id: 'sec-7a', defaultName: 'Grade 7-A' }] } } },
    }))
    localStorage.setItem('almirene_attendance', JSON.stringify([
      { studentId: 's1', date: '2026-06-01', status: 'excused', campusKey: 'Carcar', schoolYear: SY, sectionId: 'sec-7a' },
    ]))
    expect(getAttendance({ sectionId: 'sec-7a' })[0].status).toBe('present')
    expect(getAttendanceForMonth('Carcar', 'Grade 7', 'Grade 7-A', SY, 'June')).toEqual({ s1: { '2026-06-01': 'present' } })
  })
})

describe('buildSF2Data has the school days for the plain SF2 sheet', () => {
  it('June 2026 with a Saturday class', () => {
    const SY = '2026-2027'
    localStorage.setItem('almirene_subject_loads', JSON.stringify({
      Carcar: { [SY]: { basicEdSections: { 'Grade 7': [{ id: 'sec-7a', defaultName: 'Grade 7-A' }] } } },
    }))
    localStorage.setItem('almirene_attendance', JSON.stringify([
      { studentId: 's1', date: '2026-06-13', status: 'present', campusKey: 'Carcar', schoolYear: SY, sectionId: 'sec-7a' },
    ]))
    const data = buildSF2Data('Carcar', 'Grade 7', 'Grade 7-A', SY, 'June')
    expect(data.days.length).toBe(23)
    expect(data.days).toContain('2026-06-13')
  })
})
