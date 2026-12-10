// rosterBridge.js — ALMIRENE DX
// Who is in a class. One answer for every page that lists a section's learners (e-Class Record,
// Attendance, Teacher Forms), so they can never disagree.
//
// The source of truth is the enrollment records (almirene_submissions): the Students page shows and
// assigns sections there (updateSubmissionSections). The students list (almirene_students) is read
// only to fill in profile details a learner's enrollment record lacks, never to decide membership.
//
// Basic Ed classes are matched by grade level + section + school year; college classes by
// program - year level + school year (college sections are not stored on enrollments).
// All matches are exact ===, never .includes() (Grade 1 must not match Grade 10).

const SUBMISSIONS_KEY = 'almirene_submissions'
const STUDENTS_KEY    = 'almirene_students'

/** Enrollment statuses that count as being in a class. 'for_payment' has not finished enrolling. */
export const IN_CLASS_STATUSES = ['approved', 'officially_enrolled', 'temporarily_enrolled']

function load(key) {
  try { return JSON.parse(localStorage.getItem(key) || '[]') || [] } catch { return [] }
}

const enrollmentOf = (s) => s.enrollment || {}
const sameCampus = (s, names) => {
  const e = enrollmentOf(s)
  return names.some(n => n && (e.campus === n || s.campusName === n || s.campusKey === n || e.campusKey === n))
}

/**
 * The learners of one class, alphabetical (last name, first name), as their enrollment records.
 *   campus      — the campus name and/or key: one string or an array of both
 *   gradeLevel  — 'Grade 7', or a college 'BS Nursing - 1st Year'
 *   section     — the section's name; an array accepts several (a renamed section's new and old
 *                 name). Basic Ed only; ignored when `college` is true.
 *   schoolYear  — '2026-2027'; '' matches any year (older records without one)
 *   college     — true for a college class
 */
export function getSectionRoster({ campus, gradeLevel, section, schoolYear = '', college = false }) {
  const campuses = (Array.isArray(campus) ? campus : [campus]).filter(Boolean)
  const sections = (Array.isArray(section) ? section : [section]).filter(Boolean)
  if (!campuses.length || !gradeLevel) return []
  if (!college && !sections.length) return []
  return load(SUBMISSIONS_KEY)
    .filter(s => {
      const e = enrollmentOf(s)
      return IN_CLASS_STATUSES.includes(s.status) &&
        sameCampus(s, campuses) &&
        (e.gradeLevel || s.gradeLevel) === gradeLevel &&
        (!schoolYear || !e.schoolYear || e.schoolYear === schoolYear) &&
        (college || sections.includes(e.section || s.section))
    })
    .sort((a, b) => {
      const name = (x) => `${x.student?.lastName || x.lastName || ''}, ${x.student?.firstName || x.firstName || ''}`
      return name(a).localeCompare(name(b))
    })
}

/**
 * The students-list record of an enrollment, if one exists (it can hold details added after
 * enrollment: LRN, address …). Matched by enrollment id, then student id.
 */
export function studentRecordFor(submission) {
  const list = load(STUDENTS_KEY)
  return list.find(s => s.enrollmentId && s.enrollmentId === submission.id)
      || list.find(s => s.studentId && submission.studentId && s.studentId === submission.studentId)
      || null
}
