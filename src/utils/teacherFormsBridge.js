/**
 * teacherFormsBridge.js — ALMIRENE DX
 * Data gathering + export for DepEd Teacher Forms: SF2, SF5, SF8, SF9, SF10
 */

import { GRADING_PERIODS } from '../engines/gradingEngine'
import { normaliseStatus } from '../engines/attendanceEngine'
import { SCHOOL_MONTHS } from '../config/formFieldLibrary'
import { readCampusSchoolYears, getCurrentSchoolYear, CAMPUSES } from '../config/appConfig'
import { DEFAULT_SF_MAPPINGS, SF_TEMPLATE_FILLABLE } from '../config/sfTemplateMappings'
import { fillTemplateWorkbook, downloadWorkbook, daysLeftOut, weekdayLetter, dayMark, presentPerDay } from './sfTemplateFill'
import { getSectionRoster, studentRecordFor, IN_CLASS_STATUSES } from './rosterBridge'
import { customFormsForCampus, mappingMatchesForm, normaliseCustomForm } from '../config/customForms'

const SUBMISSIONS_KEY = 'almirene_submissions'
const GRADES_KEY      = 'almirene_grades'
const ATTEND_KEY      = 'almirene_attendance'
const LOADS_KEY       = 'almirene_subject_loads'
const TEMPLATES_KEY   = 'almirene_form_templates'
const WEBSITE_KEY     = 'almirene_website_content'

// ─────────────────────────────────────────────────────────────────
export const FORM_TYPES = [
  { id:'sf1',  label:'School Form 1 (SF1)',  description:'School Register — master list of all enrolled learners with complete profile', icon:'BookOpen', color:'red',    needsMonth:false, templateKey:'sf1'  },
  { id:'sf2',  label:'School Form 2 (SF2)',  description:'Daily Attendance Report of Learners — per month',              icon:'Calendar',   color:'blue',   needsMonth:true,  templateKey:'sf2'  },
  { id:'sf5',  label:'School Form 5 (SF5)',  description:'Report on Promotion and Learning Progress & Achievement',      icon:'TrendingUp', color:'green',  needsMonth:false, templateKey:'sf5'  },
  { id:'sf8',  label:'School Form 8 (SF8)',  description:'Learner Basic Health and Nutrition Report',                    icon:'Heart',      color:'pink',   needsMonth:false, templateKey:'sf8'  },
  { id:'sf9',  label:'School Form 9 (SF9)',  description:"Learner's Progress Report Card — grades per subject",
    descriptionFor: (periodType) => `Learner's Progress Report Card — ${periodType === 'trimester' ? 'term' : 'quarterly'} grades per subject`, icon:'FileText',   color:'purple', needsMonth:false, templateKey:'sf9'  },
  { id:'sf10', label:'School Form 10 (SF10)',description:"Learner's Permanent Academic Record",                           icon:'Archive',    color:'orange', needsMonth:false, templateKey:'sf10' },
]

export const MONTHS = [
  'June','July','August','September','October','November',
  'December','January','February','March','April','May',
]

// ─────────────────────────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────────────────────────
function load(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null') } catch { return null }
}

function getSchoolInfo(campusKey) {
  const w = load(WEBSITE_KEY) || {}
  return {
    schoolName: w.schoolName || 'School Name',
    schoolId:   w.schoolId   || '',
    region:     w.region     || '',
    division:   w.division   || '',
    district:   w.district   || '',
    // Each campus owns its school year list, so "current" is that campus's current year
    schoolYear: getCurrentSchoolYear(readCampusSchoolYears(campusKey)),
  }
}

/**
 * Resolve the grading period IDs (['Q1','Q2','Q3','Q4'] or ['T1','T2','T3'])
 * configured for a specific school year — SF2/SF5/SF9/SF10 must follow
 * whatever gradingPeriodType that year was set to in Settings → School Year,
 * not assume quarterly. Falls back to quarterly if the year isn't found
 * (e.g. exporting for a year not yet in that campus's list). The list is the campus's own.
 */
function getPeriodIdsForSchoolYear(schoolYear, campusKey) {
  const periods = GRADING_PERIODS[getPeriodTypeForSchoolYear(schoolYear, campusKey)] || GRADING_PERIODS.quarterly
  return periods.map(p => p.id)
}

/** 'quarterly' or 'trimester' (three terms), as set for that school year in Settings → School Year. */
export function getPeriodTypeForSchoolYear(schoolYear, campusKey) {
  const syConfig = readCampusSchoolYears(campusKey).find(y => y.year === schoolYear)
  return syConfig?.gradingPeriodType === 'trimester' ? 'trimester' : 'quarterly'
}

/** A form's description for that school year: SF9 says term or quarterly grades to match the setting. */
export function describeForm(form, periodType) {
  return typeof form.descriptionFor === 'function' ? form.descriptionFor(periodType) : form.description
}

/**
 * 'Male' / 'female' / 'M' / 'f' → 'M' or 'F' (the DepEd forms use the letter). '' when unknown.
 * Enrollment records store the field as `gender`, the forms call it `sex`.
 */
export function normaliseSex(value) {
  const t = String(value ?? '').trim().toLowerCase()
  if (t === 'm' || t === 'male')   return 'M'
  if (t === 'f' || t === 'female') return 'F'
  return ''
}

/** Any stored birth date → 'YYYY-MM-DD' when it starts with one, otherwise the text as it is. */
function normaliseBirthdate(value) {
  const t = String(value ?? '').trim()
  return /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : t
}

/**
 * One student shape for every form, whichever store the record came from:
 *   - an enrollment submission (student.gender, student.birthDate, father.name ...)
 *   - a record in the students store (gender, birthDate at the top level)
 *   - an older flat record (sex, birthdate)
 * Both spellings of each field are read, so a form never prints a blank for data that exists.
 */
export function normaliseStudent(s) {
  const first  = s.student?.firstName  || s.firstName  || ''
  const middle = s.student?.middleName || s.middleName || ''
  const last   = s.student?.lastName   || s.lastName   || ''
  const full   = `${last}, ${first}${middle ? ' ' + middle.charAt(0) + '.' : ''}`
  return {
    id:        s.id || s.studentId,
    studentId: s.studentId || s.id,
    lrn:       s.student?.lrn || s.lrn || '',
    name:      full.trim(),
    firstName: first,
    middleName: middle,
    lastName:  last,
    sex:       normaliseSex(s.student?.sex || s.student?.gender || s.sex || s.gender),
    birthdate: normaliseBirthdate(s.student?.birthDate || s.student?.birthdate || s.birthDate || s.birthdate),
    religion:  s.student?.religion || s.religion || '',
    address:   s.student?.address  || s.address  || '',
    contactNumber: s.student?.contactNumber || s.contactNumber || s.contact || '',
    fatherName: s.father?.name || s.fatherName || '',
    motherName: s.mother?.name || s.motherName || '',
    gradeLevel: s.academic?.gradeLevel || s.enrollment?.gradeLevel || s.gradeLevel || '',
    section:   s.academic?.section || s.enrollment?.section || s.section || '',
  }
}

// ─────────────────────────────────────────────────────────────────
// DATA FUNCTIONS
// ─────────────────────────────────────────────────────────────────
/**
 * The learners of a section, from the one shared roster (rosterBridge.js: enrollment records, the
 * same data the Students page assigns). A learner's students-list record only fills in details
 * the enrollment lacks. `campusKey` is the campus name or key, as the callers pass it.
 */
export function getSectionStudents(campusKey, gradeLevel, section, schoolYear) {
  return getSectionRoster({ campus: campusKey, gradeLevel, section, schoolYear }).map(sub => {
    const fromEnrollment = normaliseStudent(sub)
    const record = studentRecordFor(sub)
    if (!record) return fromEnrollment
    const fromList = normaliseStudent(record)
    // keep the enrollment's values; fill only the blanks (never the section or grade)
    const filled = { ...fromEnrollment }
    for (const [k, v] of Object.entries(fromList)) {
      if (k === 'section' || k === 'gradeLevel' || k === 'id') continue
      if ((filled[k] === '' || filled[k] == null) && v) filled[k] = v
    }
    return filled
  })
}

