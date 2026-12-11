/**
 * TeacherForms.jsx — ALMIRENE DX
 * ─────────────────────────────────────────────────────────────────
 * Teacher fills filters → system builds data preview → teacher exports.
 *
 * If Super Admin uploaded a template for a form type:
 *   → the template format is used and data is auto-filled into it
 * If no template uploaded:
 *   → a clean DepEd-compliant workbook is generated from scratch
 * ─────────────────────────────────────────────────────────────────
 */

import { useState, useEffect, useMemo, useCallback } from 'react'
import {
  Calendar, FileText, TrendingUp, Heart, Archive, BookOpen,
  Download, Eye, CheckCircle, AlertCircle, Upload,
  ChevronRight, Loader, Info, Users
} from 'lucide-react'
import { useAuth }      from '../context/AuthContext'
import { useAppConfig } from '../context/AppConfigContext'
import { useCampusFilter } from '../context/CampusFilterContext'
import GroupedSelect    from '../components/GroupedSelect'
import { PageSkeleton, useToast, ToastContainer } from '../components/UIComponents'
import {
  FORM_TYPES, MONTHS,
  getSectionStudents, getTeacherSections, getAvailableSections,
  buildSF1Data, buildSF2Data, buildSF5Data, buildSF8Data, buildSF9Data, buildSF10Data,
  exportSF1, exportSF2, exportSF5, exportSF8, exportSF9, exportSF10,
  hasTemplate, getPeriodTypeForSchoolYear, describeForm,
  getCustomFormsForCampus, customFormStatus, exportCustomForm, replacementFor,
} from '../utils/teacherFormsBridge'
import { describeCustomForm } from '../config/customForms'

// ── Icon map ───────────────────────────────────────────────────────
const ICON_MAP = {
  Calendar, FileText, TrendingUp, Heart, Archive, BookOpen,
}

const COLOR_MAP = {
  blue:   { bg: 'bg-[var(--color-info-light)]',   icon: 'text-[var(--color-info-text)]',   badge: 'bg-[var(--color-info-light)] text-[var(--color-info-text)]'   },
  green:  { bg: 'bg-[var(--color-success-light)]', icon: 'text-[var(--color-success-text)]', badge: 'bg-[var(--color-success-light)] text-[var(--color-success-text)]' },
  pink:   { bg: 'bg-[var(--color-cat-pink-bg)]',   icon: 'text-[var(--color-cat-pink-text)]',   badge: 'bg-[var(--color-cat-pink-bg)] text-[var(--color-cat-pink-text)]'   },
  purple: { bg: 'bg-[var(--color-cat-purple-bg)]', icon: 'text-[var(--color-cat-purple-text)]', badge: 'bg-[var(--color-cat-purple-bg)] text-[var(--color-cat-purple-text)]' },
  orange: { bg: 'bg-[var(--color-cat-orange-bg)]', icon: 'text-[var(--color-cat-orange-text)]', badge: 'bg-[var(--color-cat-orange-bg)] text-[var(--color-cat-orange-text)]' },
  red:    { bg: 'bg-[var(--color-error-light)]',    icon: 'text-[var(--color-error-text)]',     badge: 'bg-[var(--color-error-light)] text-[var(--color-error-text)]'     },
}

