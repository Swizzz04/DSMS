/**
 * Dashboard.jsx — ALMIRENE DX Admin Portal
 * ─────────────────────────────────────────────────────────────────
 * Rev. 4 UI Cleanup:
 *  - All hardcoded bg-white/bg-gray-800 panels → .card primitive
 *  - All stat tiles → .stat-card primitive (left-border accent + hover lift)
 *  - Chart panels use .card + CSS token colors for grid/tick
 *  - Header title uses .text-display / .text-heading scale
 *  - Export button uses .btn .btn-primary (matches every other Export button app-wide)
 *  - Page wrapper uses .page-enter for smooth entrance
 *  - Stat card grid uses .stagger for cascade entrance
 *  - Per-campus strip uses .animate-fade-in-up
 *  - Section panels via SectionPanel from SchoolComponents (unchanged)
 *  - No gradients, no shadow-2xl, no hover:scale, no backdrop-blur
 *  - Storage event: e.key === 'almirene_submissions' || e.key === null (✅ fixed)
 *  - Dark mode: all color tokens auto-flip via CSS variables in .dark
 *  - Mobile-first: base mobile, sm:/md:/lg: for desktop
 * ─────────────────────────────────────────────────────────────────
 */

import { useState, useEffect, useCallback } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import {
  Download, Users, FileText, GraduationCap,
  MapPin, BookOpen, Clock, CheckCircle, DollarSign,
  AlertCircle, BarChart2, TrendingUp,
  Settings, Shield, ClipboardList
} from 'lucide-react'
import { Bar, Doughnut } from 'react-chartjs-2'
import {
  Chart as ChartJS,
  CategoryScale, LinearScale,
  BarElement, ArcElement,
  PointElement, LineElement,
  Title, Tooltip, Legend
} from 'chart.js'
import { getSubmissionDueDate, getPaymentStatus, getCampusScope, getUserPermissions } from '../config/appConfig'
import TeacherToday from '../components/dashboard/TeacherToday'
import { chartSummary } from '../utils/chartSummary'
import { useAuth } from '../context/AuthContext'
import { useCampusFilter } from '../context/CampusFilterContext'
import { useAppConfig } from '../context/AppConfigContext'
import { exportMultipleSheets } from '../utils/exportToExcel'
import { useChartTheme } from '../hooks/useChartTheme'
import { CHART_SLOTS, seriesColor, campusColor } from '../utils/chartTheme'
import { SkeletonDashboard, useToast, ToastContainer } from '../components/UIComponents'
import {
  StatCard, CampusMiniCard, SectionPanel, CollectionRateBar,
  EnrollmentStatusPill,
  EnrollmentTable, CampusEnrollmentTable, CampusStudentTable, CampusPaymentTable,
  php
} from '../components/SchoolComponents'

ChartJS.register(
  CategoryScale, LinearScale, BarElement, ArcElement,
  PointElement, LineElement, Title, Tooltip, Legend
)

// ── Load real data from localStorage bridge ──────────────────────
function loadSubmissions() {
  try { return JSON.parse(localStorage.getItem('almirene_submissions') || '[]') } catch { return [] }
}

// ─────────────────────────────────────────────────────────────────
// MAIN DASHBOARD EXPORT
// ─────────────────────────────────────────────────────────────────
/**
 * A stat card that opens its page, with the filter already set (e.g. /enrollments?status=pending).
 * Stays a plain card for a role that can't open that page, so nobody is sent to Access Denied.
 */
function CardLink({ to, page, className = '', style, children }) {
  const { user } = useAuth()
  const allowed = (getUserPermissions(user)?.pages || []).includes(page)
  if (!allowed) return <div className={className} style={style}>{children}</div>
  return (
    <Link to={to} className={`${className} block text-left hover:shadow-md transition focus-ring`} style={style}>
      {children}
    </Link>
  )
}