/** The sections that have learners, from enrollment records (the roster's source). */
export function getAvailableSections(campusKey, schoolYear) {
  const subs = load(SUBMISSIONS_KEY) || []
  const map = new Map()
  subs.filter(s =>
    IN_CLASS_STATUSES.includes(s.status) &&
    (!campusKey  || s.campusName === campusKey || s.enrollment?.campus === campusKey || s.campusKey === campusKey) &&
    (!schoolYear || s.enrollment?.schoolYear === schoolYear)
  ).forEach(s => {
    const gradeLevel = s.enrollment?.gradeLevel || s.gradeLevel || ''
    const section = s.enrollment?.section || s.section || ''
    if (!gradeLevel || !section) return                     // a learner with no section is in no class yet
    const key = `${gradeLevel}||${section}`
    if (!map.has(key)) map.set(key, { gradeLevel, section })
  })
  return Array.from(map.values()).sort((a, b) =>
    a.gradeLevel.localeCompare(b.gradeLevel) || a.section.localeCompare(b.section)
  )
}

/**
 * The classes one teacher handles in a school year: every section of a grade they have a subject
 * load in (Basic Ed loads are per grade, shared by its sections), plus any section they advise.
 * `teacher` = { id, name, email }; a load matches on id, else on the saved name or email.
 * A teacher with no load and no advisory gets [] (never every section of the campus).
 * Subject Load stores { [campusKey]: { [schoolYear]: data } }.
 */
export function getTeacherSections(campusKey, schoolYear, teacher) {
  try {
    const data = load(LOADS_KEY)?.[campusKey]?.[schoolYear]
    if (!data || !teacher) return []
    const mine = (l) => (teacher.id && l.teacherId === teacher.id)
      || (teacher.name && l.teacherName === teacher.name)
      || (teacher.email && l.teacherEmail === teacher.email)
    const map = new Map()
    const add = (gradeLevel, section) => { if (gradeLevel && section) map.set(`${gradeLevel}||${section}`, { gradeLevel, section }) }
    const nameOf = (sec) => sec?.displayName || sec?.defaultName || ''
    ;(data.basicEdLoads || []).filter(mine).forEach(l =>
      (data.basicEdSections?.[l.gradeLevel] || []).forEach(sec => add(l.gradeLevel, nameOf(sec))))
    ;(data.basicEdAdvisers || []).filter(mine).forEach(a => {
      const sec = (data.basicEdSections?.[a.gradeLevel] || []).find(x => x.id === a.sectionId)
      add(a.gradeLevel, nameOf(sec))
    })
    ;(data.collegeLoads || []).filter(mine).forEach(l =>
      add(`${l.program} - ${l.yearLevel}`, l.sectionName || l.sectionId || ''))
    return [...map.values()].sort((a, b) =>
      a.gradeLevel.localeCompare(b.gradeLevel) || a.section.localeCompare(b.section))
  } catch { return [] }
}

/**
 * A school-year month as 'YYYY-MM': June–December are in the first year, January–May in the second.
 * ('2026-2027', 'June') → '2026-06'; ('2026-2027', 'January') → '2027-01'. '' if either is unknown.
 * Pure (exported for tests).
 */
export function monthOfSchoolYear(schoolYear, monthName) {
  const idx = MONTHS.indexOf(monthName)
  const start = parseInt(schoolYear, 10)
  if (idx < 0 || !Number.isFinite(start)) return ''
  const month = idx < 7 ? idx + 6 : idx - 6          // June (0) → 6 … December (6) → 12, January (7) → 1
  const year  = idx < 7 ? start : start + 1
  return `${year}-${String(month).padStart(2, '0')}`
}

/**
 * The school days of a month for the SF2 daily columns, as 'YYYY-MM-DD' in order: every Monday to
 * Friday, plus a Saturday only when attendance was taken that day (make-up classes after a calamity
 * or suspension). Sundays are never school days. `recordedDates` = the dates attendance was taken.
 * Pure (exported for tests).
 */
export function schoolDaysOfMonth(schoolYear, monthName, recordedDates = []) {
  const ym = monthOfSchoolYear(schoolYear, monthName)
  if (!ym) return []
  const [y, m] = ym.split('-').map(Number)
  const taken = new Set(recordedDates)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const out = []
  for (let d = 1; d <= last; d++) {
    const date = `${ym}-${String(d).padStart(2, '0')}`
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
    if ((dow >= 1 && dow <= 5) || (dow === 6 && taken.has(date))) out.push(date)
  }
  return out
}

/** A campus's name and key together, so a value saved under either one matches. */
function campusRefs(campusRef) {
  const refs = new Set([campusRef].filter(Boolean))
  try {
    const cfg = JSON.parse(localStorage.getItem('almirene_app_config') || '{}') || {}
    const c = (cfg.campuses || CAMPUSES).find(x => x.key === campusRef || x.name === campusRef)
    if (c) { refs.add(c.key); refs.add(c.name) }
  } catch { /* the given value alone */ }
  return refs
}

/**
 * The ids of a Basic Ed section in Subject Load, matched on its current or default name.
 * Attendance saves each record with the section's id (not its grade and name).
 */
export function getSectionIds(campusKey, gradeLevel, section, schoolYear) {
  const all = load(LOADS_KEY)
  if (!all || typeof all !== 'object' || Array.isArray(all) || !gradeLevel || !section) return []
  const ids = new Set()
  for (const ref of campusRefs(campusKey)) {
    for (const sec of all[ref]?.[schoolYear]?.basicEdSections?.[gradeLevel] || []) {
      if (sec?.id && (sec.displayName === section || sec.defaultName === section)) ids.add(sec.id)
    }
  }
  return [...ids]
}

/**
 * One section's attendance for one month: { [studentId]: { 'YYYY-MM-DD': status } }.
 * Records are matched by the section's id (how Attendance saves them). Older records that carry
 * the grade and section name instead still match. Dates are compared as text, so no time zone
 * can move a day into the next month.
 */
export function getAttendanceForMonth(campusKey, gradeLevel, section, schoolYear, monthName) {
  const ym = monthOfSchoolYear(schoolYear, monthName)
  return ym ? readSectionAttendance(campusKey, gradeLevel, section, schoolYear, [ym]) : {}
}

/** One section's attendance for its whole school year (June to May): { [studentId]: { date: status } }. */
export function getAttendanceForSchoolYear(campusKey, gradeLevel, section, schoolYear) {
  const months = MONTHS.map(m => monthOfSchoolYear(schoolYear, m)).filter(Boolean)
  return months.length ? readSectionAttendance(campusKey, gradeLevel, section, schoolYear, months) : {}
}

// The section's records in the given 'YYYY-MM' months, by learner and date
function readSectionAttendance(campusKey, gradeLevel, section, schoolYear, yms) {
  const records = load(ATTEND_KEY) || []
  if (!Array.isArray(records)) return {}
  const months = new Set(yms)
  const campuses = campusRefs(campusKey)
  const sectionIds = new Set(getSectionIds(campusKey, gradeLevel, section, schoolYear))
  const byStudent = {}
  for (const r of records) {
    if (!r || !months.has(String(r.date || '').slice(0, 7))) continue
    if (campusKey && r.campusKey && !campuses.has(r.campusKey)) continue
    if (schoolYear && r.schoolYear && r.schoolYear !== schoolYear) continue
    if (!(sectionIds.has(r.sectionId) || (!!gradeLevel && r.gradeLevel === gradeLevel && r.section === section))) continue
    if (!byStudent[r.studentId]) byStudent[r.studentId] = {}
    byStudent[r.studentId][r.date] = normaliseStatus(r.status)   // an old 'excused' reads as present
  }
  return byStudent
}

/**
 * Attendance month by month for a school year, for report cards: the section's school days per month
 * (days attendance was taken) and each learner's days present (late counts) and absent. A month with
 * no school days gives '' (a report card leaves months still to come blank). Pure (exported for tests).
 *   → { cells: { schoolDays_jun, …, schoolDaysTotal }, byLearner(id) → { present_jun, absent_jun, …, presentTotal, absentTotal } }
 */
export function monthlyAttendance(byStudent, schoolYear) {
  const months = SCHOOL_MONTHS.map(([k, label]) => ({ k, ym: monthOfSchoolYear(schoolYear, label) }))
  const taken = new Set(Object.values(byStudent).flatMap(byDate => Object.keys(byDate)))
  const daysIn = (ym) => [...taken].filter(d => d.slice(0, 7) === ym).length
  const cells = {}
  let total = 0
  for (const { k, ym } of months) { const n = ym ? daysIn(ym) : 0; cells[`schoolDays_${k}`] = n || ''; total += n }
  cells.schoolDaysTotal = total || ''
  const byLearner = (id, altId) => {
    const rec = byStudent[id] || (altId ? byStudent[altId] : null) || {}
    const out = {}
    let present = 0, absent = 0
    for (const { k, ym } of months) {
      if (!cells[`schoolDays_${k}`]) { out[`present_${k}`] = ''; out[`absent_${k}`] = ''; continue }
      const statuses = Object.entries(rec).filter(([d]) => d.slice(0, 7) === ym).map(([, st]) => st)
      const p = statuses.filter(st => st === 'present' || st === 'late').length
      const a = statuses.filter(st => st === 'absent').length
      out[`present_${k}`] = p; out[`absent_${k}`] = a
      present += p; absent += a
    }
    out.presentTotal = total ? present : ''
    out.absentTotal  = total ? absent : ''
    return out
  }
  return { cells, byLearner }
}

