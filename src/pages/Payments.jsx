import { useState, useEffect, useLayoutEffect, useRef, useMemo } from 'react'
import {
  Search, DollarSign, Eye, Download, Receipt, Clock,
  CheckCircle, AlertCircle, XCircle, ChevronRight,
  MapPin, BookOpen, GraduationCap, ChevronDown, ChevronUp,
  TrendingUp, Banknote, X, CreditCard, Printer, Plus, Calendar,
  FileText, Users, Filter, Tag, Building2
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useAppConfig } from '../context/AppConfigContext'
import { useCampusFilter } from '../context/CampusFilterContext'
import { exportToExcel, exportMultipleSheets } from '../utils/exportToExcel'
import { PageSkeleton, EmptyState, useToast, ToastContainer, ModalPortal, ExportButton } from '../components/UIComponents'
import GroupedSelect from '../components/GroupedSelect'
import { buildGradeLevelGroups } from '../utils/studentSearch'
import { SortTh, Pager, useTablePaging } from '../components/DataTable'
import SchoolLogo from '../components/SchoolLogo'
import DatePicker from '../components/DatePicker'
import { printReceiptHtml } from '../utils/printReceipt'
import { escapeHtml } from '../utils/escapeHtml'
import { resolveBrandColors } from '../utils/themeInitializer'
import { printPaletteCss } from '../utils/printPalette'
import { getSubmissionDueDate, getPaymentStatus, getExtensionPolicy, shiftDays, daysPast, toYMD, todayYMD, getCampusScope } from '../config/appConfig'
import { isOrNumberUsed } from '../utils/orNumbers'
import {
  DeptPaymentCard,
  ProgramPaymentCard,
  PaymentStatusBadge as StatusBadge,
  DEPT_STYLES, PROG_COLORS,
  DeptToggle as SharedDeptToggle
} from '../components/SchoolComponents'


// ── helpers ────────────────────────────────────────────────────────
const php = (n) =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', minimumFractionDigits: 0 }).format(n ?? 0)

/**
 * Reads school name + brand colors from almirene_website_content (School Info
 * settings), the same source Sidebar.jsx / Login.jsx already read from.
 * Colours come from resolveBrandColors (the school's saved pair, or the neutral
 * defaults), so no specific school's colours are hardcoded here.
 */
function getSchoolBrand() {
  let name = 'School Management System'
  let logo = ''
  let primaryColor = ''
  let secondaryColor = ''
  try {
    const saved = JSON.parse(localStorage.getItem('almirene_website_content') || '{}')
    if (saved.schoolName)     name = saved.schoolName
    if (saved.logoUrl)        logo = saved.logoUrl
    // Printed pages are always on white paper, so use the light pair (never the dark-mode swap)
    const brand = resolveBrandColors(saved.primaryColor, saved.secondaryColor, false)
    primaryColor = brand.primary
    secondaryColor = brand.secondary
  } catch {}
  return { name, logo, primaryColor, secondaryColor }
}

