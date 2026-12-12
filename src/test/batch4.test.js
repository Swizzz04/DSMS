import { describe, it, expect, beforeEach } from 'vitest'
import { orderNav } from '../utils/navOrder'
import { campusIdsFor } from '../utils/campusMatch'
import { filterFromUrl } from '../utils/listFilterParam'
import { getTeacherClasses } from '../utils/subjectLoadBridge'
import { updateSubmissionStatus, getWebsiteSubmissions } from '../utils/enrollmentBridge'
import { NAV_PRIORITY_BY_ROLE } from '../config/appConfig'

const SECTIONS = { enrollments: 'Management', students: 'Management', payments: 'Management', clearance: 'Management',
  reports: 'Analytics', settings: 'System', attendance: 'Academic', 'e-class-record': 'Academic', 'teacher-forms': 'Academic', 'subject-load': 'Academic' }
const item = (id, label) => ({ id, label })
const nav = [item('dashboard', 'Dashboard'), item('students', 'Students'), item('enrollments', 'Enrollments'), item('payments', 'Payments'),
  item('reports', 'Reports'), item('attendance', 'Attendance'), item('teacher-forms', 'Teacher Forms'), item('e-class-record', 'e-Class Record'), item('settings', 'Settings')]
const labels = (list) => list.map(i => i.type === 'divider' ? `[${i.label}]` : i.label)

describe('orderNav', () => {
  it('no priority: sections and pages A–Z, Dashboard on top', () => {
    expect(labels(orderNav(nav, id => SECTIONS[id]))).toEqual(['Dashboard',
      '[Academic]', 'Attendance', 'e-Class Record', 'Teacher Forms', '[Analytics]', 'Reports',
      '[Management]', 'Enrollments', 'Payments', 'Students', '[System]', 'Settings'])
  })
  it('accounting: Management first, Payments → Enrollments lead, then the rest A–Z', () => {
    expect(labels(orderNav(nav, id => SECTIONS[id], NAV_PRIORITY_BY_ROLE.accounting))).toEqual(['Dashboard',
      '[Management]', 'Payments', 'Enrollments', 'Students', '[Academic]', 'Attendance', 'e-Class Record', 'Teacher Forms',
      '[Analytics]', 'Reports', '[System]', 'Settings'])
  })
  it('teacher: Academic first in daily order', () => {
    const out = labels(orderNav(nav, id => SECTIONS[id], NAV_PRIORITY_BY_ROLE.teacher))
    expect(out.slice(0, 5)).toEqual(['Dashboard', '[Academic]', 'Attendance', 'e-Class Record', 'Teacher Forms'])
  })
  it('principal: Academic then Analytics (Reports is third in the list)', () => {
    const list = [...nav, item('subject-load', 'Subject Load')]
    const out = labels(orderNav(list, id => SECTIONS[id], NAV_PRIORITY_BY_ROLE.principal_basic))
    expect(out.slice(0, 3)).toEqual(['Dashboard', '[Academic]', 'Subject Load'])
    expect(out.indexOf('[Analytics]')).toBe(out.indexOf('[Academic]') + 5)
  })
  it('empty list', () => { expect(orderNav([], () => null)).toEqual([]) })
})

describe('campusIdsFor (exact campus match)', () => {
  const campuses = [{ key: 'Carcar', name: 'Carcar City Campus' }, { key: 'Talisay', name: 'Talisay Campus' }]
  it('a name brings its key and the reverse', () => {
    expect([...campusIdsFor(['Carcar City Campus'], campuses)].sort()).toEqual(['Carcar', 'Carcar City Campus'])
    expect(campusIdsFor('Talisay', campuses).has('Talisay Campus')).toBe(true)
  })
  it('no partial matches', () => {
    const ids = campusIdsFor(['Carcar'], [{ key: 'Carcar', name: 'Carcar' }, { key: 'CarcarCity', name: 'Carcar City Campus' }])
    expect(ids.has('Carcar City Campus')).toBe(false)
  })
})

describe('filterFromUrl', () => {
  it('accepts known values only', () => {
    expect(filterFromUrl('?status=pending', 'status', ['pending'], 'all')).toBe('pending')
    expect(filterFromUrl('?status=hack', 'status', ['pending'], 'all')).toBe('all')
    expect(filterFromUrl('', 'status', ['pending'], 'payment_received')).toBe('payment_received')
  })
})

describe('getTeacherClasses', () => {
  beforeEach(() => localStorage.clear())
  it('lists a teacher\'s Basic Ed loads per section and college loads, without duplicates', () => {
    localStorage.setItem('almirene_subject_loads', JSON.stringify({ Carcar: { '2026-2027': {
      basicEdLoads: [{ gradeLevel: 'Grade 4', subject: 'Math', teacherId: 7 }, { gradeLevel: 'Grade 4', subject: 'Math', teacherId: 7 }, { gradeLevel: 'Grade 4', subject: 'Science', teacherId: 9 }],
      basicEdSections: { 'Grade 4': [{ id: 's1', defaultName: 'Section A', displayName: 'Rizal' }, { id: 's2', defaultName: 'Section B' }] },
      collegeLoads: [{ program: 'BSIT', yearLevel: '1st Year', subject: 'Programming', sectionId: 'c1', sectionName: 'A', teacherName: 'Ana' }],
    } } }))
    const mine = getTeacherClasses({ campusKey: 'Carcar', schoolYear: '2026-2027', user: { id: 7, name: 'Ana' } })
    expect(mine.map(c => `${c.section}:${c.subjectName}:${c.department}`)).toEqual(['Rizal:Math:basicEd', 'Section B:Math:basicEd', 'A:Programming:college'])
    expect(mine[0].sectionNames).toEqual(['Rizal', 'Section A'])
    expect(getTeacherClasses({ campusKey: 'X', schoolYear: '2026-2027', user: { id: 7 } })).toEqual([])
  })
})

describe('updateSubmissionStatus extra fields', () => {
  beforeEach(() => localStorage.clear())
  it('saves the rejection reason with the status', () => {
    localStorage.setItem('almirene_submissions', JSON.stringify([{ id: 'w1', referenceNumber: 'R-1', status: 'payment_received' }]))
    expect(updateSubmissionStatus('R-1', 'rejected', { rejectionReason: 'Incomplete documents', rejectedBy: 'Reg' })).toBe(true)
    const [s] = getWebsiteSubmissions()
    expect(s.status).toBe('rejected')
    expect(s.rejectionReason).toBe('Incomplete documents')
    expect(s.rejectedBy).toBe('Reg')
  })
})