/**
 * A learner's grades table: { [subject]: { p1, p2, p3, p4, final, remarks } }. Periods go by position
 * (p1 = Q1 or T1 …). Final = the rounded average of the periods graded so far; Remarks = Passed (75 and
 * up) or Failed. Subjects are the grade's subjects from Subject Load, then any other subject the
 * learner has grades in. Pure (exported for tests).
 */
export function learnerGradeTable(grades, subjects, periodIds) {
  const all = [...subjects]
  for (const g of grades) if (g.subjectName && !all.includes(g.subjectName)) all.push(g.subjectName)
  const table = {}
  for (const sub of all) {
    const row = {}
    const vals = []
    periodIds.forEach((p, i) => {
      // the latest record wins if a period was saved more than once
      const rec = grades.filter(g => g.subjectName === sub && g.period === p)
        .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))[0]
      const v = typeof rec?.transmuted === 'number' ? rec.transmuted : ''
      row[`p${i + 1}`] = v
      if (v !== '') vals.push(v)
    })
    row.final = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : ''
    row.remarks = row.final === '' ? '' : row.final >= 75 ? 'Passed' : 'Failed'
    table[sub] = row
  }
  return table
}

/**
 * The grades School Forms show: submitted by the teacher, approved, or posted after a grade change.
 * Drafts never appear. (No screen approves grades yet; once one does, this can become approved and
 * posted only.)
 */
export const FORM_GRADE_STATUSES = ['submitted', 'approved', 'posted']

/**
 * A section's grades for a school year. The e-Class Record saves each grade with the section's id
 * (not its grade and name), so grades are matched by the section's id; older records that carry the
 * grade and section name still match.
 */
export function getGradesForSection(campusKey, gradeLevel, section, schoolYear) {
  const grades = load(GRADES_KEY) || []
  if (!Array.isArray(grades)) return []
  const statuses = new Set(FORM_GRADE_STATUSES)
  const campuses = campusRefs(campusKey)
  const sectionIds = new Set(getSectionIds(campusKey, gradeLevel, section, schoolYear))
  return grades.filter(g =>
    g && statuses.has(g.status) &&
    (!campusKey  || !g.campusKey  || campuses.has(g.campusKey)) &&
    (!schoolYear || !g.schoolYear || g.schoolYear === schoolYear) &&
    (sectionIds.has(g.sectionId) || (!!gradeLevel && g.gradeLevel === gradeLevel && g.section === section))
  )
}

/**
 * The subjects a template file can show: those of its grade levels in Subject Load for the school
 * year (every grade's when the file is for all grade levels), in Subject Load order.
 */
export function getSubjectsForGrades(campusKey, gradeLevels = [], schoolYear = getCurrentSchoolYear(campusKey)) {
  const all = load(LOADS_KEY)
  if (!all || typeof all !== 'object' || Array.isArray(all)) return []
  const refs = campusKey ? [...campusRefs(campusKey)] : Object.keys(all)
  const grades = new Set(gradeLevels)
  const out = []
  for (const ref of refs) {
    const bySubject = all[ref]?.[schoolYear]?.basicEdSubjects || {}
    for (const [grade, subs] of Object.entries(bySubject)) {
      if (grades.size && !grades.has(grade)) continue
      for (const sub of subs || []) if (sub && !out.includes(sub)) out.push(sub)
    }
  }
  return out
}

/**
 * The subjects of a section's grade, in the order Subject Load lists them (Basic Ed subjects are per
 * grade, shared by its sections, so `section` does not narrow them). Subject Load stores
 * { [campusKey]: { [schoolYear]: { basicEdSubjects: { [grade]: string[] }, basicEdLoads: [...] } } };
 * a subject that has a load but is missing from the grade's list is added at the end.
 */
export function getSubjectsForSection(campusKey, gradeLevel, section, schoolYear) {
  const all = load(LOADS_KEY)
  if (!all || typeof all !== 'object' || Array.isArray(all) || !gradeLevel) return []
  const out = []
  const add = (s) => { if (s && !out.includes(s)) out.push(s) }
  for (const ref of campusRefs(campusKey)) {
    const data = all[ref]?.[schoolYear]
    if (!data) continue
    ;(data.basicEdSubjects?.[gradeLevel] || []).forEach(add)
    ;(data.basicEdLoads || []).filter(l => l.gradeLevel === gradeLevel).forEach(l => add(l.subject))
  }
  return out
}

// ─────────────────────────────────────────────────────────────────
// BUILD DATA
// ─────────────────────────────────────────────────────────────────

/** Age as of the 1st Friday of June of the school year (approximated as June 7, DepEd standard); '' if unknown. */
function ageOnFirstFridayOfJune(birthdate, schoolYear) {
  if (!birthdate) return ''
  const bday = new Date(birthdate)
  if (isNaN(bday)) return ''
  const refDate = new Date(parseInt(schoolYear), 5, 7)
  return Math.floor((refDate - bday) / (365.25 * 24 * 60 * 60 * 1000))
}

/** 'YYYY-MM-DD' → 'MM/DD/YYYY' (the DepEd forms' format); anything else as it is. */
function formatFormDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''))
  return m ? `${m[2]}/${m[3]}/${m[1]}` : String(value || '')
}

export function buildSF1Data(campusKey, gradeLevel, section, schoolYear) {
  const info     = getSchoolInfo(campusKey)
  const students = getSectionStudents(campusKey, gradeLevel, section, schoolYear)

  return {
    header: {
      schoolName: info.schoolName,
      schoolId:   info.schoolId,
      region:     info.region,
      division:   info.division,
      district:   info.district,
      schoolYear,
      gradeLevel,
      section,
    },
    students: students.map(s => {
      const age = ageOnFirstFridayOfJune(s.birthdate, schoolYear)
      return {
        lrn:          s.lrn || '',
        name:         s.name,
        sex:          s.sex || '',
        birthdate:    s.birthdate || '',
        age:          age || '',
        ipGroup:      s.ipGroup      || '',  // ethnic/IP group
        religion:     s.religion     || '',
        // Address fields
        houseStreet:  s.houseStreet  || s.address || '',
        barangay:     s.barangay     || '',
        municipality: s.municipality || '',
        province:     s.province     || '',
        // Parents / Guardian
        fatherName:   s.fatherName   || '',
        motherName:   s.motherName   || '',
        guardianName: s.guardianName || '',
        guardianRelationship: s.guardianRelationship || '',
        contactNumber: s.contactNumber || s.contact || '',
        remarks:       '',
      }
    }),
  }
}

export function buildSF2Data(campusKey, gradeLevel, section, schoolYear, monthName) {
  const info       = getSchoolInfo(campusKey)
  const students   = getSectionStudents(campusKey, gradeLevel, section, schoolYear)
  const attendance = getAttendanceForMonth(campusKey, gradeLevel, section, schoolYear, monthName)
  const taken      = [...new Set(Object.values(attendance).flatMap(byDate => Object.keys(byDate)))]
  return {
    header: { schoolName: info.schoolName, schoolId: info.schoolId, schoolYear, gradeLevel, section, month: monthName },
    days: schoolDaysOfMonth(schoolYear, monthName, taken),
    students: students.map(s => {
      const atRec = attendance[s.id] || attendance[s.studentId] || {}
      return {
        lrn: s.lrn, name: s.name, sex: s.sex, attendance: atRec,
        totalAbsent: Object.values(atRec).filter(v => v === 'absent').length,
        totalTardy:  Object.values(atRec).filter(v => v === 'late').length,
      }
    }),
  }
}

/**
 * A learner's year-end result from their posted grades: general average of the last grading period
 * (or Finals), PROMOTED / RETAINED, and the learning areas below 75. Used by SF5 and the form context.
 */