// ── Preview table component ────────────────────────────────────────
function PreviewTable({ formId, data }) {
  if (!data || !data.students || data.students.length === 0) {
    return (
      <div className="text-center py-10 text-[var(--color-text-muted)]">
        <Users className="w-8 h-8 mx-auto mb-2 opacity-50" />
        <p className="text-sm">No students found for the selected section.</p>
        <p className="text-xs mt-1">Make sure students are enrolled in this section.</p>
      </div>
    )
  }

  if (formId === 'sf2') {
    return (
      <div className="overflow-x-auto">
        <table className="text-xs w-full min-w-[500px]">
          <thead>
            <tr className="bg-[var(--color-bg-subtle)] border-b border-[var(--color-border)]">
              <th className="text-left px-3 py-2 font-semibold text-[var(--color-text-muted)]">No.</th>
              <th className="text-left px-3 py-2 font-semibold text-[var(--color-text-muted)]">Name</th>
              <th className="text-left px-3 py-2 font-semibold text-[var(--color-text-muted)]">LRN</th>
              <th className="text-left px-3 py-2 font-semibold text-[var(--color-text-muted)]">Sex</th>
              <th className="text-right px-3 py-2 font-semibold text-[var(--color-text-muted)]">Absent</th>
              <th className="text-right px-3 py-2 font-semibold text-[var(--color-text-muted)]">Tardy</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {data.students.map((s, i) => (
              <tr key={i} className="hover:bg-[var(--color-bg-subtle)] transition-colors">
                <td className="px-3 py-2 text-[var(--color-text-muted)]">{i+1}</td>
                <td className="px-3 py-2 font-medium text-[var(--color-text-primary)]">{s.name}</td>
                <td className="px-3 py-2 font-mono text-[var(--color-text-muted)]">{s.lrn || '—'}</td>
                <td className="px-3 py-2 text-[var(--color-text-muted)]">{s.sex || '—'}</td>
                <td className="px-3 py-2 text-right text-[var(--color-text-secondary)]">{s.totalAbsent ?? 0}</td>
                <td className="px-3 py-2 text-right text-[var(--color-text-secondary)]">{s.totalTardy ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }

  if (formId === 'sf5') {
    return (
      <div className="overflow-x-auto">
        <table className="text-xs w-full min-w-[500px]">
          <thead>
            <tr className="bg-[var(--color-bg-subtle)] border-b border-[var(--color-border)]">
              <th className="text-left px-3 py-2 font-semibold text-[var(--color-text-muted)]">No.</th>
              <th className="text-left px-3 py-2 font-semibold text-[var(--color-text-muted)]">Name</th>
              <th className="text-left px-3 py-2 font-semibold text-[var(--color-text-muted)]">LRN</th>
              <th className="text-center px-3 py-2 font-semibold text-[var(--color-text-muted)]">GWA</th>
              <th className="text-center px-3 py-2 font-semibold text-[var(--color-text-muted)]">Action</th>
              <th className="text-left px-3 py-2 font-semibold text-[var(--color-text-muted)]">Failed Areas</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {data.students.map((s, i) => (
              <tr key={i} className="hover:bg-[var(--color-bg-subtle)] transition-colors">
                <td className="px-3 py-2 text-[var(--color-text-muted)]">{i+1}</td>
                <td className="px-3 py-2 font-medium text-[var(--color-text-primary)]">{s.name}</td>
                <td className="px-3 py-2 font-mono text-[var(--color-text-muted)]">{s.lrn || '—'}</td>
                <td className="px-3 py-2 text-center font-bold"
                    style={{ color: !s.gwa ? 'var(--color-text-muted)' : s.gwa >= 75 ? 'var(--color-success)' : 'var(--color-error-text)' }}>
                  {s.gwa ?? '—'}
                </td>
                <td className="px-3 py-2 text-center">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    s.action === 'PROMOTED' ? 'bg-[var(--color-success-light)] text-[var(--color-success-text)]' :
                    s.action === 'RETAINED' ? 'bg-[var(--color-error-light)] text-[var(--color-error-text)]' :
                    'bg-[var(--color-bg-subtle)] text-[var(--color-text-muted)]'
                  }`}>{s.action}</span>
                </td>
                <td className="px-3 py-2 text-[var(--color-text-muted)]">{s.failedAreas || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }

  if (formId === 'sf9') {
    const subjects = data.subjects || []
    const periods  = [...(data.periods || ['Q1','Q2','Q3','Q4']), 'Final']
    return (
      <div className="overflow-x-auto">
        <table className="text-xs w-full min-w-[600px]">
          <thead>
            <tr className="bg-[var(--color-bg-subtle)] border-b border-[var(--color-border)]">
              <th className="text-left px-3 py-2 font-semibold text-[var(--color-text-muted)] sticky left-0 bg-[var(--color-bg-subtle)]">Name</th>
              {subjects.map(sub => (
                <th key={sub} className="text-center px-2 py-2 font-semibold text-[var(--color-text-muted)] whitespace-nowrap" colSpan={periods.length}>
                  {sub.length > 12 ? sub.substring(0, 12) + '…' : sub}
                </th>
              ))}
            </tr>
            <tr className="bg-[var(--color-bg-subtle)] border-b border-[var(--color-border)]">
              <th className="sticky left-0 bg-[var(--color-bg-subtle)]" />
              {subjects.flatMap(sub => periods.map(p => (
                <th key={`${sub}-${p}`} className="text-center px-1 py-1 text-[9px] font-medium text-[var(--color-text-muted)]">{p}</th>
              )))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {data.students.map((s, i) => (
              <tr key={i} className="hover:bg-[var(--color-bg-subtle)] transition-colors">
                <td className="px-3 py-2 font-medium text-[var(--color-text-primary)] sticky left-0 bg-[var(--color-bg-card)]">{s.name}</td>
                {subjects.flatMap(sub => periods.map(p => (
                  <td key={`${sub}-${p}`} className={`px-1 py-2 text-center ${p === 'Final' ? 'font-bold' : ''}`}
                      style={{ color: s.grades?.[sub]?.[p] ? (s.grades[sub][p] >= 75 ? 'var(--color-success)' : 'var(--color-error-text)') : 'var(--color-text-muted)' }}>
                    {s.grades?.[sub]?.[p] || '—'}
                  </td>
                )))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }

  if (formId === 'sf1') {
    return (
      <div className="overflow-x-auto">
        <table className="text-xs w-full min-w-[700px]">
          <thead>
            <tr className="bg-[var(--color-bg-subtle)] border-b border-[var(--color-border)]">
              <th className="text-left px-3 py-2 font-semibold text-[var(--color-text-muted)]">No.</th>
              <th className="text-left px-3 py-2 font-semibold text-[var(--color-text-muted)]">Name</th>
              <th className="text-left px-3 py-2 font-semibold text-[var(--color-text-muted)]">LRN</th>
              <th className="text-center px-2 py-2 font-semibold text-[var(--color-text-muted)]">Sex</th>
              <th className="text-center px-2 py-2 font-semibold text-[var(--color-text-muted)]">Birthdate</th>
              <th className="text-center px-2 py-2 font-semibold text-[var(--color-text-muted)]">Age</th>
              <th className="text-left px-2 py-2 font-semibold text-[var(--color-text-muted)]">Contact</th>
              <th className="text-left px-2 py-2 font-semibold text-[var(--color-text-muted)]">Father</th>
              <th className="text-left px-2 py-2 font-semibold text-[var(--color-text-muted)]">Mother</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {data.students.map((s, i) => (
              <tr key={i} className="hover:bg-[var(--color-bg-subtle)] transition-colors">
                <td className="px-3 py-2 text-[var(--color-text-muted)]">{i+1}</td>
                <td className="px-3 py-2 font-medium text-[var(--color-text-primary)]">{s.name}</td>
                <td className="px-3 py-2 font-mono text-[var(--color-text-muted)]">{s.lrn || '—'}</td>
                <td className="px-2 py-2 text-center text-[var(--color-text-muted)]">{s.sex || '—'}</td>
                <td className="px-2 py-2 text-center text-[var(--color-text-muted)]">{s.birthdate || '—'}</td>
                <td className="px-2 py-2 text-center text-[var(--color-text-secondary)]">{s.age || '—'}</td>
                <td className="px-2 py-2 text-[var(--color-text-muted)]">{s.contactNumber || '—'}</td>
                <td className="px-2 py-2 text-[var(--color-text-muted)]">{s.fatherName || '—'}</td>
                <td className="px-2 py-2 text-[var(--color-text-muted)]">{s.motherName || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }

  // Default: SF8, SF10 — simple list
  return (
    <div className="overflow-x-auto">
      <table className="text-xs w-full min-w-[400px]">
        <thead>
          <tr className="bg-[var(--color-bg-subtle)] border-b border-[var(--color-border)]">
            <th className="text-left px-3 py-2 font-semibold text-[var(--color-text-muted)]">No.</th>
            <th className="text-left px-3 py-2 font-semibold text-[var(--color-text-muted)]">Name</th>
            <th className="text-left px-3 py-2 font-semibold text-[var(--color-text-muted)]">LRN</th>
            <th className="text-center px-3 py-2 font-semibold text-[var(--color-text-muted)]">Sex</th>
            {formId === 'sf10' && (
              <th className="text-center px-3 py-2 font-semibold text-[var(--color-text-muted)]">GWA</th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--color-border)]">
          {data.students.map((s, i) => (
            <tr key={i} className="hover:bg-[var(--color-bg-subtle)] transition-colors">
              <td className="px-3 py-2 text-[var(--color-text-muted)]">{i+1}</td>
              <td className="px-3 py-2 font-medium text-[var(--color-text-primary)]">{s.name}</td>
              <td className="px-3 py-2 font-mono text-[var(--color-text-muted)]">{s.lrn || '—'}</td>
              <td className="px-3 py-2 text-center text-[var(--color-text-muted)]">{s.sex || '—'}</td>
              {formId === 'sf10' && (
                <td className="px-3 py-2 text-center font-bold"
                    style={{ color: !s.gwa ? 'var(--color-text-muted)' : s.gwa >= 75 ? 'var(--color-success)' : 'var(--color-error-text)' }}>
                  {s.gwa ?? '—'}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ── Main page ──────────────────────────────────────────────────────
export default function TeacherForms() {
  const { user }                       = useAuth()
  const { campuses, currentSchoolYear, getSchoolYearsForCampusName, isBasicGrade } = useAppConfig()
  const { toasts, addToast, removeToast } = useToast()

  const [loading,    setLoading]    = useState(true)
  const [exporting,  setExporting]  = useState(null)   // formId being exported
  const [previewing, setPreviewing] = useState(null)   // formId being previewed

  // Campus: a campus user works in their own campus (locked). A school-wide user (Tech Admin, Admin)
  // follows the header Campus menu, which holds a campus KEY; the forms work with the campus name.
  // '' = no campus chosen yet: the page asks for one.
  const { campusFilter = 'all' } = useCampusFilter()
  const ownCampus    = user?.campus && user.campus !== 'all' ? user.campus : ''
  const headerCampus = campuses?.find(c => c.key === campusFilter)?.name || ''
  const userCampus   = ownCampus || headerCampus
  const isTeacher    = user?.role === 'teacher'
  // The school's own forms (Settings → Form Templates → Add Form) for this campus, Basic Ed only.
  // Only forms with an uploaded file and saved mapping can be exported; the others show what is missing.
  const customForms = useMemo(() => (userCampus ? getCustomFormsForCampus(userCampus) : []), [userCampus])
  const [selectedSY,      setSelectedSY]      = useState(currentSchoolYear || '2025-2026')
  // Each campus keeps its own school years: switching campus moves to that campus's current year
  useEffect(() => {
    if (!userCampus) return
    const years = getSchoolYearsForCampusName(userCampus)
    if (!years.length || years.some(y => y.year === selectedSY)) return
    setSelectedSY((years.find(y => y.isCurrent) || years[0]).year)
  }, [userCampus]) // eslint-disable-line react-hooks/exhaustive-deps -- only when the campus changes
  // Quarterly or three terms, as set for the selected school year (SF9's wording follows it)
  const periodType = useMemo(() => getPeriodTypeForSchoolYear(selectedSY, userCampus), [selectedSY, userCampus])
  const [selectedGrade,   setSelectedGrade]   = useState('')
  const [selectedSection, setSelectedSection] = useState('')
  const [selectedMonth,   setSelectedMonth]   = useState(MONTHS[0])

  // Sections from THIS teacher's subject load assignments only
  const [sections, setSections] = useState([])
  useEffect(() => {
    if (!userCampus) { setSections([]); setSelectedGrade(''); setSelectedSection(''); return }
    // SF1–SF10 are DepEd forms: Basic Ed sections only. College classes stay in e-Class Record;
    // CHED forms belong to custom forms marked for college.
    // A teacher sees only the classes they teach or advise. Other roles that open this page
    // (Tech Admin, registrar, principal) see every section of the campus.
    const campusKey = campuses?.find(c => c.name === userCampus)?.key || userCampus
    const teacherSections = (isTeacher
      ? getTeacherSections(campusKey, selectedSY, { id: user?.id, name: user?.name, email: user?.email })
      : getAvailableSections(userCampus, selectedSY))
      .filter(s => isBasicGrade(s.gradeLevel))
    setSections(teacherSections)
    // Auto-select first section if only one
    if (teacherSections.length === 1) {
      setSelectedGrade(teacherSections[0].gradeLevel)
      setSelectedSection(teacherSections[0].section)
    } else {
      setSelectedGrade('')
      setSelectedSection('')
    }
  }, [userCampus, selectedSY, user?.id, user?.name, user?.email, isTeacher, campuses, isBasicGrade])

  // Unique grade levels from teacher's sections only
  const gradeLevels = useMemo(() => {
    const set = new Set(sections.map(s => s.gradeLevel).filter(Boolean))
    return Array.from(set).sort()
  }, [sections])

  // Filtered sections by selected grade
  const filteredSections = useMemo(() => {
    if (!selectedGrade) return sections
    return sections.filter(s => s.gradeLevel === selectedGrade)
  }, [sections, selectedGrade])

  // Preview data
  const [previewData, setPreviewData] = useState(null)
  const buildPreview = useCallback((formId) => {
    setPreviewing(formId)
    setPreviewData(null)
    const campusKey  = userCampus
    const gradeLevel = selectedGrade
    const section    = selectedSection

    try {
      let data
      if (formId === 'sf1')  data = buildSF1Data(campusKey, gradeLevel, section, selectedSY)
      if (formId === 'sf2')  data = buildSF2Data(campusKey, gradeLevel, section, selectedSY, selectedMonth)
      if (formId === 'sf5')  data = buildSF5Data(campusKey, gradeLevel, section, selectedSY)
      if (formId === 'sf8')  data = buildSF8Data(campusKey, gradeLevel, section, selectedSY)
      if (formId === 'sf9')  data = buildSF9Data(campusKey, gradeLevel, section, selectedSY)
      if (formId === 'sf10') data = buildSF10Data(campusKey, gradeLevel, section, selectedSY)
      // A custom form previews the class list it is filled from
      if (customForms.some(f => f.id === formId)) data = buildSF1Data(campusKey, gradeLevel, section, selectedSY)
      setPreviewData(data)
    } catch (err) {
      addToast(`Preview error: ${err.message}`, 'error')
    }
  }, [userCampus, selectedGrade, selectedSection, selectedSY, selectedMonth, customForms])

  const handleExport = useCallback(async (formId) => {
    setExporting(formId)
    const campusKey  = userCampus
    const gradeLevel = selectedGrade
    const section    = selectedSection
    try {
      let result
      // The school's own form, when it replaces this built-in one and has a file for this grade
      const own = FORM_TYPES.some(f => f.id === formId) ? replacementFor(formId, campusKey, gradeLevel) : null
      if (own) result = await exportCustomForm(own, campusKey, gradeLevel, section, selectedSY, { month: selectedMonth, campusName: userCampus })
      else if (formId === 'sf1')  result = await exportSF1(campusKey, gradeLevel, section, selectedSY)
      else if (formId === 'sf2')  result = await exportSF2(campusKey, gradeLevel, section, selectedSY, selectedMonth)
      else if (formId === 'sf5')  result = await exportSF5(campusKey, gradeLevel, section, selectedSY)
      else if (formId === 'sf8')  result = await exportSF8(campusKey, gradeLevel, section, selectedSY)
      else if (formId === 'sf9')  result = await exportSF9(campusKey, gradeLevel, section, selectedSY)
      else if (formId === 'sf10') result = await exportSF10(campusKey, gradeLevel, section, selectedSY)
      const custom = customForms.find(f => f.id === formId)
      if (custom) result = await exportCustomForm(custom, campusKey, gradeLevel, section, selectedSY, { month: selectedMonth, campusName: userCampus })
      // SF2/SF5 return { count, note } (the note names learners left off the form); the others a count
      const count = typeof result === 'object' ? result.count : result
      const note  = typeof result === 'object' ? result.note  : ''
      const label = FORM_TYPES.find(f => f.id === formId)?.label || custom?.label || 'Form'
      addToast(`${label} exported — ${count} student${count !== 1 ? 's' : ''}.`, 'success')
      if (note) addToast(note, 'warning')
    } catch (err) {
      addToast(`Export failed: ${err.message}`, 'error')
    } finally {
      setExporting(null)
    }
  }, [userCampus, selectedGrade, selectedSection, selectedSY, selectedMonth, customForms])

  useEffect(() => {
    const t = setTimeout(() => setLoading(false), 150)
    return () => clearTimeout(t)
  }, [])

  if (loading) return <PageSkeleton />

  // Select options
  // The school years of this teacher's own campus (each campus keeps its own list)
  const campusYears    = userCampus ? getSchoolYearsForCampusName(userCampus).map(y => y.year).sort().reverse() : []
  const syOptions      = (campusYears.includes(selectedSY) ? campusYears : [selectedSY, ...campusYears]).map(y => ({ value: y, label: y }))
  const gradeOptions   = gradeLevels.map(g => ({ value: g, label: g }))
  const sectionOptions = filteredSections.map(s => ({
    value: s.section || s.gradeLevel,
    label: s.section ? `${s.section} (${s.gradeLevel})` : s.gradeLevel,
  }))
  const monthOptions   = MONTHS.map(m => ({ value: m, label: m }))
  const canExport = !!(userCampus && selectedGrade && selectedSection)

  return (
    <div className="page-enter space-y-5 p-1">
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Page header */}
      <div>
        <h1 className="text-2xl font-bold text-[var(--color-text-primary)]">Teacher Forms</h1>
        <p className="text-sm text-[var(--color-text-muted)] mt-0.5">
          Select your section and month, preview the data, then export the DepEd form.
        </p>
      </div>

      {/* Filters */}
      <div className="bg-[var(--color-bg-card)] rounded-2xl border border-[var(--color-border)] p-5 shadow-sm">
        <h2 className="text-sm font-bold text-[var(--color-text-primary)] mb-3 uppercase tracking-wide">Filters</h2>
        {/* Campus is auto-set from your account — shown as info only */}
        <div className="flex items-center gap-2 mb-3 px-1">
          <span className="text-xs text-[var(--color-text-muted)]">Campus:</span>
          <span className="text-xs font-semibold text-[var(--color-text-primary)]">{userCampus || 'None chosen'}</span>
        </div>
        {userCampus && isTeacher && sections.length === 0 && (
          <p className="mb-3 px-1 text-xs text-[var(--color-text-secondary)] flex items-center gap-1.5" role="status">
            <Info className="w-3.5 h-3.5 shrink-0" /> You have no classes this school year. Your forms appear here once Subject Load assigns you a subject or an advisory class.
          </p>
        )}
        {!userCampus && (
          <p className="mb-3 px-1 text-xs text-[var(--color-text-secondary)] flex items-center gap-1.5" role="status">
            <Info className="w-3.5 h-3.5 shrink-0" /> Choose a campus from the Campus menu at the top of the page to see its sections.
          </p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* GroupedSelect takes a flat { value, label } list. hideAll: no "All" row (choosing it
              used to set the grade to 'all' and turn Export on) and no × — an empty grade or
              section shows its placeholder; the school year and month always keep a value. */}
          <div>
            <p className="form-label mb-1">School Year</p>
            <GroupedSelect
              hideAll
              value={selectedSY}
              onChange={v => { if (v && v !== 'all') setSelectedSY(v) }}
              options={syOptions}
              disabled={!userCampus}
            />
          </div>
          <div>
            <p className="form-label mb-1">Grade Level</p>
            <GroupedSelect
              hideAll
              value={selectedGrade || 'all'}
              onChange={v => { setSelectedGrade(v === 'all' ? '' : v); setSelectedSection('') }}
              options={gradeOptions}
              placeholder={!userCampus ? 'Choose a campus first' : sections.length === 0 ? (isTeacher ? 'No classes assigned to you' : 'No sections found') : 'Select grade level'}
              disabled={!userCampus || sections.length === 0}
            />
          </div>
          <div>
            <p className="form-label mb-1">Section</p>
            <GroupedSelect
              hideAll
              value={selectedSection || 'all'}
              onChange={v => setSelectedSection(v === 'all' ? '' : v)}
              options={sectionOptions}
              placeholder={!selectedGrade ? 'Select grade first' : 'Select section'}
              disabled={!selectedGrade}
            />
          </div>
          <div>
            <p className="form-label mb-1">Month <span className="font-normal normal-case">({customForms.some(f => f.needsMonth) ? "SF2 and per-month forms" : "SF2 only"})</span></p>
            <GroupedSelect
              hideAll
              value={selectedMonth}
              onChange={v => { if (v && v !== 'all') setSelectedMonth(v) }}
              options={monthOptions}
            />
          </div>
        </div>
        <p className="mt-2 text-xs text-[var(--color-text-muted)]">
          <Info className="inline w-3 h-3 mr-1" />
          Month filter applies to SF2{customForms.some(f => f.needsMonth) ? ' and forms marked "per month"' : ' only'}. All other forms use the full school year.
        </p>
      </div>

      {/* Form cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {FORM_TYPES.map(form => {
          const Icon    = ICON_MAP[form.icon] || FileText
          const colors  = COLOR_MAP[form.color] || COLOR_MAP.blue
          const hasTmpl = hasTemplate(form.templateKey, userCampus, selectedGrade) || !!replacementFor(form.id, userCampus, selectedGrade)
          const isExporting = exporting === form.id
          const isPreviewing = previewing === form.id

          return (
            <div key={form.id}
                 className="bg-[var(--color-bg-card)] rounded-2xl border border-[var(--color-border)] shadow-sm overflow-hidden flex flex-col">
              {/* Card header */}
              <div className={`p-4 ${colors.bg}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className={`p-2.5 rounded-xl bg-[color-mix(in_srgb,var(--color-bg-card)_70%,transparent)] ${colors.icon}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-[var(--color-text-primary)]">{form.label}</h3>
                      <p className="text-xs text-[var(--color-text-muted)] mt-0.5 leading-snug">{describeForm(form, periodType)}</p>
                    </div>
                  </div>
                </div>
                {/* Template status badge */}
                <div className="mt-3 flex items-center gap-2 flex-wrap">
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                    hasTmpl
                      ? 'bg-[var(--color-success-light)] text-[var(--color-success-text)]'
                      : 'bg-[var(--color-bg-subtle)] text-[var(--color-text-muted)]'
                  }`}>
                    {hasTmpl ? <CheckCircle className="w-3 h-3" /> : <Upload className="w-3 h-3" />}
                    {hasTmpl ? "School's own file" : 'Using auto-format'}
                  </span>
                  {!hasTmpl && (
                    <span className="text-[10px] text-[var(--color-text-muted)]">
                      Upload in Settings → Form Templates
                    </span>
                  )}
                </div>
              </div>

              {/* Preview section */}
              {isPreviewing && (
                <div className="border-t border-[var(--color-border)]">
                  <div className="flex items-center justify-between px-4 py-2.5 bg-[var(--color-bg-subtle)]">
                    <span className="text-xs font-semibold text-[var(--color-text-primary)]">
                      Preview · {previewData?.students?.length ?? 0} student{(previewData?.students?.length ?? 0) !== 1 ? 's' : ''}
                    </span>
                    <button
                      onClick={() => { setPreviewing(null); setPreviewData(null) }}
                      className="text-[10px] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] transition"
                    >Close</button>
                  </div>
                  <div className="max-h-64 overflow-y-auto">
                    <PreviewTable formId={form.id} data={previewData} />
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="mt-auto p-3 flex items-center gap-2 border-t border-[var(--color-border)]">
                <button
                  onClick={() => buildPreview(form.id)}
                  disabled={isExporting || !canExport}
                  title={!canExport ? 'Select a grade level and section first' : ''}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-subtle)] transition disabled:opacity-50"
                >
                  <Eye className="w-3.5 h-3.5" />
                  {isPreviewing ? 'Refresh' : 'Preview'}
                </button>
                <button
                  onClick={() => handleExport(form.id)}
                  disabled={isExporting || !canExport}
                  title={!canExport ? 'Select a grade level and section first' : ''}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-[var(--color-action)] text-[var(--color-action-contrast)] hover:bg-[var(--color-action-hover)] transition disabled:opacity-50"
                >
                  {isExporting ? (
                    <><Loader className="w-3.5 h-3.5 animate-spin" /> Exporting…</>
                  ) : (
                    <><Download className="w-3.5 h-3.5" /> Export</>
                  )}
                </button>
              </div>
            </div>
          )
        })}
        {customForms.map(form => {
          // A form that replaces a built-in one is exported from that card, not its own
          if (form.replaces) return null
          const status = customFormStatus(form, userCampus, selectedGrade)
          // A form whose files are all for other grade levels is not shown for this grade
          if (status === 'otherGrades') return null
          const ready = status === 'ready'
          const isExporting = exporting === form.id
          const isPreviewing = previewing === form.id
          const disabledWhy = !ready
            ? (status === 'noFile' ? 'Its Excel file is not uploaded yet' : 'Its fields are not mapped yet')
            : !canExport ? 'Select a grade level and section first' : ''
          return (
            <div key={`custom-${form.id}`}
                 className="bg-[var(--color-bg-card)] rounded-2xl border border-[var(--color-border)] shadow-sm overflow-hidden flex flex-col">
              <div className="p-4 bg-[var(--color-bg-subtle)]">
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-xl bg-[var(--color-bg-card)] text-[var(--color-text-secondary)]">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-[var(--color-text-primary)]">{form.label}</h3>
                    <p className="text-xs text-[var(--color-text-muted)] mt-0.5 leading-snug">{form.description}</p>
                    <p className="text-[10px] text-[var(--color-text-muted)] mt-1">{describeCustomForm(form)}{form.needsMonth ? ` · ${selectedMonth}` : ''}</p>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-2 flex-wrap">
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${ready
                    ? 'bg-[var(--color-success-light)] text-[var(--color-success-text)]'
                    : 'bg-[var(--color-warning-light)] text-[var(--color-warning-text)]'}`}>
                    {ready ? <CheckCircle className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                    {ready ? "School's own form" : status === 'noFile' ? 'No file yet' : 'Not mapped yet'}
                  </span>
                  {!ready && <span className="text-[10px] text-[var(--color-text-muted)]">Ask the Tech Admin: Settings → Form Templates</span>}
                </div>
              </div>

              {isPreviewing && (
                <div className="border-t border-[var(--color-border)]">
                  <div className="flex items-center justify-between px-4 py-2.5 bg-[var(--color-bg-subtle)]">
                    <span className="text-xs font-semibold text-[var(--color-text-primary)]">
                      Preview · {previewData?.students?.length ?? 0} student{(previewData?.students?.length ?? 0) !== 1 ? 's' : ''}
                    </span>
                    <button onClick={() => { setPreviewing(null); setPreviewData(null) }}
                      className="text-[10px] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] transition">Close</button>
                  </div>
                  <div className="max-h-64 overflow-y-auto">
                    <PreviewTable formId="custom" data={previewData} />
                  </div>
                </div>
              )}

              <div className="mt-auto p-3 flex items-center gap-2 border-t border-[var(--color-border)]">
                <button onClick={() => buildPreview(form.id)} disabled={isExporting || !canExport} title={!canExport ? 'Select a grade level and section first' : ''}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-subtle)] transition disabled:opacity-50">
                  <Eye className="w-3.5 h-3.5" /> {isPreviewing ? 'Refresh' : 'Preview'}
                </button>
                <button onClick={() => handleExport(form.id)} disabled={isExporting || !canExport || !ready} title={disabledWhy}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-[var(--color-action)] text-[var(--color-action-contrast)] hover:bg-[var(--color-action-hover)] transition disabled:opacity-50">
                  {isExporting ? <><Loader className="w-3.5 h-3.5 animate-spin" /> Exporting…</> : <><Download className="w-3.5 h-3.5" /> Export</>}
                </button>
              </div>
            </div>
          )
        })}
      </div>

      {/* Info note */}
      <div className="bg-[var(--color-bg-card)] rounded-2xl border border-[var(--color-border)] p-4 shadow-sm">
        <div className="flex gap-3">
          <Info className="w-4 h-4 text-[var(--color-text-muted)] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[var(--color-text-primary)]">How templates work</p>
            <p className="text-xs text-[var(--color-text-muted)]">
              When the Super Admin uploads a template in <strong>Settings → Form Templates</strong>, the system uses
              that exact file format and auto-fills student names, grades, and attendance. If no template is
              uploaded, a clean DepEd-standard workbook is generated automatically.
            </p>
            <p className="text-xs text-[var(--color-text-muted)] mt-1">
              <strong>SF8 note:</strong> Height, weight, and BMI columns are left blank — health measurements must be
              entered manually or collected separately.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}