// ADMIN PAYMENTS OVERVIEW
// ════════════════════════════════════════════════════════════════════
function AdminPaymentsOverview({ payments, campusFilter, activeCampuses, addToast }) {
  const { getSchoolYearLabel } = useAppConfig()
  const { isBasicGrade, isCollegeGrade, getCampusBasicEdGroups, getProgramYearLevels } = useAppConfig()
  const shownCampuses   = campusFilter !== 'all'
    ? activeCampuses.filter(c => c.key === campusFilter)
    : activeCampuses
  const isSingleCampus  = shownCampuses.length === 1

  const allShown        = shownCampuses.flatMap(c => payments.filter(p => p.campus === c.name))
  const grandRevenue    = allShown.reduce((s, p) => s + p.amountPaid, 0)
  const grandOutstanding= allShown.reduce((s, p) => s + p.balance, 0)
  const grandTotalFee   = allShown.reduce((s, p) => s + p.totalFee, 0)
  const grandPaid       = allShown.filter(p => p.status === 'paid').length
  const grandOverdue    = allShown.filter(p => p.status === 'overdue').length

  const handleExport = () => {
    const sheets = shownCampuses.flatMap(campus => {
      const campusPayments = payments.filter(p => p.campus === campus.name)
      const result = []

      if (campus.hasBasicEd) {
        const rows = []
        getCampusBasicEdGroups(campus.key).forEach(group => {
          group.options.forEach(grade => {
            const gp = campusPayments.filter(p => p.gradeLevel === grade)
            if (gp.length > 0) rows.push({
              Department: group.label, 'Grade Level': grade, Students: gp.length,
              'Total Fees': gp.reduce((s, p) => s + p.totalFee, 0),
              'Collected':  gp.reduce((s, p) => s + p.amountPaid, 0),
              'Outstanding': gp.reduce((s, p) => s + p.balance, 0),
              'Paid': gp.filter(p => p.status === 'paid').length,
              'Partial': gp.filter(p => p.status === 'partial').length,
              'Overdue': gp.filter(p => p.status === 'overdue').length
            })
          })
        })
        if (rows.length) result.push({ data: rows, sheetName: `${campus.key}_BasicEd` })
      }

      if (campus.hasCollege && campus.collegePrograms?.length) {
        const rows = []
        campus.collegePrograms.forEach(prog => {
          getProgramYearLevels(campus.key, prog).forEach(yr => {
            const key = `${prog} - ${yr}`
            const gp  = campusPayments.filter(p => p.gradeLevel === key)
            if (gp.length > 0) rows.push({
              Program: prog, 'Year Level': yr, Students: gp.length,
              'Total Fees': gp.reduce((s, p) => s + p.totalFee, 0),
              'Collected':  gp.reduce((s, p) => s + p.amountPaid, 0),
              'Outstanding': gp.reduce((s, p) => s + p.balance, 0),
              'Paid': gp.filter(p => p.status === 'paid').length,
              'Partial': gp.filter(p => p.status === 'partial').length,
              'Overdue': gp.filter(p => p.status === 'overdue').length
            })
          })
        })
        if (rows.length) result.push({ data: rows, sheetName: `${campus.key}_College` })
      }

      return result
    })

    if (sheets.length) {
      exportMultipleSheets(sheets, `ALMIRENE_Payments_${campusFilter !== 'all' ? campusFilter : 'All'}_${new Date().toISOString().split('T')[0]}`)
      addToast('Payment summary exported!', 'success')
    }
  }

  return (
    <div className="animate-fade-in space-y-6">

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--color-text-primary)]">Payments</h1>
          <p className="text-sm text-[var(--color-text-muted)] mt-1">
            {getSchoolYearLabel(isSingleCampus ? shownCampuses[0].key : 'all')} · {isSingleCampus ? `${shownCampuses[0].name} payment overview` : 'School-wide income and payment overview'}
          </p>
        </div>
        <button onClick={handleExport}
          className="btn btn-primary self-start sm:self-auto">
          <Download className="w-4 h-4" /> Export
        </button>
      </div>

      {/* Grand stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[
          { label: 'Total Revenue',     value: php(grandRevenue),    border: 'border-[var(--color-success)]',  icon: <TrendingUp className="w-5 h-5 text-[var(--color-success-text)]"/>, sub: `${grandTotalFee > 0 ? Math.round((grandRevenue/grandTotalFee)*100) : 0}% collected`, cls: 'text-[var(--color-success-text)]' },
          { label: 'Outstanding',       value: php(grandOutstanding),border: 'border-[var(--color-error)]',    icon: <Banknote className="w-5 h-5 text-[var(--color-error-text)]"/>,    sub: 'Pending collection', cls: 'text-[var(--color-error-text)]' },
          { label: 'Fully Paid',        value: grandPaid,            border: 'border-[var(--color-info)]',   icon: <CheckCircle className="w-5 h-5 text-[var(--color-info-text)]"/>, sub: `${allShown.length > 0 ? Math.round((grandPaid/allShown.length)*100) : 0}% of students`, cls: 'text-[var(--color-info-text)]' },
          { label: 'Overdue Accounts',  value: grandOverdue,         border: 'border-[var(--color-warning)]', icon: <AlertCircle className="w-5 h-5 text-[var(--color-warning-text)]"/>,sub: 'Requires follow-up', cls: grandOverdue > 0 ? 'text-[var(--color-warning-text)]' : 'text-[var(--color-text-muted)]' },
        ].map(({ label, value, border, icon, sub, cls }) => (
          <div key={label} className={`bg-[var(--color-bg-card)] rounded-xl p-4 border-l-4 ${border} shadow-sm`}>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs text-[var(--color-text-muted)]">{label}</p>
              {icon}
            </div>
            <p className="text-xl sm:text-2xl font-bold text-[var(--color-text-primary)]">{value}</p>
            <p className={`text-xs mt-1 font-medium ${cls}`}>{sub}</p>
          </div>
        ))}
      </div>

      {/* Collection rate bar (only when showing all or single campus) */}
      {grandTotalFee > 0 && (
        <div className="bg-[var(--color-bg-card)] rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">Overall Collection Rate</h3>
            <span className="text-sm font-bold text-[var(--color-text-primary)]">
              {Math.round((grandRevenue / grandTotalFee) * 100)}%
            </span>
          </div>
          <div className="w-full bg-[var(--color-bg-subtle)] rounded-full h-3 overflow-hidden">
            <div className="bg-[var(--color-success)] h-full rounded-full transition-all duration-700"
              style={{ width: `${(grandRevenue / grandTotalFee) * 100}%` }} />
          </div>
          <div className="flex justify-between mt-2 text-xs text-[var(--color-text-muted)]">
            <span>Collected: <span className="font-semibold text-[var(--color-success-text)]">{php(grandRevenue)}</span></span>
            <span>Total Expected: <span className="font-semibold text-[var(--color-text-secondary)]">{php(grandTotalFee)}</span></span>
          </div>

          {/* Campus mini-bars */}
          {!isSingleCampus && (
            <div className="mt-4 pt-4 border-t border-[var(--color-border)] space-y-2">
              {shownCampuses.map(campus => {
                const cp  = payments.filter(p => p.campus === campus.name)
                const cr  = cp.reduce((s, p) => s + p.amountPaid, 0)
                const ctf = cp.reduce((s, p) => s + p.totalFee, 0)
                const pct = ctf > 0 ? Math.round((cr / ctf) * 100) : 0
                return (
                  <div key={campus.key} className="flex items-center gap-3">
                    <span className="text-xs text-[var(--color-text-muted)] w-36 flex-shrink-0 truncate">{campus.name}</span>
                    <div className="flex-1 bg-[var(--color-bg-subtle)] rounded-full h-2 overflow-hidden">
                      <div className="bg-[var(--color-success)] h-full rounded-full transition-all duration-500" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="text-xs font-semibold text-[var(--color-text-secondary)] w-10 text-right">{pct}%</span>
                    <span className="text-xs text-[var(--color-success-text)] w-28 text-right hidden sm:block">{php(cr)}</span>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* Legend */}
      <div className="flex items-center gap-4 text-xs text-[var(--color-text-muted)]">
        <span className="font-medium">Bar legend:</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-[var(--color-success)] inline-block" /> Collected</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-[var(--color-border-strong)] inline-block" /> Outstanding</span>
      </div>

      {/* Per-campus sections */}
      {shownCampuses.map(campus => {
        const campusPayments  = payments.filter(p => p.campus === campus.name)
        const campusRevenue   = campusPayments.reduce((s, p) => s + p.amountPaid, 0)
        const campusTotalFee  = campusPayments.reduce((s, p) => s + p.totalFee, 0)
        const basicPayments   = campusPayments.filter(p => isBasicGrade(p.gradeLevel))
        const collegePayments = campusPayments.filter(p => isCollegeGrade(p.gradeLevel))

        return (
          <div key={campus.key} className="space-y-4">
            {/* Campus divider */}
            {!isSingleCampus && (
              <div className="flex items-center gap-3 pt-2">
                <div className="flex-1 h-px bg-[var(--color-border)]" />
                <div className="flex items-center gap-2 px-3 py-1.5 bg-[var(--color-bg-subtle)] rounded-full">
                  <MapPin className="w-3.5 h-3.5 text-[var(--color-text-muted)]" />
                  <span className="text-xs font-bold uppercase tracking-widest text-[var(--color-text-secondary)]">{campus.name}</span>
                  <span className="text-xs text-[var(--color-success-text)] font-semibold">· {php(campusRevenue)} collected</span>
                </div>
                <div className="flex-1 h-px bg-[var(--color-border)]" />
              </div>
            )}

            {/* Campus income summary strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Total Expected', value: php(campusTotalFee),                                        cls: 'text-[var(--color-text-primary)]' },
                { label: 'Collected',      value: php(campusRevenue),                                         cls: 'text-[var(--color-success-text)]' },
                { label: 'Outstanding',    value: php(campusPayments.reduce((s,p)=>s+p.balance,0)),           cls: 'text-[var(--color-error-text)]' },
                { label: 'Collection Rate',value: `${campusTotalFee>0?Math.round((campusRevenue/campusTotalFee)*100):0}%`, cls: 'text-[var(--color-info-text)]' },
              ].map(({ label, value, cls }) => (
                <div key={label} className="bg-[var(--color-bg-card)] rounded-xl p-3 shadow-sm text-center">
                  <p className="text-xs text-[var(--color-text-muted)] mb-1">{label}</p>
                  <p className={`text-base font-bold ${cls}`}>{value}</p>
                </div>
              ))}
            </div>

            {/* Basic Education */}
            {campus.hasBasicEd && basicPayments.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 bg-[var(--color-success-light)] rounded-lg flex items-center justify-center">
                    <BookOpen className="w-3.5 h-3.5 text-[var(--color-success-text)]" />
                  </div>
                  <h2 className="text-sm font-bold text-[var(--color-text-primary)] uppercase tracking-wider">Basic Education</h2>
                  <span className="text-xs text-[var(--color-success-text)] font-semibold">
                    · {php(basicPayments.reduce((s,p)=>s+p.amountPaid,0))} collected
                  </span>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {getCampusBasicEdGroups(campus.key).map(group => (
                    <DeptPaymentCard key={group.label} group={group} payments={basicPayments} />
                  ))}
                </div>
              </div>
            )}

            {/* College */}
            {campus.hasCollege && campus.collegePrograms?.length > 0 && collegePayments.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 bg-primary/10 dark:bg-primary/20 rounded-lg flex items-center justify-center">
                    <GraduationCap className="w-3.5 h-3.5 text-[var(--color-primary-readable)]" />
                  </div>
                  <h2 className="text-sm font-bold text-[var(--color-text-primary)] uppercase tracking-wider">College</h2>
                  <span className="text-xs text-[var(--color-success-text)] font-semibold">
                    · {php(collegePayments.reduce((s,p)=>s+p.amountPaid,0))} collected
                  </span>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {campus.collegePrograms.map((prog, idx) => (
                    <ProgramPaymentCard key={prog} program={prog} colorIdx={idx} payments={collegePayments} />
                  ))}
                </div>
              </div>
            )}

            {!campus.hasCollege && (
              <div className="flex items-center gap-2 px-4 py-3 bg-[var(--color-bg-subtle)] rounded-xl text-sm text-[var(--color-text-muted)]">
                <GraduationCap className="w-4 h-4" /> No college department at this campus
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

// ════════════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ════════════════════════════════════════════════════════════════════

// ── OR Number generator ───────────────────────────────────────────
// Status comes from the balance and the due date (shared rule in appConfig.js)
const derivePaymentStatus = getPaymentStatus

const fmtLongDate = (d) => d
  ? new Date((toYMD(d) || '') + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
  : '—'
const fmtShortDate = (d) => d
  ? new Date((toYMD(d) || '') + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  : '—'

function generateOR(prefix = 'OR') {
  const now = new Date()
  const yr  = now.getFullYear().toString().slice(-2)
  const mo  = String(now.getMonth() + 1).padStart(2, '0')
  const rnd = Math.floor(Math.random() * 9000 + 1000)
  return `${prefix}-${yr}${mo}-${rnd}`
}

// ── Receipt Preview + Print ───────────────────────────────────────
function ReceiptPreview({ payment, newTransaction, schoolName, cashierName, schoolYear, onClose, onPrint, onPopupBlocked }) {
  const receiptRef = useRef(null)
  const totalPaidAfter = payment.amountPaid + newTransaction.amount
  const balanceAfter   = payment.totalFee - totalPaidAfter
  const now = new Date()
  const dateStr = now.toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' })
  const timeStr = now.toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit' })

  // One receipt, same paper and print path as Reports and Enrollments
  const receiptPaper = (
    <div className="receipt-paper receipt-copy border border-[var(--color-border-strong)] rounded-xl p-5" style={{ fontFamily: 'Georgia, serif', fontSize: '13px' }}>
      {/* Header */}
      <div className="text-center mb-3 pb-3 border-b-2 border-double border-[var(--color-border-strong)]">
        <div className="flex justify-center mb-1">
          <SchoolLogo src={getSchoolBrand().logo} alt="School Logo" size="sm" surface="light" style={{ height: 52, width: 52, objectFit: 'contain' }} />
        </div>
        <p className="font-bold text-sm uppercase tracking-wide" style={{ color: 'var(--color-primary)' }}>{schoolName}</p>
        <p className="text-xs text-[var(--color-text-muted)]">{payment.campus}</p>
        <p className="text-xs text-[var(--color-text-muted)]">School Year {schoolYear}</p>
        <div className="mt-2 inline-block border border-[var(--color-border-strong)] px-3 py-0.5 rounded text-xs font-bold uppercase tracking-wider text-[var(--color-text-secondary)]">
          Official Receipt
        </div>
      </div>

      {/* OR info row */}
      <div className="flex justify-between text-xs mb-3">
        <div>
          <span className="text-[var(--color-text-muted)]">OR No.: </span>
          <span className="font-bold font-mono">{newTransaction.orNumber}</span>
        </div>
        <div className="text-right">
          <div><span className="text-[var(--color-text-muted)]">Date: </span><span className="font-semibold">{dateStr}</span></div>
          <div><span className="text-[var(--color-text-muted)]">Time: </span><span className="font-semibold">{timeStr}</span></div>
        </div>
      </div>

      {/* Student info */}
      <div className="bg-[var(--color-bg-subtle)] rounded p-3 mb-3 text-xs space-y-1">
        <div className="flex gap-2">
          <span className="text-[var(--color-text-muted)] w-20 flex-shrink-0">Student:</span>
          <span className="font-bold">{payment.studentName}</span>
        </div>
        <div className="flex gap-2">
          <span className="text-[var(--color-text-muted)] w-20 flex-shrink-0">Ref. No.:</span>
          <span className="font-mono">{payment.studentId}</span>
        </div>
        <div className="flex gap-2">
          <span className="text-[var(--color-text-muted)] w-20 flex-shrink-0">Program:</span>
          <span>{payment.gradeLevel}</span>
        </div>
      </div>

      {/* Payment breakdown */}
      <table className="w-full text-xs mb-3">
        <thead>
          <tr className="border-b border-[var(--color-border)]">
            <th className="text-left py-1 text-[var(--color-text-muted)] font-normal">Description</th>
            <th className="text-right py-1 text-[var(--color-text-muted)] font-normal">Amount</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="py-1">{newTransaction.notes || 'Tuition / Miscellaneous Fee'}</td>
            <td className="py-1 text-right font-mono font-bold">₱{newTransaction.amount.toLocaleString('en-PH', { minimumFractionDigits: 2 })}</td>
          </tr>
          <tr>
            <td className="py-1 text-[var(--color-text-muted)]">Payment Method</td>
            <td className="py-1 text-right">{newTransaction.method}</td>
          </tr>
        </tbody>
      </table>

      {/* Totals */}
      <div className="border-t border-[var(--color-border)] pt-2 mb-3 space-y-1 text-xs">
        <div className="flex justify-between">
          <span className="text-[var(--color-text-muted)]">Total Fee:</span>
          <span className="font-mono">₱{payment.totalFee.toLocaleString('en-PH', { minimumFractionDigits: 2 })}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[var(--color-text-muted)]">Previously Paid:</span>
          <span className="font-mono">₱{payment.amountPaid.toLocaleString('en-PH', { minimumFractionDigits: 2 })}</span>
        </div>
        <div className="flex justify-between font-bold text-sm border-t border-[var(--color-border)] pt-1 mt-1">
          <span style={{ color: 'var(--color-primary)' }}>Amount This Payment:</span>
          <span className="font-mono" style={{ color: 'var(--color-primary)' }}>₱{newTransaction.amount.toLocaleString('en-PH', { minimumFractionDigits: 2 })}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[var(--color-text-muted)]">Total Paid:</span>
          <span className="font-mono font-semibold text-[var(--color-success-text)]">₱{totalPaidAfter.toLocaleString('en-PH', { minimumFractionDigits: 2 })}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[var(--color-text-muted)]">Remaining Balance:</span>
          <span className={`font-mono font-semibold ${balanceAfter > 0 ? 'text-[var(--color-error-text)]' : 'text-[var(--color-success-text)]'}`}>
            ₱{balanceAfter.toLocaleString('en-PH', { minimumFractionDigits: 2 })}
          </span>
        </div>
      </div>

      {/* Footer */}
      <div className="border-t border-dashed border-[var(--color-border)] pt-3 text-xs text-center text-[var(--color-text-muted)]">
        <div className="flex justify-between items-end mt-4">
          <div className="text-center">
            <div className="border-t border-[var(--color-border-strong)] pt-1 w-32">
              <p className="font-semibold text-[var(--color-text-secondary)]">{cashierName}</p>
              <p>Cashier / Accounting</p>
            </div>
          </div>
          <div className="text-center">
            <div className="border-t border-[var(--color-border-strong)] pt-1 w-32">
              <p className="italic text-[var(--color-text-muted)]">Received by</p>
              <p>Student / Parent</p>
            </div>
          </div>
        </div>
        {newTransaction.recordedBy && newTransaction.recordedBy !== cashierName && (
          <p className="mt-2 text-[10px] text-[var(--color-text-muted)]">Recorded by: {newTransaction.recordedBy}</p>
        )}
        <p className="mt-3 text-[var(--color-text-muted)] text-[10px]">Thank you for your payment!</p>
      </div>
    </div>
  )

  const handlePrint = () => {
    const opened = printReceiptHtml({
      html:  receiptRef.current?.innerHTML,
      title: `Official Receipt - ${payment.studentName}`,
      onBlocked: onPopupBlocked,
    })
    if (opened && onPrint) onPrint()
  }

  return (
    <ModalPortal>
    <div className="modal-backdrop-center">
      <div className="bg-[var(--color-bg-card)] rounded-2xl w-full max-w-md max-h-[94vh] flex flex-col shadow-[var(--shadow-modal)]">
        {/* Header */}
        <div className="modal-header">
          <div className="flex items-center gap-2">
            <Printer className="w-5 h-5 text-[var(--color-primary-readable)]" />
            <h2 className="text-base font-bold text-[var(--color-text-primary)]">Receipt Preview</h2>
          </div>
          <button onClick={onClose} className="p-1.5 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] rounded-lg hover:bg-[var(--color-bg-subtle)] transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Preview area */}
        <div className="overflow-y-auto flex-1 p-5 bg-[var(--color-bg-muted)]">
          <div ref={receiptRef}>{receiptPaper}</div>
        </div>

        {/* Actions */}
        <div className="px-5 py-4 border-t border-[var(--color-border)] bg-[var(--color-bg-subtle)] flex justify-between items-center flex-shrink-0">
          <button onClick={onClose} className="btn-cancel">
            Close
          </button>
          <button onClick={handlePrint}
            className="flex items-center gap-2 px-6 py-2.5 text-sm bg-[var(--color-action)] text-[var(--color-action-contrast)] rounded-xl hover:bg-[var(--color-action-hover)] transition font-semibold shadow-sm">
            <Printer className="w-4 h-4" /> Print Receipt
          </button>
        </div>
      </div>
    </div>
  </ModalPortal>
  )
}

// ── Record Payment Modal ──────────────────────────────────────────
function RecordPaymentModal({ payment, onClose, onSave, recordedBy }) {
  const { isCollegeGrade } = useAppConfig()
  const [amount,     setAmount]     = useState('')
  const [method,     setMethod]     = useState('Cash')
  const [orNumber,   setOrNumber]   = useState(generateOR('OR'))
  const [notes,      setNotes]      = useState('')
  const [paymentFor, setPaymentFor] = useState([])
  const [errors,     setErrors]     = useState({})
  const [saving,     setSaving]     = useState(false)

  const maxAmount = payment.totalFee - payment.amountPaid

  // Build fee component options from the payment's fee breakdown
  const fb = payment.feeBreakdown
  const isCollegePay = payment.gradeLevel ? isCollegeGrade(payment.gradeLevel) : false

  const feeOptions = fb ? [
    { key: 'tuition',  label: 'Tuition Fee',  amount: fb.tuitionAfterDiscount || fb.originalTuition || 0 },
    { key: 'misc',     label: 'Misc Fee',      amount: fb.misc   || 0 },
    isCollegePay && fb.lab   > 0 && { key: 'lab',   label: 'Lab Fee',   amount: fb.lab   },
    !isCollegePay && fb.books > 0 && { key: 'books', label: 'Books',     amount: fb.books },
    fb.other > 0               && { key: 'other',  label: 'Other Fees',amount: fb.other },
  ].filter(Boolean) : [
    { key: 'tuition',  label: 'Tuition Fee',  amount: 0 },
    { key: 'misc',     label: 'Misc Fee',      amount: 0 },
  ]

  // Auto-select all fee components by default when modal first opens
  // (Using useEffect with empty deps is correct; useState initializer doesn't re-run on feeOptions change)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const [_init] = useState(() => feeOptions.map(o => o.key))
  // Sync paymentFor to feeOptions on mount
  useEffect(() => { setPaymentFor(feeOptions.map(o => o.key)) }, []) // eslint-disable-line

  const toggleFeeFor = (key) =>
    setPaymentFor(prev => prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key])

  const validate = () => {
    const e = {}
    const amt = parseFloat(amount)
    if (!amount || isNaN(amt) || amt <= 0)         e.amount   = 'Enter a valid amount'
    if (amt > maxAmount + 0.01)                     e.amount   = `Max payable is ₱${maxAmount.toLocaleString()}`
    if (!orNumber.trim())                           e.orNumber = 'OR number is required'
    else if (isOrNumberUsed(orNumber))              e.orNumber = 'This OR number is already used on another payment'
    if (paymentFor.length === 0)                    e.paymentFor = 'Select at least one fee type'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  const handleSave = () => {
    if (!validate()) return
    setSaving(true)
    setTimeout(() => {
      onSave({
        amount:     parseFloat(amount),
        method,
        orNumber:   orNumber.trim(),
        notes:      notes.trim(),
        paymentFor: paymentFor.length > 0 ? paymentFor : ['tuition'],
        date:       new Date().toISOString()
      })
    }, 600)
  }

  const paidPct = payment.totalFee > 0 ? Math.round((payment.amountPaid / payment.totalFee) * 100) : 0
  const newPct  = amount && !isNaN(parseFloat(amount))
    ? Math.min(100, Math.round(((payment.amountPaid + parseFloat(amount)) / payment.totalFee) * 100))
    : paidPct

  return (
    <ModalPortal>
    <div className="modal-backdrop">
      <div className="bg-[var(--color-bg-card)] rounded-t-2xl sm:rounded-2xl w-full sm:max-w-lg max-h-[94vh] flex flex-col shadow-[var(--shadow-modal)]">
        {/* Header */}
        <div className="modal-header">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 bg-[var(--color-success-light)] rounded-full flex items-center justify-center flex-shrink-0">
              <DollarSign className="w-5 h-5 text-[var(--color-success-text)]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[var(--color-text-primary)] truncate">Record Payment</h2>
              <p className="text-xs text-[var(--color-text-muted)] truncate">{payment.studentName} · {payment.studentId}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] rounded-lg hover:bg-[var(--color-bg-subtle)] transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 p-5 space-y-4">
          {/* Fee summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {[
              { label: 'Total Fee',   value: `₱${payment.totalFee.toLocaleString()}`,   cls: 'text-[var(--color-text-primary)]' },
              { label: 'Paid',        value: `₱${payment.amountPaid.toLocaleString()}`,  cls: 'text-[var(--color-success-text)]' },
              { label: 'Balance',     value: `₱${(payment.totalFee - payment.amountPaid).toLocaleString()}`, cls: 'text-[var(--color-error-text)]' },
            ].map(({ label, value, cls }) => (
              <div key={label} className="bg-[var(--color-bg-subtle)] rounded-xl p-3 text-center">
                <p className="text-[10px] text-[var(--color-text-muted)] mb-0.5 uppercase tracking-wide">{label}</p>
                <p className={`text-sm font-bold ${cls}`}>{value}</p>
              </div>
            ))}
          </div>

          {/* Progress bar — live preview */}
          <div>
            <div className="flex justify-between text-xs text-[var(--color-text-muted)] mb-1">
              <span>Payment progress</span>
              <span>{newPct}%</span>
            </div>
            <div className="h-2.5 bg-[var(--color-bg-subtle)] rounded-full overflow-hidden">
              <div className="h-full bg-[var(--color-success)] rounded-full transition-all duration-300" style={{ width: `${newPct}%` }} />
            </div>
          </div>

          {/* Amount input */}
          <div>
            <label className="form-label">
              Amount to Record <span className="text-[var(--color-error-text)]">*</span>
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)] font-semibold text-sm">₱</span>
              <input
                type="number" min="1" max={maxAmount} step="0.01"
                value={amount} onChange={e => setAmount(e.target.value)}
                placeholder={`Max: ₱${maxAmount.toLocaleString()}`}
                className={`w-full pl-7 pr-4 py-2.5 text-sm border rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none transition
                  ${errors.amount ? 'border-[var(--color-error)] focus:ring-[var(--color-error)]' : 'border-[var(--color-border)] focus:border-[var(--color-primary-readable)] focus:ring-2 focus:ring-primary/20'}`}
              />
            </div>
            {errors.amount && <p className="text-xs text-[var(--color-error-text)] mt-1">{errors.amount}</p>}
            {/* Quick amount buttons */}
            <div className="flex gap-2 mt-2 flex-wrap">
              {[500, 1000, 2000, 5000].filter(v => v <= maxAmount + 1).map(v => (
                <button key={v} onClick={() => setAmount(String(v))}
                  className="text-xs px-2.5 py-1 bg-[var(--color-bg-subtle)] text-[var(--color-text-secondary)] rounded-lg hover:bg-[var(--color-action)] hover:text-[var(--color-action-contrast)] transition font-medium">
                  ₱{v.toLocaleString()}
                </button>
              ))}
              <button onClick={() => setAmount(String(maxAmount))}
                className="text-xs px-2.5 py-1 bg-[var(--color-success-light)] text-[var(--color-success-text)] rounded-lg hover:opacity-90 hover:text-[var(--color-text-inverse)] transition font-medium">
                Full Balance
              </button>
            </div>
          </div>

          {/* Payment method */}
          <div>
            <label className="form-label">Payment Method</label>
            <div className="flex gap-2">
              {['Cash', 'Bank Transfer'].map(m => (
                <button key={m} onClick={() => setMethod(m)}
                  className={`flex-1 py-2.5 text-sm font-semibold rounded-xl border transition
                    ${method === m
                      ? 'is-selected'
                      : 'bg-[var(--color-bg-subtle)] text-[var(--color-text-secondary)] border-[var(--color-border)] hover:border-[var(--color-primary-readable)]'
                    }`}>
                  {m === 'Cash' ? '💵' : '🏦'} {m}
                </button>
              ))}
            </div>
          </div>

          {/* OR Number */}
          <div>
            <label className="form-label">
              OR Number <span className="text-[var(--color-error-text)]">*</span>
            </label>
            <div className="flex gap-2">
              <input
                type="text" value={orNumber} onChange={e => setOrNumber(e.target.value)}
                className={`flex-1 px-3 py-2.5 text-sm font-mono border rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none transition
                  ${errors.orNumber ? 'border-[var(--color-error)]' : 'border-[var(--color-border)] focus:border-[var(--color-primary-readable)] focus:ring-2 focus:ring-primary/20'}`}
              />
              <button onClick={() => setOrNumber(generateOR('OR'))}
                className="px-3 py-2.5 text-xs bg-[var(--color-bg-subtle)] text-[var(--color-text-secondary)] rounded-xl hover:bg-[var(--color-bg-muted)] transition font-medium whitespace-nowrap">
                Generate
              </button>
            </div>
            {errors.orNumber && <p className="text-xs text-[var(--color-error-text)] mt-1">{errors.orNumber}</p>}
          </div>

          {/* Payment For */}
          <div>
            <label className="form-label">
              Payment For <span className="text-[var(--color-error-text)]">*</span>
              <span className="ml-1 font-normal text-[var(--color-text-muted)]">(select all that apply)</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {feeOptions.map(opt => {
                const checked = paymentFor.includes(opt.key)
                return (
                  <button key={opt.key} type="button"
                    onClick={() => toggleFeeFor(opt.key)}
                    className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-left transition
                      ${checked
                        ? 'border-[var(--color-primary-readable)] bg-primary/5 dark:bg-primary/10'
                        : 'border-[var(--color-border)] hover:border-primary/50 bg-[var(--color-bg-subtle)]'
                      }`}>
                    <div className={`w-4 h-4 rounded flex-shrink-0 flex items-center justify-center border-2 transition
                      ${checked ? 'is-selected' : 'border-[var(--color-border-strong)]'}`}>
                      {checked && <CheckCircle className="w-2.5 h-2.5 text-[var(--color-selected-contrast)]"/>}
                    </div>
                    <div className="min-w-0">
                      <p className={`text-xs font-semibold truncate ${checked ? 'text-[var(--color-primary-readable)]' : 'text-[var(--color-text-primary)]'}`}>
                        {opt.label}
                      </p>
                      {opt.amount > 0 && (
                        <p className="text-[10px] text-[var(--color-text-muted)] font-mono">₱{opt.amount.toLocaleString('en-PH', { minimumFractionDigits: 2 })}</p>
                      )}
                    </div>
                  </button>
                )
              })}
            </div>
            {paymentFor.length === 0 && (
              <p className="text-xs text-[var(--color-error-text)] mt-1">Please select at least one fee type</p>
            )}
          </div>

          {/* Notes */}
          <div>
            <label className="form-label">Notes (optional)</label>
            <input type="text" value={notes} onChange={e => setNotes(e.target.value)}
              placeholder="e.g. Monthly installment — March, Down payment..."
              className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:border-[var(--color-primary-readable)] focus:ring-2 focus:ring-primary/20 transition"
            />
          </div>

          {/* Cashier info */}
          <div className="bg-[var(--color-warning-light)] border border-[var(--color-warning-border)] rounded-xl px-4 py-2.5 flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-[var(--color-warning-text)] flex-shrink-0" />
            <p className="text-xs text-[var(--color-warning-text)]">
              Recorded by: <span className="font-semibold">{recordedBy}</span> · {new Date().toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' })}
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="modal-footer">
          <button onClick={onClose} className="btn-cancel flex-1">
            Cancel
          </button>
          <button onClick={handleSave} disabled={saving}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 text-sm whitespace-nowrap bg-[var(--color-success)] text-[var(--color-text-inverse)] rounded-xl hover:opacity-90 transition font-semibold disabled:opacity-60 shadow-sm">
            {saving
              ? <><span className="w-4 h-4 border-2 border-[var(--color-bg-card)] border-t-white rounded-full animate-spin" /> Saving...</>
              : <><CheckCircle className="w-4 h-4" /> Record Payment</>
            }
          </button>
        </div>
      </div>
    </div>
  </ModalPortal>
  )
}

// ─────────────────────────────────────────────────────────────────────
// TAB 1 — PAYMENT RECORDS
// ─────────────────────────────────────────────────────────────────────

// ── Department Toggle ─────────────────────────────────────────────
// Reusable All / Basic Ed / College pill-toggle
// value: 'all' | 'basic' | 'college'
const PAYMENT_DEPT_OPTIONS = [
  { val: 'all',     label: 'All'      },
  { val: 'basic',   label: 'Basic Ed' },
  { val: 'college', label: 'College'  },
]
function DeptToggle({ value, onChange }) {
  return <SharedDeptToggle value={value} onChange={onChange} options={PAYMENT_DEPT_OPTIONS} />
}

// ─────────────────────────────────────────────────────────────────────
// TAB 2 — STUDENT BALANCE
// ─────────────────────────────────────────────────────────────────────
/** Sorts Basic Ed before College (A→Z on the visible label), using the live grade groups. */
const deptSorter = (isBasicGrade) => (a, b) =>
  Number(!isBasicGrade(a.gradeLevel)) - Number(!isBasicGrade(b.gradeLevel))

const BALANCE_SORTERS = {
  student:  (a, b) => (a.studentName || '').localeCompare(b.studentName || ''),
  grade:    (a, b) => String(a.gradeLevel || '').localeCompare(String(b.gradeLevel || ''), undefined, { numeric: true }),
  totalFee: (a, b) => (a.totalFee || 0) - (b.totalFee || 0),
  paid:     (a, b) => (a.amountPaid || 0) - (b.amountPaid || 0),
  balance:  (a, b) => (a.balance || 0) - (b.balance || 0),
  due:      (a, b) => String(a.dueDate || '9999-12-31').localeCompare(String(b.dueDate || '9999-12-31')),
  status:   (a, b) => String(a.status || '').localeCompare(String(b.status || '')),
}

function StudentBalanceTab({ payments, collegePrograms, exportToExcel, addToast }) {
  const { isBasicGrade, isCollegeGrade, basicEdGroups: configBasicEdGroups, getProgramYearLevels: configProgramYears } = useAppConfig()
  const [search,     setSearch]     = useState('')
  const [deptFilter, setDeptFilter] = useState('all')
  const [yearFilter, setYearFilter] = useState('all')

  const phpFmt  = n => `₱${(n||0).toLocaleString('en-PH',{minimumFractionDigits:2})}`
  const fmtDate = d => fmtShortDate(d)

  const handleDeptChange = (dept) => { setDeptFilter(dept); setYearFilter('all') }

  // Basic Ed — the working campus's grade levels (every campus's when none is chosen)
  const basicEdGroups = configBasicEdGroups.map(group => ({
    label: group.label,
    options: group.options.map(g => ({ value: g, label: g }))
  }))

  // College — all programs × all year levels from static config
  const collegeGroups = collegePrograms.map(prog => ({
    label: prog,
    options: configProgramYears(undefined, prog).map(yr => ({ value: `${prog} - ${yr}`, label: yr }))
  }))

  // Only students with remaining balance
  const withBalance = payments.filter(p => p.balance > 0)

  const filtered = withBalance.filter(p => {
    const matchSearch = !search || p.studentName.toLowerCase().includes(search.toLowerCase()) ||
      p.studentId.toLowerCase().includes(search.toLowerCase())
    const matchDept   = deptFilter === 'all' ||
      (deptFilter === 'basic'   && isBasicGrade(p.gradeLevel)) ||
      (deptFilter === 'college' && isCollegeGrade(p.gradeLevel))
    const matchYear   = yearFilter === 'all' || p.gradeLevel === yearFilter
    return matchSearch && matchDept && matchYear
  })

  // Sort + page (highest balance first until a column is clicked)
  // Dept sort needs the live (admin-editable) grade groups, so it is added here and memoized
  const balanceSorters = useMemo(() => ({ ...BALANCE_SORTERS, dept: deptSorter(isBasicGrade) }), [isBasicGrade])
  const bal = useTablePaging(filtered, {
    sorters:     balanceSorters,
    defaultSort: { key: 'balance', dir: 'desc' },
    descFirst:   ['totalFee', 'paid', 'balance'],
    resetOn:     [search, deptFilter, yearFilter],
  })

  const totalOutstanding = filtered.reduce((s,p) => s+p.balance, 0)
  const overdue          = filtered.filter(p => p.status === 'overdue')

  // Dept subtotals for all-mode display
  const basicOut   = withBalance.filter(p => isBasicGrade(p.gradeLevel)).reduce((s,p) => s+p.balance, 0)
  const collegeOut = withBalance.filter(p => isCollegeGrade(p.gradeLevel)).reduce((s,p) => s+p.balance, 0)

  const handleExport = () => {
    const data = filtered.map(p => ({
      'Reference #':   p.studentId,
      'Student Name':  p.studentName,
      'Department':    isCollegeGrade(p.gradeLevel) ? 'College' : 'Basic Ed',
      'Grade/Program': p.gradeLevel,
      'Campus':        p.campus,
      'Total Fee':     p.totalFee,
      'Amount Paid':   p.amountPaid,
      'Balance':       p.balance,
      'Due Date':      p.dueDate || '',
      'Days Overdue':  p.status === 'overdue' ? daysPast(p.dueDate) : 0,
      'Status':        p.status === 'overdue' ? 'Overdue' : 'Partial'
    }))
    exportToExcel(data, `Student_Balances_${new Date().toISOString().split('T')[0]}`, 'Balances')
    addToast('Student balances exported!', 'success')
  }

  return (
    <div className="space-y-4">
      {/* Summary cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          { label:'Students with Balance', value: withBalance.length, icon:<Users className="w-5 h-5 text-[var(--color-warning-text)]"/>, border:'border-[var(--color-warning)]', cls:'text-[var(--color-warning-text)]' },
          { label:'Total Outstanding',     value: phpFmt(totalOutstanding), icon:<DollarSign className="w-5 h-5 text-[var(--color-error-text)]"/>, border:'border-[var(--color-error)]', cls:'text-[var(--color-error-text)]' },
          { label:'Overdue',               value: overdue.length, icon:<AlertCircle className="w-5 h-5 text-[var(--color-warning-text)]"/>, border:'border-[var(--color-warning)]', cls:'text-[var(--color-warning-text)]' },
        ].map(({label,value,icon,border,cls}) => (
          <div key={label} className={`bg-[var(--color-bg-card)] rounded-xl p-4 border-l-4 ${border} shadow-sm`}>
            <div className="flex items-center justify-between mb-1">
              <p className="text-xs text-[var(--color-text-muted)] font-medium">{label}</p>
              {icon}
            </div>
            <p className={`text-xl font-bold ${cls}`}>{value}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-[var(--color-bg-card)] rounded-xl border border-[var(--color-border)] p-4 shadow-sm space-y-3">
        {/* Single row: Dept toggle + year sub-filter + Sort + Search + Export */}
        <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center flex-wrap">
          <DeptToggle value={deptFilter} onChange={handleDeptChange} />
          {deptFilter === 'college' && collegeGroups.length > 0 && (
            <div className="flex-shrink-0 min-w-[180px]">
              <GroupedSelect
                value={yearFilter}
                onChange={setYearFilter}
                allLabel="All Programs & Years"
                groups={collegeGroups}
              />
            </div>
          )}
          {deptFilter === 'basic' && basicEdGroups.length > 0 && (
            <div className="flex-shrink-0 min-w-[160px]">
              <GroupedSelect
                value={yearFilter}
                onChange={setYearFilter}
                allLabel="All Grades"
                groups={basicEdGroups}
              />
            </div>
          )}
          <div className="relative flex-1 min-w-[160px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--color-text-muted)]"/>
            <input value={search} onChange={e=>setSearch(e.target.value)}
              placeholder="Search student name or reference #..."
              className="w-full pl-8 pr-3 py-2 text-sm border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:border-[var(--color-primary-readable)] transition"/>
          </div>
          <ExportButton onClick={handleExport} size="sm" />
        </div>
        {/* Dept mini breakdown — shown in all-mode when data exists */}
        {deptFilter === 'all' && (basicOut > 0 || collegeOut > 0) && (
          <div className="flex gap-4 pt-1 border-t border-[var(--color-border)] text-xs text-[var(--color-text-muted)]">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[var(--color-success)] inline-block"/>
              Basic Ed: <span className="font-semibold text-[var(--color-warning-text)] font-mono">{phpFmt(basicOut)}</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-secondary inline-block"/>
              College: <span className="font-semibold text-[var(--color-warning-text)] font-mono">{phpFmt(collegeOut)}</span>
            </span>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="bg-[var(--color-bg-card)] rounded-xl border border-[var(--color-border)] shadow-sm overflow-hidden">
        <div className="px-5 py-3 border-b border-[var(--color-border)] flex items-center gap-2 flex-wrap">
          <Users className="w-4 h-4 text-[var(--color-primary-readable)]"/>
          <span className="text-sm font-semibold text-[var(--color-text-primary)]">
            {deptFilter === 'basic' ? 'Basic Ed Students with Balance' : deptFilter === 'college' ? 'College Students with Balance' : 'Students with Outstanding Balance'}
          </span>
          <span className="text-xs bg-[var(--color-warning-light)] text-[var(--color-warning-text)] px-2 py-0.5 rounded-full">{filtered.length}</span>
          {yearFilter !== 'all' && (
            <span className="text-xs bg-primary/10 text-[var(--color-primary-readable)] px-2 py-0.5 rounded-full font-medium">{yearFilter}</span>
          )}
        </div>
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-[var(--color-text-muted)]">
            <CheckCircle className="w-8 h-8 mx-auto mb-2 text-[var(--color-success-text)] opacity-60"/>
            <p className="text-sm font-medium text-[var(--color-success-text)]">
              {yearFilter !== 'all' ? `No students with balance in ${yearFilter}` : deptFilter !== 'all' ? `No ${deptFilter === 'basic' ? 'Basic Ed' : 'College'} students with balance` : 'All students are fully paid!'}
            </p>
          </div>
        ) : (
          <div className="min-w-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[580px]">
              <thead className="bg-[var(--color-bg-subtle)]">
                <tr>
                  <SortTh label="Student" sortKey="student" sort={bal.sort} onSort={bal.onSort} />
                  <SortTh label="Dept" sortKey="dept" sort={bal.sort} onSort={bal.onSort} />
                  <SortTh label="Grade/Program" sortKey="grade" sort={bal.sort} onSort={bal.onSort} />
                  <SortTh label="Total Fee" sortKey="totalFee" sort={bal.sort} onSort={bal.onSort} className="!text-right" />
                  <SortTh label="Paid" sortKey="paid" sort={bal.sort} onSort={bal.onSort} className="!text-right" />
                  <SortTh label="Balance" sortKey="balance" sort={bal.sort} onSort={bal.onSort} className="!text-right" />
                  <SortTh label="Due Date" sortKey="due" sort={bal.sort} onSort={bal.onSort} className="!text-center" />
                  <SortTh label="Status" sortKey="status" sort={bal.sort} onSort={bal.onSort} />
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {bal.rows.map((p,i) => {
                  const paidPct = p.totalFee > 0 ? Math.round((p.amountPaid/p.totalFee)*100) : 0
                  const isOld   = p.status === 'overdue'
                  const isBasic = isBasicGrade(p.gradeLevel)
                  return (
                    <tr key={i} className={`transition ${isOld ? 'bg-[var(--color-error-light)] hover:bg-[var(--color-error-light)]' : 'row-hover'}`}>
                      <td className="px-4 py-3">
                        <p className="text-sm font-semibold text-[var(--color-text-primary)]">{p.studentName}</p>
                        <p className="text-xs text-[var(--color-text-muted)] font-mono">{p.studentId}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold whitespace-nowrap
                          ${isBasic
                            ? 'bg-[var(--color-success-light)] text-[var(--color-success-text)]'
                            : 'bg-[var(--color-info-light)] text-[var(--color-info-text)]'
                          }`}>
                          {isBasic ? 'Basic Ed' : 'College'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--color-text-muted)]">{p.gradeLevel}</td>
                      <td className="px-4 py-3 text-sm font-mono text-right text-[var(--color-text-primary)]">{phpFmt(p.totalFee)}</td>
                      <td className="px-4 py-3 text-right">
                        <p className="text-sm font-mono text-[var(--color-success-text)]">{phpFmt(p.amountPaid)}</p>
                        <div className="w-full bg-[var(--color-bg-subtle)] rounded-full h-1 mt-1">
                          <div className="bg-[var(--color-success)] h-full rounded-full" style={{width:`${paidPct}%`}}/>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-sm font-bold text-right font-mono text-[var(--color-warning-text)]">{phpFmt(p.balance)}</td>
                      <td className="px-4 py-3 text-xs text-center text-[var(--color-text-muted)] whitespace-nowrap">
                        {p.dueDate ? fmtDate(p.dueDate) : '—'}
                        {isOld && <span className="block text-[10px] text-[var(--color-error-text)]">{daysPast(p.dueDate)}d late</span>}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-[10px] px-2 py-1 rounded-full font-semibold ${isOld
                          ? 'bg-[var(--color-error-light)] text-[var(--color-error-text)]'
                          : 'bg-[var(--color-warning-light)] text-[var(--color-warning-text)]'}`}>
                          {isOld ? 'Overdue' : 'Partial'}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot className="bg-[var(--color-bg-subtle)] border-t-2 border-[var(--color-border)]">
                <tr>
                  <td colSpan={5} className="px-4 py-3 text-sm font-bold text-[var(--color-text-primary)]">Total Outstanding — all {filtered.length} student{filtered.length !== 1 ? 's' : ''}</td>
                  <td className="px-4 py-3 text-sm font-bold text-[var(--color-warning-text)] text-right font-mono">{phpFmt(totalOutstanding)}</td>
                  <td colSpan={2}/>
                </tr>
              </tfoot>
            </table>
          </div>
          </div>
        )}
        <Pager page={bal.page} pageCount={bal.pageCount} total={bal.total} onPage={bal.setPage}
               pageSize={bal.pageSize} onPageSize={bal.setPageSize} noun="student" />
      </div>
    </div>
  )
}

function SOATab({ payments, cashierName, schoolYear, campusName, exportToExcel, addToast }) {
  const { basicEdGroups, collegeYearLevels } = useAppConfig()
  const [search,      setSearch]      = useState('')
  const [levelFilter, setLevelFilter] = useState('all')   // exact grade / year level, or 'all'
  const [selectedStudent, setSelected]= useState(null)

  const FEE_LABELS = { tuition:'Tuition Fee', misc:'Misc Fee', lab:'Lab Fee', books:'Books', other:'Other Fees' }

  // Grade level filter: only levels that have students in this list, with how many each one has
  const levelGroups = useMemo(
    () => buildGradeLevelGroups(payments.map(p => p.gradeLevel), basicEdGroups, collegeYearLevels),
    [payments, basicEdGroups, collegeYearLevels]
  )
  const filtered = payments.filter(p =>
    (levelFilter === 'all' || p.gradeLevel === levelFilter) &&          // exact match, never .includes()
    (!search || p.studentName.toLowerCase().includes(search.toLowerCase()) ||
     p.studentId.toLowerCase().includes(search.toLowerCase()))
  )

  const handlePrint = () => {
    if (!selectedStudent) return
    const p     = selectedStudent
    const fb    = p.feeBreakdown || {}
    const hist  = p.paymentHistory || []
    const { name: schoolName, primaryColor, secondaryColor } = getSchoolBrand()
    let runningBalance = p.totalFee
    // Every saved value is escaped: names and notes can come from the public enrollment form,
    // and this window shares the admin's address, so unescaped text could run as code.
    const e = escapeHtml
    const rows = hist.map(h => {
      runningBalance -= (h.amount||0)
      return `<tr>
        <td>${e(h.orNumber||'—')}</td>
        <td>${h.date ? new Date(h.date).toLocaleDateString('en-PH',{month:'short',day:'numeric',year:'numeric'}) : '—'}</td>
        <td>${e(h.method||'—')}</td>
        <td>${e((h.paymentFor||['tuition']).map(k=>FEE_LABELS[k]||k).join(', '))}</td>
        <td>${e(h.notes||'—')}</td>
        <td style="text-align:right">${php(h.amount)}</td>
        <td style="text-align:right;color:${runningBalance<=0?'var(--p-paid-text)':'var(--p-due-text)'}">${php(Math.max(0,runningBalance))}</td>
      </tr>`
    }).join('')

    const win = window.open('','_blank','width=900,height=700')
    win.document.write(`<!DOCTYPE html><html><head><title>SOA — ${e(p.studentName)}</title>
    <style>
      ${printPaletteCss(primaryColor, secondaryColor)}
      * { font-family: Arial, sans-serif; margin: 0; padding: 0; box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      body { padding: 32px; color: var(--p-ink); font-size: 13px; }
      .header { text-align: center; border-bottom: 3px solid var(--p-brand); padding-bottom: 16px; margin-bottom: 20px; }
      .school-name { font-size: 20px; font-weight: bold; color: var(--p-brand); }
      .soa-title { font-size: 15px; font-weight: bold; margin: 6px 0; color: var(--p-ink); letter-spacing: 2px; text-transform: uppercase; }
      .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 24px; margin-bottom: 20px; padding: 16px; background: var(--p-panel); border-radius: 8px; }
      .info-row { display: flex; gap: 6px; font-size: 12px; }
      .info-label { color: var(--p-muted); min-width: 110px; }
      .info-value { font-weight: 600; }
      .fee-box { background: var(--p-fee-box); border: 1px solid var(--p-fee-box-border); border-radius: 8px; padding: 14px; margin-bottom: 20px; }
      .fee-box h3 { font-size: 12px; text-transform: uppercase; letter-spacing: 1px; color: var(--p-brand); margin-bottom: 10px; }
      .fee-row { display: flex; justify-content: space-between; font-size: 12px; padding: 3px 0; }
      .fee-row.total { border-top: 2px solid var(--p-brand); margin-top: 6px; padding-top: 8px; font-weight: bold; font-size: 14px; }
      table { width: 100%; border-collapse: collapse; font-size: 12px; }
      th { background: var(--p-head-fill); color: var(--p-head-ink); border-bottom: 2px solid var(--p-head-edge); padding: 8px 10px; text-align: left; font-size: 11px; text-transform: uppercase; }
      td { padding: 8px 10px; border-bottom: 1px solid var(--p-row-rule); }
      tr:last-child td { border-bottom: none; }
      .balance-box { margin-top: 20px; padding: 14px; border-radius: 8px; text-align: right; }
      .balance-box.paid { background: var(--p-paid-bg); border: 2px solid var(--p-paid-border); }
      .balance-box.due  { background: var(--p-due-bg); border: 2px solid var(--p-due-border); }
      .balance-label { font-size: 12px; color: var(--p-muted); }
      .balance-amt { font-size: 22px; font-weight: bold; }
      .footer { margin-top: 40px; display: flex; justify-content: space-between; font-size: 11px; color: var(--p-faint); border-top: 1px solid var(--p-rule); padding-top: 12px; }
      .sig-line { text-align: center; width: 180px; }
      .sig-line .line { border-top: 1px solid var(--p-ink); margin-bottom: 4px; padding-top: 8px; margin-top: 40px; }
      @media print { body { padding: 16px; } }
    </style></head><body>
    <div class="header">
      <div class="school-name">${e(schoolName)}</div>
      <div class="soa-title">Statement of Account</div>
      <div style="font-size:12px;color:var(--p-muted)">School Year ${e(schoolYear)} · ${e(campusName)}</div>
    </div>

    <div class="info-grid">
      <div class="info-row"><span class="info-label">Student Name:</span><span class="info-value">${e(p.studentName)}</span></div>
      <div class="info-row"><span class="info-label">Reference #:</span><span class="info-value" style="color:var(--p-brand)">${e(p.studentId)}</span></div>
      <div class="info-row"><span class="info-label">Grade/Program:</span><span class="info-value">${e(p.gradeLevel)}</span></div>
      <div class="info-row"><span class="info-label">Student Type:</span><span class="info-value">${e(p.studentType||'—')}</span></div>
      ${p.semester ? `<div class="info-row"><span class="info-label">Semester:</span><span class="info-value">${e(p.semester)}</span></div>` : ''}
      <div class="info-row"><span class="info-label">Date Generated:</span><span class="info-value">${new Date().toLocaleDateString('en-PH',{month:'long',day:'numeric',year:'numeric'})}</span></div>
    </div>

    <div class="fee-box">
      <h3>Fee Assessment</h3>
      ${fb.originalTuition > 0 ? `<div class="fee-row"><span>Original Tuition</span><span>${php(fb.originalTuition)}</span></div>` : ''}
      ${(fb.totalDiscount||0) > 0 ? `<div class="fee-row" style="color:var(--p-discount)"><span>Discount Applied</span><span>- ${php(fb.totalDiscount)}</span></div>` : ''}
      ${fb.misc > 0 ? `<div class="fee-row"><span>Misc Fee</span><span>${php(fb.misc)}</span></div>` : ''}
      ${fb.lab > 0 ? `<div class="fee-row"><span>Lab Fee</span><span>${php(fb.lab)}</span></div>` : ''}
      ${fb.books > 0 ? `<div class="fee-row"><span>Books</span><span>${php(fb.books)}</span></div>` : ''}
      ${fb.other > 0 ? `<div class="fee-row"><span>Other Fees</span><span>${php(fb.other)}</span></div>` : ''}
      <div class="fee-row total"><span>Grand Total</span><span style="color:var(--p-brand)">${php(p.totalFee)}</span></div>
    </div>

    <h3 style="font-size:12px;text-transform:uppercase;letter-spacing:1px;color:var(--p-ink);margin-bottom:10px">Payment History</h3>
    <table>
      <thead><tr><th>OR Number</th><th>Date</th><th>Method</th><th>Payment For</th><th>Notes</th><th style="text-align:right">Amount</th><th style="text-align:right">Running Balance</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="7" style="text-align:center;color:var(--p-faint);padding:20px">No payments recorded yet</td></tr>'}</tbody>
    </table>

    <div class="balance-box ${p.balance<=0?'paid':'due'}">
      <div class="balance-label">${p.balance<=0 ? '✓ Account Fully Settled' : 'Remaining Balance'}</div>
      <div class="balance-amt" style="color:${p.balance<=0?'var(--p-paid-text)':'var(--p-due-text)'}">${php(p.balance)}</div>
    </div>

    <div class="footer">
      <div class="sig-line"><div class="line"></div><div>${e(cashierName||'Accounting Officer')}</div><div>Accounting / Cashier</div></div>
      <div style="text-align:right;font-size:10px;color:var(--p-faint)">This SOA is computer-generated.<br/>For concerns, contact the Accounting Office.</div>
    </div>

    <script>window.onload = () => { window.print() }<\/script>
    </body></html>`)
    win.document.close()
    addToast('SOA sent to printer!', 'success')
  }

  const handleExportSOA = () => {
    if (!selectedStudent) return
    const p = selectedStudent
    const hist = p.paymentHistory || []
    let runBal = p.totalFee
    const data = hist.map(h => {
      runBal -= (h.amount||0)
      return {
        'OR Number':      h.orNumber||'—',
        'Date':           h.date ? new Date(h.date).toLocaleDateString('en-PH') : '—',
        'Method':         h.method||'—',
        'Payment For':    (h.paymentFor||['tuition']).map(k=>FEE_LABELS[k]||k).join(', '),
        'Notes':          h.notes||'',
        'Amount Paid':    h.amount||0,
        'Running Balance':Math.max(0,runBal)
      }
    })
    exportToExcel(data, `SOA_${p.studentName.replace(/,\s*/g,'_')}_${new Date().toISOString().split('T')[0]}`, 'SOA')
    addToast('SOA exported to Excel!', 'success')
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      {/* Student selector */}
      <div className="lg:col-span-1 bg-[var(--color-bg-card)] rounded-xl border border-[var(--color-border)] shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--color-border)]">
          <p className="text-sm font-semibold text-[var(--color-text-primary)] mb-2">Select Student</p>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--color-text-muted)]"/>
            <input value={search} onChange={e=>setSearch(e.target.value)}
              placeholder="Search name or student ID..."
              aria-label="Search student by name or student ID"
              className="w-full pl-8 pr-3 py-2 text-xs border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:border-[var(--color-primary-readable)] transition"/>
          </div>
          <div className="mt-2">
            <GroupedSelect value={levelFilter} onChange={setLevelFilter} allLabel="All grade levels" groups={levelGroups} />
          </div>
        </div>
        <div className="divide-y divide-[var(--color-border)] max-h-[500px] overflow-y-auto">
          {filtered.map((p,i) => (
            <button key={i} onClick={()=>setSelected(p)}
              className={`w-full text-left px-4 py-3 transition flex items-start gap-3 ${selectedStudent?.studentId===p.studentId
                ? 'bg-primary/5 dark:bg-primary/10 border-l-2 border-[var(--color-primary-readable)]'
                : 'row-hover'}`}>
              <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 text-xs font-bold text-[var(--color-text-inverse)]
                ${p.balance<=0 ? 'bg-[var(--color-success)]' : 'bg-[var(--color-warning)]'}`}>
                {p.studentName.charAt(0)}
              </div>
              <div className="min-w-0 flex-1">
                <p className={`text-xs font-semibold truncate ${selectedStudent?.studentId===p.studentId ? 'text-[var(--color-primary-readable)]' : 'text-[var(--color-text-primary)]'}`}>
                  {p.studentName}
                </p>
                <p className="text-[10px] text-[var(--color-text-muted)] truncate">{p.gradeLevel}</p>
                <div className="flex items-center justify-between mt-0.5">
                  <span className="text-[10px] font-mono text-[var(--color-text-muted)]">{p.studentId}</span>
                  <span className={`text-[10px] font-bold font-mono ${p.balance<=0 ? 'text-[var(--color-success-text)]' : 'text-[var(--color-warning-text)]'}`}>
                    {p.balance<=0 ? 'PAID' : `Bal: ${php(p.balance)}`}
                  </span>
                </div>
              </div>
            </button>
          ))}
          {filtered.length===0 && (
            <div className="py-8 text-center text-[var(--color-text-muted)] text-sm">No students found</div>
          )}
        </div>
      </div>

      {/* SOA Preview */}
      <div className="lg:col-span-2">
        {!selectedStudent ? (
          <div className="bg-[var(--color-bg-card)] rounded-xl border border-[var(--color-border)] shadow-sm h-full flex items-center justify-center py-20">
            <div className="text-center text-[var(--color-text-muted)]">
              <FileText className="w-12 h-12 mx-auto mb-3 opacity-30"/>
              <p className="text-sm font-medium">Select a student to view SOA</p>
              <p className="text-xs mt-1">Choose from the list on the left</p>
            </div>
          </div>
        ) : (() => {
          const p   = selectedStudent
          const fb  = p.feeBreakdown || {}
          const hist= p.paymentHistory || []
          let runBal= p.totalFee
          return (
            <div className="bg-[var(--color-bg-card)] rounded-xl border border-[var(--color-border)] shadow-sm overflow-hidden">
              {/* SOA Header */}
              <div className="bg-primary px-6 py-5 text-[var(--color-primary-contrast)]">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-[3px] opacity-70 mb-1">Statement of Account</p>
                    <h2 className="text-lg font-bold">{p.studentName}</h2>
                    <p className="text-xs opacity-80 mt-1">{p.gradeLevel} {p.semester ? `· ${p.semester}` : ''}</p>
                    <p className="text-xs opacity-70 font-mono mt-0.5">{p.studentId}</p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <div className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold
                      ${p.balance<=0 ? 'bg-[var(--color-success)] text-[var(--color-success-text)] border border-[var(--color-success)]' : 'bg-[var(--color-warning)] text-[var(--color-warning-text)] border border-[var(--color-warning)]'}`}>
                      {p.balance<=0 ? <CheckCircle className="w-3 h-3"/> : <Clock className="w-3 h-3"/>}
                      {p.balance<=0 ? 'Fully Paid' : 'Has Balance'}
                    </div>
                    <p className="text-xs opacity-60 mt-2">SY {selectedStudent.schoolYear||'2025–2026'}</p>
                  </div>
                </div>
              </div>

              <div className="p-5 space-y-4">
                {/* Fee breakdown */}
                {(fb.originalTuition||0) > 0 && (
                  <div className="bg-[var(--color-warning-light)] border border-[var(--color-warning-border)] rounded-xl p-4">
                    <h3 className="text-xs font-semibold text-[var(--color-warning-text)] uppercase tracking-wide mb-3">Fee Assessment</h3>
                    <div className="space-y-1.5 text-xs">
                      {[
                        ['Original Tuition', fb.originalTuition],
                        fb.totalDiscount > 0 && ['Discount Applied', -fb.totalDiscount, 'text-[var(--color-error-text)]'],
                        fb.misc   > 0 && ['Misc Fee', fb.misc],
                        fb.lab    > 0 && ['Lab Fee',  fb.lab],
                        fb.books  > 0 && ['Books',    fb.books],
                        fb.other  > 0 && ['Other',    fb.other],
                      ].filter(Boolean).map(([label, val, cls='']) => (
                        <div key={label} className="flex justify-between">
                          <span className="text-[var(--color-text-secondary)]">{label}</span>
                          <span className={`font-mono font-semibold ${cls||'text-[var(--color-text-primary)]'}`}>
                            {val < 0 ? `- ${php(-val)}` : php(val)}
                          </span>
                        </div>
                      ))}
                      <div className="flex justify-between font-bold text-sm pt-2 border-t border-[var(--color-warning-border)]">
                        <span className="text-[var(--color-text-primary)]">Grand Total</span>
                        <span className="font-mono text-[var(--color-primary-readable)]">{php(p.totalFee)}</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Payment history */}
                <div>
                  <h3 className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wide mb-3">Payment History</h3>
                  {hist.length===0 ? (
                    <p className="text-sm text-[var(--color-text-muted)] text-center py-4">No payments recorded yet</p>
                  ) : (
                    <div className="min-w-0">
                    <div className="overflow-x-auto rounded-xl border border-[var(--color-border)]">
                      <table className="w-full min-w-[460px]">
                        <thead className="bg-[var(--color-bg-subtle)]">
                          <tr>
                            {['OR #','Date','Method','Payment For','Amount','Balance'].map(h=>(
                              <th key={h} className={`px-3 py-2.5 text-xs font-semibold text-[var(--color-text-muted)] uppercase ${['Amount','Balance'].includes(h)?'text-right':'text-left'}`}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--color-border)]">
                          {hist.map((h,idx) => {
                            runBal -= (h.amount||0)
                            const bal = Math.max(0, runBal)
                            return (
                              <tr key={idx} className="row-hover transition">
                                <td className="px-3 py-2.5 text-xs font-mono text-[var(--color-primary-readable)]">{h.orNumber||'—'}</td>
                                <td className="px-3 py-2.5 text-xs text-[var(--color-text-muted)]">
                                  {h.date ? new Date(h.date).toLocaleDateString('en-PH',{month:'short',day:'numeric',year:'numeric'}) : '—'}
                                </td>
                                <td className="px-3 py-2.5 text-xs text-[var(--color-text-muted)]">{h.method||'—'}</td>
                                <td className="px-3 py-2.5">
                                  <div className="flex flex-wrap gap-0.5">
                                    {(h.paymentFor||['tuition']).map(k=>(
                                      <span key={k} className="text-[9px] px-1 py-0.5 bg-secondary/10 dark:bg-secondary/30 text-[var(--color-secondary-readable)] rounded font-medium">{FEE_LABELS[k]||k}</span>
                                    ))}
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 text-xs font-bold text-[var(--color-success-text)] text-right font-mono">{php(h.amount)}</td>
                                <td className={`px-3 py-2.5 text-xs font-bold text-right font-mono ${bal<=0 ? 'text-[var(--color-success-text)]' : 'text-[var(--color-warning-text)]'}`}>{php(bal)}</td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                    </div>
                  )}
                </div>

                {/* Balance summary */}
                <div className={`rounded-xl p-4 flex items-center justify-between ${p.balance<=0
                  ? 'bg-[var(--color-success-light)] border border-[var(--color-success-border)]'
                  : 'bg-[var(--color-warning-light)] border border-[var(--color-warning-border)]'}`}>
                  <div>
                    <p className={`text-xs font-semibold uppercase tracking-wide ${p.balance<=0 ? 'text-[var(--color-success-text)]' : 'text-[var(--color-warning-text)]'}`}>
                      {p.balance<=0 ? '✓ Account Fully Settled' : 'Remaining Balance'}
                    </p>
                    <p className="text-xs text-[var(--color-text-muted)] mt-0.5">Total paid: {php(p.amountPaid)}</p>
                  </div>
                  <span className={`text-2xl font-bold font-mono ${p.balance<=0 ? 'text-[var(--color-success-text)]' : 'text-[var(--color-warning-text)]'}`}>
                    {php(p.balance)}
                  </span>
                </div>

                {/* Actions */}
                <div className="flex gap-3 pt-1">
                  <button onClick={handlePrint}
                    className="flex-1 flex items-center justify-center gap-2 py-2.5 text-sm bg-[var(--color-action)] text-[var(--color-action-contrast)] rounded-xl hover:bg-[var(--color-action-hover)] transition font-semibold shadow-sm">
                    <Printer className="w-4 h-4"/> Print SOA
                  </button>
                  <ExportButton onClick={handleExportSOA} label="Export Excel" className="flex-1 py-2.5 rounded-xl font-semibold shadow-sm" />
                </div>
              </div>
            </div>
          )
        })()}
      </div>
    </div>
  )
}


// ─────────────────────────────────────────────────────────────────────
// EXTEND DUE DATE — promissory note
// A student who cannot pay on time submits a promissory note; accounting
// moves that student's due date and the reason is kept on record.
// ─────────────────────────────────────────────────────────────────────
function ExtendDueDateModal({ payment, onClose, onSave }) {
  const [newDate,  setNewDate]  = useState('')
  const [reasonCode, setReasonCode] = useState('')
  const [remarks,  setRemarks]  = useState('')
  const [letterOk, setLetterOk] = useState(false)
  const [errors,   setErrors]   = useState({})
  const submittedRef = useRef(false)
  // Reasons, quick buttons and the warning limit come from this student's campus
  // (Settings -> Receipt & Payment -> Due Date Extensions); defaults until the campus saves its own.
  const policy = getExtensionPolicy(payment.campus)

  const current = payment.dueDate || ''
  // The extension starts from the later of the current due date and today. The quick
  // buttons, the caption and the "longer than usual" warning all count from this same date,
  // so an account that is already overdue is not charged for the days it has been late.
  const minDate = current && current > todayYMD() ? current : todayYMD()
  const extDays = newDate ? daysPast(minDate, newDate) : 0

  const validate = () => {
    const e = {}
    if (!newDate)                    e.date   = 'Pick the new due date'
    else if (newDate <= minDate)     e.date   = current && current > todayYMD()
      ? 'The new date must be later than the current due date'
      : 'The new date must be after today'
    if (!reasonCode)                 e.reason  = 'Select the reason'
    if (reasonCode === 'other' && remarks.trim().length < 5) e.remarks = 'Describe the reason'
    if (!letterOk)                   e.letter  = 'Confirm that the signed letter was received'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  const handleSave = () => {
    if (submittedRef.current) return
    if (!validate()) return
    submittedRef.current = true
    const label = policy.reasons.find(r => r.value === reasonCode)?.label || reasonCode
    onSave({ newDate, reasonCode, reason: label, remarks: remarks.trim(), letterReceived: true })
  }

  return (
    <ModalPortal>
    <div className="modal-backdrop">
      <div className="bg-[var(--color-bg-card)] rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md max-h-[94vh] flex flex-col shadow-[var(--shadow-modal)]">
        <div className="modal-header">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 bg-[var(--color-warning-light)] rounded-full flex items-center justify-center flex-shrink-0">
              <Calendar className="w-5 h-5 text-[var(--color-warning-text)]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[var(--color-text-primary)] truncate">Extend Due Date</h2>
              <p className="text-xs text-[var(--color-text-muted)] truncate">{payment.studentName} · {payment.studentId}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] rounded-lg hover:bg-[var(--color-bg-subtle)] transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 p-5 space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <div className="bg-[var(--color-bg-subtle)] border border-[var(--color-border)] rounded-xl p-3 text-center">
              <p className="text-[10px] text-[var(--color-text-muted)] mb-0.5 uppercase tracking-wide">Current Due Date</p>
              <p className="text-sm font-bold text-[var(--color-text-primary)]">{fmtShortDate(current)}</p>
            </div>
            <div className="bg-[var(--color-bg-subtle)] border border-[var(--color-border)] rounded-xl p-3 text-center">
              <p className="text-[10px] text-[var(--color-text-muted)] mb-0.5 uppercase tracking-wide">Balance</p>
              <p className="text-sm font-bold text-[var(--color-warning-text)]">{php(payment.balance)}</p>
            </div>
          </div>

          <div>
            <DatePicker label="New Due Date" value={newDate} onChange={v => { setNewDate(v); setErrors(p => ({ ...p, date: '' })) }} />
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <span className="text-[11px] text-[var(--color-text-muted)]">Quick:</span>
              {policy.quickDays.map(n => (
                <button key={n} type="button"
                  onClick={() => { setNewDate(shiftDays(minDate, n)); setErrors(p => ({ ...p, date: '' })) }}
                  className="min-h-[40px] px-3.5 text-xs font-semibold rounded-lg border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-subtle)] transition">
                  +{n} days
                </button>
              ))}
            </div>
            {errors.date && <p className="text-xs text-[var(--color-error-text)] mt-1">{errors.date}</p>}
            {!errors.date && extDays > 0 && (
              <p className={`text-xs mt-1 ${extDays > policy.warnAfterDays ? 'text-[var(--color-warning-text)] font-semibold' : 'text-[var(--color-text-muted)]'}`}>
                +{extDays} day{extDays !== 1 ? 's' : ''} from {minDate === todayYMD() ? 'today' : fmtShortDate(minDate)}{extDays > policy.warnAfterDays ? ` — longer than the usual ${policy.warnAfterDays} days; make sure the promissory note covers it` : ''}
              </p>
            )}
          </div>

          <div>
            <label className="form-label">Reason <span className="text-[var(--color-error-text)]">*</span></label>
            <GroupedSelect
              value={reasonCode || 'all'}
              onChange={v => { setReasonCode(v === 'all' ? '' : v); setErrors(p => ({ ...p, reason: '' })) }}
              placeholder="Select a reason"
              allLabel={null}
              options={policy.reasons}
            />
            {errors.reason && <p className="text-xs text-[var(--color-error-text)] mt-1">{errors.reason}</p>}
          </div>

          {reasonCode === 'other' && (
            <div>
              <label className="form-label">Remarks <span className="text-[var(--color-error-text)]">*</span></label>
              <input type="text" value={remarks} onChange={e => { setRemarks(e.target.value); setErrors(p => ({ ...p, remarks: '' })) }}
                placeholder="Short description"
                className={`w-full px-3 py-2.5 text-sm rounded-xl border bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none transition ${errors.remarks ? 'border-[var(--color-error)]' : 'border-[var(--color-border)] focus:border-[var(--color-primary-readable)] focus:ring-2 focus:ring-primary/20'}`} />
              {errors.remarks && <p className="text-xs text-[var(--color-error-text)] mt-1">{errors.remarks}</p>}
            </div>
          )}

          <div>
            <label className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition ${errors.letter ? 'border-[var(--color-error)]' : 'border-[var(--color-border)] hover:bg-[var(--color-bg-subtle)]'}`}>
              <input type="checkbox" checked={letterOk}
                onChange={e => { setLetterOk(e.target.checked); setErrors(p => ({ ...p, letter: '' })) }}
                className="mt-0.5 w-4 h-4 rounded border-[var(--color-border)] text-[var(--color-primary-readable)] focus:ring-primary" />
              <span className="text-sm text-[var(--color-text-secondary)]">
                I received the signed promissory note letter from the parent / guardian or student.
              </span>
            </label>
            {errors.letter && <p className="text-xs text-[var(--color-error-text)] mt-1">{errors.letter}</p>}
          </div>
        </div>

        <div className="modal-footer gap-3">
          <button onClick={onClose} className="btn-cancel">Cancel</button>
          <button onClick={handleSave}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 text-sm bg-[var(--color-action)] text-[var(--color-action-contrast)] rounded-xl hover:bg-[var(--color-action-hover)] transition font-semibold shadow-sm">
            <Calendar className="w-4 h-4" /> Save New Due Date
          </button>
        </div>
      </div>
    </div>
  </ModalPortal>
  )
}

// ─────────────────────────────────────────────────────────────────────
// PAYMENT LIST — sortable, paged table on desktop; compact rows on phones
// (a child component, so its hooks never sit behind the page's `if (loading)` return)
// ─────────────────────────────────────────────────────────────────────

const PAYMENT_SORTERS = {
  student:  (a, b) => (a.studentName || '').localeCompare(b.studentName || ''),
  campus:   (a, b) => String(a.campus || '').localeCompare(String(b.campus || '')),
  grade:    (a, b) => String(a.gradeLevel || '').localeCompare(String(b.gradeLevel || ''), undefined, { numeric: true }),
  totalFee: (a, b) => (a.totalFee || 0) - (b.totalFee || 0),
  paid:     (a, b) => (a.amountPaid || 0) - (b.amountPaid || 0),
  balance:  (a, b) => (a.balance || 0) - (b.balance || 0),
  status:   (a, b) => String(a.status || '').localeCompare(String(b.status || '')),
  due:      (a, b) => String(a.dueDate || '9999-12-31').localeCompare(String(b.dueDate || '9999-12-31')),
  last:     (a, b) => new Date(a.lastPaymentDate || 0) - new Date(b.lastPaymentDate || 0),
}

function DeptTag({ isBasic }) {
  return (
    <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold whitespace-nowrap
      ${isBasic
        ? 'bg-[var(--color-success-light)] text-[var(--color-success-text)]'
        : 'bg-[var(--color-info-light)] text-[var(--color-info-text)]'}`}>
      {isBasic ? 'Basic Ed' : 'College'}
    </span>
  )
}

function PaymentsListTable({ items, showCampus, resetKey, onView, onPay }) {
  const { isBasicGrade } = useAppConfig()
  // Dept sort needs the live (admin-editable) grade groups, so it is added here and memoized
  const paymentSorters = useMemo(() => ({ ...PAYMENT_SORTERS, dept: deptSorter(isBasicGrade) }), [isBasicGrade])
  const { rows, sort, onSort, page, pageCount, total, setPage, pageSize, setPageSize } = useTablePaging(items, {
    sorters:     paymentSorters,
    defaultSort: { key: 'none', dir: 'asc' },          // keep the data order until a column is clicked
    descFirst:   ['totalFee', 'paid', 'balance', 'last'],
    resetOn:     [resetKey],
  })

  return (
    <>
      {/* Phone / small-tablet list */}
      <ul className="md:hidden divide-y divide-[var(--color-border)]">
        {rows.map(p => (
          <li key={p.studentId}>
            <button onClick={() => onView(p)}
              className="w-full text-left px-4 py-4 hover:bg-[var(--color-bg-subtle)] transition-colors flex items-start gap-3">
              <div className="w-9 h-9 bg-primary/10 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5">
                <Receipt className="w-4 h-4 text-[var(--color-primary-readable)]" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2 mb-0.5">
                  <span className="text-sm font-semibold text-[var(--color-text-primary)] truncate">{p.studentName}</span>
                  <StatusBadge status={p.status} />
                </div>
                <p className="text-xs font-mono text-[var(--color-primary-readable)]">{p.studentId}</p>
                {p.balance > 0 && p.dueDate && (
                  <p className={`text-[11px] mt-0.5 ${p.status === 'overdue' ? 'text-[var(--color-error-text)] font-semibold' : 'text-[var(--color-text-muted)]'}`}>
                    Due {fmtShortDate(p.dueDate)}{p.status === 'overdue' ? ` · ${daysPast(p.dueDate)}d overdue` : ''}
                  </p>
                )}
                <div className="flex items-center justify-between mt-1">
                  <div className="flex items-center gap-1.5">
                    <DeptTag isBasic={isBasicGrade(p.gradeLevel)} />
                    <span className="text-xs text-[var(--color-text-muted)]">{p.gradeLevel}</span>
                  </div>
                  <span className="text-sm font-bold text-[var(--color-success-text)]">{php(p.amountPaid)}</span>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--color-text-muted)] flex-shrink-0 mt-1" />
            </button>
            {p.status !== 'paid' && (
              <div className="px-4 pb-3 -mt-1 flex justify-end">
                <button onClick={() => onPay(p)}
                  className="inline-flex items-center gap-1 text-xs text-[var(--color-text-inverse)] bg-[var(--color-success)] hover:opacity-90 px-3 py-1.5 rounded-lg font-medium transition">
                  <Plus className="w-3.5 h-3.5" /> Pay
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>

      {/* Desktop table */}
      <div className="hidden md:block min-w-0 overflow-x-auto">
        <table className="w-full [&_th]:!px-3 [&_td]:!px-3">
          <thead className="bg-[var(--color-bg-subtle)]">
            <tr>
              <SortTh label="Student" sortKey="student" sort={sort} onSort={onSort} />
              <SortTh label="Dept" sortKey="dept" sort={sort} onSort={onSort} />
              {showCampus && <SortTh label="Campus" sortKey="campus" sort={sort} onSort={onSort} />}
              <SortTh label="Grade / Program" sortKey="grade" sort={sort} onSort={onSort} />
              <SortTh label="Total Fee" sortKey="totalFee" sort={sort} onSort={onSort} />
              <SortTh label="Paid" sortKey="paid" sort={sort} onSort={onSort} />
              <SortTh label="Balance" sortKey="balance" sort={sort} onSort={onSort} />
              <SortTh label="Status" sortKey="status" sort={sort} onSort={onSort} />
              <SortTh label="Due Date" sortKey="due" sort={sort} onSort={onSort} />
              <SortTh label="Last Payment" sortKey="last" sort={sort} onSort={onSort} />
              <th scope="col" className="th"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {rows.map(p => (
              <tr key={p.studentId} onClick={() => onView(p)} className="table-row cursor-pointer">
                <td className="td">
                  <button type="button"
                    onClick={e => { e.stopPropagation(); onView(p) }}
                    className="text-left rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-border-focus)]"
                    aria-label={`View payments of ${p.studentName}`}>
                    <span className="block text-sm font-semibold text-[var(--color-text-primary)]">{p.studentName}</span>
                    <span className="block text-xs font-mono text-[var(--color-text-muted)]">{p.studentId}</span>
                  </button>
                </td>
                <td className="td"><DeptTag isBasic={isBasicGrade(p.gradeLevel)} /></td>
                {showCampus && <td className="td text-[var(--color-text-secondary)]" title={p.campus}>{String(p.campus || '').replace(/ Campus$/, '')}</td>}
                <td className="td text-[var(--color-text-secondary)]">{p.gradeLevel}</td>
                <td className="td font-medium text-[var(--color-text-primary)] tabular-nums">{php(p.totalFee)}</td>
                <td className="td font-semibold text-[var(--color-success-text)] tabular-nums">{php(p.amountPaid)}</td>
                <td className="td font-semibold tabular-nums">
                  <span className={p.balance > 0 ? 'text-[var(--color-error-text)]' : 'text-[var(--color-text-muted)]'}>{p.balance > 0 ? php(p.balance) : '—'}</span>
                </td>
                <td className="td"><StatusBadge status={p.status} /></td>
                <td className="td text-xs">
                  {p.balance > 0 && p.dueDate ? (
                    <span className={p.status === 'overdue' ? 'text-[var(--color-error-text)] font-semibold' : 'text-[var(--color-text-secondary)]'}>
                      {fmtShortDate(p.dueDate)}
                      {p.status === 'overdue' && <span className="block text-[10px] font-normal">{daysPast(p.dueDate)}d overdue</span>}
                    </span>
                  ) : <span className="text-[var(--color-text-muted)]">—</span>}
                </td>
                <td className="td text-xs text-[var(--color-text-muted)]">
                  {p.lastPaymentDate ? new Date(p.lastPaymentDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}
                </td>
                <td className="td text-right">
                  {p.status !== 'paid' && (
                    <button type="button"
                      onClick={e => { e.stopPropagation(); onPay(p) }}
                      className="inline-flex items-center gap-1 text-xs text-[var(--color-text-inverse)] bg-[var(--color-success)] hover:opacity-90 px-2.5 py-1 rounded-lg font-medium transition">
                      <Plus className="w-3.5 h-3.5" /> Pay
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={page} pageCount={pageCount} total={total} onPage={setPage}
             pageSize={pageSize} onPageSize={setPageSize} noun="record" />
    </>
  )
}

export default function Payments() {
  const { user } = useAuth()
  const { activeCampuses, getSchoolYearLabel, getSchoolYearsForCampusName, campusProgramsMap, isBasicGrade, isCollegeGrade, basicEdGroups: configBasicEdGroups, getProgramYearLevels: configProgramYears } = useAppConfig()

  // Locked to the campus on the user's own account (any role); everyone else uses the header filter
  const { locked: isCampusLocked, campusName: lockedCampus } = getCampusScope(user)

  const cashierName = (() => {
    try {
      const campusKey = user?.campus?.replace(/ (City |)Campus$/i, '').replace(/[^a-zA-Z]/g, '') || 'all'
      const campusCfg = JSON.parse(localStorage.getItem(`almirene_campus_cfg_${campusKey}`) || '{}')
      return campusCfg.cashierName || user?.name || 'Accounting Officer'
    } catch { return user?.name || 'Accounting Officer' }
  })()

  const [activeTab, setActiveTab]                   = useState('records')

  // Sliding pill behind the active tab. It is measured from the real button,
  // so it follows any label width and any screen size. The first placement is
  // instant; only later moves animate.
  const tabBarRef = useRef(null)
  const tabRefs   = useRef({})
  const [pill, setPill]                 = useState(null)
  const [pillAnimated, setPillAnimated] = useState(false)

  useLayoutEffect(() => {
    const measure = () => {
      const el = tabRefs.current[activeTab]
      if (!el || el.offsetWidth === 0) return
      const next = { left: el.offsetLeft, width: el.offsetWidth }
      setPill(p => (p && p.left === next.left && p.width === next.width) ? p : next)
    }
    measure()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    if (ro && tabBarRef.current) ro.observe(tabBarRef.current)
    window.addEventListener('resize', measure)
    return () => { ro?.disconnect(); window.removeEventListener('resize', measure) }
  }, [activeTab])

  useEffect(() => {
    const id = requestAnimationFrame(() => setPillAnimated(true))
    return () => cancelAnimationFrame(id)
  }, [])
  const [payments, setPayments]                     = useState([])
  const [showRecordModal, setShowRecordModal]       = useState(false)
  const [showReceiptModal, setShowReceiptModal]     = useState(false)
  const [pendingTransaction, setPendingTransaction] = useState(null)
  const [searchQuery, setSearchQuery]               = useState('')
  const [deptFilter, setDeptFilter]                 = useState('all')
  const [yearFilter, setYearFilter]                 = useState('all')
  const [statusFilter, setStatusFilter]             = useState('all')
  const [gradeLevelFilter, setGradeLevelFilter]     = useState('all')
  const [selectedPayment, setSelectedPayment]       = useState(null)
  const [showModal, setShowModal]                   = useState(false)
  const [showExtendModal, setShowExtendModal]     = useState(false)
  const { campusFilter } = useCampusFilter()
  const [loading, setLoading]                       = useState(true)
  const { toasts, addToast, removeToast }           = useToast()

  const baseCampusFilter = isCampusLocked
    ? lockedCampus
    : (campusFilter !== 'all' ? activeCampuses.find(c => c.key === campusFilter)?.name : null)

  useEffect(() => {
    const load = () => {
      try {
        const subs = JSON.parse(localStorage.getItem('almirene_submissions') || '[]')
        const frozenDates = new Map()
        const paid = subs.filter(s =>
          (s.status === 'payment_received' || s.status === 'approved') &&
          (s.amountPaid > 0 || s.paymentHistory?.length > 0) &&
          (!baseCampusFilter || s.enrollment?.campus === baseCampusFilter)
        ).map(s => {
          const gradeLevel  = s.enrollment?.gradeLevel || ''
          const campus      = s.enrollment?.campus     || ''
          const history     = s.paymentHistory || (s.amountPaid > 0 ? [{
            id: 1, amount: s.amountPaid, method: s.paymentMethod,
            date: s.lastPaymentDate || s.updatedAt || s.submittedDate,
            orNumber: '', notes: '', paymentFor: ['tuition']
          }] : [])
          // Due date: the one saved on the record (set at enrollment or moved by a
          // promissory note); otherwise worked out from the campus policy.
          const dueDate = getSubmissionDueDate(s, { getSchoolYearsFor: getSchoolYearsForCampusName, isCollegeGrade })
          // Freeze: a date worked out from the calendar is saved on the record, so later
          // calendar edits only affect new students (existing dates move only by extension).
          if (!s.dueDate && dueDate) frozenDates.set(s.referenceNumber, dueDate)
          const balance = s.balance || 0
          return {
            studentId:      s.referenceNumber,
            studentName:    s.student?.fullName ||
              `${(s.student?.lastName||'').toUpperCase()}, ${(s.student?.firstName||'').toUpperCase()}`,
            gradeLevel,
            campus,
            semester:       s.enrollment?.semester    || '',
            studentType:    s.enrollment?.studentType || '',
            schoolYear:     s.enrollment?.schoolYear  || '',
            totalFee:       s.totalFee    || 0,
            amountPaid:     s.amountPaid  || 0,
            balance,
            dueDate,
            dueDateExtensions: s.dueDateExtensions || [],
            status:         derivePaymentStatus(balance, dueDate),
            paymentMethod:  s.paymentMethod || '',
            paymentHistory: history,
            feeBreakdown:     s.feeBreakdown     || null,
            discountsApplied: s.discountsApplied || [],
            lastPaymentDate:  s.lastPaymentDate  || s.updatedAt,
            submittedDate:    s.submittedDate
          }
        })
        if (frozenDates.size > 0) {
          const next = subs.map(s => (!s.dueDate && frozenDates.has(s.referenceNumber))
            ? { ...s, dueDate: frozenDates.get(s.referenceNumber), dueDateSource: 'auto' }
            : s)
          localStorage.setItem('almirene_submissions', JSON.stringify(next))
        }
        // Always replace — otherwise switching to a campus with no payments keeps showing the previous list
        setPayments(paid)
      } catch {}
      const t = setTimeout(() => setLoading(false), 100)
      return () => clearTimeout(t)
    }
    load()
    const handleStorage = (e) => {
      if (e.key === 'almirene_submissions' || e.key === null) load()
    }
    window.addEventListener('almirene_enrollment_updated', load)
    window.addEventListener('storage', handleStorage)
    return () => {
      window.removeEventListener('almirene_enrollment_updated', load)
      window.removeEventListener('storage', handleStorage)
    }
  }, [baseCampusFilter, getSchoolYearsForCampusName, isCollegeGrade])
  // The open drawer and modals hold a copy of the row. Whenever the list reloads from storage,
  // swap in the fresh row so they never show numbers from before a payment or a due-date change.
  useEffect(() => {
    setSelectedPayment(prev => {
      if (!prev) return prev
      const fresh = payments.find(p => p.studentId === prev.studentId)
      return fresh || prev
    })
  }, [payments])
  useEffect(() => {
    setLoading(true); setGradeLevelFilter('all')
    const t = setTimeout(() => setLoading(false), 100)
    return () => clearTimeout(t)
  }, [campusFilter])

  if (loading) return <PageSkeleton title="Payments" />

  const handleRecordPayment = (payment) => {
    setSelectedPayment(payment)
    setShowRecordModal(true)
  }

  const handleSavePayment = (transaction) => {
    // Safety net: an OR number identifies exactly one payment
    if (isOrNumberUsed(transaction.orNumber)) {
      addToast('That OR number is already used on another payment.', 'error')
      return
    }

    // Who recorded this payment: printed on the receipt, kept with the payment for every reprint
    const recordedBy = user?.name || cashierName
    const newEntry = {
      id:         Date.now(),
      amount:     transaction.amount,
      method:     transaction.method,
      date:       transaction.date,
      orNumber:   transaction.orNumber,
      notes:      transaction.notes,
      paymentFor: transaction.paymentFor || ['tuition'],
      recordedBy,
      recordedById: user?.id ?? null,
    }

    // The saved record is the only place the payment is written. The event below makes this
    // page reload its list from storage, so the payment is never added to the list by hand too
    // (doing both counted every payment twice).
    let saved = false
    try {
      const subs = JSON.parse(localStorage.getItem('almirene_submissions') || '[]')
      const idx  = subs.findIndex(s => s.referenceNumber === selectedPayment.studentId)
      if (idx !== -1) {
        const sub            = subs[idx]
        const newAmountPaid  = (sub.amountPaid || 0) + transaction.amount
        const newBalance     = Math.max(0, (sub.totalFee || 0) - newAmountPaid)
        // The enrollment STATUS is never changed here. Approving an enrollment is the
        // registrar's decision — a full payment must not skip it, and a partial payment
        // must not pull an already-approved student back to "payment received".
        subs[idx] = {
          ...sub,
          amountPaid:      newAmountPaid,
          balance:         newBalance,
          paymentMethod:   transaction.method,
          lastPaymentDate: transaction.date,
          paymentHistory:  [...(sub.paymentHistory || []), newEntry]
        }
        localStorage.setItem('almirene_submissions', JSON.stringify(subs))
        saved = true
        window.dispatchEvent(new Event('almirene_enrollment_updated'))
      }
    } catch (e) {
      console.error('Failed to persist payment to localStorage:', e)
    }

    if (!saved) {
      addToast('The payment could not be saved. Please try again.', 'error')
      return
    }

    // The receipt needs the balance as it was BEFORE this payment: keep that copy of the row
    setPendingTransaction({ ...transaction, recordedBy, before: selectedPayment })
    setShowRecordModal(false)
    setShowReceiptModal(true)
  }

  // Promissory note: move this student's due date and keep the reason on record
  const handleExtendDueDate = ({ newDate, reasonCode, reason, remarks, letterReceived }) => {
    if (user?.role !== 'accounting') {
      addToast('Only accounting can extend a due date.', 'error')
      return
    }
    // The saved record is the source of truth: the open modal can hold a stale copy
    let storedDue = selectedPayment.dueDate || ''
    let subs = []
    let idx  = -1
    try {
      subs = JSON.parse(localStorage.getItem('almirene_submissions') || '[]')
      idx  = subs.findIndex(s => s.referenceNumber === selectedPayment.studentId)
      if (idx !== -1 && subs[idx].dueDate) storedDue = subs[idx].dueDate
    } catch (e) {
      console.error('Failed to read due date:', e)
    }
    // This date is already saved (double tap or stale modal): add no second entry
    if (storedDue === newDate) {
      setShowExtendModal(false)
      return
    }
    const ext = {
      id:     Date.now(),
      from:   storedDue,
      to:     newDate,
      reasonCode,
      reason,
      remarks,
      letterReceived,
      // Days granted, counted the same way the Extend window shows them: from the old due date,
      // or from today when that date has already passed (overdue days are not part of the extension)
      days:    daysPast(storedDue && storedDue > todayYMD() ? storedDue : todayYMD(), newDate),
      balance: selectedPayment.balance,
      by:      user?.name || 'Accounting',
      role:    user?.role || '',
      campus:  selectedPayment.campus || '',
      date:    new Date().toISOString(),
    }
    try {
      if (idx !== -1) {
        subs[idx] = {
          ...subs[idx],
          dueDate: newDate,
          dueDateExtensions: [...(subs[idx].dueDateExtensions || []), ext],
        }
        localStorage.setItem('almirene_submissions', JSON.stringify(subs))
        window.dispatchEvent(new Event('almirene_enrollment_updated'))
      }
    } catch (e) {
      console.error('Failed to save due date extension:', e)
    }
    // The save above already fired a reload from storage, so the list may hold this
    // extension by now; add it only when it is not there yet (no duplicate on screen).
    const apply = (p) => {
      const list = p.dueDateExtensions || []
      return {
        ...p,
        dueDate: newDate,
        dueDateExtensions: list.some(x => x.id === ext.id) ? list : [...list, ext],
        status: derivePaymentStatus(p.balance, newDate),
      }
    }
    setPayments(prev => prev.map(p => p.studentId === selectedPayment.studentId ? apply(p) : p))
    setSelectedPayment(prev => apply(prev))
    setShowExtendModal(false)
    addToast(`Due date moved to ${fmtShortDate(newDate)}.`, 'success')
  }

  if (user?.role === 'admin' || user?.role === 'technical_admin') {
    return (
      <>
        <AdminPaymentsOverview
          payments={payments}
          campusFilter={campusFilter}
          activeCampuses={activeCampuses}
          addToast={addToast}
        />
        <ToastContainer toasts={toasts} onRemove={removeToast} />
      </>
    )
  }

  // Dept + other filters applied to the payment list
  // All college programs available at current campus scope
  // Raw college program names (e.g. 'BS Criminology') scoped to current campus
  // campusProgramsMap stores 'Prog - Year' strings, so we extract unique program names
  const mainCollegePrograms = (() => {
    const getRaw = (entries) =>
      [...new Set(entries.map(e => e.split(' - ').slice(0, -1).join(' - ')).filter(Boolean))]
    if (baseCampusFilter) {
      const campus = activeCampuses.find(c => c.name === baseCampusFilter)
      if (!campus?.hasCollege) return []
      const entries = campusProgramsMap?.[campus.key] || []
      return getRaw(entries)
    }
    const all = activeCampuses
      .filter(c => c.hasCollege)
      .flatMap(c => campusProgramsMap?.[c.key] || [])
    return getRaw(all)
  })()

  // Static option groups — all grades/year levels always shown
  const mainBasicEdGroups = configBasicEdGroups.map(group => ({
    label: group.label,
    options: group.options.map(g => ({ value: g, label: g }))
  }))
  // One group per program, options are year levels
  const mainCollegeGroups = mainCollegePrograms.map(prog => ({
    label: prog,
    options: configProgramYears(undefined, prog).map(yr => ({ value: `${prog} - ${yr}`, label: yr }))
  }))

  const handleMainDeptChange = (dept) => { setDeptFilter(dept); setYearFilter('all'); setGradeLevelFilter('all') }

  const filtered = payments.filter(p =>
    (p.studentName.toLowerCase().includes(searchQuery.toLowerCase()) ||
     p.studentId.toLowerCase().includes(searchQuery.toLowerCase())) &&
    (deptFilter === 'all' ||
      (deptFilter === 'basic'   && isBasicGrade(p.gradeLevel)) ||
      (deptFilter === 'college' && isCollegeGrade(p.gradeLevel))
    ) &&
    (yearFilter === 'all' || p.gradeLevel === yearFilter) &&
    (statusFilter === 'all' || p.status === statusFilter) &&
    (!baseCampusFilter || p.campus === baseCampusFilter) &&
    (gradeLevelFilter === 'all' || p.gradeLevel === gradeLevelFilter || p.gradeLevel.startsWith(gradeLevelFilter + ' -'))
  )

  const stats = {
    revenue:     filtered.reduce((s, p) => s + p.amountPaid, 0),
    outstanding: filtered.reduce((s, p) => s + p.balance, 0),
    totalFee:    filtered.reduce((s, p) => s + p.totalFee, 0),
    paid:        filtered.filter(p => p.status === 'paid').length,
    overdue:     filtered.filter(p => p.status === 'overdue').length
  }

  const handleExport = () => {
    const data = filtered.map(p => ({
      'Student ID': p.studentId, 'Student Name': p.studentName,
      'Department': isCollegeGrade(p.gradeLevel) ? 'College' : 'Basic Ed',
      'Campus': p.campus, 'Grade / Program': p.gradeLevel,
      'Total Fee': p.totalFee, 'Amount Paid': p.amountPaid, 'Balance': p.balance,
      'Status': p.status.toUpperCase(), 'Payment Method': p.paymentMethod || '—',
      'Last Payment': p.lastPaymentDate ? new Date(p.lastPaymentDate).toLocaleDateString() : '—'
    }))
    exportToExcel(data, `Payments_${new Date().toISOString().split('T')[0]}`, 'Payments')
    addToast(`Exported ${data.length} records!`, 'success')
  }

  const TABS = [
    { id: 'records',  label: 'Payment Records',     icon: <FileText className="w-4 h-4"/>  },
    { id: 'balances', label: 'Student Balances',    icon: <Users    className="w-4 h-4"/>  },
    { id: 'soa',      label: 'Statement of Account',icon: <Receipt  className="w-4 h-4"/> },
  ]


  return (
    <div className="animate-fade-in space-y-5">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[var(--color-text-primary)]">Payments</h1>
        <p className="text-sm text-[var(--color-text-muted)] mt-1">
          {isCampusLocked ? `${lockedCampus} · Payment management` : 'Track and manage student payment records'}
        </p>
      </div>


      {/* Tab navigation */}
      <div ref={tabBarRef} className="relative flex gap-1 bg-[var(--color-bg-subtle)] p-1 rounded-xl border border-[var(--color-border)] overflow-x-auto">
        {pill && (
          <span aria-hidden="true"
            className={`is-selected absolute top-1 bottom-1 left-0 rounded-lg shadow-sm pointer-events-none
              ${pillAnimated ? 'transition-[transform,width] duration-[250ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none' : ''}`}
            style={{ width: pill.width, transform: `translateX(${pill.left}px)` }} />
        )}
        {TABS.map(tab => (
          <button key={tab.id} ref={el => { tabRefs.current[tab.id] = el }} onClick={() => setActiveTab(tab.id)}
            className={`relative z-10 flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg transition-colors duration-200 whitespace-nowrap flex-1 justify-center
              ${activeTab === tab.id
                ? (pill ? 'text-[var(--color-selected-contrast)]' : 'is-selected shadow-sm')
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]'
              }`}>
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      {/* Tab content. Re-keyed so each tab fades in on switch. The fade releases
          its transform when it ends (fill: backwards), so fixed dropdowns inside
          the tabs are not trapped by it. */}
      <div key={activeTab} className="space-y-5 [animation:fadeIn_200ms_ease-out_backwards] motion-reduce:[animation:none]">

      {/* ── TAB: Payment Records ── */}
      {activeTab === 'records' && (
        <>
          {/* Stat cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {[
              { label:'Total Revenue',    value:php(stats.revenue),     border:'border-[var(--color-success)]', icon:<TrendingUp className="w-5 h-5 text-[var(--color-success-text)]"/>, sub:'Collected payments',   cls:'text-[var(--color-success-text)]' },
              { label:'Outstanding',      value:php(stats.outstanding), border:'border-[var(--color-warning)]', icon:<Clock className="w-5 h-5 text-[var(--color-warning-text)]"/>,      sub:'Pending collection',   cls:'text-[var(--color-warning-text)]' },
              { label:'Fully Paid',       value:stats.paid,             border:'border-[var(--color-info)]',  icon:<CheckCircle className="w-5 h-5 text-[var(--color-info-text)]"/>, sub:'Students',             cls:'text-[var(--color-info-text)]' },
              { label:'Overdue',          value:stats.overdue,          border:'border-[var(--color-error)]',   icon:<AlertCircle className="w-5 h-5 text-[var(--color-error-text)]"/>,  sub:'Requires follow-up',   cls:stats.overdue > 0 ? 'text-[var(--color-error-text)]' : 'text-[var(--color-text-muted)]' },
            ].map(({ label, value, border, icon, sub, cls }) => (
              <div key={label} className={`bg-[var(--color-bg-card)] rounded-xl p-4 border-l-4 ${border} shadow-sm`}>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs text-[var(--color-text-muted)] font-medium">{label}</p>
                  {icon}
                </div>
                <p className="text-xl sm:text-2xl font-bold text-[var(--color-text-primary)]">{value}</p>
                <p className={`text-xs mt-1 font-medium ${cls}`}>{sub}</p>
              </div>
            ))}
          </div>

          {/* Filters */}
          <div className="bg-[var(--color-bg-card)] rounded-xl p-4 shadow-sm space-y-3">
            {/* Row 1: Dept toggle + year sub-filter + Status + Search + Export */}
            <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center flex-wrap">
              {/* Dept toggle */}
              <DeptToggle value={deptFilter} onChange={handleMainDeptChange} />
              {/* Year/grade sub-filter — appears only when a dept is selected */}
              {deptFilter === 'college' && mainCollegeGroups.length > 0 && (
                <div className="flex-shrink-0 min-w-[180px]">
                  <GroupedSelect
                    value={yearFilter}
                    onChange={setYearFilter}
                    allLabel="All Programs & Years"
                    groups={mainCollegeGroups}
                  />
                </div>
              )}
              {deptFilter === 'basic' && mainBasicEdGroups.length > 0 && (
                <div className="flex-shrink-0 min-w-[160px]">
                  <GroupedSelect
                    value={yearFilter}
                    onChange={setYearFilter}
                    allLabel="All Grades"
                    groups={mainBasicEdGroups}
                  />
                </div>
              )}
              {/* Status filter */}
              <div className="flex-shrink-0 min-w-[130px]">
                <GroupedSelect
                  value={statusFilter}
                  onChange={setStatusFilter}
                  allLabel="All Status"
                  options={[
                    { value: 'paid',    label: 'Paid'    },
                    { value: 'partial', label: 'Partial' },
                    { value: 'overdue', label: 'Overdue' },
                  ]}
                />
              </div>
              {/* Search — grows to fill remaining space */}
              <div className="relative flex-1 min-w-[160px]">
                <Search className="search-icon" />
                <input type="text" placeholder="Search student name or ID…" value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 text-sm border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] focus:ring-2 focus:ring-primary outline-none transition" />
              </div>
              {/* Export */}
              <ExportButton onClick={handleExport} />
            </div>
          </div>

          {/* Payment list */}
          <div className="card-section border border-[var(--color-border)]">
            {filtered.length === 0 ? <EmptyState type="search" /> : (
              <PaymentsListTable
                items={filtered}
                showCampus={!isCampusLocked}
                resetKey={[searchQuery, deptFilter, yearFilter, statusFilter, baseCampusFilter, gradeLevelFilter].join('|')}
                onView={p => { setSelectedPayment(p); setShowModal(true) }}
                onPay={handleRecordPayment}
              />
            )}
          </div>

          {/* Payment detail modal */}
          {showModal && selectedPayment && (
            <ModalPortal>
            <div className="modal-backdrop">
              <div className="bg-[var(--color-bg-card)] rounded-t-2xl sm:rounded-2xl w-full sm:max-w-2xl max-h-[92vh] flex flex-col">
                <div className="modal-header">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 bg-primary/10 rounded-full flex items-center justify-center flex-shrink-0">
                      <Receipt className="w-5 h-5 text-[var(--color-primary-readable)]" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-base font-bold text-[var(--color-text-primary)] truncate">{selectedPayment.studentName}</h2>
                      <p className="text-xs font-mono text-[var(--color-primary-readable)]">{selectedPayment.studentId}</p>
                    </div>
                  </div>
                  <button onClick={() => setShowModal(false)}
                    className="icon-btn-ghost">
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="overflow-y-auto flex-1 p-5 space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={selectedPayment.status} />
                    <span className={`text-xs px-2 py-0.5 rounded-full font-semibold
                      ${isBasicGrade(selectedPayment.gradeLevel)
                        ? 'bg-[var(--color-success-light)] text-[var(--color-success-text)]'
                        : 'bg-[var(--color-info-light)] text-[var(--color-info-text)]'
                      }`}>
                      {isBasicGrade(selectedPayment.gradeLevel) ? 'Basic Ed' : 'College'}
                    </span>
                    <span className="text-xs text-[var(--color-text-muted)]">{selectedPayment.campus} · {selectedPayment.gradeLevel}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                      { label: 'Total Fee',    value: php(selectedPayment.totalFee),    cls: 'text-[var(--color-text-primary)]'        },
                      { label: 'Amount Paid',  value: php(selectedPayment.amountPaid),  cls: 'text-[var(--color-success-text)]'   },
                      { label: 'Balance',      value: php(selectedPayment.balance),     cls: selectedPayment.balance > 0 ? 'text-[var(--color-error-text)]' : 'text-[var(--color-text-muted)]' },
                    ].map(({ label, value, cls }) => (
                      <div key={label} className="bg-[var(--color-bg-subtle)] rounded-xl p-3 text-center">
                        <p className="text-xs text-[var(--color-text-muted)] mb-1">{label}</p>
                        <p className={`text-base font-bold ${cls}`}>{value}</p>
                      </div>
                    ))}
                  </div>

                  {selectedPayment.totalFee > 0 && (
                    <div>
                      <div className="flex justify-between text-xs text-[var(--color-text-muted)] mb-1">
                        <span>Payment Progress</span>
                        <span>{Math.round((selectedPayment.amountPaid / selectedPayment.totalFee) * 100)}%</span>
                      </div>
                      <div className="w-full bg-[var(--color-bg-subtle)] rounded-full h-2.5 overflow-hidden">
                        <div className="bg-[var(--color-success)] h-full rounded-full transition-all duration-500"
                          style={{ width: `${(selectedPayment.amountPaid / selectedPayment.totalFee) * 100}%` }} />
                      </div>
                    </div>
                  )}

                  <div className="bg-[var(--color-bg-subtle)] rounded-xl p-4">
                    <h3 className="text-sm font-semibold text-[var(--color-text-primary)] mb-3 flex items-center gap-2">
                      <CreditCard className="w-4 h-4" /> Payment Details
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
                      {[
                        ['Payment Method', selectedPayment.paymentMethod || '—'],
                        ['Due Date', selectedPayment.balance > 0 && selectedPayment.dueDate
                          ? `${fmtLongDate(selectedPayment.dueDate)}${selectedPayment.status === 'overdue' ? ` (${daysPast(selectedPayment.dueDate)}d overdue)` : ''}`
                          : (selectedPayment.balance > 0 ? 'Not set' : '—')],
                        ['Last Payment', selectedPayment.lastPaymentDate ? new Date(selectedPayment.lastPaymentDate).toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'}) : '—'],
                        ['Installments', selectedPayment.paymentHistory.length],
                      ].map(([label, value]) => (
                        <div key={label}>
                          <p className="text-xs text-[var(--color-text-muted)] mb-0.5">{label}</p>
                          <p className="font-medium text-[var(--color-text-primary)]">{value}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {(selectedPayment.dueDateExtensions || []).length > 0 && (
                    <div className="bg-[var(--color-bg-subtle)] rounded-xl p-4">
                      <h3 className="text-sm font-semibold text-[var(--color-text-primary)] mb-3 flex items-center gap-2">
                        <Calendar className="w-4 h-4" /> Due Date Extensions
                      </h3>
                      <div className="space-y-2">
                        {selectedPayment.dueDateExtensions.map(x => (
                          <div key={x.id} className="py-2 border-b border-[var(--color-border)] last:border-0">
                            <p className="text-xs font-semibold text-[var(--color-text-primary)]">
                              {fmtShortDate(x.from)} → {fmtShortDate(x.to)}{x.days > 0 && <span className="ml-2 font-normal text-[var(--color-text-muted)]">(+{x.days}d)</span>}
                            </p>
                            <p className="text-xs text-[var(--color-text-muted)] italic mt-0.5">{x.reason}{x.remarks ? ` — ${x.remarks}` : ''}</p>
                            {x.letterReceived && <p className="text-[10px] text-[var(--color-success-text)] mt-0.5">Signed letter received</p>}
                            <p className="text-[10px] text-[var(--color-text-muted)] mt-0.5">{x.by} · {fmtShortDate(x.date)}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {selectedPayment.paymentHistory.length > 0 && (
                    <div className="bg-[var(--color-bg-subtle)] rounded-xl p-4">
                      <h3 className="text-sm font-semibold text-[var(--color-text-primary)] mb-3 flex items-center gap-2">
                        <Receipt className="w-4 h-4" /> Payment History
                      </h3>
                      <div className="space-y-2">
                        {selectedPayment.paymentHistory.map(h => (
                          <div key={h.id} className="flex items-center justify-between py-2 border-b border-[var(--color-border)] last:border-0">
                            <div>
                              <p className="text-xs font-mono text-[var(--color-primary-readable)]">{h.orNumber}</p>
                              <p className="text-xs text-[var(--color-text-muted)]">{h.method} · {new Date(h.date).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}</p>
                              {h.notes && <p className="text-xs text-[var(--color-text-muted)] italic mt-0.5">{h.notes}</p>}
                            </div>
                            <p className="text-sm font-bold text-[var(--color-success-text)]">{php(h.amount)}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="px-5 py-4 border-t border-[var(--color-border)] bg-[var(--color-bg-subtle)] flex justify-between items-center gap-3 flex-shrink-0">
                  <button onClick={() => setShowModal(false)}
                    className="btn-cancel">
                    Close
                  </button>
                  {(user?.role === 'accounting' || (user?.role === 'admin' || user?.role === 'technical_admin')) && selectedPayment.status !== 'paid' && (
                    <div className="flex items-center gap-2 flex-wrap justify-end">
                      {user?.role === 'accounting' && (
                        <button onClick={() => setShowExtendModal(true)}
                          className="flex items-center gap-2 px-4 py-2.5 text-sm text-[var(--color-text-secondary)] border border-[var(--color-border)] rounded-xl hover:bg-[var(--color-bg-subtle)] transition font-semibold">
                          <Calendar className="w-4 h-4" /> Extend Due Date
                        </button>
                      )}
                      <button onClick={() => { setShowModal(false); handleRecordPayment(selectedPayment) }}
                        className="flex items-center gap-2 px-5 py-2.5 text-sm bg-[var(--color-success)] text-[var(--color-text-inverse)] rounded-xl hover:opacity-90 transition font-semibold shadow-sm">
                        <Plus className="w-4 h-4" /> Record Payment
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </ModalPortal>
          )}
        </>
      )}

      {/* ── TAB: Student Balances ── */}
      {activeTab === 'balances' && (
        <StudentBalanceTab
          payments={filtered}
          collegePrograms={mainCollegePrograms}
          exportToExcel={exportToExcel}
          addToast={addToast}
        />
      )}

      {/* ── TAB: Statement of Account ── */}
      {activeTab === 'soa' && (
        <SOATab
          payments={filtered}
          cashierName={cashierName}
          schoolYear={getSchoolYearLabel(baseCampusFilter || 'all')}
          campusName={isCampusLocked ? lockedCampus : 'All Campuses'}
          exportToExcel={exportToExcel}
          addToast={addToast}
        />
      )}

      </div>

      {/* Record Payment Modal */}
      {showRecordModal && selectedPayment && (
        <RecordPaymentModal
          payment={selectedPayment}
          onClose={() => setShowRecordModal(false)}
          onSave={handleSavePayment}
          recordedBy={user?.name || cashierName}
        />
      )}

      {/* Extend Due Date Modal */}
      {showExtendModal && selectedPayment && (
        <ExtendDueDateModal
          payment={selectedPayment}
          onClose={() => setShowExtendModal(false)}
          onSave={handleExtendDueDate}
        />
      )}

      {/* Receipt Preview Modal */}
      {showReceiptModal && selectedPayment && pendingTransaction && (
        <ReceiptPreview
          payment={pendingTransaction.before || selectedPayment}
          newTransaction={pendingTransaction}
          schoolName={getSchoolBrand().name}
          cashierName={cashierName}
          schoolYear={selectedPayment?.schoolYear || getSchoolYearLabel(baseCampusFilter || 'all')}
          onClose={() => { setShowReceiptModal(false); setPendingTransaction(null); addToast('Payment recorded successfully!', 'success') }}
          onPrint={() => addToast('Receipt sent to printer!', 'success')}
          onPopupBlocked={() => addToast('Allow pop-ups for this site to print the receipt.', 'error')}
        />
      )}

      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  )
}