function summariseGrades(student, grades, lastPeriod) {
  const stuGrades = grades.filter(g => g.studentId === student.id || g.studentId === student.studentId)
  const last = stuGrades.filter(g => g.period === lastPeriod || g.period === 'Finals')
  const gwaRaw = last.length ? last.reduce((sum, g) => sum + (g.transmuted || 0), 0) / last.length : null
  const gwa = gwaRaw ? Math.round(gwaRaw) : null
  const failedAreas = last.filter(g => g.transmuted < 75).map(g => g.subjectName).join(', ')
  return { gwa, action: gwa === null ? 'N/A' : gwa >= 75 ? 'PROMOTED' : 'RETAINED', failedAreas: failedAreas || '' }
}

export function buildSF5Data(campusKey, gradeLevel, section, schoolYear) {
  const info       = getSchoolInfo(campusKey)
  const students   = getSectionStudents(campusKey, gradeLevel, section, schoolYear)
  const grades     = getGradesForSection(campusKey, gradeLevel, section, schoolYear)
  const lastPeriod = getPeriodIdsForSchoolYear(schoolYear, campusKey).slice(-1)[0] || 'Q4'
  return {
    header: { schoolName: info.schoolName, schoolId: info.schoolId, region: info.region, division: info.division, district: info.district, schoolYear, gradeLevel, section },
    students: students.map(s => ({ lrn: s.lrn, name: s.name, sex: s.sex, ...summariseGrades(s, grades, lastPeriod) })),
  }
}

export function buildSF8Data(campusKey, gradeLevel, section, schoolYear) {
  const info     = getSchoolInfo(campusKey)
  const students = getSectionStudents(campusKey, gradeLevel, section, schoolYear)
  return {
    header: { schoolName: info.schoolName, schoolId: info.schoolId, schoolYear, gradeLevel, section },
    students: students.map(s => ({ lrn: s.lrn, name: s.name, sex: s.sex, birthdate: s.birthdate, height: '', weight: '', bmi: '', remarks: '' })),
  }
}

export function buildSF9Data(campusKey, gradeLevel, section, schoolYear) {
  const info     = getSchoolInfo(campusKey)
  const students = getSectionStudents(campusKey, gradeLevel, section, schoolYear)
  const grades   = getGradesForSection(campusKey, gradeLevel, section, schoolYear)
  const subjects = getSubjectsForSection(campusKey, gradeLevel, section, schoolYear)
  const periods  = getPeriodIdsForSchoolYear(schoolYear, campusKey)
  return {
    header: { schoolName: info.schoolName, schoolId: info.schoolId, schoolYear, gradeLevel, section },
    subjects,
    periods,
    students: students.map(s => {
      const stuGrades = grades.filter(g => g.studentId === s.id || g.studentId === s.studentId)
      const gradeMap  = {}
      subjects.forEach(sub => {
        gradeMap[sub] = {}
        periods.forEach(p => {
          const rec = stuGrades.find(g => g.subjectName === sub && g.period === p)
          gradeMap[sub][p] = rec?.transmuted ?? ''
        })
        const vals = periods.map(p => gradeMap[sub][p]).filter(v => v !== '')
        gradeMap[sub]['Final'] = vals.length ? Math.round(vals.reduce((a,b) => a+b, 0) / vals.length) : ''
      })
      return { lrn: s.lrn, name: s.name, sex: s.sex, grades: gradeMap }
    }),
  }
}

export function buildSF10Data(campusKey, gradeLevel, section, schoolYear) {
  const info       = getSchoolInfo(campusKey)
  const students   = getSectionStudents(campusKey, gradeLevel, section, schoolYear)
  const grades     = getGradesForSection(campusKey, gradeLevel, section, schoolYear)
  const subjects   = getSubjectsForSection(campusKey, gradeLevel, section, schoolYear)
  const lastPeriod = getPeriodIdsForSchoolYear(schoolYear, campusKey).slice(-1)[0] || 'Q4'
  return {
    header: { schoolName: info.schoolName, schoolId: info.schoolId, schoolYear, gradeLevel, section },
    subjects,
    students: students.map(s => {
      const stuGrades = grades.filter(g => g.studentId === s.id || g.studentId === s.studentId)
      const gradeMap  = {}
      subjects.forEach(sub => {
        const q4 = stuGrades.find(g => g.subjectName === sub && (g.period===lastPeriod||g.period==='Finals'))
        gradeMap[sub] = q4?.transmuted ?? ''
      })
      const finals = Object.values(gradeMap).filter(v => v !== '')
      const gwa = finals.length ? Math.round(finals.reduce((a,b) => a+b, 0) / finals.length) : ''
      return { lrn: s.lrn, name: s.name, sex: s.sex, birthdate: s.birthdate, grades: gradeMap, gwa }
    }),
  }
}

// ─────────────────────────────────────────────────────────────────
// EXCEL HELPERS
// ─────────────────────────────────────────────────────────────────
function setCell(ws, addr, value, opts = {}) {
  ws[addr] = {
    t: typeof value === 'number' ? 'n' : 's',
    v: value,
    s: {
      font:      { bold: opts.bold, sz: opts.sz || 10, name: 'Arial', color: opts.fontColor ? { rgb: opts.fontColor } : undefined },
      fill:      opts.fill ? { fgColor: { rgb: opts.fill }, patternType: 'solid' } : undefined,
      alignment: { horizontal: opts.align || 'left', vertical: 'center', wrapText: opts.wrap },
      border:    opts.border ? {
        top: { style:'thin', color:{rgb:'AAAAAA'} }, bottom: { style:'thin', color:{rgb:'AAAAAA'} },
        left: { style:'thin', color:{rgb:'AAAAAA'} }, right: { style:'thin', color:{rgb:'AAAAAA'} },
      } : undefined,
    }
  }
}

const HEADER_FILL = '1A3A6B'
const COL = (c) => c < 26 ? String.fromCharCode(65+c) : 'A' + String.fromCharCode(65+c-26)

function addHeaderRow(ws, cols, rowNum) {
  cols.forEach((h, i) => {
    setCell(ws, `${COL(i)}${rowNum}`, h, { bold: true, align: 'center', fill: HEADER_FILL, fontColor: 'FFFFFF', border: true })
  })
}

/**
 * The SF2 sheet ALMIRENE makes when the campus has no SF2 file uploaded: one column per school day
 * (the date and weekday letter on rows 4–5), x for absent and L for late, boys then girls, each with
 * a TOTAL per day row (learners present), then the combined total. Learners with no sex recorded are
 * listed last, under their own heading, so nobody is left off.
 */
function buildSF2Sheet(data) {
  const { header, students } = data
  const days = data.days || []
  const marks = { absentMark: 'x', lateMark: 'L' }
  const ws = {}
  setCell(ws, 'A1', 'School Form 2 (SF2) Daily Attendance Report of Learners', { bold: true, sz: 12 })
  setCell(ws, 'A2', `School: ${header.schoolName}  |  ID: ${header.schoolId}  |  SY: ${header.schoolYear}  |  Grade: ${header.gradeLevel}  |  Section: ${header.section}  |  Month: ${header.month}`)
  const DAY0 = 4                                     // first day column (E)
  const afterDays = DAY0 + days.length               // Absent, Tardy, Remarks follow the days
  const lastCol = afterDays + 2
  // Header: day numbers on row 4, weekday letters on row 5
  addHeaderRow(ws, ['No.', "Learner's Name", 'LRN', 'Sex'], 4)
  addHeaderRow(ws, ['', '', '', ''], 5)
  days.forEach((d, i) => {
    setCell(ws, `${COL(DAY0 + i)}4`, Number(d.slice(8, 10)), { bold: true, align: 'center', fill: HEADER_FILL, fontColor: 'FFFFFF', border: true })
    setCell(ws, `${COL(DAY0 + i)}5`, weekdayLetter(d), { bold: true, align: 'center', fill: HEADER_FILL, fontColor: 'FFFFFF', border: true })
  })
  ;['Absent', 'Tardy', 'Remarks'].forEach((h, i) => {
    setCell(ws, `${COL(afterDays + i)}4`, h, { bold: true, align: 'center', fill: HEADER_FILL, fontColor: 'FFFFFF', border: true })
    setCell(ws, `${COL(afterDays + i)}5`, '', { fill: HEADER_FILL, border: true })
  })

  let r = 6
  const learnerRow = (s, no) => {
    setCell(ws, `A${r}`, no, { align: 'center', border: true })
    setCell(ws, `B${r}`, s.name, { border: true })
    setCell(ws, `C${r}`, s.lrn || '', { border: true })
    setCell(ws, `D${r}`, s.sex || '', { align: 'center', border: true })
    days.forEach((d, i) => setCell(ws, `${COL(DAY0 + i)}${r}`, dayMark(marks, s.attendance?.[d]) || '', { align: 'center', border: true }))
    setCell(ws, `${COL(afterDays)}${r}`, s.totalAbsent || 0, { align: 'center', border: true })
    setCell(ws, `${COL(afterDays + 1)}${r}`, s.totalTardy || 0, { align: 'center', border: true })
    setCell(ws, `${COL(afterDays + 2)}${r}`, '', { border: true })
    r++
  }
  const totalRow = (label, rows) => {
    setCell(ws, `B${r}`, label, { bold: true, border: true })
    ;['A', 'C', 'D'].forEach(c => setCell(ws, `${c}${r}`, '', { border: true }))
    presentPerDay(days, rows).forEach((n, i) => setCell(ws, `${COL(DAY0 + i)}${r}`, n, { bold: true, align: 'center', border: true }))
    for (let i = 0; i < 3; i++) setCell(ws, `${COL(afterDays + i)}${r}`, '', { border: true })
    r++
  }
  const boys = students.filter(s => s.sex === 'M'), girls = students.filter(s => s.sex === 'F')
  const others = students.filter(s => s.sex !== 'M' && s.sex !== 'F')
  boys.forEach((s, i) => learnerRow(s, i + 1))
  totalRow('MALE | TOTAL per day', boys)
  girls.forEach((s, i) => learnerRow(s, i + 1))
  totalRow('FEMALE | TOTAL per day', girls)
  if (others.length) {
    setCell(ws, `B${r}`, 'No sex recorded', { bold: true }); r++
    others.forEach((s, i) => learnerRow(s, i + 1))
  }
  totalRow('Combined TOTAL per day', students)

  ws['!ref'] = `A1:${COL(lastCol)}${r - 1}`
  ws['!cols'] = [{ wch:4 },{ wch:32 },{ wch:14 },{ wch:4 },...Array(days.length).fill({ wch:4 }),{ wch:7 },{ wch:7 },{ wch:20 }]
  return ws
}