export default function Dashboard() {
  const { user } = useAuth()
  // In-app navigation (no full reload), so the header campus pick and other state are kept
  const navigate = useNavigate()
  const { activeCampuses, currentSchoolYear, isBasicGrade, isCollegeGrade, getSchoolYearLabel, getSchoolYearsForCampusName } = useAppConfig()
  const { campusFilter = 'all' } = useCampusFilter()
  const [loading, setLoading] = useState(true)
  const [submissions, setSubmissions] = useState(loadSubmissions)
  const { toasts, addToast, removeToast } = useToast()

  // ── Reload when any tab updates enrollments ───────────────────
  useEffect(() => {
    const reload = () => setSubmissions(loadSubmissions())
    // ✅ FIX: Only reload when almirene_submissions key changes
    const handleStorage = (e) => {
      if (e.key === 'almirene_submissions' || e.key === null) reload()
    }
    window.addEventListener('almirene_enrollment_updated', reload)
    window.addEventListener('storage', handleStorage)
    return () => {
      window.removeEventListener('almirene_enrollment_updated', reload)
      window.removeEventListener('storage', handleStorage)
    }
  }, [])

  // Initial load shimmer
  useEffect(() => {
    const t = setTimeout(() => setLoading(false), 150)
    return () => clearTimeout(t)
  }, [])

  // Campus filter change shimmer
  useEffect(() => {
    setLoading(true)
    const t = setTimeout(() => setLoading(false), 100)
    return () => clearTimeout(t)
  }, [campusFilter])

  // ── Role flags ────────────────────────────────────────────────
  const isCollegeReg   = user?.role === 'registrar_college'
  const isBasicReg     = user?.role === 'registrar_basic'
  const isPrincipal    = user?.role === 'principal_basic'
  const isProgramHead  = user?.role === 'program_head'
  const isAccounting   = user?.role === 'accounting'
  const { locked: isCampusLocked, campusName: lockedCampus } = getCampusScope(user)

  // ── Campus scope ──────────────────────────────────────────────
  const effectiveCampusFilter = isCampusLocked
    ? activeCampuses.find(c => c.name === lockedCampus)?.key || campusFilter
    : campusFilter

  // Each campus has its own school year: one campus shows its year, all campuses show every campus's own
  const yearLabel = getSchoolYearLabel(effectiveCampusFilter)

  const shownCampuses = isCampusLocked
    ? activeCampuses.filter(c => c.name === lockedCampus)
    : effectiveCampusFilter === 'all'
      ? activeCampuses
      : activeCampuses.filter(c => c.key === effectiveCampusFilter)

  const campusNames = shownCampuses.map(c => c.name)
  const campusLabel = isCampusLocked
    ? lockedCampus
    : effectiveCampusFilter === 'all'
      ? 'All Campuses'
      : (activeCampuses.find(c => c.key === effectiveCampusFilter)?.name || effectiveCampusFilter)

  const inScope = useCallback((campusName) =>
    isCampusLocked
      ? campusName === lockedCampus
      : effectiveCampusFilter === 'all'
        ? true
        : campusNames.includes(campusName),
  [isCampusLocked, lockedCampus, effectiveCampusFilter, campusNames])

  // ── Derived data ──────────────────────────────────────────────
  const filteredEnrollments = submissions.filter(s => inScope(s.enrollment?.campus || ''))

  const filteredPayments = submissions
    .filter(s =>
      inScope(s.enrollment?.campus || '') &&
      (s.status === 'payment_received' || s.status === 'approved') &&
      (s.amountPaid > 0 || s.paymentHistory?.length > 0)
    )
    .map(s => ({
      campus:     s.enrollment?.campus || '',
      gradeLevel: s.enrollment?.gradeLevel || '',
      totalFee:   s.totalFee   || 0,
      amountPaid: s.amountPaid || 0,
      balance:    s.balance    || 0,
      status:     getPaymentStatus(s.balance || 0, getSubmissionDueDate(s, { getSchoolYearsFor: getSchoolYearsForCampusName, isCollegeGrade }))
    }))

  const filteredStudents = submissions
    .filter(s => inScope(s.enrollment?.campus || '') && s.status === 'approved')
    .map(s => ({
      academic: {
        campus:     s.enrollment?.campus || '',
        gradeLevel: s.enrollment?.gradeLevel || ''
      }
    }))

  // ── Enrollment stats ──────────────────────────────────────────
  const enrTotal           = filteredEnrollments.length
  const enrPending         = filteredEnrollments.filter(e => e.status === 'pending').length
  const enrPaymentReceived = filteredEnrollments.filter(e => e.status === 'payment_received').length
  const enrApproved        = filteredEnrollments.filter(e => e.status === 'approved').length
  const enrRejected        = filteredEnrollments.filter(e => e.status === 'rejected').length
  const basicEnr           = filteredEnrollments.filter(e => isBasicGrade(e.enrollment?.gradeLevel))
  const collegeEnr         = filteredEnrollments.filter(e => isCollegeGrade(e.enrollment?.gradeLevel))

  // ── Student stats ─────────────────────────────────────────────
  const stuTotal   = filteredStudents.length
  const basicStu   = filteredStudents.filter(s => isBasicGrade(s.academic.gradeLevel))
  const collegeStu = filteredStudents.filter(s => isCollegeGrade(s.academic.gradeLevel))

  // ── Payment stats ─────────────────────────────────────────────
  const payRevenue     = filteredPayments.reduce((s, p) => s + p.amountPaid, 0)
  const payOutstanding = filteredPayments.reduce((s, p) => s + p.balance, 0)
  const payTotalFee    = filteredPayments.reduce((s, p) => s + p.totalFee, 0)
  const payPaid        = filteredPayments.filter(p => p.status === 'paid').length
  const payOverdueRows = filteredPayments.filter(p => p.status === 'overdue')
  const payOverdue     = payOverdueRows.length
  const payOverdueAmt  = payOverdueRows.reduce((s, p) => s + p.balance, 0)
  const payWithBalance = filteredPayments.filter(p => p.balance > 0).length
  const collectionRate = payTotalFee > 0 ? Math.round((payRevenue / payTotalFee) * 100) : 0

  // ── Per-campus stats ──────────────────────────────────────────
  const campusStats = shownCampuses.map(c => {
    const cs  = filteredStudents.filter(s => s.academic.campus === c.name)
    const ce  = filteredEnrollments.filter(e => e.enrollment?.campus === c.name)
    const cp  = filteredPayments.filter(p => p.campus === c.name)
    const rev = cp.reduce((s, p) => s + p.amountPaid, 0)
    const tot = cp.reduce((s, p) => s + p.totalFee, 0)
    return {
      name: c.name, key: c.key,
      students:         cs.length,
      basicStu:         cs.filter(s => isBasicGrade(s.academic.gradeLevel)).length,
      collegeStu:       cs.filter(s => isCollegeGrade(s.academic.gradeLevel)).length,
      enrollments:      ce.length,
      pending:          ce.filter(e => e.status === 'pending').length,
      payment_received: ce.filter(e => e.status === 'payment_received').length,
      approved:         ce.filter(e => e.status === 'approved').length,
      rejected:         ce.filter(e => e.status === 'rejected').length,
      revenue:          rev,
      outstanding:      cp.reduce((s, p) => s + p.balance, 0),
      totalFee:         tot,
      collectionRate:   tot > 0 ? Math.round((rev / tot) * 100) : 0,
      overdue:          cp.filter(p => p.status === 'overdue').length
    }
  })

  // ── Chart config ──────────────────────────────────────────────
  // Fixed chart palette (not the school's brand colours); re-reads on theme change.
  const chartClr = useChartTheme()
  const { grid: gridClr, tick: tickClr, success: successClr, info: infoClr, warning: warningClr, error: errorClr, surface: surfaceClr } = chartClr

  const baseOpts = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        labels: {
          color: tickClr,
          font: { size: 11, family: 'Inter, sans-serif' },
          boxWidth: 10,
          boxHeight: 10,
          padding: 14
        }
      },
      tooltip: { mode: 'index', intersect: false }
    },
    scales: {
      x: {
        ticks: { color: tickClr, font: { size: 11 } },
        grid:  { color: gridClr }
      },
      y: {
        ticks: { color: tickClr, font: { size: 11 } },
        grid:  { color: gridClr },
        beginAtZero: true
      }
    }
  }

  const pieOpts = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '68%',
    plugins: {
      legend: {
        position: 'bottom',
        labels: {
          color: tickClr,
          padding: 14,
          font: { size: 11, family: 'Inter, sans-serif' },
          boxWidth: 10,
          boxHeight: 10
        }
      },
      tooltip: { mode: 'index', intersect: false }
    }
  }

  const campusShortName = (name) => name.replace(' Campus', '').replace(' City', '')

  const enrStatusChartData = {
    labels: ['Approved', 'Payment Received', 'Awaiting Payment', 'Rejected'],
    datasets: [{
      data: [enrApproved, enrPaymentReceived, enrPending, enrRejected],
      backgroundColor: [successClr, infoClr, warningClr, errorClr],
      borderColor: surfaceClr,
      borderWidth: 2,
      hoverOffset: 6
    }]
  }

  const campusBarData = {
    labels: campusStats.map(c => campusShortName(c.name)),
    datasets: [
      { label: 'Students',    data: campusStats.map(c => c.students),    backgroundColor: seriesColor(chartClr, CHART_SLOTS.basic), borderRadius: 4 },
      { label: 'Enrollments', data: campusStats.map(c => c.enrollments), backgroundColor: seriesColor(chartClr, CHART_SLOTS.college), borderRadius: 4 },
    ]
  }

  const revenueBarData = {
    labels: campusStats.map(c => campusShortName(c.name)),
    datasets: [
      { label: 'Collected',   data: campusStats.map(c => c.revenue),    backgroundColor: successClr, borderRadius: 4 },
      { label: 'Outstanding', data: campusStats.map(c => c.outstanding), backgroundColor: errorClr, borderRadius: 4 },
    ]
  }

  // ── Export ────────────────────────────────────────────────────
  const handleExport = () => {
    exportMultipleSheets([
      {
        data: [
          { Metric: 'Campus',              Value: campusLabel },
          { Metric: 'School Year',         Value: yearLabel },
          { Metric: 'Total Students',      Value: stuTotal },
          { Metric: 'Basic Ed Students',   Value: basicStu.length },
          { Metric: 'College Students',    Value: collegeStu.length },
          { Metric: 'Total Enrollments',   Value: enrTotal },
          { Metric: 'Pending',             Value: enrPending },
          { Metric: 'Approved',            Value: enrApproved },
          { Metric: 'Rejected',            Value: enrRejected },
          { Metric: 'Total Revenue',       Value: payRevenue },
          { Metric: 'Outstanding Balance', Value: payOutstanding },
          { Metric: 'Collection Rate',     Value: `${collectionRate}%` },
          { Metric: 'Overdue Accounts',    Value: payOverdue },
        ],
        sheetName: 'Summary'
      },
      {
        data: campusStats.map(c => ({
          'Campus':             c.name,
          'Total Students':     c.students,
          'Basic Ed Students':  c.basicStu,
          'College Students':   c.collegeStu,
          'Total Enrollments':  c.enrollments,
          'Pending':            c.pending,
          'Approved':           c.approved,
          'Rejected':           c.rejected,
          'Revenue Collected':  c.revenue,
          'Outstanding':        c.outstanding,
          'Collection Rate':    `${c.collectionRate}%`,
          'Overdue':            c.overdue
        })),
        sheetName: 'Per Campus'
      },
    ], `ALMIRENE_Dashboard_${campusFilter}_${new Date().toISOString().split('T')[0]}`)
  }

  // ── Loading state ─────────────────────────────────────────────
  if (loading) return <SkeletonDashboard />

  // ── Tech Admin / System Admin Dashboard — Welcome ─────────
  if (user?.role === 'technical_admin' || user?.role === 'system_admin') {
    const isSuperAdmin = user.role === 'technical_admin'
    const roleLabel = isSuperAdmin ? 'Super Admin' : 'System Admin'
    const campusLabel = isSuperAdmin ? 'All Campuses' : user.campus

    return (
      <div className="page-enter space-y-5">
        <div>
          <h1 className="text-display text-[var(--color-text-primary)]">Welcome, {user.name?.split(' ')[0] || roleLabel}</h1>
          <p className="text-body text-[var(--color-text-muted)] mt-1">{roleLabel} · {campusLabel}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 stagger">
          {/* Quick action cards */}
          <button onClick={() => navigate('/settings', { state: { tab: 'users' } })} className="stat-card border-[var(--color-primary-readable)] text-left animate-fade-in hover:shadow-md transition">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center"><Users className="w-5 h-5 text-[var(--color-primary-readable)]" /></div>
              <div>
                <p className="text-sm font-bold text-[var(--color-text-primary)]">User Management</p>
                <p className="text-xs text-[var(--color-text-muted)]">{isSuperAdmin ? 'Manage all campus accounts' : 'Manage your campus accounts'}</p>
              </div>
            </div>
          </button>

          {isSuperAdmin && (
            <button onClick={() => navigate('/settings', { state: { tab: 'schoolInfo' } })} className="stat-card border-[var(--color-secondary-readable)] text-left animate-fade-in hover:shadow-md transition">
              <div className="flex items-center gap-3 mb-2">
                <div className="w-10 h-10 bg-secondary/10 rounded-lg flex items-center justify-center"><Settings className="w-5 h-5 text-[var(--color-secondary-readable)]" /></div>
                <div>
                  <p className="text-sm font-bold text-[var(--color-text-primary)]">School Info</p>
                  <p className="text-xs text-[var(--color-text-muted)]">Website content, branding, campuses</p>
                </div>
              </div>
            </button>
          )}

          <div className="stat-card border-[var(--color-border)] animate-fade-in">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 bg-[var(--color-success-light)] rounded-lg flex items-center justify-center"><Shield className="w-5 h-5 text-[var(--color-success-text)]" /></div>
              <div>
                <p className="text-sm font-bold text-[var(--color-text-primary)]">System Status</p>
                <p className="text-xs text-[var(--color-success-text)] font-medium">All systems operational</p>
              </div>
            </div>
          </div>
        </div>

        <div className="card p-5">
          <h3 className="text-sm font-bold text-[var(--color-text-primary)] mb-2">Your Responsibilities</h3>
          <div className="space-y-2">
            {isSuperAdmin ? (
              <>
                <p className="text-xs text-[var(--color-text-secondary)]">• Manage user accounts across all campuses</p>
                <p className="text-xs text-[var(--color-text-secondary)]">• Update school website content (FAQ, programs, about section)</p>
                <p className="text-xs text-[var(--color-text-secondary)]">• Configure system branding (logo, banner, colors)</p>
                <p className="text-xs text-[var(--color-text-secondary)]">• Manage campus configuration and college programs</p>
              </>
            ) : (
              <>
                <p className="text-xs text-[var(--color-text-secondary)]">• Manage user accounts for {campusLabel}</p>
                <p className="text-xs text-[var(--color-text-secondary)]">• Help staff with account issues (password resets, access)</p>
                <p className="text-xs text-[var(--color-text-secondary)]">• Report system issues to the developer</p>
              </>
            )}
          </div>
        </div>
      </div>
    )
  }

  // ── Teacher Dashboard — My Assignments Overview ────────────
  if (user?.role === 'teacher') {
    return (
      <div className="page-enter space-y-5">
        <div>
          <h1 className="text-display text-[var(--color-text-primary)]">Welcome, {user.name?.split(' ')[0] || 'Teacher'}</h1>
          <p className="text-body text-[var(--color-text-muted)] mt-1">Teacher Portal · {user.campus}</p>
        </div>

        {/* Today: each class and whether its attendance is marked yet */}
        <TeacherToday
          campusKey={user.campusKey || activeCampuses?.find(c => c.name === user.campus)?.key || ''}
          schoolYear={currentSchoolYear}
          user={user}
        />


        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 stagger">
          <button onClick={() => navigate('/students')} className="stat-card text-left animate-fade-in hover:shadow-md transition">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center"><Users className="w-5 h-5 text-[var(--color-primary-readable)]" /></div>
              <div>
                <p className="text-sm font-bold text-[var(--color-text-primary)]">My Students</p>
                <p className="text-xs text-[var(--color-text-muted)]">View students in your assigned sections</p>
              </div>
            </div>
          </button>

          <button onClick={() => navigate('/subject-load')} className="stat-card text-left animate-fade-in hover:shadow-md transition">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 bg-secondary/10 rounded-lg flex items-center justify-center"><BookOpen className="w-5 h-5 text-[var(--color-secondary-readable)]" /></div>
              <div>
                <p className="text-sm font-bold text-[var(--color-text-primary)]">Subject Load</p>
                <p className="text-xs text-[var(--color-text-muted)]">View your assigned subjects and sections</p>
              </div>
            </div>
          </button>

          <button onClick={() => navigate('/e-class-record')} className="stat-card text-left animate-fade-in hover:shadow-md transition">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 bg-[var(--color-warning-light)] rounded-lg flex items-center justify-center"><ClipboardList className="w-5 h-5 text-[var(--color-warning-text)]" /></div>
              <div>
                <p className="text-sm font-bold text-[var(--color-text-primary)]">e-Class Record</p>
                <p className="text-xs text-[var(--color-text-muted)]">Enter and submit student grades</p>
              </div>
            </div>
          </button>

          <button onClick={() => navigate('/teacher-forms')} className="stat-card text-left animate-fade-in hover:shadow-md transition">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 bg-[var(--color-cat-violet-bg)] rounded-lg flex items-center justify-center"><FileText className="w-5 h-5 text-[var(--color-cat-violet-text)]" /></div>
              <div>
                <p className="text-sm font-bold text-[var(--color-text-primary)]">Teacher Forms</p>
                <p className="text-xs text-[var(--color-text-muted)]">Attendance, reports, and other forms</p>
              </div>
            </div>
          </button>
        </div>

        <div className="card p-5">
          <h3 className="text-sm font-bold text-[var(--color-text-primary)] mb-2">Quick Guide</h3>
          <div className="space-y-2">
            <p className="text-xs text-[var(--color-text-secondary)]">• Enter student grades in <span className="font-semibold">e-Class Record</span></p>
            <p className="text-xs text-[var(--color-text-secondary)]">• Fill out attendance and reports in <span className="font-semibold">Teacher Forms</span></p>
            <p className="text-xs text-[var(--color-text-secondary)]">• Check your subject assignments in <span className="font-semibold">Subject Load</span></p>
            <p className="text-xs text-[var(--color-text-secondary)]">• View your students' profiles and records in <span className="font-semibold">Students</span></p>
          </div>
          {/* Dev tool — seed mock data for testing. import.meta.env.DEV is false in a
              production build, so Vite removes this button AND the seed module from the bundle. */}
          {import.meta.env.DEV && (
            <div className="mt-3 pt-3 border-t border-[var(--color-border)]">
              <button onClick={() => {
                import('../utils/seedGradeTestData').then(m => {
                  m.seedGradeTestData()
                  addToast('Test data seeded! Go to e-Class Record to test grade entry.', 'success')
                }).catch(() => addToast('Seed file not found', 'error'))
              }} className="text-[10px] text-[var(--color-text-muted)] hover:text-[var(--color-primary-readable)] transition underline">
                🧪 Seed test data (dev only)
              </button>
            </div>
          )}
        </div>
        <ToastContainer toasts={toasts} removeToast={removeToast} />
      </div>
    )
  }
  if (user?.role === 'admin') {
    // Contrast-safe brand colour for the campus card accent border (UI chrome, not a chart colour).
    const primaryReadable = getComputedStyle(document.documentElement).getPropertyValue('--color-primary-readable').trim()

    // Chart.js data — Students per campus (bar)
    const studentBarData = {
      labels: campusStats.map(c => c.name.replace(' City Campus', '').replace(' Campus', '')),
      datasets: [
        {
          label: 'Basic Ed',
          data: campusStats.map(c => c.basicStu),
          backgroundColor: seriesColor(chartClr, CHART_SLOTS.basic),
          borderRadius: 6
        },
        {
          label: 'College',
          data: campusStats.map(c => c.collegeStu),
          backgroundColor: seriesColor(chartClr, CHART_SLOTS.college),
          borderRadius: 6
        },
      ]
    }

    // Chart.js data — Income per campus (doughnut)
    const incomeData = {
      labels: campusStats.map(c => c.name.replace(' City Campus', '').replace(' Campus', '')),
      datasets: [{
        data: campusStats.map(c => c.revenue),
        backgroundColor: campusStats.map(c => campusColor(chartClr, c.key, activeCampuses)),
        borderColor: surfaceClr,
        borderWidth: 2,
        hoverOffset: 8
      }]
    }

    // Chart.js data — Enrollment per campus (bar)
    const enrollBarData = {
      labels: campusStats.map(c => c.name.replace(' City Campus', '').replace(' Campus', '')),
      datasets: [{
        label: 'Enrollments',
        data: campusStats.map(c => c.enrollments),
        backgroundColor: campusStats.map(c => campusColor(chartClr, c.key, activeCampuses)),
        borderRadius: 6
      }]
    }

    // Themed like the other dashboards: tick / legend / grid colours follow light and dark.
    const barOptions = {
      ...baseOpts,
      plugins: {
        ...baseOpts.plugins,
        legend: { position: 'bottom', labels: { ...baseOpts.plugins.legend.labels, usePointStyle: true, padding: 16 } },
      },
      scales: { ...baseOpts.scales, x: { ...baseOpts.scales.x, grid: { display: false } } },
    }

    const doughnutOptions = { ...pieOpts, cutout: '65%' }

    return (
      <div className="page-enter space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <h1 className="text-display text-[var(--color-text-primary)]">Owner Dashboard</h1>
            <p className="text-body text-[var(--color-text-muted)] mt-1">{getSchoolYearLabel('all')} · All Campuses · Executive Overview</p>
          </div>
          <button onClick={handleExport} className="btn btn-primary self-start"><Download className="w-4 h-4" /> Export Report</button>
        </div>

        {/* Grand totals */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 stagger">
          <CardLink to="/students" page="students" className="stat-card animate-fade-in" style={{ borderLeftColor: 'var(--color-info)' }}>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-[var(--color-text-muted)]">Total Students</span>
              <Users className="w-5 h-5 text-[var(--color-info-text)]" />
            </div>
            <p className="text-2xl font-bold text-[var(--color-text-primary)]">{stuTotal}</p>
            <p className="text-xs text-[var(--color-text-muted)] mt-1">Across {campusStats.length} campuses</p>
          </CardLink>

          <CardLink to="/payments" page="payments" className="stat-card animate-fade-in" style={{ borderLeftColor: 'var(--color-success)' }}>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-[var(--color-text-muted)]">Total Income</span>
              <DollarSign className="w-5 h-5 text-[var(--color-success-text)]" />
            </div>
            <p className="text-2xl font-bold text-[var(--color-text-primary)]">{php(payRevenue)}</p>
            <p className="text-xs text-[var(--color-text-muted)] mt-1">Collection rate: {collectionRate}%</p>
          </CardLink>

          <CardLink to="/enrollments" page="enrollments" className="stat-card animate-fade-in" style={{ borderLeftColor: 'var(--color-primary-readable)' }}>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-[var(--color-text-muted)]">Total Enrollments</span>
              <FileText className="w-5 h-5 text-[var(--color-primary-readable)]" />
            </div>
            <p className="text-2xl font-bold text-[var(--color-text-primary)]">{enrTotal}</p>
            <p className="text-xs text-[var(--color-text-muted)] mt-1">This school year</p>
          </CardLink>

          <CardLink to="/payments?status=balance" page="payments" className="stat-card animate-fade-in" style={{ borderLeftColor: 'var(--color-secondary-readable)' }}>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-[var(--color-text-muted)]">Outstanding Balance</span>
              <AlertCircle className="w-5 h-5 text-[var(--color-warning-text)]" />
            </div>
            <p className="text-2xl font-bold text-[var(--color-text-primary)]">{php(payOutstanding)}</p>
            <p className="text-xs text-[var(--color-text-muted)] mt-1">Uncollected</p>
          </CardLink>
        </div>

        {/* Per-campus summary cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 stagger">
          {campusStats.map(c => (
            <div key={c.key} className="card p-4 animate-fade-in" style={{ borderLeft: `4px solid ${primaryReadable}` }}>
              <h3 className="text-sm font-bold text-[var(--color-text-primary)] mb-3">{c.name.replace(' City Campus', '').replace(' Campus', '')}</h3>
              <div className="grid grid-cols-2 gap-y-2 gap-x-4 text-xs">
                <div><span className="text-[var(--color-text-muted)]">Students</span><p className="font-bold text-[var(--color-text-primary)] text-base">{c.students}</p></div>
                <div><span className="text-[var(--color-text-muted)]">Enrollments</span><p className="font-bold text-[var(--color-text-primary)] text-base">{c.enrollments}</p></div>
                <div><span className="text-[var(--color-text-muted)]">Basic Ed</span><p className="font-semibold text-[var(--color-text-primary)]">{c.basicStu}</p></div>
                <div><span className="text-[var(--color-text-muted)]">College</span><p className="font-semibold text-[var(--color-text-primary)]">{c.collegeStu}</p></div>
                <div><span className="text-[var(--color-text-muted)]">Income</span><p className="font-semibold text-[var(--color-success-text)]">{php(c.revenue)}</p></div>
                <div><span className="text-[var(--color-text-muted)]">Balance</span><p className="font-semibold text-[var(--color-warning-text)]">{php(c.outstanding)}</p></div>
              </div>
            </div>
          ))}
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="card p-5">
            <h3 className="text-sm font-bold text-[var(--color-text-primary)] mb-4">Students by Campus & Department</h3>
            <div style={{ height: 260 }} role="img" aria-label={chartSummary('Students by campus and department', studentBarData)}><Bar data={studentBarData} options={barOptions} /></div>
          </div>
          <div className="card p-5">
            <h3 className="text-sm font-bold text-[var(--color-text-primary)] mb-4">Income Distribution by Campus</h3>
            <div style={{ height: 260 }} role="img" aria-label={chartSummary('Income distribution by campus', incomeData)}><Doughnut data={incomeData} options={doughnutOptions} /></div>
          </div>
        </div>

        <div className="card p-5">
          <h3 className="text-sm font-bold text-[var(--color-text-primary)] mb-4">Enrollments per Campus</h3>
          <div style={{ height: 220 }} role="img" aria-label={chartSummary('Enrollments per campus', enrollBarData)}><Bar data={enrollBarData} options={{ ...barOptions, plugins: { ...barOptions.plugins, legend: { display: false } } }} /></div>
        </div>
      </div>
    )
  }

  // ── Registrar dashboards ──────────────────────────────────────
  if (isCollegeReg || isBasicReg) {
    return (
      <RegistrarDashboard
        user={user}
        currentSchoolYear={currentSchoolYear}
        isBasicReg={isBasicReg}
      />
    )
  }

  // ── Dashboard title helper ────────────────────────────────────
  const dashboardTitle = () => {
    if (user?.role === 'accounting')      return 'Accounting Dashboard'
    if (user?.role === 'principal_basic') return 'Principal Dashboard'
    if (user?.role === 'admin')           return 'Owner Dashboard'
    if (isProgramHead)                    return 'Program Head Dashboard'
    return 'Admin Dashboard'
  }

  // ═════════════════════════════════════════════════════════════
  // ADMIN / ACCOUNTING / PRINCIPAL LAYOUT
  // ═════════════════════════════════════════════════════════════
  return (
    <div className="page-enter space-y-5">

      {/* ── Page header ──────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h1 className="text-display text-[var(--color-text-primary)]">
            {dashboardTitle()}
          </h1>
          <p className="text-body text-[var(--color-text-muted)] mt-1">
            {yearLabel} · {campusLabel} · Summary Report
          </p>
        </div>

        <button
          onClick={handleExport}
          className="btn btn-ghost self-start"
        >
          <Download className="w-4 h-4" />
          Export Report
        </button>
      </div>

      {/* ── Campus-locked banner ──────────────────────────────── */}

      {/* ── Grand stat cards ──────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3 stagger">

        {/* Total Students */}
        <CardLink to="/students" page="students" className="stat-card animate-fade-in" style={{ borderLeftColor: 'var(--color-info)' }}>
          <div className="flex items-center justify-between mb-2">
            <p className="text-caption font-semibold text-[var(--color-text-muted)] uppercase tracking-wide">
              Total Students
            </p>
            <Users className="w-4 h-4 text-[var(--color-info-text)] opacity-80" />
          </div>
          <p className="text-2xl font-bold text-[var(--color-text-primary)]">
            {stuTotal.toLocaleString()}
          </p>
          <p className="text-caption text-[var(--color-text-muted)] mt-1">{campusLabel}</p>
        </CardLink>

        {/* Total Enrollments */}
        <CardLink to="/enrollments" page="enrollments" className="stat-card animate-fade-in" style={{ borderLeftColor: 'var(--color-primary-readable)' }}>
          <div className="flex items-center justify-between mb-2">
            <p className="text-caption font-semibold text-[var(--color-text-muted)] uppercase tracking-wide">
              Total Enrollments
            </p>
            <FileText className="w-4 h-4 text-[var(--color-primary-readable)] opacity-80" />
          </div>
          <p className="text-2xl font-bold text-[var(--color-text-primary)]">
            {enrTotal.toLocaleString()}
          </p>
          <p className="text-caption text-[var(--color-text-muted)] mt-1">
            {enrPending > 0 ? `${enrPending} awaiting payment` : 'No pending'}
            {enrPaymentReceived > 0 ? ` · ${enrPaymentReceived} ready` : ''}
          </p>
        </CardLink>

        {/* Total Revenue */}
        <CardLink to="/payments" page="payments" className="stat-card animate-fade-in" style={{ borderLeftColor: 'var(--color-success)' }}>
          <div className="flex items-center justify-between mb-2">
            <p className="text-caption font-semibold text-[var(--color-text-muted)] uppercase tracking-wide">
              Total Revenue
            </p>
            <TrendingUp className="w-4 h-4 text-[var(--color-success-text)] opacity-80" />
          </div>
          <p className="text-2xl font-bold text-[var(--color-success-text)]">
            {php(payRevenue)}
          </p>
          <p className="text-caption text-[var(--color-text-muted)] mt-1">
            {collectionRate}% collection rate
          </p>
        </CardLink>

        {/* Outstanding */}
        <CardLink to="/payments?status=balance" page="payments"
          className="stat-card animate-fade-in"
          style={{ borderLeftColor: payOverdue > 0 ? 'var(--color-error)' : 'var(--color-border-strong)' }}
        >
          <div className="flex items-center justify-between mb-2">
            <p className="text-caption font-semibold text-[var(--color-text-muted)] uppercase tracking-wide">
              Outstanding
            </p>
            <AlertCircle className={`w-4 h-4 opacity-80 ${payOverdue > 0 ? 'text-[var(--color-error-text)]' : 'text-[var(--color-text-muted)]'}`} />
          </div>
          <p className={`text-2xl font-bold ${payOutstanding > 0 ? 'text-[var(--color-error-text)]' : 'text-[var(--color-text-primary)]'}`}>
            {php(payOutstanding)}
          </p>
          <p className="text-caption text-[var(--color-text-muted)] mt-1">
            {payWithBalance > 0
              ? `${payWithBalance} account${payWithBalance === 1 ? '' : 's'} with a balance`
              : 'All accounts paid'}
          </p>
        </CardLink>

        {/* Overdue Accounts */}
        <CardLink to="/payments?status=overdue" page="payments"
          className="stat-card animate-fade-in col-span-2 lg:col-span-4 xl:col-span-1"
          style={{ borderLeftColor: payOverdue > 0 ? 'var(--color-error)' : 'var(--color-success)' }}
        >
          <div className="flex items-center justify-between mb-2">
            <p className="text-caption font-semibold text-[var(--color-text-muted)] uppercase tracking-wide">
              Overdue Accounts
            </p>
            <Clock className={`w-4 h-4 opacity-80 ${payOverdue > 0 ? 'text-[var(--color-error-text)]' : 'text-[var(--color-success-text)]'}`} />
          </div>
          <p className={`text-2xl font-bold ${payOverdue > 0 ? 'text-[var(--color-error-text)]' : 'text-[var(--color-text-primary)]'}`}>
            {payOverdue.toLocaleString()}
          </p>
          <p className="text-caption text-[var(--color-text-muted)] mt-1">
            {payOverdue > 0 ? `${php(payOverdueAmt)} past due` : 'Nothing past due'}
          </p>
        </CardLink>

      </div>

      {/* ── Per-campus strip ──────────────────────────────────── */}
      {campusStats.length > 1 && !isCampusLocked && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {campusStats.map((c, i) => (
            <div
              key={c.name}
              className="animate-fade-in-up"
              style={{ animationDelay: `${i * 60}ms` }}
            >
              <CampusMiniCard campusStat={c} />
            </div>
          ))}
        </div>
      )}

      {/* ── Charts row ────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">

        {/* Enrollment Status Doughnut */}
        <div className="card p-5">
          <div className="flex items-center gap-2 mb-1">
            <BarChart2 className="w-4 h-4 text-[var(--color-primary-readable)]" />
            <h3 className="text-subheading text-[var(--color-text-primary)]">
              Enrollment Status
            </h3>
          </div>
          <p className="text-caption text-[var(--color-text-muted)] mb-4">{campusLabel}</p>
          <div style={{ height: 200 }} className="flex items-center justify-center"
            {...(enrTotal > 0 ? { role: 'img', 'aria-label': chartSummary('Enrollment status', enrStatusChartData) } : {})}>
            {enrTotal > 0
              ? <Doughnut data={enrStatusChartData} options={pieOpts} />
              : <p className="text-small text-[var(--color-text-muted)]">No enrollment data</p>
            }
          </div>
        </div>

        {/* Campus Bar Chart — Students & Enrollments OR Revenue */}
        {!isAccounting ? (
          <div className="card p-5 lg:col-span-2">
            <div className="flex items-center gap-2 mb-1">
              <Users className="w-4 h-4 text-[var(--color-info-text)]" />
              <h3 className="text-subheading text-[var(--color-text-primary)]">
                Students &amp; Enrollments by Campus
              </h3>
            </div>
            <p className="text-caption text-[var(--color-text-muted)] mb-4">{yearLabel}</p>
            <div style={{ height: 200 }} role="img" aria-label={chartSummary('Students and enrollments by campus', campusBarData)}>
              <Bar data={campusBarData} options={baseOpts} />
            </div>
          </div>
        ) : (
          <div className="card p-5 lg:col-span-2">
            <div className="flex items-center gap-2 mb-1">
              <DollarSign className="w-4 h-4 text-[var(--color-success-text)]" />
              <h3 className="text-subheading text-[var(--color-text-primary)]">
                Revenue vs Outstanding
              </h3>
            </div>
            <p className="text-caption text-[var(--color-text-muted)] mb-4">
              {campusLabel} · {yearLabel}
            </p>
            <div style={{ height: 200 }} role="img" aria-label={chartSummary('Revenue vs outstanding', revenueBarData)}>
              <Bar
                data={revenueBarData}
                options={{
                  ...baseOpts,
                  scales: {
                    ...baseOpts.scales,
                    y: {
                      ...baseOpts.scales.y,
                      ticks: {
                        ...baseOpts.scales.y.ticks,
                        callback: (v) => `₱${(v / 1000).toFixed(0)}k`
                      }
                    }
                  }
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* ══ ENROLLMENTS SECTION ══════════════════════════════════ */}
      {!isAccounting && (
        <SectionPanel
          title="Enrollments Summary"
          icon={<FileText className="w-4 h-4" />}
          colorCls="text-[var(--color-primary-readable)] bg-[var(--color-primary-light)]"
          pills={[
            `${enrTotal} total`,
            enrPending > 0 && `${enrPending} pending`,
          ]}
        >
          {/* Status tiles */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
            {[
              {
                label: 'Total',
                val:   enrTotal,
                color: 'text-[var(--color-text-primary)]',
                bg:    'bg-[var(--color-bg-subtle)]'
              },
              {
                label: 'Awaiting Payment',
                val:   enrPending,
                color: 'text-[var(--color-warning-text)]',
                bg:    'bg-[var(--color-warning-light)]'
              },
              {
                label: 'Payment Received',
                val:   enrPaymentReceived,
                color: 'text-[var(--color-info-text)]',
                bg:    'bg-[var(--color-info-light)]'
              },
              {
                label: 'Approved',
                val:   enrApproved,
                color: 'text-[var(--color-success-text)]',
                bg:    'bg-[var(--color-success-light)]'
              },
            ].map(s => (
              <div key={s.label} className={`${s.bg} rounded-[var(--radius-lg)] p-3 text-center`}>
                <p className={`text-2xl font-bold ${s.color}`}>{s.val}</p>
                <p className="text-caption text-[var(--color-text-muted)] mt-0.5">{s.label}</p>
              </div>
            ))}
          </div>

          {/* Basic Ed vs College breakdown */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
            {[
              {
                label: 'Basic Education',
                icon:  <BookOpen className="w-4 h-4 text-[var(--color-success-text)]" />,
                enr:   basicEnr
              },
              {
                label: 'College',
                icon:  <GraduationCap className="w-4 h-4 text-[var(--color-info-text)]" />,
                enr:   collegeEnr
              },
            ].map(d => (
              <div
                key={d.label}
                className="bg-[var(--color-bg-subtle)] rounded-[var(--radius-lg)] p-4"
              >
                <div className="flex items-center gap-2 mb-3">
                  {d.icon}
                  <p className="text-small font-semibold text-[var(--color-text-primary)]">
                    {d.label}
                  </p>
                  <span className="ml-auto text-small font-bold text-[var(--color-text-primary)]">
                    {d.enr.length}
                  </span>
                </div>
                {[
                  { label: 'Pending',  val: d.enr.filter(e => e.status === 'pending').length,  cls: 'text-[var(--color-warning-text)]' },
                  { label: 'Approved', val: d.enr.filter(e => e.status === 'approved').length, cls: 'text-[var(--color-success-text)]' },
                  { label: 'Rejected', val: d.enr.filter(e => e.status === 'rejected').length, cls: 'text-[var(--color-error-text)]'   },
                ].map(r => (
                  <div key={r.label} className="flex items-center justify-between text-xs py-0.5">
                    <span className="text-[var(--color-text-muted)]">{r.label}</span>
                    <span className={`font-semibold ${r.cls}`}>{r.val}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>

          <CampusEnrollmentTable campusStats={campusStats} />

          {filteredEnrollments.length > 0 && (
            <div className="mt-4">
              <p className="text-label text-[var(--color-text-muted)] mb-2">
                Recent Applications
              </p>
              <EnrollmentTable enrollments={filteredEnrollments} limit={5} />
            </div>
          )}
        </SectionPanel>
      )}

      {/* ══ STUDENTS SECTION ══════════════════════════════════════ */}
      {!isAccounting && (
        <SectionPanel
          title="Students Summary"
          icon={<Users className="w-4 h-4" />}
          colorCls="text-[var(--color-info-text)] bg-[var(--color-info-light)]"
          pills={[`${stuTotal} total`]}
        >
          {/* Overview tiles */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
            <div className="bg-[var(--color-bg-subtle)] rounded-[var(--radius-lg)] p-4 text-center">
              <p className="text-3xl font-bold text-[var(--color-text-primary)]">{stuTotal}</p>
              <p className="text-caption text-[var(--color-text-muted)] mt-1">Total Students</p>
            </div>
            <div className="bg-[var(--color-success-light)] rounded-[var(--radius-lg)] p-4 text-center">
              <p className="text-3xl font-bold text-[var(--color-success-text)]">{basicStu.length}</p>
              <p className="text-caption text-[var(--color-text-muted)] mt-1">Basic Education</p>
            </div>
            <div className="bg-[var(--color-info-light)] rounded-[var(--radius-lg)] p-4 text-center">
              <p className="text-3xl font-bold text-[var(--color-info-text)]">{collegeStu.length}</p>
              <p className="text-caption text-[var(--color-text-muted)] mt-1">College</p>
            </div>
          </div>

          <CampusStudentTable campusStats={campusStats} stuTotal={stuTotal} />
        </SectionPanel>
      )}

      {/* ══ PAYMENTS SECTION ══════════════════════════════════════ */}
      {!isPrincipal && !isProgramHead && (
        <SectionPanel
          title="Payments Summary"
          icon={<DollarSign className="w-4 h-4" />}
          colorCls="text-[var(--color-success-text)] bg-[var(--color-success-light)]"
          pills={[
            `${collectionRate}% collected`,
            payOverdue > 0 && `${payOverdue} overdue`,
          ]}
        >
          {/* Stat tiles */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
            {[
              {
                label: 'Expected',
                val:   php(payTotalFee),
                color: 'text-[var(--color-text-primary)]',
                bg:    'bg-[var(--color-bg-subtle)]'
              },
              {
                label: 'Collected',
                val:   php(payRevenue),
                color: 'text-[var(--color-success-text)]',
                bg:    'bg-[var(--color-success-light)]'
              },
              {
                label: 'Outstanding',
                val:   php(payOutstanding),
                color: 'text-[var(--color-error-text)]',
                bg:    'bg-[var(--color-error-light)]'
              },
              {
                label: 'Fully Paid',
                val:   `${payPaid}`,
                color: 'text-[var(--color-info-text)]',
                bg:    'bg-[var(--color-info-light)]'
              },
            ].map(s => (
              <div key={s.label} className={`${s.bg} rounded-[var(--radius-lg)] p-3 text-center`}>
                <p className={`text-xl font-bold ${s.color}`}>{s.val}</p>
                <p className="text-caption text-[var(--color-text-muted)] mt-0.5">{s.label}</p>
              </div>
            ))}
          </div>

          <CollectionRateBar
            rate={collectionRate}
            collected={payRevenue}
            expected={payTotalFee}
          />

          {/* Revenue chart */}
          <div className="bg-[var(--color-bg-subtle)] rounded-[var(--radius-lg)] p-4 mt-4">
            <p className="text-small font-semibold text-[var(--color-text-primary)] mb-3">
              Revenue by Campus
            </p>
            <div style={{ height: 160 }} role="img" aria-label={chartSummary('Revenue by campus', revenueBarData)}>
              <Bar
                data={revenueBarData}
                options={{
                  ...baseOpts,
                  scales: {
                    ...baseOpts.scales,
                    y: {
                      ...baseOpts.scales.y,
                      ticks: {
                        ...baseOpts.scales.y.ticks,
                        callback: (v) => `₱${(v / 1000).toFixed(0)}k`
                      }
                    }
                  }
                }}
              />
            </div>
          </div>

          <div className="mt-4">
            <CampusPaymentTable campusStats={campusStats} />
          </div>
        </SectionPanel>
      )}

    </div>
  )
}


// ─────────────────────────────────────────────────────────────────
// REGISTRAR DASHBOARD
// Shown to registrar_basic and registrar_college roles.
// Campus-locked, department-scoped view.
// ─────────────────────────────────────────────────────────────────
function RegistrarDashboard({ user, currentSchoolYear, isBasicReg }) {
  const { isBasicGrade, isCollegeGrade } = useAppConfig()

  const [submissions, setSubmissions] = useState(loadSubmissions)

  // ✅ FIX: Storage event correctly checks almirene_submissions key
  useEffect(() => {
    const reload = () => setSubmissions(loadSubmissions())
    const handleStorage = (e) => {
      if (e.key === 'almirene_submissions' || e.key === null) reload()
    }
    window.addEventListener('almirene_enrollment_updated', reload)
    window.addEventListener('storage', handleStorage)
    return () => {
      window.removeEventListener('almirene_enrollment_updated', reload)
      window.removeEventListener('storage', handleStorage)
    }
  }, [])

  const campusSubs = submissions.filter(s => s.enrollment?.campus === user.campus)

  const enrollments = campusSubs.filter(s =>
    isBasicReg
      ? isBasicGrade(s.enrollment?.gradeLevel)
      : isCollegeGrade(s.enrollment?.gradeLevel)
  )

  const students = campusSubs
    .filter(s => s.status === 'approved')
    .filter(s =>
      isBasicReg
        ? isBasicGrade(s.enrollment?.gradeLevel)
        : isCollegeGrade(s.enrollment?.gradeLevel)
    )

  const stats = {
    total:            enrollments.length,
    pending:          enrollments.filter(e => e.status === 'pending').length,
    payment_received: enrollments.filter(e => e.status === 'payment_received').length,
    approved:         enrollments.filter(e => e.status === 'approved').length
  }

  const pct = (n) => stats.total > 0 ? Math.round((n / stats.total) * 100) : 0

  // Brand accents per registrar type
  const accentText   = isBasicReg ? 'text-[var(--color-success-text)]' : 'text-[var(--color-primary-readable)]'
  const borderLeft   = isBasicReg ? 'var(--color-success)' : 'var(--color-primary-readable)'

  return (
    <div className="page-enter space-y-5">

      {/* Header */}
      <div>
        <h1 className="text-display text-[var(--color-text-primary)]">
          {isBasicReg ? 'Basic Education' : 'College Registrar'} Dashboard
        </h1>
        <p className="text-body text-[var(--color-text-muted)] mt-1">
          {currentSchoolYear} · {user.campus}
        </p>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 stagger">

        <CardLink to="/students" page="students" className="stat-card animate-fade-in" style={{ borderLeftColor: borderLeft }}>
          <div className="flex items-center justify-between mb-2">
            <p className="text-caption font-semibold text-[var(--color-text-muted)] uppercase tracking-wide">
              Total Students
            </p>
            <Users className={`w-4 h-4 opacity-80 ${accentText}`} />
          </div>
          <p className="text-2xl font-bold text-[var(--color-text-primary)]">{students.length}</p>
          <p className="text-caption text-[var(--color-text-muted)] mt-1">Approved enrollments</p>
        </CardLink>

        <CardLink to="/enrollments?status=pending" page="enrollments" className="stat-card animate-fade-in" style={{ borderLeftColor: 'var(--color-warning)' }}>
          <div className="flex items-center justify-between mb-2">
            <p className="text-caption font-semibold text-[var(--color-text-muted)] uppercase tracking-wide">
              Awaiting Payment
            </p>
            <Clock className="w-4 h-4 text-[var(--color-warning-text)] opacity-80" />
          </div>
          <p className="text-2xl font-bold text-[var(--color-text-primary)]">{stats.pending}</p>
          <p className="text-caption text-[var(--color-text-muted)] mt-1">{pct(stats.pending)}% of total</p>
        </CardLink>

        <CardLink to="/enrollments?status=payment_received" page="enrollments" className="stat-card animate-fade-in" style={{ borderLeftColor: 'var(--color-info)' }}>
          <div className="flex items-center justify-between mb-2">
            <p className="text-caption font-semibold text-[var(--color-text-muted)] uppercase tracking-wide">
              Payment Received
            </p>
            <DollarSign className="w-4 h-4 text-[var(--color-info-text)] opacity-80" />
          </div>
          <p className="text-2xl font-bold text-[var(--color-text-primary)]">{stats.payment_received}</p>
          <p className="text-caption text-[var(--color-text-muted)] mt-1">Ready for approval</p>
        </CardLink>

        <CardLink to="/enrollments?status=approved" page="enrollments" className="stat-card animate-fade-in" style={{ borderLeftColor: 'var(--color-success)' }}>
          <div className="flex items-center justify-between mb-2">
            <p className="text-caption font-semibold text-[var(--color-text-muted)] uppercase tracking-wide">
              Approved
            </p>
            <CheckCircle className="w-4 h-4 text-[var(--color-success-text)] opacity-80" />
          </div>
          <p className="text-2xl font-bold text-[var(--color-text-primary)]">{stats.approved}</p>
          <p className="text-caption text-[var(--color-text-muted)] mt-1">{pct(stats.approved)}% approval rate</p>
        </CardLink>

      </div>

      {/* Recent applications table */}
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--color-border)] flex items-center justify-between">
          <h3 className={`text-small font-semibold flex items-center gap-2 ${accentText}`}>
            <FileText className="w-4 h-4" />
            Recent Enrollment Applications
          </h3>
          <span className="text-caption text-[var(--color-text-muted)]">
            {enrollments.length} total
          </span>
        </div>

        {enrollments.length === 0 ? (
          <p className="px-5 py-10 text-center text-small text-[var(--color-text-muted)]">
            No enrollment data for your campus.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[640px]">
              <thead className="bg-[var(--color-bg-subtle)]">
                <tr>
                  {['Reference', 'Student', 'Level / Program', 'Type', 'Status', 'Date'].map(h => (
                    <th
                      key={h}
                      className="px-4 py-2.5 text-left text-caption font-semibold text-[var(--color-text-muted)] uppercase tracking-wider whitespace-nowrap"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {enrollments.map(e => (
                  <tr key={e.id} className="table-row">
                    <td className={`px-4 py-3 font-mono text-xs ${accentText} whitespace-nowrap`}>
                      {e.referenceNumber}
                    </td>
                    <td className="px-4 py-3 font-medium text-[var(--color-text-primary)] whitespace-nowrap">
                      {e.student?.firstName} {e.student?.lastName}
                    </td>
                    <td className="px-4 py-3 text-[var(--color-text-secondary)] whitespace-nowrap">
                      {e.enrollment?.gradeLevel}
                    </td>
                    <td className="px-4 py-3 text-[var(--color-text-muted)] whitespace-nowrap capitalize">
                      {e.enrollment?.studentType}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <EnrollmentStatusPill status={e.status} />
                    </td>
                    <td className="px-4 py-3 text-caption text-[var(--color-text-muted)] whitespace-nowrap">
                      {new Date(e.submittedDate).toLocaleDateString('en-US', {
                        month: 'short', day: 'numeric', year: 'numeric'
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

    </div>
  )
}