function buildSF5Sheet(data) {
  const { header, students } = data
  const ws = {}
  setCell(ws, 'A1', 'School Form 5 (SF5) Report on Promotion and Learning Progress & Achievement', { bold:true, sz:12 })
  setCell(ws, 'A2', `School: ${header.schoolName}  |  SY: ${header.schoolYear}  |  Grade: ${header.gradeLevel}  |  Section: ${header.section}`)
  addHeaderRow(ws, ['No.','LRN',"Learner's Name",'Sex','General Average','Action Taken','Failed Learning Areas'], 4)
  students.forEach((s, i) => {
    const r = i + 5
    setCell(ws, `A${r}`, i+1, { align:'center', border:true })
    setCell(ws, `B${r}`, s.lrn || '', { border:true })
    setCell(ws, `C${r}`, s.name, { border:true })
    setCell(ws, `D${r}`, s.sex || '', { align:'center', border:true })
    setCell(ws, `E${r}`, s.gwa !== null && s.gwa !== undefined ? s.gwa : '', { align:'center', border:true })
    setCell(ws, `F${r}`, s.action, { align:'center', border:true })
    setCell(ws, `G${r}`, s.failedAreas || '', { border:true })
  })
  ws['!ref'] = `A1:G${students.length+4}`
  ws['!cols'] = [{ wch:4 },{ wch:14 },{ wch:32 },{ wch:4 },{ wch:8 },{ wch:12 },{ wch:40 }]
  return ws
}

function buildSF8Sheet(data) {
  const { header, students } = data
  const ws = {}
  setCell(ws, 'A1', 'School Form 8 (SF8) Learner Basic Health and Nutrition Report', { bold:true, sz:12 })
  setCell(ws, 'A2', `School: ${header.schoolName}  |  SY: ${header.schoolYear}  |  Grade: ${header.gradeLevel}  |  Section: ${header.section}`)
  addHeaderRow(ws, ['No.','LRN',"Learner's Name",'Sex','Birthdate','Height (cm)','Weight (kg)','BMI','Nutritional Status','Remarks'], 4)
  students.forEach((s, i) => {
    const r = i + 5
    setCell(ws, `A${r}`, i+1, { align:'center', border:true })
    setCell(ws, `B${r}`, s.lrn || '', { border:true })
    setCell(ws, `C${r}`, s.name, { border:true })
    setCell(ws, `D${r}`, s.sex || '', { align:'center', border:true })
    setCell(ws, `E${r}`, s.birthdate || '', { border:true })
    for (let c = 5; c < 10; c++) setCell(ws, `${COL(c)}${r}`, '', { align:'center', border:true })
  })
  ws['!ref'] = `A1:J${students.length+4}`
  ws['!cols'] = [{ wch:4 },{ wch:14 },{ wch:32 },{ wch:4 },{ wch:12 },{ wch:10 },{ wch:10 },{ wch:8 },{ wch:16 },{ wch:20 }]
  return ws
}

function buildSF9Sheet(data) {
  const { header, subjects, students } = data
  const ws = {}
  const periods = [...(data.periods || ['Q1','Q2','Q3','Q4']), 'Final']
  setCell(ws, 'A1', "School Form 9 (SF9) Learner's Progress Report Card", { bold:true, sz:12 })
  setCell(ws, 'A2', `School: ${header.schoolName}  |  SY: ${header.schoolYear}  |  Grade: ${header.gradeLevel}  |  Section: ${header.section}`)
  let col = 0
  for (const h of ['No.','LRN',"Learner's Name",'Sex']) {
    setCell(ws, `${COL(col)}4`, h, { bold:true, align:'center', fill:HEADER_FILL, fontColor:'FFFFFF', border:true })
    col++
  }
  subjects.forEach(sub => {
    periods.forEach(p => {
      setCell(ws, `${COL(col)}4`, `${sub.substring(0,10)} ${p}`, { bold:true, align:'center', fill:HEADER_FILL, fontColor:'FFFFFF', border:true, wrap:true })
      col++
    })
  })
  students.forEach((s, i) => {
    const r = i + 5
    let c = 0
    setCell(ws, `${COL(c++)}${r}`, i+1, { align:'center', border:true })
    setCell(ws, `${COL(c++)}${r}`, s.lrn || '', { border:true })
    setCell(ws, `${COL(c++)}${r}`, s.name, { border:true })
    setCell(ws, `${COL(c++)}${r}`, s.sex || '', { align:'center', border:true })
    subjects.forEach(sub => {
      periods.forEach(p => {
        const val = s.grades?.[sub]?.[p] ?? ''
        setCell(ws, `${COL(c++)}${r}`, val, { align:'center', border:true })
      })
    })
  })
  ws['!ref'] = `A1:${COL(col-1)}${students.length+4}`
  ws['!cols'] = [{ wch:4 },{ wch:14 },{ wch:32 },{ wch:4 },...subjects.flatMap(() => Array(periods.length).fill({ wch:7 }))]
  return ws
}

function buildSF10Sheet(data) {
  const { header, subjects, students } = data
  const ws = {}
  setCell(ws, 'A1', "School Form 10 (SF10) Learner's Permanent Academic Record", { bold:true, sz:12 })
  setCell(ws, 'A2', `School: ${header.schoolName}  |  SY: ${header.schoolYear}  |  Grade: ${header.gradeLevel}  |  Section: ${header.section}`)
  let col = 0
  for (const h of ['No.','LRN',"Learner's Name",'Sex','Birthdate']) {
    setCell(ws, `${COL(col)}4`, h, { bold:true, align:'center', fill:HEADER_FILL, fontColor:'FFFFFF', border:true })
    col++
  }
  subjects.forEach(sub => {
    setCell(ws, `${COL(col)}4`, sub, { bold:true, align:'center', fill:HEADER_FILL, fontColor:'FFFFFF', border:true, wrap:true })
    col++
  })
  setCell(ws, `${COL(col)}4`, 'GWA', { bold:true, align:'center', fill:HEADER_FILL, fontColor:'FFFFFF', border:true })
  students.forEach((s, i) => {
    const r = i + 5
    let c = 0
    setCell(ws, `${COL(c++)}${r}`, i+1, { align:'center', border:true })
    setCell(ws, `${COL(c++)}${r}`, s.lrn || '', { border:true })
    setCell(ws, `${COL(c++)}${r}`, s.name, { border:true })
    setCell(ws, `${COL(c++)}${r}`, s.sex || '', { align:'center', border:true })
    setCell(ws, `${COL(c++)}${r}`, s.birthdate || '', { border:true })
    subjects.forEach(sub => setCell(ws, `${COL(c++)}${r}`, s.grades?.[sub] ?? '', { align:'center', border:true }))
    setCell(ws, `${COL(c)}${r}`, s.gwa || '', { align:'center', bold:true, border:true })
  })
  ws['!ref'] = `A1:${COL(col)}${students.length+4}`
  ws['!cols'] = [{ wch:4 },{ wch:14 },{ wch:32 },{ wch:4 },{ wch:12 },...subjects.map(() => ({ wch:8 })),{ wch:6 }]
  return ws
}

// ─────────────────────────────────────────────────────────────────
// TEMPLATE FILL (the school's own Excel template, filled by sfTemplateFill.js with ExcelJS)
// ─────────────────────────────────────────────────────────────────
const byName = (a, b) => String(a.name).localeCompare(String(b.name))

/**
 * Every value in the form field library (config/formFieldLibrary.js) for one section: the header
 * values and one row per learner. Any form, built-in or custom, is filled from this, so a form
 * never needs data code of its own. `month` is the month chosen on Teacher Forms (attendance).
 * Returns { cells, learners } with learners alphabetical.
 */
export function buildFormContext(campusKey, gradeLevel, section, schoolYear, { month = '', campusName = '' } = {}) {
  const info       = getSchoolInfo(campusKey)
  const students   = [...getSectionStudents(campusKey, gradeLevel, section, schoolYear)].sort(byName)
  const attendance = month ? getAttendanceForMonth(campusKey, gradeLevel, section, schoolYear, month) : {}
  const grades     = getGradesForSection(campusKey, gradeLevel, section, schoolYear)
  const periodIds  = getPeriodIdsForSchoolYear(schoolYear, campusKey)
  const lastPeriod = periodIds.slice(-1)[0] || 'Q4'
  const subjects   = getSubjectsForSection(campusKey, gradeLevel, section, schoolYear)
  const byMonth    = monthlyAttendance(getAttendanceForSchoolYear(campusKey, gradeLevel, section, schoolYear), schoolYear)
  const today      = new Date()
  // The dates attendance was taken for the section, and the school days the daily columns show
  const taken = [...new Set(Object.values(attendance).flatMap(byDate => Object.keys(byDate)))].sort()
  const days  = month ? schoolDaysOfMonth(schoolYear, month, taken) : []
  const learners = students.map(s => {
    const atRec = attendance[s.id] || attendance[s.studentId] || {}
    return {
      attendance: atRec,
      totalPresent: Object.values(atRec).filter(v => v === 'present' || v === 'late').length,
      lrn: s.lrn || '', studentId: s.studentId || '', name: s.name, nameUpper: String(s.name || '').toUpperCase(),
      lastName: s.lastName || '', firstName: s.firstName || '', middleName: s.middleName || '',
      sex: s.sex || '', birthdate: formatFormDate(s.birthdate), age: ageOnFirstFridayOfJune(s.birthdate, schoolYear),
      religion: s.religion || '', address: s.address || '', contactNumber: s.contactNumber || '',
      fatherName: s.fatherName || '', motherName: s.motherName || '',
      totalAbsent: Object.values(atRec).filter(v => v === 'absent').length,
      totalTardy:  Object.values(atRec).filter(v => v === 'late').length,
      ...summariseGrades(s, grades, lastPeriod),
      ...byMonth.byLearner(s.id, s.studentId),
      // a grades table (one row per subject), filled on one-per-learner forms such as SF9
      grades: learnerGradeTable(grades.filter(g => g.studentId === s.id || g.studentId === s.studentId), subjects, periodIds),
    }
  })
  const male = learners.filter(l => l.sex === 'M').length
  const female = learners.filter(l => l.sex === 'F').length
  return {
    cells: {
      schoolName: info.schoolName, schoolId: info.schoolId, region: info.region, division: info.division,
      district: info.district, campusName: campusName || campusKey || '', schoolYear, gradeLevel, section, month,
      learnerCount: learners.length, maleCount: male, femaleCount: female,
      dateToday: formatFormDate(today.toISOString().slice(0, 10)),
      // days of classes: the Monday–Saturday dates attendance was actually taken
      schoolDays: month ? taken.filter(d => days.includes(d)).length : '',
      ...byMonth.cells,
    },
    learners,
    days,
  }
}

/**
 * The lists a mapping can ask for, numbered 1, 2, 3 … within each list:
 *   all    — every learner
 *   male / female — boys and girls; learners with no sex recorded fit neither and are counted
 */
export function formLists(learners) {
  const number = (rows) => rows.map((r, i) => ({ ...r, rowNo: i + 1 }))
  const male = learners.filter(l => l.sex === 'M'), female = learners.filter(l => l.sex === 'F')
  return {
    lists: { all: number(learners), male: number(male), female: number(female) },
    unplaced: learners.length - male.length - female.length,
  }
}

/**
 * Fill the campus's uploaded template for a form and download it. Uses the mapping saved with the
 * template, or the ready-made one for the DepEd layout. Returns a note for the teacher, or ''.
 */
async function exportFromTemplate(formId, tmpl, context, fileName) {
  const mapping = tmpl.mapping || DEFAULT_SF_MAPPINGS[formId]
  const { lists, unplaced } = formLists(context.learners)
  const { workbook } = await fillTemplateWorkbook(tmpl.fileData, mapping, { cells: context.cells, lists, days: context.days })
  await downloadWorkbook(workbook, fileName)
  const notes = []
  // learners with no sex recorded are only missing when the form splits boys and girls
  const splits = (mapping.lists || []).some(l => l.key === 'male' || l.key === 'female')
  if (splits && unplaced) notes.push(`${unplaced} learner${unplaced === 1 ? ' has' : 's have'} no sex recorded, so ${unplaced === 1 ? 'is' : 'are'} not on the form.`)
  const cut = daysLeftOut(mapping.days, context.days)
  if (cut) notes.push(`${cut} school day${cut === 1 ? '' : 's'} did not fit the form's day columns, so ${cut === 1 ? 'it is' : 'they are'} not on the form.`)
  return notes.join(' ')
}

// ─────────────────────────────────────────────────────────────────
// EXPORTS
// ─────────────────────────────────────────────────────────────────
// ── Template files ───────────────────────────────────────────────
// A form can have several files, each for some grade levels (DepEd's SF9 has a Kinder, a Grade 1,
// a Grades 4–10 and an SHS version …). Saved in almirene_form_templates as
//   { id, type, campusKey?, campus?, gradeLevels: ['Grade 4', …] | [] (= every grade),
//     fileName, fileSize, fileData, mapping?, uploadedAt, uploadedBy }
// A campus's own files come first; a file saved with no campus is shared by every campus.

/** The grade levels a template file is for; [] means every grade level. */
export function templateGrades(t) {
  return Array.isArray(t?.gradeLevels) ? t.gradeLevels.filter(Boolean) : []
}

/** A template's id; older uploads saved without one get a stable id from what they have. */
export function templateId(t) {
  return t?.id || `tpl_${t?.type || 'form'}_${t?.campusKey || 'shared'}_${t?.uploadedAt || '0'}`
}

/**
 * The file to use for a form, a campus and a grade. Exact grade match (===) first, then a file for
 * every grade; the campus's own files before shared ones. With no grade given, a file for every grade,
 * else the first file. null when none fits. Pure (exported for tests).
 */
export function pickTemplate(templates, type, campus, gradeLevel = '') {
  const ofType = (templates || []).filter(t => t?.type === type)
  const own    = ofType.filter(t => campus && (t.campusKey === campus || t.campus === campus))
  const shared = ofType.filter(t => !t.campusKey && !t.campus)
  const fits = (rows) => (gradeLevel
    ? rows.find(t => templateGrades(t).includes(gradeLevel)) || rows.find(t => !templateGrades(t).length)
    : rows.find(t => !templateGrades(t).length) || rows[0]) || null
  return fits(own) || fits(shared)
}

/**
 * Grade levels claimed by more than one file of the same form, and whether more than one file is
 * for every grade. Settings shows these as a warning. Pure (exported for tests).
 */
export function templateGradeOverlaps(rows = []) {
  const count = new Map()
  let allGrades = 0
  for (const t of rows) {
    const g = templateGrades(t)
    if (!g.length) allGrades++
    for (const grade of new Set(g)) count.set(grade, (count.get(grade) || 0) + 1)
  }
  return { grades: [...count].filter(([, n]) => n > 1).map(([g]) => g), allTwice: allGrades > 1 }
}

// Callers pass the campus key or the campus name, so a template saved with either matches
function getFormTemplate(formType, campusKey, gradeLevel = '') {
  return pickTemplate(getFormTemplates(), formType, campusKey, gradeLevel)
}


// Only these forms have their uploaded template filled (see exportFromTemplate). For the others the
// generated sheet is exported, so an uploaded file is never sent out empty.
const TEMPLATE_FILLABLE = new Set(SF_TEMPLATE_FILLABLE)

// The campus's template for a form, or null. Settings saves the uploaded file as `fileData`;
// older uploads used `data`, so both are read.
function getUsableTemplate(formType, campusKey, gradeLevel = '') {
  if (!TEMPLATE_FILLABLE.has(formType)) return null
  const tmpl = getFormTemplate(formType, campusKey, gradeLevel)
  const fileData = tmpl?.fileData || tmpl?.data
  return fileData && String(fileData).includes('base64,') ? { ...tmpl, fileData } : null
}


function buildSF1Sheet(data) {
  const { header, students } = data
  const ws = {}
  setCell(ws, 'A1', 'School Form 1 (SF1) School Register', { bold:true, sz:12 })
  setCell(ws, 'A2', `Region: ${header.region}  |  Division: ${header.division}  |  District: ${header.district}  |  School ID: ${header.schoolId}`)
  setCell(ws, 'A3', `School Name: ${header.schoolName}  |  SY: ${header.schoolYear}  |  Grade: ${header.gradeLevel}  |  Section: ${header.section}`)

  const headers = [
    'No.', 'LRN', "Learner's Name (Last, First, Middle)", 'Sex', 'Birthdate (mm/dd/yyyy)',
    'Age (as of June)', 'IP/Ethnic Group', 'Religion',
    'House # / Street / Sitio / Purok', 'Barangay', 'Municipality / City', 'Province',
    "Father's Name (Last, First, Middle)", "Mother's Maiden Name (Last, First, Middle)",
    'Guardian (if not parent)', 'Relationship', 'Contact Number', 'Remarks'
  ]
  headers.forEach((h, i) => {
    setCell(ws, `${COL(i)}5`, h, { bold:true, align:'center', fill:HEADER_FILL, fontColor:'FFFFFF', border:true, wrap:true, sz:8 })
  })
  students.forEach((s, i) => {
    const r = i + 6
    setCell(ws, `A${r}`, i+1,                     { align:'center', border:true })
    setCell(ws, `B${r}`, s.lrn,                   { border:true })
    setCell(ws, `C${r}`, s.name,                  { border:true })
    setCell(ws, `D${r}`, s.sex,                   { align:'center', border:true })
    setCell(ws, `E${r}`, s.birthdate,             { align:'center', border:true })
    setCell(ws, `F${r}`, s.age !== '' ? Number(s.age) : '', { align:'center', border:true })
    setCell(ws, `G${r}`, s.ipGroup,               { border:true })
    setCell(ws, `H${r}`, s.religion,              { border:true })
    setCell(ws, `I${r}`, s.houseStreet,           { border:true })
    setCell(ws, `J${r}`, s.barangay,              { border:true })
    setCell(ws, `K${r}`, s.municipality,          { border:true })
    setCell(ws, `L${r}`, s.province,              { border:true })
    setCell(ws, `M${r}`, s.fatherName,            { border:true })
    setCell(ws, `N${r}`, s.motherName,            { border:true })
    setCell(ws, `O${r}`, s.guardianName,          { border:true })
    setCell(ws, `P${r}`, s.guardianRelationship,  { align:'center', border:true })
    setCell(ws, `Q${r}`, s.contactNumber,         { border:true })
    setCell(ws, `R${r}`, s.remarks,               { border:true })
  })
  ws['!ref'] = `A1:R${students.length + 5}`
  ws['!cols'] = [
    { wch:4  },  // No
    { wch:14 },  // LRN
    { wch:30 },  // Name
    { wch:4  },  // Sex
    { wch:12 },  // Birthdate
    { wch:6  },  // Age
    { wch:10 },  // IP Group
    { wch:12 },  // Religion
    { wch:22 },  // House/Street
    { wch:16 },  // Barangay
    { wch:18 },  // Municipality
    { wch:14 },  // Province
    { wch:24 },  // Father
    { wch:24 },  // Mother
    { wch:20 },  // Guardian
    { wch:10 },  // Relationship
    { wch:14 },  // Contact
    { wch:20 },  // Remarks
  ]
  return ws
}

export async function exportSF1(campusKey, gradeLevel, section, schoolYear) {
  const XLSX = (await import('xlsx')).default || (await import('xlsx'))
  const data = buildSF1Data(campusKey, gradeLevel, section, schoolYear)
  const wb   = (() => { const w = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(w, buildSF1Sheet(data), 'SF1'); return w })()
  XLSX.writeFile(wb, `SF1_${(gradeLevel||'').replace(/\W/g,'_')}_${(section||'').replace(/\W/g,'_')}_${schoolYear}.xlsx`)
  return data.students.length
}

// SF2 and SF5 return { count, note }: the note tells the teacher about learners left off the form.
export async function exportSF2(campusKey, gradeLevel, section, schoolYear, monthName) {
  const data = buildSF2Data(campusKey, gradeLevel, section, schoolYear, monthName)
  const fileName = `SF2_${(gradeLevel||'').replace(/\W/g,'_')}_${(section||'').replace(/\W/g,'_')}_${monthName}_${schoolYear}.xlsx`
  const tmpl = getUsableTemplate('sf2', campusKey, gradeLevel)
  if (tmpl) return { count: data.students.length, note: await exportFromTemplate('sf2', tmpl, buildFormContext(campusKey, gradeLevel, section, schoolYear, { month: monthName }), fileName) }
  const XLSX = (await import('xlsx')).default || (await import('xlsx'))
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, buildSF2Sheet(data), 'SF2')
  XLSX.writeFile(wb, fileName)
  return { count: data.students.length, note: '' }
}

export async function exportSF5(campusKey, gradeLevel, section, schoolYear) {
  const data = buildSF5Data(campusKey, gradeLevel, section, schoolYear)
  const fileName = `SF5_${(gradeLevel||'').replace(/\W/g,'_')}_${(section||'').replace(/\W/g,'_')}_${schoolYear}.xlsx`
  const tmpl = getUsableTemplate('sf5', campusKey, gradeLevel)
  if (tmpl) return { count: data.students.length, note: await exportFromTemplate('sf5', tmpl, buildFormContext(campusKey, gradeLevel, section, schoolYear), fileName) }
  const XLSX = (await import('xlsx')).default || (await import('xlsx'))
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, buildSF5Sheet(data), 'SF5')
  XLSX.writeFile(wb, fileName)
  return { count: data.students.length, note: '' }
}

export async function exportSF8(campusKey, gradeLevel, section, schoolYear) {
  const XLSX = (await import('xlsx')).default || (await import('xlsx'))
  const data = buildSF8Data(campusKey, gradeLevel, section, schoolYear)
  const wb   = (() => { const w = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(w, buildSF8Sheet(data), 'SF8'); return w })()
  XLSX.writeFile(wb, `SF8_${(gradeLevel||'').replace(/\W/g,'_')}_${(section||'').replace(/\W/g,'_')}_${schoolYear}.xlsx`)
  return data.students.length
}

export async function exportSF9(campusKey, gradeLevel, section, schoolYear) {
  const XLSX = (await import('xlsx')).default || (await import('xlsx'))
  const data = buildSF9Data(campusKey, gradeLevel, section, schoolYear)
  const wb   = (() => { const w = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(w, buildSF9Sheet(data), 'SF9'); return w })()
  XLSX.writeFile(wb, `SF9_${(gradeLevel||'').replace(/\W/g,'_')}_${(section||'').replace(/\W/g,'_')}_${schoolYear}.xlsx`)
  return data.students.length
}

export async function exportSF10(campusKey, gradeLevel, section, schoolYear) {
  const XLSX = (await import('xlsx')).default || (await import('xlsx'))
  const data = buildSF10Data(campusKey, gradeLevel, section, schoolYear)
  const wb   = (() => { const w = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(w, buildSF10Sheet(data), 'SF10'); return w })()
  XLSX.writeFile(wb, `SF10_${(gradeLevel||'').replace(/\W/g,'_')}_${(section||'').replace(/\W/g,'_')}_${schoolYear}.xlsx`)
  return data.students.length
}

// ─────────────────────────────────────────────────────────────────
// CUSTOM FORMS (Settings → Form Templates → Add Form). Filled only from the school's own file and
// its Map fields mapping: a custom form has no automatic layout to fall back on.
// ─────────────────────────────────────────────────────────────────

/** The campus's custom forms (own + shared), Basic Ed only. `campus` = key or name. */
export function getCustomFormsForCampus(campus) {
  return customFormsForCampus(getCustomFormTypes(), campus)
}

// ── Files uploaded under the old default cards ───────────────────────────────
// Settings → Form Templates used to list SF2, SF5, SF9, SF10 and the e-Class Record as fixed cards.
// Now it lists only the forms a school adds. A file uploaded under an old card becomes a custom form
// of its own (one per campus) that replaces that built-in export, keeping its grade levels and
// mapping; SF2 and SF5 files with no mapping get the ready-made DepEd one, so nothing changes for
// teachers.
const MOVED_FORMS = {
  sf1:  { label: 'School Form 1 (SF1)',  kind: 'classList',  listLayout: 'all',   needsMonth: false, replaces: 'sf1' },
  sf2:  { label: 'School Form 2 (SF2)',  kind: 'classList',  listLayout: 'bySex', needsMonth: true,  replaces: 'sf2' },
  sf5:  { label: 'School Form 5 (SF5)',  kind: 'classList',  listLayout: 'bySex', needsMonth: false, replaces: 'sf5' },
  sf8:  { label: 'School Form 8 (SF8)',  kind: 'classList',  listLayout: 'all',   needsMonth: false, replaces: 'sf8' },
  sf9:  { label: 'School Form 9 (SF9)',  kind: 'perLearner', listLayout: 'all',   needsMonth: false, replaces: 'sf9' },
  sf10: { label: 'School Form 10 (SF10)', kind: 'perLearner', listLayout: 'all',  needsMonth: false, replaces: 'sf10' },
  'e-class-record': { label: 'e-Class Record', kind: 'classList', listLayout: 'bySex', needsMonth: false, replaces: '' },
}
const movedFormId = (type) => (type === 'e-class-record' ? 'school-e-class-record' : `school-form-${type.slice(2)}-${type}`)

/**
 * Move files saved under the old default cards into custom forms. Returns
 * { templates, customForms, moved } (moved = how many files changed). Pure (exported for tests).
 */
export function moveBuiltInTemplates(templates = [], customForms = []) {
  const forms = [...customForms]
  let moved = 0
  const out = templates.map(t => {
    const spec = t && MOVED_FORMS[t.type]
    if (!spec) return t
    moved++
    const id = movedFormId(t.type)
    const campusKey = t.campusKey || ''
    if (!forms.some(f => f.id === id && (f.campusKey || '') === campusKey)) {
      forms.push({ id, isDefault: false, ...spec, description: 'Your school\'s own file for this form', department: 'basicEd',
        ...(campusKey ? { campusKey, campus: t.campus || campusKey } : {}) })
    }
    const mapping = t.mapping || DEFAULT_SF_MAPPINGS[t.type]
    return { ...t, id: templateId(t), type: id, ...(mapping ? { mapping } : {}) }
  })
  return { templates: out, customForms: forms, moved }
}

let movingTemplates = false
function ensureBuiltInTemplatesMoved() {
  if (movingTemplates) return
  movingTemplates = true
  try {
    const templates = load(TEMPLATES_KEY)
    if (!Array.isArray(templates) || !templates.some(t => t && MOVED_FORMS[t.type])) return
    const forms = load(CUSTOM_FORM_TYPES_KEY)
    const result = moveBuiltInTemplates(templates, Array.isArray(forms) ? forms : [])
    localStorage.setItem(CUSTOM_FORM_TYPES_KEY, JSON.stringify(result.customForms))
    localStorage.setItem(TEMPLATES_KEY, JSON.stringify(result.templates))
  } catch { /* storage unavailable: nothing moves */ }
  finally { movingTemplates = false }
}

/**
 * The school's own form that takes over a built-in export (SF2 …) for this campus and grade, if it
 * is ready (file for that grade, fields mapped). null → the built-in sheet is exported.
 */
export function replacementFor(builtInId, campus, gradeLevel = '') {
  return getCustomFormsForCampus(campus)
    .filter(f => f.replaces === builtInId)
    .find(f => customFormStatus(f, campus, gradeLevel) === 'ready') || null
}

/**
 * Can Teacher Forms export this custom form? 'ready' | 'noFile' | 'notMapped' | 'otherGrades'.
 * A mapping saved for other settings (kind or list layout changed later) counts as not mapped.
 * 'otherGrades': the form has files, but none for `gradeLevel` (Teacher Forms hides it for that grade).
 */
export function customFormStatus(form, campus, gradeLevel = '') {
  const tmpl = getFormTemplate(form.id, campus, gradeLevel)
  if (!tmpl && gradeLevel && getFormTemplate(form.id, campus)) return 'otherGrades'
  const fileData = tmpl?.fileData || tmpl?.data
  if (!fileData || !String(fileData).includes('base64,')) return 'noFile'
  return mappingMatchesForm(tmpl.mapping, form) ? 'ready' : 'notMapped'
}

/**
 * One sheet per learner: the class values plus that learner's own, named after the learner.
 * Pure (exported for tests).
 */
export function perLearnerSheets(context) {
  return (context.learners || []).map((l, i) => ({
    sheetName: l.name || [l.lastName, l.firstName].filter(Boolean).join(', ') || `Learner ${i + 1}`,
    cells: { ...context.cells, ...l, rowNo: i + 1 },
    grid: l.grades || {},
  }))
}

/** Fill and download a custom form for one section. Returns { count, note }. */
export async function exportCustomForm(form, campus, gradeLevel, section, schoolYear, { month = '', campusName = '' } = {}) {
  const f = normaliseCustomForm(form)
  const status = customFormStatus(f, campus, gradeLevel)
  if (status === 'otherGrades') throw new Error(`${f.label} has no file for ${gradeLevel}. Its files are for other grade levels (Settings → Form Templates).`)
  if (status !== 'ready') throw new Error(`${f.label} is not ready: upload its file and map its fields in Settings → Form Templates.`)
  const tmpl = getFormTemplate(f.id, campus, gradeLevel)
  const fileData = tmpl.fileData || tmpl.data
  const context = buildFormContext(campus, gradeLevel, section, schoolYear, { month: f.needsMonth ? month : '', campusName })
  const safe = (v) => String(v || '').replace(/\W+/g, '_')
  const fileName = `${safe(f.label)}_${safe(gradeLevel)}_${safe(section)}${f.needsMonth && month ? `_${month}` : ''}_${schoolYear}.xlsx`
  if (f.kind === 'perLearner') {
    const sheets = perLearnerSheets(context)
    if (!sheets.length) return { count: 0, note: 'This section has no learners, so there was nothing to export.' }
    const { workbook } = await fillTemplateWorkbook(fileData, tmpl.mapping, sheets)
    await downloadWorkbook(workbook, fileName)
    return { count: sheets.length, note: '' }
  }
  const note = await exportFromTemplate(f.id, { ...tmpl, fileData }, context, fileName)
  return { count: context.learners.length, note }
}

export function hasTemplate(formId, campusKey, gradeLevel = '') {
  return !!getUsableTemplate(formId, campusKey, gradeLevel)
}

// ─────────────────────────────────────────────────────────────────
// Uploaded form templates and custom form types (Settings -> Form Templates).
// A row with a campusKey belongs to that campus; one without is shared by every campus.
// Saves throw if storage is full (templates are uploaded files), like a direct save.
// ─────────────────────────────────────────────────────────────────
const CUSTOM_FORM_TYPES_KEY = 'almirene_custom_form_types'

/** Every uploaded template file, each with its id (older uploads get one). */
export function getFormTemplates() {
  ensureBuiltInTemplatesMoved()
  const list = load(TEMPLATES_KEY)
  return Array.isArray(list) ? list.filter(Boolean).map(t => (t.id ? t : { ...t, id: templateId(t) })) : []
}

export function saveFormTemplates(list) {
  localStorage.setItem(TEMPLATES_KEY, JSON.stringify(list || []))
}

export function getCustomFormTypes() {
  ensureBuiltInTemplatesMoved()
  const list = load(CUSTOM_FORM_TYPES_KEY)
  return Array.isArray(list) ? list : []
}

export function saveCustomFormTypes(list) {
  localStorage.setItem(CUSTOM_FORM_TYPES_KEY, JSON.stringify(list || []))
}