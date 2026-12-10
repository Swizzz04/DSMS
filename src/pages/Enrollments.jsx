import { useState, useEffect, useCallback, useRef } from 'react'
import {
  Search, FileText, CheckCircle, XCircle, Clock, Eye,
  Download, User, ChevronRight, GraduationCap, MapPin,
  BookOpen, X, Filter, Users, TrendingUp, ChevronDown, ChevronUp, Globe, DollarSign, CreditCard,
  Printer, Receipt, Percent, Tag, AlertCircle, Info, History, ArrowRight, Banknote, Phone, Mail,
  CalendarDays, BadgeCheck, CircleDollarSign, Wallet, ClipboardList
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { exportToExcel, exportMultipleSheets } from '../utils/exportToExcel'
import { useLocation } from 'react-router-dom'
import { useToast, ToastContainer, ConfirmDialog, PageSkeleton, EmptyState, ModalPortal } from '../components/UIComponents'
import { useAppConfig } from '../context/AppConfigContext'
import { getMinimumPayment, computeDefaultDueDate, getFeeBreakdown, computeStudentBill, computeCollegeFee, getLoadStatus, DEFAULT_DISCOUNTS, getCampusScope } from '../config/appConfig'
import { printReceiptHtml } from '../utils/printReceipt'
import { updateSubmissionStatus, ensureStudentIds, getSubmissionStudentId, placeApprovedLearner } from '../utils/enrollmentBridge'
import { getLegacyMaxPerSection } from '../utils/subjectLoadBridge'
import { effectiveCapacity } from '../utils/sectionCapacity'
import { sectionPrefixFor } from '../utils/sectionAssign'
import { isOrNumberUsed } from '../utils/orNumbers'
import GradeLevelSelect from '../components/GradeLevelSelect'
import GroupedSelect from '../components/GroupedSelect'
import { SortTh, Pager, useTablePaging } from '../components/DataTable'
import { useCampusFilter } from '../context/CampusFilterContext'
import {
  DeptEnrollmentCard as DeptCard,
  ProgramEnrollmentCard as ProgramCard,
  EnrollmentStatusPill as StatusPill,
  DEPT_STYLES, PROG_COLORS
} from '../components/SchoolComponents'

// ── helpers ────────────────────────────────────────────────────────
const php = n => `₱${(n||0).toLocaleString('en-PH',{minimumFractionDigits:2})}`

function StatusBadge({ status }) {
  const map = {
    pending:          { cls: 'bg-[var(--color-warning-light)] text-[var(--color-warning-text)]', icon: <Clock className="w-3 h-3"/>,        label: 'Awaiting Payment'  },
    payment_received: { cls: 'bg-[var(--color-info-light)] text-[var(--color-info-text)]',       icon: <DollarSign className="w-3 h-3"/>,    label: 'Payment Received'  },
    approved:         { cls: 'bg-[var(--color-success-light)] text-[var(--color-success-text)]', icon: <CheckCircle className="w-3 h-3"/>,   label: 'Approved'          },
    rejected:         { cls: 'bg-[var(--color-error-light)] text-[var(--color-error-text)]',     icon: <XCircle className="w-3 h-3"/>,       label: 'Rejected'          }
  }
  const cfg = map[status] || map.pending
  return <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${cfg.cls}`}>{cfg.icon}{cfg.label}</span>
}

// ── Admin Overview ─────────────────────────────────────────────────
function AdminEnrollmentOverview({ enrollments, campusFilter, activeCampuses, addToast }) {
  const { isBasicGrade, isCollegeGrade, getCampusBasicEdGroups, getProgramYearLevels, getSchoolYearLabel } = useAppConfig()
  const [collapsed, setCollapsed] = useState({})
  const toggle = (key) => setCollapsed(prev => ({ ...prev, [key]: !prev[key] }))

  const shownCampuses = campusFilter !== 'all'
    ? activeCampuses.filter(c => c.key === campusFilter)
    : activeCampuses

  const isSingleCampus = shownCampuses.length === 1
  const getCampusEnr = (campusName) => enrollments.filter(e => e.enrollment.campus === campusName)
  const allShownEnr = shownCampuses.flatMap(c => getCampusEnr(c.name))

  const handleExport = () => {
    const sheets = shownCampuses.flatMap(campus => {
      const campusEnr = getCampusEnr(campus.name)
      const result = []
      if (campus.hasBasicEd) {
        const rows = []
        getCampusBasicEdGroups(campus.key).forEach(group => {
          group.options.forEach(grade => {
            rows.push({ Department: group.label, 'Grade Level': grade, Enrolled: campusEnr.filter(e => e.enrollment.gradeLevel === grade).length })
          })
        })
        result.push({ data: rows, sheetName: `${campus.key}_BasicEd` })
      }
      if (campus.hasCollege && campus.collegePrograms?.length) {
        const rows = []
        campus.collegePrograms.forEach(prog => {
          getProgramYearLevels(campus.key, prog).forEach(yr => {
            rows.push({ Program: prog, 'Year Level': yr, Enrolled: campusEnr.filter(e => e.enrollment.gradeLevel === `${prog} - ${yr}`).length })
          })
        })
        result.push({ data: rows, sheetName: `${campus.key}_College` })
      }
      return result
    })
    if (sheets.length) {
      exportMultipleSheets(sheets, `ALMIRENE_Enrollment_Count_${new Date().toISOString().split('T')[0]}`)
      addToast('Enrollment count exported!', 'success')
    }
  }

  return (
    <div className="animate-fade-in space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--color-text-primary)]">Enrollment Count</h1>
          <p className="text-sm text-[var(--color-text-muted)] mt-1">
            {getSchoolYearLabel(isSingleCampus ? shownCampuses[0].key : 'all')} · {isSingleCampus ? shownCampuses[0].name : 'All Campuses'} · {allShownEnr.length} total enrollments
          </p>
        </div>
        <button onClick={handleExport}
          className="self-start sm:self-auto flex items-center gap-1.5 px-4 py-2 text-sm bg-[var(--color-action)] text-[var(--color-action-contrast)] rounded-lg hover:bg-[var(--color-action-hover)] transition font-medium">
          <Download className="w-4 h-4" /> Export
        </button>
      </div>

      {shownCampuses.map(campus => {
        const campusEnr = getCampusEnr(campus.name)
        const basicEnr = campusEnr.filter(e => isBasicGrade(e.enrollment.gradeLevel))
        const collegeEnr = campusEnr.filter(e => isCollegeGrade(e.enrollment.gradeLevel))

        return (
          <div key={campus.key} className="space-y-4">
            {/* Campus header */}
            <div className="flex items-center gap-3">
              <div className="w-1 h-8 rounded-full bg-primary" />
              <div>
                <h2 className="text-base font-bold text-[var(--color-text-primary)]">{campus.name}</h2>
                <p className="text-xs text-[var(--color-text-muted)]">{campusEnr.length} total enrollments · {basicEnr.length} Basic Ed · {collegeEnr.length} College</p>
              </div>
            </div>

            {/* Basic Education */}
            {campus.hasBasicEd && (
              <div className="card overflow-hidden">
                <button onClick={() => toggle(`${campus.key}-basic`)}
                  className="w-full flex items-center justify-between p-4 row-hover transition text-left">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-[var(--color-success-text)]" />
                    <h3 className="text-sm font-bold text-[var(--color-text-primary)]">Basic Education</h3>
                    <span className="text-xs text-[var(--color-text-muted)]">· {basicEnr.length} enrolled</span>
                  </div>
                  <ChevronDown className={`w-4 h-4 text-[var(--color-text-muted)] transition-transform ${!collapsed[`${campus.key}-basic`] ? 'rotate-180' : ''}`} />
                </button>
                {!collapsed[`${campus.key}-basic`] && (
                  <div className="px-4 pb-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {getCampusBasicEdGroups(campus.key).map(group => (
                    <div key={group.label} className="bg-[var(--color-bg-subtle)] rounded-lg p-3">
                      <p className="text-[10px] font-semibold text-[var(--color-text-muted)] uppercase tracking-wider mb-2">{group.label}</p>
                      <div className="space-y-1">
                        {group.options.map(grade => {
                          const count = campusEnr.filter(e => e.enrollment.gradeLevel === grade).length
                          return (
                            <div key={grade} className="flex items-center justify-between py-0.5">
                              <span className="text-xs text-[var(--color-text-secondary)]">{grade}</span>
                              <span className={`text-xs font-bold ${count > 0 ? 'text-[var(--color-text-primary)]' : 'text-[var(--color-text-muted)]'}`}>{count}</span>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                </div>
                  </div>
                )}
              </div>
            )}

            {/* College */}
            {campus.hasCollege && campus.collegePrograms?.length > 0 && (
              <div className="card overflow-hidden">
                <button onClick={() => toggle(`${campus.key}-college`)}
                  className="w-full flex items-center justify-between p-4 row-hover transition text-left">
                  <div className="flex items-center gap-2">
                    <GraduationCap className="w-4 h-4 text-[var(--color-primary-readable)]" />
                    <h3 className="text-sm font-bold text-[var(--color-text-primary)]">College</h3>
                    <span className="text-xs text-[var(--color-text-muted)]">· {collegeEnr.length} enrolled</span>
                  </div>
                  <ChevronDown className={`w-4 h-4 text-[var(--color-text-muted)] transition-transform ${!collapsed[`${campus.key}-college`] ? 'rotate-180' : ''}`} />
                </button>
                {!collapsed[`${campus.key}-college`] && (
                  <div className="px-4 pb-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {campus.collegePrograms.map(prog => {
                    const progEnr = campusEnr.filter(e => e.enrollment.gradeLevel?.startsWith(prog))
                    return (
                      <div key={prog} className="bg-[var(--color-bg-subtle)] rounded-lg p-3">
                        <p className="text-[10px] font-semibold text-[var(--color-primary-readable)] uppercase tracking-wider mb-2">{prog}</p>
                        <div className="space-y-1">
                          {getProgramYearLevels(campus.key, prog).map(yr => {
                            const count = campusEnr.filter(e => e.enrollment.gradeLevel === `${prog} - ${yr}`).length
                            return (
                              <div key={yr} className="flex items-center justify-between py-0.5">
                                <span className="text-xs text-[var(--color-text-secondary)]">{yr}</span>
                                <span className={`text-xs font-bold ${count > 0 ? 'text-[var(--color-text-primary)]' : 'text-[var(--color-text-muted)]'}`}>{count}</span>
                              </div>
                            )
                          })}
                          <div className="flex items-center justify-between pt-1 border-t border-[var(--color-border)]">
                            <span className="text-xs font-semibold text-[var(--color-text-secondary)]">Total</span>
                            <span className="text-xs font-bold text-[var(--color-primary-readable)]">{progEnr.length}</span>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
                  </div>
                )}
              </div>
            )}

            {!campus.hasCollege && (
              <div className="flex items-center gap-2 px-4 py-3 bg-[var(--color-bg-subtle)] rounded-xl text-xs text-[var(--color-text-muted)]">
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
// RECEIPT PRINT MODAL
// Shown after accounting records payment — prints a single official receipt
// ════════════════════════════════════════════════════════════════════
function ReceiptModal({ enrollment, paymentData, cashierName, schoolYear, onClose, onPopupBlocked }) {
  const receiptRef = useRef(null)
  const studentName = formatStudentName(enrollment.student, { short: true })
  const gradeLevel  = enrollment.enrollment.gradeLevel || ''
  const campus      = enrollment.enrollment.campus || ''
  // School name comes from School Info settings (white-label) — never hardcoded
  const schoolName  = (() => {
    try { return JSON.parse(localStorage.getItem('almirene_website_content') || '{}').schoolName || '' }
    catch { return '' }
  })()
  const now         = new Date()
  const dateStr     = now.toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' })
  const timeStr     = now.toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit' })
  const bill        = paymentData.feeBreakdown
  const totalFee    = paymentData.totalFee || 0
  const amtPaid     = paymentData.amountPaid || 0
  const balance     = paymentData.balance || 0

  const receiptPaper = (
    <div className="receipt-paper receipt-copy border border-[var(--color-border-strong)] rounded-xl p-5" style={{ fontFamily: 'Georgia, serif', fontSize: '13px' }}>
      {/* Header */}
      <div className="text-center mb-3 pb-3 border-b-2 border-double border-[var(--color-border-strong)]">
        <p className="font-bold text-sm uppercase tracking-wide" style={{ color: 'var(--color-primary)' }}>{schoolName || 'School Name'}</p>
        <p className="text-xs text-[var(--color-text-muted)]">{campus}</p>
        <p className="text-xs text-[var(--color-text-muted)]">School Year {schoolYear}</p>
        <div className="mt-2 inline-block border border-[var(--color-border-strong)] px-3 py-0.5 rounded text-xs font-bold uppercase tracking-wider text-[var(--color-text-secondary)]">
          Official Receipt
        </div>
      </div>

      {/* OR + Date row */}
      <div className="flex justify-between text-xs mb-3">
        <div>
          <span className="text-[var(--color-text-muted)]">OR No.: </span>
          <span className="font-bold font-mono">{paymentData.orNumber}</span>
        </div>
        <div className="text-right">
          <div><span className="text-[var(--color-text-muted)]">Date: </span><span className="font-semibold">{dateStr}</span></div>
          <div><span className="text-[var(--color-text-muted)]">Time: </span><span className="font-semibold">{timeStr}</span></div>
        </div>
      </div>

      {/* Student info */}
      <div className="bg-[var(--color-bg-subtle)] border border-[var(--color-border)] rounded-lg p-3 mb-3 text-xs space-y-1">
        <div className="flex gap-2"><span className="text-[var(--color-text-muted)] w-20 flex-shrink-0">Student:</span><span className="font-bold">{studentName}</span></div>
        <div className="flex gap-2"><span className="text-[var(--color-text-muted)] w-20 flex-shrink-0">Ref. No.:</span><span className="font-mono">{enrollment.referenceNumber}</span></div>
        <div className="flex gap-2"><span className="text-[var(--color-text-muted)] w-20 flex-shrink-0">Program:</span><span>{gradeLevel}</span></div>
        <div className="flex gap-2"><span className="text-[var(--color-text-muted)] w-20 flex-shrink-0">Type:</span><span>{enrollment.enrollment.studentType}</span></div>
      </div>

      {/* Fee breakdown */}
      <table className="w-full text-xs mb-3">
        <thead>
          <tr className="border-b border-[var(--color-border)]">
            <th className="text-left py-1 text-[var(--color-text-muted)] font-normal">Description</th>
            <th className="text-right py-1 text-[var(--color-text-muted)] font-normal">Amount</th>
          </tr>
        </thead>
        <tbody>
          {bill && (
            <>
              <tr>
                <td className="py-1">Tuition Fee{bill.totalDiscount > 0 ? ' (after discount)' : ''}</td>
                <td className="py-1 text-right font-mono">{php(bill.tuitionAfterDiscount ?? bill.originalTuition ?? 0)}</td>
              </tr>
              {(bill.lab || 0) > 0 && (
                <tr><td className="py-1 text-[var(--color-text-secondary)]">Lab Fee</td><td className="py-1 text-right font-mono">{php(bill.lab)}</td></tr>
              )}
              {(bill.misc || 0) > 0 && (
                <tr><td className="py-1 text-[var(--color-text-secondary)]">Misc Fee</td><td className="py-1 text-right font-mono">{php(bill.misc)}</td></tr>
              )}
              {(bill.books || 0) > 0 && (
                <tr><td className="py-1 text-[var(--color-text-secondary)]">Books</td><td className="py-1 text-right font-mono">{php(bill.books)}</td></tr>
              )}
              {(bill.other || 0) > 0 && (
                <tr><td className="py-1 text-[var(--color-text-secondary)]">Other Fees</td><td className="py-1 text-right font-mono">{php(bill.other)}</td></tr>
              )}
              {bill.totalDiscount > 0 && (
                <tr className="text-[var(--color-success-text)]">
                  <td className="py-1 italic">Discount ({paymentData.discountsApplied?.map(d => d.name).join(', ')})</td>
                  <td className="py-1 text-right font-mono">-{php(bill.totalDiscount)}</td>
                </tr>
              )}
            </>
          )}
          {!bill && (
            <tr>
              <td className="py-1">{paymentData.notes || 'School Fees'}</td>
              <td className="py-1 text-right font-mono">{php(amtPaid)}</td>
            </tr>
          )}
          <tr>
            <td className="py-1 text-[var(--color-text-muted)]">Payment Method</td>
            <td className="py-1 text-right">{paymentData.paymentMethod}</td>
          </tr>
          {paymentData.notes && (
            <tr>
              <td className="py-1 text-[var(--color-text-muted)]">Notes</td>
              <td className="py-1 text-right text-[var(--color-text-secondary)]">{paymentData.notes}</td>
            </tr>
          )}
        </tbody>
      </table>

      {/* Totals */}
      <div className="border-t border-[var(--color-border)] pt-2 mb-3 space-y-1 text-xs">
        <div className="flex justify-between">
          <span className="text-[var(--color-text-muted)]">Total Assessment:</span>
          <span className="font-mono">{php(totalFee)}</span>
        </div>
        <div className="flex justify-between font-bold text-sm border-t border-[var(--color-border)] pt-1 mt-1">
          <span style={{ color: 'var(--color-primary)' }}>Amount Received:</span>
          <span className="font-mono" style={{ color: 'var(--color-primary)' }}>{php(amtPaid)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[var(--color-text-muted)]">Remaining Balance:</span>
          <span className={`font-mono font-semibold ${balance > 0 ? 'text-[var(--color-error-text)]' : 'text-[var(--color-success-text)]'}`}>
            {balance > 0 ? php(balance) : '₱0.00 — Fully Paid ✓'}
          </span>
        </div>
      </div>

      {/* Footer / Signatures */}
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
        {paymentData.recordedBy && paymentData.recordedBy !== cashierName && (
          <p className="mt-2 text-[10px] text-[var(--color-text-muted)]">Recorded by: {paymentData.recordedBy}</p>
        )}
        <p className="mt-3 text-[var(--color-text-muted)] text-[10px]">Thank you for your payment!</p>
      </div>
    </div>
  )

  const handlePrint = () => {
    printReceiptHtml({
      html:  receiptRef.current?.innerHTML,
      title: `Receipt — ${studentName}`,
      onBlocked: onPopupBlocked,
    })
  }

  return (
    <ModalPortal>
      <div className="modal-backdrop">
        <div className="bg-[var(--color-bg-card)] rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md max-h-[95vh] flex flex-col shadow-[var(--shadow-modal)]">
          {/* Header */}
          <div className="modal-header">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-[var(--color-success-light)] rounded-full flex items-center justify-center">
                <Receipt className="w-5 h-5 text-[var(--color-success-text)]"/>
              </div>
              <div>
                <h2 className="text-sm font-bold text-[var(--color-text-primary)]">Payment Receipt</h2>
                <p className="text-xs text-[var(--color-text-muted)]">{studentName} · OR# {paymentData.orNumber}</p>
              </div>
            </div>
            <button onClick={onClose} className="p-1.5 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] rounded-lg hover:bg-[var(--color-bg-subtle)] transition">
              <X className="w-5 h-5"/>
            </button>
          </div>

          {/* Success banner */}
          <div className="mx-5 mt-4 flex items-center gap-2 bg-[var(--color-success-light)] border border-[var(--color-success-border)] rounded-xl px-4 py-3">
            <BadgeCheck className="w-5 h-5 text-[var(--color-success-text)] flex-shrink-0"/>
            <div>
              <p className="text-sm font-semibold text-[var(--color-success-text)]">Payment recorded successfully!</p>
              <p className="text-xs text-[var(--color-success-text)] mt-0.5">
                {php(amtPaid)} received · Balance: {balance > 0 ? php(balance) : 'Fully paid ✓'} · Registrar notified
              </p>
            </div>
          </div>

          {/* Preview — one official receipt */}
          <div className="overflow-y-auto flex-1 p-5" ref={receiptRef}>
            {receiptPaper}
          </div>

          {/* Footer */}
          <div className="modal-footer">
            <button onClick={onClose}
              className="btn-cancel">
              Close
            </button>
            <button onClick={handlePrint}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 text-sm bg-[var(--color-action)] text-[var(--color-action-contrast)] rounded-xl hover:bg-[var(--color-action-hover)] transition font-semibold shadow-sm">
              <Printer className="w-4 h-4"/> Print Receipt
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  )
}

// ════════════════════════════════════════════════════════════════════
// ACCOUNTING DETAIL DRAWER
// Slide-in panel for accounting to see full student info + payment
// history + fee breakdown for a payment_received enrollment
// ════════════════════════════════════════════════════════════════════
function AccountingDetailDrawer({ enrollment, onClose, onPrintReceipt, cashierName, schoolYear }) {
  if (!enrollment) return null
  const e = enrollment
  const name = formatStudentName(e.student, { short: true })
  const hasFee = !!e.feeBreakdown
  const hasHistory = e.paymentHistory?.length > 0
  const fmtDate = (d) => new Date(d).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

  return (
    <ModalPortal>
      <div className="modal-backdrop">
        <div className="bg-[var(--color-bg-card)] rounded-t-2xl sm:rounded-2xl w-full sm:max-w-xl max-h-[92vh] flex flex-col shadow-[var(--shadow-modal)]">
          {/* Header */}
          <div className="modal-header">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 bg-primary/10 rounded-full flex items-center justify-center flex-shrink-0">
                <User className="w-5 h-5 text-[var(--color-primary-readable)]"/>
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-[var(--color-text-primary)] truncate">{name}</h2>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-mono text-[var(--color-primary-readable)]">{e.referenceNumber}</span>
                  <StatusBadge status={e.status}/>
                </div>
              </div>
            </div>
            <button onClick={onClose} className="p-1.5 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] rounded-lg hover:bg-[var(--color-bg-subtle)] transition flex-shrink-0">
              <X className="w-5 h-5"/>
            </button>
          </div>

          <div className="overflow-y-auto flex-1 p-5 space-y-4">

            {/* Enrollment Info */}
            <div className="bg-[var(--color-bg-subtle)] rounded-xl p-4 space-y-2">
              <h3 className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wide flex items-center gap-1.5 mb-3">
                <GraduationCap className="w-3.5 h-3.5"/> Enrollment Details
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
                {[
                  ['Grade / Program', e.enrollment.gradeLevel],
                  ['Campus', e.enrollment.campus],
                  ['Student Type', e.enrollment.studentType],
                  ['School Year', e.enrollment.schoolYear],
                  ...(e.enrollment.semester ? [['Semester', e.enrollment.semester]] : []),
                ].map(([label, val]) => (
                  <div key={label}>
                    <p className="text-xs text-[var(--color-text-muted)]">{label}</p>
                    <p className="font-medium text-[var(--color-text-primary)]">{val || '—'}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Student Contact Info */}
            <div className="bg-[var(--color-bg-subtle)] rounded-xl p-4">
              <h3 className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wide flex items-center gap-1.5 mb-3">
                <User className="w-3.5 h-3.5"/> Student Info
              </h3>
              <div className="space-y-2 text-sm">
                <div className="flex items-center gap-2">
                  <User className="w-3.5 h-3.5 text-[var(--color-text-muted)] flex-shrink-0"/>
                  <span className="font-semibold text-[var(--color-text-primary)]">{formatStudentName(e.student)}</span>
                </div>
                {e.student.contactNumber && (
                  <div className="flex items-center gap-2 text-[var(--color-text-secondary)]">
                    <Phone className="w-3.5 h-3.5 text-[var(--color-text-muted)] flex-shrink-0"/>
                    <span>{e.student.contactNumber}</span>
                  </div>
                )}
                {e.student.email && (
                  <div className="flex items-center gap-2 text-[var(--color-text-secondary)]">
                    <Mail className="w-3.5 h-3.5 text-[var(--color-text-muted)] flex-shrink-0"/>
                    <span className="truncate">{e.student.email}</span>
                  </div>
                )}
                <div className="flex items-center gap-2 text-[var(--color-text-muted)] text-xs">
                  <CalendarDays className="w-3.5 h-3.5 flex-shrink-0"/>
                  <span>Submitted {fmtDate(e.submittedDate)}</span>
                </div>
              </div>
            </div>

            {/* Fee Breakdown — only if assessment was done */}
            {hasFee && (
              <div className="bg-[var(--color-info-light)] border border-[var(--color-info-border)] rounded-xl p-4">
                <h3 className="text-xs font-semibold text-[var(--color-info-text)] uppercase tracking-wide flex items-center gap-1.5 mb-3">
                  <ClipboardList className="w-3.5 h-3.5"/> Fee Assessment
                </h3>
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between text-[var(--color-text-primary)]">
                    <span>Original Tuition</span>
                    <span className="font-mono">{php(e.feeBreakdown.originalTuition || 0)}</span>
                  </div>
                  {(e.feeBreakdown.totalDiscount || 0) > 0 && (
                    <div className="flex justify-between text-[var(--color-success-text)]">
                      <span>Discount applied</span>
                      <span className="font-mono">– {php(e.feeBreakdown.totalDiscount)}</span>
                    </div>
                  )}
                  {(e.feeBreakdown.lab || 0) > 0 && (
                    <div className="flex justify-between text-[var(--color-text-secondary)]">
                      <span>Lab Fee</span><span className="font-mono">{php(e.feeBreakdown.lab)}</span>
                    </div>
                  )}
                  {(e.feeBreakdown.misc || 0) > 0 && (
                    <div className="flex justify-between text-[var(--color-text-secondary)]">
                      <span>Misc Fee</span><span className="font-mono">{php(e.feeBreakdown.misc)}</span>
                    </div>
                  )}
                  {(e.feeBreakdown.books || 0) > 0 && (
                    <div className="flex justify-between text-[var(--color-text-secondary)]">
                      <span>Books</span><span className="font-mono">{php(e.feeBreakdown.books)}</span>
                    </div>
                  )}
                  {(e.feeBreakdown.enrollment || 0) > 0 && (
                    <div className="flex justify-between text-[var(--color-warning-text)]">
                      <span>Enrollment fee (min. payment)</span>
                      <span className="font-mono">{php(e.feeBreakdown.enrollment)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold text-[var(--color-text-primary)] border-t border-[var(--color-info-border)] pt-2 mt-1 text-sm">
                    <span>Grand Total</span>
                    <span className="font-mono text-[var(--color-primary-readable)]">{php(e.feeBreakdown.grandTotal || e.totalFee || 0)}</span>
                  </div>
                </div>
                {/* Discounts applied tags */}
                {e.discountsApplied?.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-2 pt-2 border-t border-[var(--color-info-border)]">
                    {e.discountsApplied.map((d, i) => (
                      <span key={i} className="inline-flex items-center gap-1 px-2 py-0.5 bg-[var(--color-approved-bg)] text-[var(--color-approved-text)] rounded-full text-[10px] font-medium">
                        <Tag className="w-2.5 h-2.5"/> {d.name} ({d.type === 'fixed' ? php(d.rate) : `${d.rate}%`})
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Payment Summary */}
            {(e.amountPaid > 0 || e.totalFee > 0) && (
              <div className="bg-[var(--color-bg-subtle)] rounded-xl p-4">
                <h3 className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wide flex items-center gap-1.5 mb-3">
                  <Wallet className="w-3.5 h-3.5"/> Payment Summary
                </h3>
                <div className="space-y-2">
                  {/* Progress bar */}
                  {e.totalFee > 0 && (
                    <div>
                      <div className="flex justify-between text-xs text-[var(--color-text-muted)] mb-1">
                        <span>{php(e.amountPaid || 0)} paid</span>
                        <span>{Math.min(100, Math.round(((e.amountPaid || 0) / e.totalFee) * 100))}%</span>
                      </div>
                      <div className="h-2 bg-[var(--color-border)] rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${(e.balance || 0) <= 0 ? 'bg-[var(--color-success)]' : 'bg-[var(--color-info)]'}`}
                          style={{ width: `${Math.min(100, Math.round(((e.amountPaid || 0) / e.totalFee) * 100))}%` }}
                        />
                      </div>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-center text-xs mt-2">
                    <div className="bg-[var(--color-bg-subtle)] rounded-lg p-2">
                      <p className="text-[var(--color-text-muted)]">Total Fee</p>
                      <p className="font-semibold font-mono text-[var(--color-text-primary)] text-sm">{php(e.totalFee || 0)}</p>
                    </div>
                    <div className="bg-[var(--color-success-light)] rounded-lg p-2">
                      <p className="text-[var(--color-success-text)]">Paid</p>
                      <p className="font-semibold font-mono text-[var(--color-success-text)] text-sm">{php(e.amountPaid || 0)}</p>
                    </div>
                    <div className={`rounded-lg p-2 ${(e.balance || 0) > 0 ? 'bg-[var(--color-warning-light)]' : 'bg-[var(--color-success-light)]'}`}>
                      <p className={(e.balance || 0) > 0 ? 'text-[var(--color-warning-text)]' : 'text-[var(--color-success-text)]'}>Balance</p>
                      <p className={`font-semibold font-mono text-sm ${(e.balance || 0) > 0 ? 'text-[var(--color-warning-text)]' : 'text-[var(--color-success-text)]'}`}>
                        {(e.balance || 0) > 0 ? php(e.balance) : 'Paid ✓'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Payment History */}
            {hasHistory && (
              <div>
                <h3 className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wide flex items-center gap-1.5 mb-2">
                  <History className="w-3.5 h-3.5"/> Payment History
                </h3>
                <div className="space-y-2">
                  {e.paymentHistory.map((h, i) => (
                    <div key={i} className="flex items-start gap-3 bg-[var(--color-bg-subtle)] rounded-xl p-3">
                      <div className="w-7 h-7 bg-[var(--color-approved-bg)] rounded-full flex items-center justify-center flex-shrink-0 mt-0.5">
                        <CircleDollarSign className="w-3.5 h-3.5 text-[var(--color-success-text)]"/>
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-[var(--color-text-primary)] font-mono">{php(h.amount)}</span>
                          <span className="text-xs text-[var(--color-text-muted)]">{h.method}</span>
                        </div>
                        {h.orNumber && (
                          <p className="text-xs text-[var(--color-primary-readable)] font-mono">OR# {h.orNumber}</p>
                        )}
                        {h.notes && (
                          <p className="text-xs text-[var(--color-text-muted)] truncate">{h.notes}</p>
                        )}
                        <p className="text-[10px] text-[var(--color-text-muted)] mt-0.5">
                          {h.date ? new Date(h.date).toLocaleString('en-PH', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Status note if still pending */}
            {e.status === 'payment_received' && (
              <div className="flex items-center gap-2 bg-[var(--color-info-light)] border border-[var(--color-info-border)] rounded-xl px-4 py-3 text-xs text-[var(--color-info-text)]">
                <ArrowRight className="w-3.5 h-3.5 flex-shrink-0"/>
                Payment recorded. This enrollment is now with the Registrar for approval.
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="modal-footer">
            <button onClick={onClose}
              className="btn-cancel">
              Close
            </button>
            {e.status === 'payment_received' && e.paymentHistory?.length > 0 && (
              <button
                onClick={() => onPrintReceipt(e)}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 text-sm bg-[var(--color-action)] text-[var(--color-action-contrast)] rounded-xl hover:bg-[var(--color-action-hover)] transition font-semibold shadow-sm">
                <Printer className="w-4 h-4"/> Print Receipt
              </button>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  )
}

// ════════════════════════════════════════════════════════════════════
// FEE ASSESSMENT MODAL
// Opened by accounting when marking an enrollment as paid.
// ════════════════════════════════════════════════════════════════════
function FeeAssessmentModal({ enrollment, campusDiscounts, feeStructure, onConfirm, onClose }) {
  const { isCollegeGrade } = useAppConfig()
  const e    = enrollment
  const name = formatStudentName(e.student, {short: true})
  const gradeLevel   = e.enrollment.gradeLevel  || ''
  const campusName   = e.enrollment.campus       || ''
  const studentType  = e.enrollment.studentType  || 'New'
  const isCollege    = isCollegeGrade(gradeLevel)
  const isTransferee = studentType.toLowerCase().includes('transfer')

  const gradeParts  = gradeLevel.split(' - ')
  const programName = gradeParts[0]
  const yearLevel   = gradeParts[1] || ''

  const semesterRaw = e.enrollment.semester || ''
  const semKey = semesterRaw.toLowerCase().includes('2nd') ? '2nd'
    : semesterRaw.toLowerCase().includes('summer') ? 'summer'
    : '1st'

  const feeEntry = feeStructure?.find(f => {
    if (!f.program) {
      return (f.gradeLevel === gradeLevel || f.gradeLevel === programName) &&
             (f.campus === 'all' || f.campus === campusName)
    }
    const programMatch  = f.program   === programName
    const campusMatch   = f.campus    === campusName
    const yearMatch     = !yearLevel  || f.yearLevel === yearLevel
    const semMatch      = !f.semester || f.semester  === semKey
    return programMatch && campusMatch && yearMatch && semMatch
  }) || null

  const [actualUnits,    setActualUnits]    = useState(feeEntry?.typicalUnits    || 0)
  const [actualLabUnits, setActualLabUnits] = useState(feeEntry?.typicalLabUnits || 0)
  const [selectedDiscounts, setSelectedDiscounts] = useState([])
  const toggleDiscount = (d) => {
    setSelectedDiscounts(prev =>
      prev.some(x => x.id === d.id) ? prev.filter(x => x.id !== d.id) : [...prev, d]
    )
  }

  const [amountPaid, setAmountPaid] = useState('')
  const [payMethod,  setPayMethod]  = useState('Cash')
  const [orNumber,   setOrNumber]   = useState(`OR-${new Date().getFullYear().toString().slice(-2)}${String(new Date().getMonth()+1).padStart(2,'0')}-${Math.floor(Math.random()*9000+1000)}`)
  const [notes,      setNotes]      = useState('')
  const [errors,     setErrors]     = useState({})

  // ── Bill computation ──────────────────────────────────────────
  const bill = (() => {
    if (!feeEntry) return null
    const discountInputs = selectedDiscounts.map(d => ({
      name: d.name, rate: d.defaultRate, type: d.type || 'percentage'
    }))

    if (isCollege && feeEntry.tuitionRatePerUnit != null) {
      const computed = computeCollegeFee(feeEntry, actualUnits, actualLabUnits, studentType)
      let remaining = computed.tuition
      const discBreakdown = []
      for (const d of discountInputs) {
        if (!d.rate || d.rate <= 0) continue
        const isFixed   = d.type === 'fixed'
        const deduction = isFixed ? Math.min(d.rate, remaining) : remaining * (d.rate / 100)
        discBreakdown.push({ name: d.name, type: d.type, rate: d.rate, deduction })
        remaining -= deduction
      }
      const tuitionAfterDiscount = Math.max(0, remaining)
      const totalDiscount = computed.tuition - tuitionAfterDiscount
      const grandTotal = tuitionAfterDiscount + computed.lab + computed.misc
      return {
        originalTuition: computed.tuition,
        tuitionAfterDiscount,
        totalDiscount,
        lab:           computed.lab,
        enrollment:    computed.enrollment,
        misc:          computed.misc,
        books:         0,
        other:         0,
        grandTotal,
        discountBreakdown: discBreakdown,
        units:         actualUnits,
        labUnits:      actualLabUnits,
        loadStatus:    getLoadStatus(actualUnits, feeEntry.typicalUnits)
      }
    } else {
      const breakdown = {
        tuition:    feeEntry.tuition    || 0,
        enrollment: feeEntry.enrollment || 0,
        misc:       feeEntry.misc       || 0,
        lab:        feeEntry.lab        || 0,
        books:      feeEntry.books      || 0,
        other:      feeEntry.other      || 0,
        total: 0
      }
      // grandTotal already excludes the enrollment fee (kept in b.enrollment)
      return computeStudentBill(breakdown, discountInputs)
    }
  })()

  const balance    = bill ? bill.grandTotal - (parseFloat(amountPaid)||0) : 0
  // Minimum down payment is configurable per campus (Settings → Receipt & Payment,
  // default ₱500). It is NOT the enrollment fee, and is capped at the grand total
  // so a fully-discounted / small bill can still be settled.
  const configuredMin = getMinimumPayment(campusName)
  const minPayment    = bill ? Math.min(configuredMin, bill.grandTotal || configuredMin) : configuredMin

  const validate = () => {
    const errs = {}
    const paid = parseFloat(amountPaid)
    if (!amountPaid || paid <= 0) errs.amount = 'Enter a valid amount'
    else if (bill && paid < minPayment - 0.01)
      errs.amount = `Minimum payment is ${php(minPayment)}`
    else if (bill && paid > bill.grandTotal + 0.01)
      errs.amount = `Cannot exceed grand total ${php(bill.grandTotal)}`
    if (!orNumber.trim()) errs.or = 'OR number is required'
    else if (isOrNumberUsed(orNumber)) errs.or = 'This OR number is already used on another payment'
    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  const handleConfirm = () => {
    if (!validate()) return
    onConfirm({
      feeBreakdown:      bill,
      totalFee:          bill?.grandTotal || 0,
      amountPaid:        parseFloat(amountPaid),
      balance:           Math.max(0, (bill?.grandTotal||0) - parseFloat(amountPaid)),
      paymentMethod:     payMethod,
      orNumber:          orNumber.trim(),
      notes:             notes.trim(),
      discountsApplied:  selectedDiscounts.map(d => ({ id: d.id, name: d.name, rate: d.defaultRate, type: d.type || 'percentage' })),
      paymentDate:       new Date().toISOString()
    })
  }

  // Shared look: every box inside this modal uses ONE border (1px, token colour)
  // and ONE radius (rounded-xl) so edges line up. Semantic boxes only swap the
  // colour tokens — never the width or radius.
  const box      = 'rounded-xl border border-[var(--color-border)]'
  const boxInfo  = 'rounded-xl border border-[var(--color-info-border)] bg-[var(--color-info-light)]'
  const boxWarn  = 'rounded-xl border border-[var(--color-warning-border)] bg-[var(--color-warning-light)]'
  const field    = 'w-full px-3 py-2.5 text-sm rounded-xl border bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none transition'
  const fieldOk  = 'border-[var(--color-border)] focus:border-[var(--color-primary-readable)] focus:ring-2 focus:ring-primary/20'
  const fieldErr = 'border-[var(--color-error)] focus:ring-2 focus:ring-[var(--color-error-border)]'
  const chip     = 'text-xs px-2.5 py-1 rounded-lg border transition font-medium'

  return (
    <ModalPortal>
    <div className="modal-backdrop">
      <div className="bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-t-2xl sm:rounded-2xl w-full sm:max-w-2xl max-h-[95vh] flex flex-col shadow-[var(--shadow-modal)] overflow-hidden">
        {/* Header */}
        <div className="modal-header">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 bg-primary/10 rounded-full flex items-center justify-center flex-shrink-0">
              <Receipt className="w-5 h-5 text-[var(--color-primary-readable)]"/>
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[var(--color-text-primary)] truncate">Fee Assessment & Payment</h2>
              <p className="text-xs text-[var(--color-text-muted)] truncate">
                {name} · {gradeLevel}
                {yearLevel && ` · ${yearLevel}`}
                {semesterRaw && ` · ${semesterRaw}`}
                · <span className="font-medium">{studentType}</span>
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] rounded-lg hover:bg-[var(--color-bg-subtle)] transition flex-shrink-0">
            <X className="w-5 h-5"/>
          </button>
        </div>

        <div className="overflow-y-auto flex-1 p-5 space-y-5">
          {/* No fee entry warning */}
          {!feeEntry && (
            <div className={`flex items-start gap-2 ${boxWarn} px-4 py-3`}>
              <AlertCircle className="w-4 h-4 text-[var(--color-warning-text)] flex-shrink-0 mt-0.5"/>
              <div className="text-xs text-[var(--color-warning-text)]">
                <p className="font-semibold">No fee entry found for:</p>
                <p className="mt-0.5">{gradeLevel} {yearLevel ? `· ${yearLevel}` : ''} {semesterRaw ? `· ${semesterRaw}` : ''} @ {campusName}</p>
                <p className="mt-1">
                  Please configure the fee structure in <strong>Settings → Fee Structure</strong> for this program, year level, and semester.
                </p>
              </div>
            </div>
          )}

          {/* College unit inputs */}
          {isCollege && feeEntry?.tuitionRatePerUnit != null && (
            <div className={`${boxInfo} p-4`}>
              <h3 className="text-xs font-semibold text-[var(--color-info-text)] mb-3 flex items-center gap-1.5 flex-wrap">
                <GraduationCap className="w-3.5 h-3.5"/> Unit Load
                {isTransferee && <span className="ml-1 px-2 py-0.5 bg-[var(--color-bg-subtle)] border border-[var(--color-border)] text-[var(--color-text-secondary)] rounded-full text-[10px] font-medium">Transferee</span>}
                {bill?.loadStatus && bill.loadStatus !== 'Regular' && (
                  <span className="ml-1 px-2 py-0.5 rounded-full text-[10px] font-medium border border-[var(--color-warning-border)] bg-[var(--color-warning-light)] text-[var(--color-warning-text)]">
                    {bill.loadStatus}
                  </span>
                )}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[var(--color-info-text)] mb-1">
                    Lecture Units <span className="text-[var(--color-text-muted)]">(typical: {feeEntry.typicalUnits})</span>
                  </label>
                  <input type="number" min="0" max="40" value={actualUnits}
                    onChange={e => setActualUnits(Number(e.target.value))}
                    className={`${field} ${fieldOk} text-center font-mono font-bold`}
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--color-info-text)] mb-1">
                    Lab Units <span className="text-[var(--color-text-muted)]">(typical: {feeEntry.typicalLabUnits})</span>
                  </label>
                  <input type="number" min="0" max="20" value={actualLabUnits}
                    onChange={e => setActualLabUnits(Number(e.target.value))}
                    className={`${field} ${fieldOk} text-center font-mono font-bold`}
                  />
                </div>
              </div>
              <p className="text-[10px] text-[var(--color-info-text)] mt-2">
                Rate: {php(feeEntry.tuitionRatePerUnit)}/unit · Lab: {php(feeEntry.labRatePerUnit)}/unit
              </p>
            </div>
          )}

          {/* Fee breakdown */}
          {bill && (
            <div className={`${box} bg-[var(--color-bg-subtle)] p-4 space-y-2`}>
              <h3 className="text-xs font-semibold text-[var(--color-text-secondary)] uppercase tracking-wide mb-3">Fee Breakdown</h3>
              <div className="flex justify-between text-sm">
                <span className="text-[var(--color-text-secondary)]">
                  Tuition {isCollege ? `(${actualUnits} units × ${php(feeEntry?.tuitionRatePerUnit||0)})` : ''}
                </span>
                <span className="font-mono">{php(bill.originalTuition)}</span>
              </div>
              {bill.discountBreakdown?.map((d, i) => (
                <div key={i} className="flex justify-between text-xs text-[var(--color-error-text)] pl-3">
                  <span>— {d.name} ({d.type === 'fixed' ? php(d.rate) : `${d.rate}%`} off)</span>
                  <span className="font-mono">- {php(d.deduction)}</span>
                </div>
              ))}
              {bill.totalDiscount > 0 && (
                <div className="flex justify-between text-sm font-semibold text-[var(--color-success-text)] border-t border-dashed border-[var(--color-border)] pt-2">
                  <span>Tuition after discount</span>
                  <span className="font-mono">{php(bill.tuitionAfterDiscount)}</span>
                </div>
              )}
              {[
                { label: 'Lab Fee' + (isCollege ? ` (${actualLabUnits} units × ${php(feeEntry?.labRatePerUnit||0)})` : ''), val: bill.lab },
                { label: 'Misc Fee',   val: bill.misc  },
                { label: 'Books',      val: bill.books },
                { label: 'Other Fees', val: bill.other },
              ].filter(f => f.val > 0).map(f => (
                <div key={f.label} className="flex justify-between text-sm">
                  <span className="text-[var(--color-text-secondary)]">{f.label} <span className="text-xs text-[var(--color-text-muted)]">(fixed)</span></span>
                  <span className="font-mono">{php(f.val)}</span>
                </div>
              ))}
              <div className="flex justify-between text-base font-bold text-[var(--color-text-primary)] border-t border-[var(--color-border-strong)] pt-2 mt-1">
                <span>Grand Total</span>
                <span className="font-mono text-[var(--color-primary-readable)]">{php(bill.grandTotal)}</span>
              </div>
              {bill.totalDiscount > 0 && (
                <p className="text-xs text-[var(--color-success-text)] text-right">
                  Saved {php(bill.totalDiscount)} on tuition!
                </p>
              )}
            </div>
          )}

          {/* Discount selector */}
          {campusDiscounts?.filter(d => d.isActive).length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-[var(--color-text-secondary)] uppercase tracking-wide mb-2 flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5"/> Apply Discounts <span className="font-normal text-[var(--color-text-muted)]">(optional)</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {campusDiscounts.filter(d => d.isActive).map(d => {
                  const selected = selectedDiscounts.some(x => x.id === d.id)
                  return (
                    <button key={d.id} onClick={() => toggleDiscount(d)}
                      className={`text-left px-3 py-2.5 rounded-xl border text-xs transition flex items-start gap-2
                        ${selected
                          ? 'border-[var(--color-primary-readable)] bg-primary/5 dark:bg-primary/10'
                          : 'border-[var(--color-border)] hover:border-[var(--color-border-strong)]'
                        }`}>
                      <div className={`w-4 h-4 rounded flex-shrink-0 mt-0.5 flex items-center justify-center border transition
                        ${selected ? 'is-selected' : 'border-[var(--color-border-strong)]'}`}>
                        {selected && <CheckCircle className="w-3 h-3 text-[var(--color-selected-contrast)]"/>}
                      </div>
                      <div>
                        <p className={`font-semibold ${selected ? 'text-[var(--color-primary-readable)]' : 'text-[var(--color-text-primary)]'}`}>
                          {d.name}
                        </p>
                        <p className="text-[var(--color-text-muted)]">
                          {d.type === 'fixed' ? `₱${d.defaultRate.toLocaleString()} off tuition` : `${d.defaultRate}% off tuition`}
                        </p>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* Payment input */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-[var(--color-text-secondary)] uppercase tracking-wide">Payment Details</h3>

            {/* Amount */}
            <div>
              <label className="form-label">
                Amount Paid Now <span className="text-[var(--color-error-text)]">*</span>
                {bill && <span className="ml-1 font-normal text-[var(--color-text-muted)]">(grand total: {php(bill.grandTotal)})</span>}
              </label>
              <div className={`flex items-center gap-1.5 mb-2 text-xs text-[var(--color-warning-text)] ${boxWarn} px-3 py-2`}>
                <Info className="w-3.5 h-3.5 flex-shrink-0"/>
                <span>Minimum payment: <strong>{php(minPayment)}</strong> — whatever is paid now is deducted from the grand total</span>
              </div>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)] font-semibold text-sm">₱</span>
                <input type="number" min="1" value={amountPaid}
                  onChange={e => setAmountPaid(e.target.value)}
                  placeholder="Enter amount"
                  className={`${field} pl-7 pr-4 ${errors.amount ? fieldErr : fieldOk}`}
                />
              </div>
              {errors.amount && <p className="text-xs text-[var(--color-error-text)] mt-1">{errors.amount}</p>}
              {/* Quick amount buttons */}
              <div className="flex gap-2 mt-2 flex-wrap">
                <button onClick={() => setAmountPaid(String(minPayment))}
                  className={`${chip} bg-[var(--color-warning-light)] text-[var(--color-warning-text)] border-[var(--color-warning-border)] hover:bg-[var(--color-warning)] hover:text-[var(--color-text-inverse)] hover:border-[var(--color-warning)]`}>
                  Min ₱{minPayment.toLocaleString()}
                </button>
                {[500,1000,2000,5000]
                  .filter(v => v > minPayment && (!bill || v < bill.grandTotal))
                  .map(v => (
                  <button key={v} onClick={() => setAmountPaid(String(v))}
                    className={`${chip} bg-[var(--color-bg-subtle)] text-[var(--color-text-secondary)] border-[var(--color-border)] hover:bg-[var(--color-action)] hover:text-[var(--color-action-contrast)] hover:border-[var(--color-action)]`}>
                    ₱{v.toLocaleString()}
                  </button>
                ))}
                {bill && (
                  <button onClick={() => setAmountPaid(String(bill.grandTotal))}
                    className={`${chip} bg-[var(--color-success-light)] text-[var(--color-success-text)] border-[var(--color-success-border)] hover:bg-[var(--color-success)] hover:text-[var(--color-text-inverse)] hover:border-[var(--color-success)]`}>
                    Full ₱{bill.grandTotal.toLocaleString()}
                  </button>
                )}
              </div>
              {/* Live balance */}
              {bill && amountPaid && parseFloat(amountPaid) > 0 && (
                <div className="mt-2 flex justify-between text-xs">
                  <span className="text-[var(--color-text-muted)]">Remaining balance after this payment:</span>
                  <span className={`font-mono font-semibold ${balance > 0 ? 'text-[var(--color-warning-text)]' : 'text-[var(--color-success-text)]'}`}>
                    {balance > 0 ? php(balance) : 'Fully paid ✓'}
                  </span>
                </div>
              )}
            </div>

            {/* Payment method */}
            <div>
              <label className="form-label">Payment Method</label>
              <div className="flex gap-2">
                {['Cash','Bank Transfer'].map(m => (
                  <button key={m} onClick={() => setPayMethod(m)}
                    className={`flex-1 py-2.5 text-sm font-semibold rounded-xl border transition
                      ${payMethod === m ? 'is-selected' : 'bg-[var(--color-bg-subtle)] text-[var(--color-text-secondary)] border-[var(--color-border)] hover:border-[var(--color-primary-readable)]'}`}>
                    {m === 'Cash' ? '💵' : '🏦'} {m}
                  </button>
                ))}
              </div>
            </div>

            {/* OR number */}
            <div>
              <label className="form-label">
                OR Number <span className="text-[var(--color-error-text)]">*</span>
              </label>
              <div className="flex gap-2">
                <input type="text" value={orNumber} onChange={e => setOrNumber(e.target.value)}
                  className={`${field} flex-1 font-mono ${errors.or ? fieldErr : fieldOk}`}
                />
                <button onClick={() => setOrNumber(`OR-${new Date().getFullYear().toString().slice(-2)}${String(new Date().getMonth()+1).padStart(2,'0')}-${Math.floor(Math.random()*9000+1000)}`)}
                  className="px-3 py-2.5 text-xs bg-[var(--color-bg-subtle)] text-[var(--color-text-secondary)] rounded-xl border border-[var(--color-border)] hover:border-[var(--color-border-strong)] transition font-medium whitespace-nowrap">
                  Generate
                </button>
              </div>
              {errors.or && <p className="text-xs text-[var(--color-error-text)] mt-1">{errors.or}</p>}
            </div>

            {/* Notes */}
            <div>
              <label className="form-label">Notes (optional)</label>
              <input type="text" value={notes} onChange={e => setNotes(e.target.value)}
                placeholder="e.g. Down payment, Monthly installment — March..."
                className={`${field} ${fieldOk}`}
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="modal-footer gap-3">
          <button onClick={onClose}
            className="btn-cancel">
            Cancel
          </button>
          <button onClick={handleConfirm}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 text-sm bg-[var(--color-success)] text-[var(--color-text-inverse)] rounded-xl border border-[var(--color-success)] hover:opacity-90 transition font-semibold shadow-sm">
            <CheckCircle className="w-4 h-4"/> Confirm Payment & Update Status
          </button>
        </div>
      </div>
    </div>
  </ModalPortal>
  )
}

// ── Name formatter ─────────────────────────────────────────────────
function formatStudentName(student, opts = {}) {
  if (!student) return ''
  if (student.fullName && !opts.short) return student.fullName
  const last  = (student.lastName   || '').trim().toUpperCase()
  const first = (student.firstName  || '').trim().toUpperCase()
  const mid   = (student.middleName || '').trim().toUpperCase()
  if (!last && !first) return ''
  if (opts.short) return last ? `${last}, ${first}` : first
  return mid ? `${last}, ${first} ${mid}` : `${last}, ${first}`
}

function toTitleCase(str) {
  if (!str) return ''
  return str.replace(/\w\S*/g, w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
}

// ════════════════════════════════════════════════════════════════════
// ENROLLMENT LIST — sortable, paged table on desktop; compact rows on phones
// (a child component, so its hooks never sit behind the page's `if (loading)` return)
// ════════════════════════════════════════════════════════════════════
const ENROLLMENT_STATUS_ORDER = { pending: 0, payment_received: 1, approved: 2, rejected: 3 }

const ENROLLMENT_SORTERS = {
  // work queue first (awaiting payment → payment received → approved → rejected), oldest first
  status:    (a, b) => ((ENROLLMENT_STATUS_ORDER[a.status] ?? 9) - (ENROLLMENT_STATUS_ORDER[b.status] ?? 9))
                       || (new Date(a.submittedDate) - new Date(b.submittedDate)),
  reference: (a, b) => String(a.referenceNumber || '').localeCompare(String(b.referenceNumber || ''), undefined, { numeric: true }),
  student:   (a, b) => formatStudentName(a.student, { short: true }).localeCompare(formatStudentName(b.student, { short: true })),
  campus:    (a, b) => String(a.enrollment?.campus || '').localeCompare(String(b.enrollment?.campus || '')),
  grade:     (a, b) => String(a.enrollment?.gradeLevel || '').localeCompare(String(b.enrollment?.gradeLevel || ''), undefined, { numeric: true }),
  submitted: (a, b) => new Date(a.submittedDate) - new Date(b.submittedDate),
  fee:       (a, b) => (a.amountPaid || 0) - (b.amountPaid || 0),
}

function OnlineTag({ label = 'Online' }) {
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--color-info-light)] text-[var(--color-info-text)]">
      <Globe className="w-2.5 h-2.5" /> {label}
    </span>
  )
}

const fmtSubmittedDate = (d) => new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
const fmtSubmittedTime = (d) => new Date(d).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })

function EnrollmentList({
  items, role, showCampus, resetKey,
  canMarkPayment, canApproveReject,
  onOpen, onRecordPayment, onAccountingDetail, onApprove,
}) {
  const isAccounting = role === 'accounting'
  const { rows, sort, onSort, page, pageCount, total, setPage, pageSize, setPageSize } = useTablePaging(items, {
    sorters:     ENROLLMENT_SORTERS,
    defaultSort: { key: 'status', dir: 'asc' },
    descFirst:   ['submitted', 'fee'],
    resetOn:     [resetKey],
  })

  // What a click on the row does: accounting only opens rows that already have a payment recorded
  const openRow = (e) => {
    if (isAccounting) { if (e.status === 'payment_received') onAccountingDetail(e) }
    else onOpen(e)
  }
  const rowIsOpenable = (e) => !isAccounting || e.status === 'payment_received'

  return (
    <>
      {/* Phone / small-tablet list */}
      <ul className="md:hidden divide-y divide-[var(--color-border)]">
        {rows.map(e => (
          <li key={e.id}>
            {isAccounting ? (
              <div className="px-4 py-4">
                <div className="flex items-start gap-3">
                  <div
                    className="w-2 h-2 rounded-full flex-shrink-0 mt-2"
                    style={{ backgroundColor: e.status === 'pending' ? 'var(--color-warning)' : e.status === 'payment_received' ? 'var(--color-info)' : 'var(--color-border-strong)' }}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <span className="text-sm font-semibold text-[var(--color-text-primary)] leading-tight">{formatStudentName(e.student, { short: true })}</span>
                      <StatusBadge status={e.status} />
                    </div>
                    <div className="flex items-center gap-2 mb-1">
                      <p className="text-xs font-mono text-[var(--color-primary-readable)]">{e.referenceNumber}</p>
                      {e.source === 'website' && <OnlineTag label="Web" />}
                    </div>
                    <p className="text-xs text-[var(--color-text-muted)] mb-2">
                      {e.enrollment.gradeLevel} · {e.enrollment.campus.replace(' City Campus', '').replace(' Campus', '')}
                    </p>
                    {e.status === 'payment_received' && e.amountPaid > 0 && (
                      <div className="flex items-center gap-3 mb-2 text-xs">
                        <span className="text-[var(--color-success-text)] font-semibold">{php(e.amountPaid)} paid</span>
                        {(e.balance || 0) > 0 && <span className="text-[var(--color-warning-text)]">· {php(e.balance)} balance</span>}
                      </div>
                    )}
                    <div className="flex gap-2 flex-wrap">
                      {canMarkPayment(e) && (
                        <button onClick={() => onRecordPayment(e.id)} className="btn btn-primary text-xs py-2 px-3 gap-1.5 touch-manipulation">
                          <DollarSign className="w-3 h-3" /> Record Payment
                        </button>
                      )}
                      {e.status === 'payment_received' && (
                        <button onClick={() => onAccountingDetail(e)} className="btn btn-ghost text-xs py-2 px-3 gap-1.5 touch-manipulation">
                          <Eye className="w-3 h-3" /> Details
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <button onClick={() => onOpen(e)}
                className="w-full text-left px-4 py-4 hover:bg-[var(--color-bg-subtle)] transition-colors flex items-start gap-3">
                <div className="w-9 h-9 bg-primary/10 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5"><User className="w-4 h-4 text-[var(--color-primary-readable)]" /></div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2 mb-0.5">
                    <span className="text-sm font-semibold text-[var(--color-text-primary)]">{formatStudentName(e.student, { short: true })}</span>
                    <StatusBadge status={e.status} />
                  </div>
                  <div className="flex items-center gap-2 mb-1">
                    <p className="text-xs font-mono text-[var(--color-primary-readable)]">{e.referenceNumber}</p>
                    {e.source === 'website' && <OnlineTag label="Web" />}
                  </div>
                  <div className="flex flex-wrap gap-x-2 text-xs text-[var(--color-text-muted)]">
                    <span>{e.enrollment.gradeLevel}</span><span>•</span><span>{e.enrollment.campus.replace(' Campus', '')}</span>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[var(--color-text-muted)] flex-shrink-0 mt-1" />
              </button>
            )}
          </li>
        ))}
      </ul>

      {/* Desktop table */}
      <div className="hidden md:block min-w-0 overflow-x-auto">
        <table className="w-full [&_th]:!px-3 [&_td]:!px-3">
          <thead className="bg-[var(--color-bg-subtle)]">
            <tr>
              <SortTh label="Reference" sortKey="reference" sort={sort} onSort={onSort} />
              <SortTh label="Student Name" sortKey="student" sort={sort} onSort={onSort} />
              {showCampus && <SortTh label="Campus" sortKey="campus" sort={sort} onSort={onSort} />}
              <SortTh label="Grade / Program" sortKey="grade" sort={sort} onSort={onSort} />
              <SortTh label="Date Submitted" sortKey="submitted" sort={sort} onSort={onSort} />
              <SortTh label="Status" sortKey="status" sort={sort} onSort={onSort} />
              {isAccounting && <SortTh label="Fee / Paid" sortKey="fee" sort={sort} onSort={onSort} />}
              <th scope="col" className="th"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {rows.map(e => (
              <tr key={e.id}
                onClick={() => openRow(e)}
                className={`table-row ${rowIsOpenable(e) ? 'cursor-pointer' : ''} ${e.status === 'approved' || e.status === 'rejected' ? 'opacity-70' : ''}`}>
                <td className="td">
                  <span className="block text-sm font-mono font-medium text-[var(--color-primary-readable)]">{e.referenceNumber}</span>
                  {e.source === 'website' && <span className="inline-flex mt-0.5"><OnlineTag /></span>}
                </td>
                <td className="td">
                  {rowIsOpenable(e) ? (
                    <button type="button"
                      onClick={ev => { ev.stopPropagation(); openRow(e) }}
                      className="text-left rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-border-focus)]"
                      aria-label={`View enrollment of ${formatStudentName(e.student, { short: true })}`}>
                      <span className="block text-sm font-semibold text-[var(--color-text-primary)]">{formatStudentName(e.student, { short: true })}</span>
                    </button>
                  ) : (
                    <span className="block text-sm font-semibold text-[var(--color-text-primary)]">{formatStudentName(e.student, { short: true })}</span>
                  )}
                  <span className="block text-xs text-[var(--color-text-muted)] truncate max-w-[10.5rem]" title={e.student.email}>{e.student.email}</span>
                </td>
                {showCampus && <td className="td text-[var(--color-text-secondary)]" title={e.enrollment.campus}>{e.enrollment.campus.replace(/ Campus$/, '')}</td>}
                <td className="td text-[var(--color-text-secondary)] !whitespace-normal min-w-[6rem]">{e.enrollment.gradeLevel}</td>
                <td className="td">
                  <span className="block text-xs text-[var(--color-text-secondary)]">{fmtSubmittedDate(e.submittedDate)}</span>
                  <span className="block text-[11px] text-[var(--color-text-muted)]">{fmtSubmittedTime(e.submittedDate)}</span>
                </td>
                <td className="td"><StatusBadge status={e.status} /></td>
                {isAccounting && (
                  <td className="td">
                    {e.totalFee > 0 ? (
                      <div className="text-xs">
                        <p className="font-mono text-[var(--color-text-secondary)]">{php(e.amountPaid || 0)} <span className="text-[var(--color-text-muted)]">of {php(e.totalFee)}</span></p>
                        {(e.balance || 0) > 0
                          ? <p className="text-[var(--color-warning-text)] font-medium">{php(e.balance)} balance</p>
                          : <p className="text-[var(--color-success-text)] font-medium">Fully paid ✓</p>}
                      </div>
                    ) : <span className="text-xs text-[var(--color-text-muted)]">—</span>}
                  </td>
                )}
                <td className="td text-right">
                  {/* Below 2xl the actions stack (Record on top, Approve under it) so the row never overflows */}
                  <div className="flex flex-col items-end gap-1.5 2xl:flex-row 2xl:items-center 2xl:justify-end 2xl:gap-2">
                    {canMarkPayment(e) && (
                      <button type="button"
                        onClick={ev => { ev.stopPropagation(); onRecordPayment(e.id) }}
                        title="Record Payment" aria-label="Record Payment"
                        className="btn btn-primary text-xs py-1.5 px-2.5 gap-1.5 whitespace-nowrap">
                        <DollarSign className="w-3.5 h-3.5" /> <span className="hidden 2xl:inline">Record Payment</span><span className="2xl:hidden">Record</span>
                      </button>
                    )}
                    {isAccounting && e.status === 'payment_received' && (
                      <button type="button"
                        onClick={ev => { ev.stopPropagation(); onAccountingDetail(e) }}
                        className="inline-flex items-center gap-1 text-sm text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] font-medium transition">
                        <Eye className="w-4 h-4" /> View
                      </button>
                    )}
                    {canApproveReject(e) && (
                      <button type="button"
                        onClick={ev => { ev.stopPropagation(); onApprove(e.id) }}
                        className="text-xs px-2.5 py-1 bg-[var(--color-success-light)] text-[var(--color-success-text)] rounded-lg hover:opacity-80 transition font-medium">
                        Approve
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={page} pageCount={pageCount} total={total} onPage={setPage}
             pageSize={pageSize} onPageSize={setPageSize} noun="enrollment" />
    </>
  )
}

// ════════════════════════════════════════════════════════════════════
// MAIN EXPORT
// ════════════════════════════════════════════════════════════════════
export default function Enrollments() {
  const { user } = useAuth()
  const { activeCampuses, currentSchoolYear, feeStructure, isBasicGrade, isCollegeGrade, getSchoolYearsForCampusName, getSectionNames, getConfiguredSectionCapacity, getCampusCurrentSchoolYear } = useAppConfig()

  const campusDiscounts = (() => {
    try {
      const campusKey = user?.campus?.replace(/ (City |)Campus$/i,'').replace(/[^a-zA-Z]/g,'') || 'all'
      const cfg = JSON.parse(localStorage.getItem(`almirene_campus_cfg_${campusKey}`) || '{}')
      return cfg.discounts || DEFAULT_DISCOUNTS
    } catch { return DEFAULT_DISCOUNTS }
  })()

  // Cashier name for receipts (campus-scoped)
  const cashierName = (() => {
    try {
      const campusKey = user?.campus?.replace(/ (City |)Campus$/i,'').replace(/[^a-zA-Z]/g,'') || 'all'
      const cfg = JSON.parse(localStorage.getItem(`almirene_campus_cfg_${campusKey}`) || '{}')
      return cfg.cashierName || user?.name || 'Accounting Officer'
    } catch { return user?.name || 'Accounting Officer' }
  })()

  const location = useLocation()
  const { toasts, addToast, removeToast } = useToast()

  const getWebSubs = () => {
    ensureStudentIds()   // students approved before IDs existed get theirs here
    try { return JSON.parse(localStorage.getItem('almirene_submissions') || '[]') } catch { return [] }
  }

  const filterByCampus = (subs) => {
    const campus = user?.campus
    if (!campus || campus === 'all') return subs
    return subs.filter(s => {
      const subCampus = s.enrollment?.campus || s.campusName || ''
      return subCampus === campus
    })
  }

  const buildEnrollments = () => filterByCampus(getWebSubs())

  const [enrollments, setEnrollments]         = useState(buildEnrollments)
  const [websiteSubmissions, setWebsiteSubs]  = useState(() => filterByCampus(getWebSubs()))
  const [websiteCount, setWebsiteCount]       = useState(() => {
    const subs = filterByCampus(getWebSubs())
    const role = user?.role
    if (role === 'registrar_basic')   return subs.filter(s => s.status === 'payment_received' && isBasicGrade(s.enrollment?.gradeLevel || '')).length
    if (role === 'registrar_college') return subs.filter(s => s.status === 'payment_received' && isCollegeGrade(s.enrollment?.gradeLevel || '')).length
    if (role === 'accounting')        return subs.filter(s => s.status === 'pending').length
    return subs.filter(s => s.status === 'pending' || s.status === 'payment_received').length
  })

  const getActionableCount = (subs) => {
    const role = user?.role
    if (role === 'registrar_basic')
      return subs.filter(s => s.status === 'payment_received' && isBasicGrade(s.enrollment?.gradeLevel || '')).length
    if (role === 'registrar_college')
      return subs.filter(s => s.status === 'payment_received' && isCollegeGrade(s.enrollment?.gradeLevel || '')).length
    if (role === 'accounting')
      return subs.filter(s => s.status === 'pending').length
    return subs.filter(s => s.status === 'pending' || s.status === 'payment_received').length
  }

  const loadBridge = useCallback(() => {
    const subs = filterByCampus(getWebSubs())
    setWebsiteSubs(subs)
    setWebsiteCount(getActionableCount(subs))
    setEnrollments(subs)
  }, [user?.campus, user?.role])

  useEffect(() => {
    const handleStorage = (e) => {
      if (e.key === 'almirene_submissions' || e.key === null) {
        loadBridge()
      }
    }
    window.addEventListener('almirene_new_submission', loadBridge)
    window.addEventListener('storage', handleStorage)
    const t = setInterval(loadBridge, 10000)
    return () => {
      window.removeEventListener('almirene_new_submission', loadBridge)
      window.removeEventListener('storage', handleStorage)
      clearInterval(t)
    }
  }, [loadBridge])

  // One place changes a submission's status: the bridge (it also issues the Student ID on approval)
  const updateWebsiteStatus = (refNum, newStatus) => {
    const ok = updateSubmissionStatus(refNum, newStatus)
    if (ok) loadBridge()
    return ok
  }
  // Section names and seats for a level, from Settings → Grade Levels (same numbers the Students page enforces)
  const sectionSetupFor = ({ campus, gradeLevel, schoolYear }) => {
    const camp = activeCampuses.find(c => c.name === campus)
    if (!camp) return null
    const legacy = getLegacyMaxPerSection(camp.key, schoolYear || getCampusCurrentSchoolYear(camp.key))
    return {
      names:    getSectionNames(camp.key, gradeLevel) || [],
      capacity: effectiveCapacity(getConfiguredSectionCapacity(camp.key, gradeLevel), legacy),
      prefix:   sectionPrefixFor(gradeLevel, isCollegeGrade(gradeLevel)),
    }
  }
  // Approve, then seat the learner in the first section with room (once; a learner with a section keeps it)
  const approveWebsite = (refNum) => {
    if (!updateWebsiteStatus(refNum, 'approved')) return null
    const placement = placeApprovedLearner(refNum, sectionSetupFor)
    if (placement.placed) loadBridge()
    return placement
  }
  const rejectWebsite   = (refNum) => updateWebsiteStatus(refNum, 'rejected')
  const markPaidWebsite = (refNum) => updateWebsiteStatus(refNum, 'payment_received')

  const defaultStatus = () => {
    if (user?.role === 'registrar_basic' || user?.role === 'registrar_college') return 'payment_received'
    return 'all'
  }
  const [searchQuery, setSearchQuery]             = useState('')
  const [statusFilter, setStatusFilter]           = useState(defaultStatus)
  const [timeFilter, setTimeFilter]               = useState('all')
  const [gradeLevelFilter, setGradeLevelFilter]   = useState('all')
  const [selectedEnrollment, setSelectedEnrollment] = useState(null)
  const [showModal, setShowModal]                 = useState(false)
  const [showFeeModal, setShowFeeModal]           = useState(false)
  const [feeModalEnroll, setFeeModalEnroll]       = useState(null)
  const [showReceiptModal, setShowReceiptModal]   = useState(false)
  const [receiptData, setReceiptData]             = useState(null)       // { enrollment, paymentData }
  const [showDetailDrawer, setShowDetailDrawer]   = useState(false)
  const [drawerEnrollment, setDrawerEnrollment]   = useState(null)
  const [confirm, setConfirm]                     = useState({ open: false, type: null, id: null })
  const [actionLoading, setActionLoading]         = useState(false)
  const { campusFilter } = useCampusFilter()
  const [loading, setLoading] = useState(true)

  useEffect(() => { const t = setTimeout(() => setLoading(false), 150); return () => clearTimeout(t) }, [])
  useEffect(() => {
    setLoading(true); setGradeLevelFilter('all')
    const t = setTimeout(() => setLoading(false), 100)
    return () => clearTimeout(t)
  }, [campusFilter])

  useEffect(() => {
    if (location.state?.openEnrollment) {
      setSelectedEnrollment(location.state.openEnrollment); setShowModal(true)
      window.history.replaceState({}, '')
    }
  }, [location.state])

  const { locked: isCampusLocked, campusName: lockedCampus } = getCampusScope(user)
  const effectiveCampusFilter = isCampusLocked ? lockedCampus : campusFilter
  // campusFilter holds a campus KEY ('Carcar'); enrollment.campus holds the NAME
  // ('Carcar City Campus'), so resolve key -> name before comparing.
  const campusFilterName = effectiveCampusFilter === 'all'
    ? 'all'
    : (activeCampuses.find(c => c.key === effectiveCampusFilter)?.name || effectiveCampusFilter)

  if (loading) return <PageSkeleton title="Enrollments" />

  // ── Admin: full overview UI ─────────────────────────────────────
  if (user?.role === 'admin') {
    return (
      <>
        <AdminEnrollmentOverview
          enrollments={enrollments}
          campusFilter={campusFilter}
          activeCampuses={activeCampuses}
          addToast={addToast}
        />
        <ToastContainer toasts={toasts} onRemove={removeToast} />
      </>
    )
  }

  // ── Non-admin: role-scoped list view ─────────────────────────
  const roleFiltered = enrollments.filter(e => {
    const g = e.enrollment.gradeLevel, c = e.enrollment.campus
    if (user?.role === 'accounting') {
      const campusMatch = user?.campus === 'all' || c === user.campus
      return campusMatch && (e.status === 'pending' || e.status === 'payment_received')
    }
    if (user?.role === 'principal_basic' || user?.role === 'program_head') return c === user.campus
    if (user?.role === 'registrar_basic')   return isBasicGrade(g) && c === user.campus
    if (user?.role === 'registrar_college') return isCollegeGrade(g) && c === user.campus
    return true
  })

  const filtered = roleFiltered.filter(e => {
    const name = formatStudentName(e.student, {short: true}).toLowerCase()
    const matchSearch = name.includes(searchQuery.toLowerCase()) || e.referenceNumber.toLowerCase().includes(searchQuery.toLowerCase())
    const matchStatus = statusFilter === 'all' || e.status === statusFilter
    const matchCampus = isCampusLocked || campusFilterName === 'all' || e.enrollment.campus === campusFilterName
    const matchGrade  = gradeLevelFilter === 'all' || e.enrollment.gradeLevel === gradeLevelFilter
    let matchTime = true
    if (timeFilter !== 'all') {
      const d = new Date(e.submittedDate), now = new Date()
      if (timeFilter === 'today') matchTime = d.toDateString() === now.toDateString()
      if (timeFilter === 'week')  matchTime = d >= new Date(now - 7 * 86400000)
      if (timeFilter === 'month') matchTime = d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()
    }
    return matchSearch && matchStatus && matchCampus && matchGrade && matchTime
  })

  const STATUS_ORDER = { pending: 0, payment_received: 1, approved: 2, rejected: 3 }
  const sorted = [...filtered].sort((a, b) => {
    const diff = (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9)
    if (diff !== 0) return diff
    return new Date(a.submittedDate) - new Date(b.submittedDate)
  })

  const stats = {
    total:            roleFiltered.length,
    pending:          roleFiltered.filter(e => e.status === 'pending').length,
    payment_received: roleFiltered.filter(e => e.status === 'payment_received').length,
    approved:         roleFiltered.filter(e => e.status === 'approved').length,
    rejected:         roleFiltered.filter(e => e.status === 'rejected').length
  }

  const canMarkPayment = (e) =>
    (user?.role === 'technical_admin' || user?.role === 'accounting') && e.status === 'pending'

  const canApproveReject = (e) =>
    (user?.role === 'technical_admin') ||
    (user?.role === 'registrar_basic'   && e.status === 'payment_received' && isBasicGrade(e.enrollment.gradeLevel)) ||
    (user?.role === 'registrar_college' && e.status === 'payment_received' && isCollegeGrade(e.enrollment.gradeLevel))

  const handleApprove     = (id) => setConfirm({ open: true, type: 'approve',      id })
  const handleReject      = (id) => setConfirm({ open: true, type: 'reject',       id })
  const handleMarkPayment = (id) => {
    const enr = enrollments.find(e => e.id === id)
    if (!enr) return
    setFeeModalEnroll(enr)
    setShowFeeModal(true)
  }

  // Open accounting detail drawer
  const handleViewAccountingDetail = (enrollment) => {
    setDrawerEnrollment(enrollment)
    setShowDetailDrawer(true)
  }

  // Reprint receipt: reconstruct paymentData from enrollment's saved payment history
  const handleReprintReceipt = (enrollment) => {
    const lastPayment = enrollment.paymentHistory?.[enrollment.paymentHistory.length - 1]
    if (!lastPayment) return
    setReceiptData({
      isReprint: true,
      enrollment,
      paymentData: {
        feeBreakdown:     enrollment.feeBreakdown,
        totalFee:         enrollment.totalFee,
        amountPaid:       lastPayment.amount,
        balance:          enrollment.balance,
        paymentMethod:    lastPayment.method,
        orNumber:         lastPayment.orNumber || '—',
        notes:            lastPayment.notes,
        discountsApplied: enrollment.discountsApplied || [],
        paymentDate:      lastPayment.date,
        recordedBy:       lastPayment.recordedBy || ''   // older payments have none: the receipt falls back to the cashier name
      }
    })
    setShowReceiptModal(true)
    setShowDetailDrawer(false)
  }

  const handleFeeAssessmentConfirm = (incoming) => {
    const id  = feeModalEnroll.id
    const ref = feeModalEnroll.referenceNumber

    // Re-check the rules here too (the modal checks them, but this is the
    // point where data is saved — and where a backend will enforce them).
    const minRequired = Math.min(getMinimumPayment(feeModalEnroll.enrollment?.campus), incoming.totalFee || Infinity)
    if (!(incoming.amountPaid > 0) || incoming.amountPaid < minRequired - 0.01) {
      addToast(`Minimum payment is ${php(minRequired)}.`, 'error')
      return
    }
    if (incoming.totalFee > 0 && incoming.amountPaid > incoming.totalFee + 0.01) {
      addToast('Payment cannot exceed the grand total.', 'error')
      return
    }

    if (isOrNumberUsed(incoming.orNumber)) {
      addToast('That OR number is already used on another payment.', 'error')
      return
    }

    // Default due date for the remaining balance, from the campus policy (Settings → Receipt & Payment).
    // Only set once — a date already on the record (e.g. moved by a promissory note) is kept.
    const dueDate = feeModalEnroll.dueDate || computeDefaultDueDate({
      campusName: feeModalEnroll.enrollment?.campus,
      department: isCollegeGrade(feeModalEnroll.enrollment?.gradeLevel || '') ? 'college' : 'basicEd',
      schoolYear: feeModalEnroll.enrollment?.schoolYear,
      schoolYears: getSchoolYearsForCampusName(feeModalEnroll.enrollment?.campus),   // the record's own campus calendar
    })

    // Keep any payments already on record — append, never replace.
    const prevHistory = Array.isArray(feeModalEnroll.paymentHistory) ? feeModalEnroll.paymentHistory : []
    const prevPaid    = prevHistory.length ? (feeModalEnroll.amountPaid || 0) : 0
    const totalPaid   = prevPaid + incoming.amountPaid
    const balance     = Math.max(0, (incoming.totalFee || 0) - totalPaid)
    // The receipt shows the balance after ALL payments
    const recordedBy  = user?.name || cashierName
    const paymentData = { ...incoming, balance, recordedBy }

    const updatedFields = {
      status:           'payment_received',
      totalFee:         paymentData.totalFee,
      amountPaid:       totalPaid,
      balance,
      feeBreakdown:     paymentData.feeBreakdown,
      discountsApplied: paymentData.discountsApplied,
      paymentHistory:   [...prevHistory, {
        id:         prevHistory.length + 1,
        amount:     paymentData.amountPaid,
        method:     paymentData.paymentMethod,
        date:       paymentData.paymentDate,
        orNumber:   paymentData.orNumber,
        notes:      paymentData.notes,
        recordedBy,
        recordedById: user?.id ?? null,
        paymentFor: ['tuition', 'misc',
          ...(paymentData.feeBreakdown?.lab   > 0 ? ['lab']   : []),
          ...(paymentData.feeBreakdown?.books > 0 ? ['books'] : []),
          ...(paymentData.feeBreakdown?.other > 0 ? ['other'] : []),
        ]
      }],
      lastPaymentDate: paymentData.paymentDate,
      paymentMethod:   paymentData.paymentMethod,
      ...(dueDate ? { dueDate } : {}),
    }

    setEnrollments(prev => prev.map(e => e.id === id ? { ...e, ...updatedFields } : e))

    const isWebsite = websiteSubmissions.some(s => s.id === id || s.referenceNumber === ref)
    if (isWebsite) {
      try {
        const raw  = localStorage.getItem('almirene_submissions')
        const subs = raw ? JSON.parse(raw) : []
        const updated = subs.map(s =>
          (s.id === id || s.referenceNumber === ref)
            ? { ...s, ...updatedFields, updatedAt: new Date().toISOString() }
            : s
        )
        localStorage.setItem('almirene_submissions', JSON.stringify(updated))
      } catch {}
    }

    setShowFeeModal(false)
    setFeeModalEnroll(null)
    window.dispatchEvent(new CustomEvent('almirene_enrollment_updated'))
    loadBridge()

    // Show receipt modal right after payment is confirmed
    const updatedEnrollment = { ...feeModalEnroll, ...updatedFields }
    setReceiptData({ enrollment: updatedEnrollment, paymentData })
    setShowReceiptModal(true)
  }

  const confirmAction = () => {
    setActionLoading(true)
    setTimeout(() => {
      let newStatus
      if (confirm.type === 'approve')           newStatus = 'approved'
      else if (confirm.type === 'reject')       newStatus = 'rejected'
      else if (confirm.type === 'mark_payment') newStatus = 'payment_received'

      // Save first (the bridge issues the Student ID on approval), then update the screen
      const isWebsite = websiteSubmissions.some(s => s.id === confirm.id || s.referenceNumber === confirm.id)
      let placement = null
      if (isWebsite) {
        if (confirm.type === 'approve')           placement = approveWebsite(confirm.id)
        else if (confirm.type === 'reject')       rejectWebsite(confirm.id)
        else if (confirm.type === 'mark_payment') markPaidWebsite(confirm.id)
      }
      const issuedId = confirm.type === 'approve' && isWebsite ? getSubmissionStudentId(confirm.id) : ''

      setEnrollments(prev => prev.map(e => e.id === confirm.id ? { ...e, status: newStatus, ...(issuedId ? { studentId: issuedId } : {}) } : e))
      if (selectedEnrollment?.id === confirm.id) setSelectedEnrollment(prev => ({ ...prev, status: newStatus, ...(issuedId ? { studentId: issuedId } : {}) }))

      const placedNote = placement?.placed
        ? ` · Section ${placement.section}${placement.opened ? ' (new section opened)' : ''}`
        : ''
      const toastMsg = {
        approve:      (issuedId ? `Enrollment approved! Student ID ${issuedId}` : 'Enrollment approved! ✓') + placedNote,
        reject:       'Enrollment rejected.',
        mark_payment: 'Payment recorded — registrar has been notified.'
      }
      addToast(toastMsg[confirm.type], confirm.type === 'approve' ? 'success' : confirm.type === 'mark_payment' ? 'success' : 'error')
      window.dispatchEvent(new CustomEvent('almirene_enrollment_updated'))
      setConfirm({ open: false, type: null, id: null }); setActionLoading(false)
    }, 800)
  }

  const handleExport = () => {
    const data = sorted.map(e => ({
      'Reference #': e.referenceNumber, 'Student Name': formatStudentName(e.student),
      'Email': e.student.email, 'Campus': e.enrollment.campus,
      'Grade / Program': e.enrollment.gradeLevel, 'Student Type': e.enrollment.studentType,
      'School Year': e.enrollment.schoolYear, 'Status': e.status.toUpperCase(),
      'Date Submitted': new Date(e.submittedDate).toLocaleDateString(),
      ...(user?.role === 'accounting' ? {
        'Total Fee': e.totalFee || '',
        'Amount Paid': e.amountPaid || '',
        'Balance': e.balance || '',
        'OR Number': e.paymentHistory?.[0]?.orNumber || ''
      } : {})
    }))
    exportToExcel(data, `Enrollments_${new Date().toISOString().split('T')[0]}`, 'Enrollments')
    addToast(`Exported ${data.length} records!`, 'success')
  }

  const hasFilters = searchQuery || statusFilter !== defaultStatus() || timeFilter !== 'all' || gradeLevelFilter !== 'all'
  const clearFilters = () => { setSearchQuery(''); setStatusFilter(defaultStatus()); setTimeFilter('all'); setGradeLevelFilter('all') }
  const fmtDate = (d) => new Date(d).toLocaleDateString('en-US', { year:'numeric', month:'short', day:'numeric', hour:'2-digit', minute:'2-digit' })

  // ── Accounting: today's collection summary bar ──
  const todayCollected = user?.role === 'accounting'
    ? roleFiltered
        .filter(e => {
          const lp = e.lastPaymentDate || e.updatedAt
          return lp && new Date(lp).toDateString() === new Date().toDateString()
        })
        .reduce((s, e) => s + (e.amountPaid || 0), 0)
    : 0
  const todayCount = user?.role === 'accounting'
    ? roleFiltered.filter(e => {
        const lp = e.lastPaymentDate || e.updatedAt
        return lp && new Date(lp).toDateString() === new Date().toDateString() && e.status === 'payment_received'
      }).length
    : 0

  return (
    <div className="animate-fade-in space-y-5">
      {/* ── Page header ── */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--color-text-primary)]">
            {user?.role === 'accounting' ? 'Enrollment Payments'
              : user?.role === 'registrar_college' ? 'College Enrollments'
              : 'Basic Ed Enrollments'}
          </h1>
          <p className="text-sm text-[var(--color-text-muted)] mt-1">
            {user?.role === 'accounting'
              ? 'Record and manage student payments for enrollment'
              : 'Review and manage enrollment applications'}
          </p>
        </div>
      </div>

      {/* Campus-locked banner */}

      {/* ── Accounting: Today's collection summary ── */}
      {user?.role === 'accounting' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="col-span-2 sm:col-span-2 bg-primary rounded-xl p-4 text-[var(--color-primary-contrast)] shadow-sm">
            <div className="flex items-center gap-2 mb-1">
              <Banknote className="w-4 h-4 opacity-80"/>
              <p className="text-xs font-medium opacity-80">Today's Collection</p>
            </div>
            <p className="text-2xl font-bold font-mono">{php(todayCollected)}</p>
            <p className="text-xs opacity-70 mt-1">{todayCount} payment{todayCount !== 1 ? 's' : ''} processed today</p>
          </div>
          <div className="bg-[var(--color-bg-card)] rounded-xl p-4 border-l-4 border-[var(--color-warning)] shadow-sm">
            <p className="text-xs text-[var(--color-text-muted)] mb-1">Awaiting Payment</p>
            <p className="text-2xl font-bold text-[var(--color-text-primary)]">{stats.pending}</p>
            <p className="text-xs text-[var(--color-warning-text)] font-medium mt-1">Needs recording</p>
          </div>
          <div className="bg-[var(--color-bg-card)] rounded-xl p-4 border-l-4 border-[var(--color-info)] shadow-sm">
            <p className="text-xs text-[var(--color-text-muted)] mb-1">Payment Recorded</p>
            <p className="text-2xl font-bold text-[var(--color-text-primary)]">{stats.payment_received}</p>
            <p className="text-xs text-[var(--color-info-text)] font-medium mt-1">With registrar</p>
          </div>
        </div>
      )}

      {/* Non-accounting stat cards */}
      {user?.role !== 'accounting' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[
            { label:'Total Enrollments',  value:stats.total,            border:'border-[var(--color-primary-readable)]',    sub:'All submissions',     cls:'text-[var(--color-text-muted)]' },
            { label:'Awaiting Payment',   value:stats.pending,          border:'border-[var(--color-warning)]', sub:'Pending payment at Accounting', cls:'text-[var(--color-warning-text)]' },
            { label:'Payment Received',   value:stats.payment_received, border:'border-[var(--color-info)]',   sub:'Ready for registrar review', cls:'text-[var(--color-info-text)]' },
            { label:'Approved',           value:stats.approved,         border:'border-[var(--color-success)]',  sub:stats.total>0?`${Math.round(stats.approved/stats.total*100)}% approval rate`:'—', cls:'text-[var(--color-success-text)]' },
          ].map(({ label, value, border, sub, cls }) => (
            <div key={label} className={`bg-[var(--color-bg-card)] rounded-xl p-4 border-l-4 ${border} shadow-sm`}>
              <p className="text-xs text-[var(--color-text-muted)] mb-1">{label}</p>
              <p className="text-2xl font-bold text-[var(--color-text-primary)]">{value}</p>
              <p className={`text-xs mt-1 font-medium ${cls}`}>{sub}</p>
            </div>
          ))}
        </div>
      )}

      {/* ── Website Submissions Banner ── */}
      {websiteCount > 0 && (() => {
        const isRegistrar = user?.role === 'registrar_basic' || user?.role === 'registrar_college'
        if (isRegistrar) return (
          <div className="bg-[var(--color-success-light)] border border-[var(--color-success-border)] rounded-xl px-5 py-3.5 flex items-center gap-3">
            <div className="w-8 h-8 bg-[var(--color-success)] rounded-lg flex items-center justify-center flex-shrink-0">
              <CheckCircle className="w-4 h-4 text-[var(--color-success-contrast)]" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-[var(--color-success-text)]">
                {websiteCount} enrollment{websiteCount !== 1 ? 's' : ''} paid and ready for your approval
              </p>
              <p className="text-xs text-[var(--color-success-text)] mt-0.5">
                Payment has been confirmed by Accounting — please review and approve
              </p>
            </div>
          </div>
        )
        return (
          <div className="bg-[var(--color-warning-light)] border border-[var(--color-warning-border)] rounded-xl px-5 py-3.5 flex items-center gap-3">
            <div className="w-8 h-8 bg-[var(--color-warning)] rounded-lg flex items-center justify-center flex-shrink-0">
              <DollarSign className="w-4 h-4 text-[var(--color-warning-contrast)]" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-[var(--color-warning-text)]">
                {websiteCount} enrollment{websiteCount !== 1 ? 's' : ''} awaiting payment recording
              </p>
              <p className="text-xs text-[var(--color-warning-text)] mt-0.5">
                These students submitted online and are waiting — click <strong>Record Payment</strong> to process
              </p>
            </div>
          </div>
        )
      })()}

      {/* ── Search + Filters ── */}
      <div className="bg-[var(--color-bg-card)] rounded-xl p-4 shadow-sm space-y-3">
        <div className="relative">
          <Search className="search-icon" />
          <input type="text" placeholder="Search by name or reference number…" value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2.5 text-sm border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] focus:ring-2 focus:ring-primary outline-none transition" />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <GroupedSelect
            value={statusFilter}
            onChange={setStatusFilter}
            allLabel="All Status"
            options={[
              { value: 'pending',          label: 'Awaiting Payment' },
              { value: 'payment_received', label: 'Payment Received' },
              { value: 'approved',         label: 'Approved'         },
              { value: 'rejected',         label: 'Rejected'         },
            ]}
          />
          <GroupedSelect
            value={timeFilter}
            onChange={setTimeFilter}
            allLabel="All Time"
            options={[
              { value: 'today', label: 'Today'      },
              { value: 'week',  label: 'This Week'  },
              { value: 'month', label: 'This Month' },
            ]}
          />
          <div>
            <GradeLevelSelect value={gradeLevelFilter} onChange={setGradeLevelFilter}
              campusFilter={isCampusLocked ? (activeCampuses.find(c => c.name === lockedCampus)?.key || 'all') : effectiveCampusFilter}
              userRole={user?.role} />
          </div>
          <div className="flex gap-2">
            {hasFilters && <button onClick={clearFilters} className="flex-1 px-3 py-2.5 text-sm text-[var(--color-text-secondary)] border border-[var(--color-border)] rounded-lg hover:bg-[var(--color-bg-subtle)] transition">Clear</button>}
            <button onClick={handleExport} className="flex-1 px-3 py-2.5 text-sm bg-[var(--color-action)] text-[var(--color-action-contrast)] rounded-lg hover:bg-[var(--color-action-hover)] transition flex items-center justify-center gap-1.5 font-medium">
              <Download className="w-4 h-4" /> Export
            </button>
          </div>
        </div>
        {hasFilters && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs text-[var(--color-text-muted)] flex items-center gap-1"><Filter className="w-3 h-3"/>Filters:</span>
            {searchQuery              && <Pill label={`"${searchQuery}"`}  onRemove={() => setSearchQuery('')} />}
            {statusFilter!=='all'     && <Pill label={statusFilter}         onRemove={() => setStatusFilter('all')} />}
            {timeFilter!=='all'       && <Pill label={timeFilter}           onRemove={() => setTimeFilter('all')} />}
            {gradeLevelFilter!=='all' && <Pill label={gradeLevelFilter}     onRemove={() => setGradeLevelFilter('all')} />}
            <button onClick={clearFilters} className="text-xs text-[var(--color-primary-readable)] hover:text-[var(--color-primary-hover)] font-medium transition">Clear all</button>
          </div>
        )}
      </div>

      {/* ── Enrollment List ── */}
      <div className="card-section border border-[var(--color-border)]">
        {sorted.length === 0 ? <EmptyState type={hasFilters ? 'search' : 'enrollments'} onClear={hasFilters ? clearFilters : undefined} /> : (
          <EnrollmentList
            items={filtered}
            role={user?.role}
            showCampus={user?.role !== 'accounting' && !isCampusLocked}
            resetKey={[searchQuery, statusFilter, timeFilter, gradeLevelFilter, campusFilterName].join('|')}
            canMarkPayment={canMarkPayment}
            canApproveReject={canApproveReject}
            onOpen={e => { setSelectedEnrollment(e); setShowModal(true) }}
            onRecordPayment={handleMarkPayment}
            onAccountingDetail={handleViewAccountingDetail}
            onApprove={handleApprove}
          />
        )}
      </div>

      {/* ── Detail modal (registrar / admin view) ── */}
      {showModal && selectedEnrollment && user?.role !== 'accounting' && (
        <ModalPortal>
        <div className="modal-backdrop">
          <div className="bg-[var(--color-bg-card)] rounded-t-2xl sm:rounded-2xl w-full sm:max-w-3xl max-h-[92vh] flex flex-col">
            <div className="modal-header">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 bg-primary/10 rounded-full flex items-center justify-center flex-shrink-0"><FileText className="w-5 h-5 text-[var(--color-primary-readable)]" /></div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-[var(--color-text-primary)] truncate">{formatStudentName(selectedEnrollment.student, {short: true})}</h2>
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-mono text-[var(--color-primary-readable)]">{selectedEnrollment.referenceNumber}</p>
                    {selectedEnrollment.studentId && (
                      <p className="text-xs font-mono font-semibold text-[var(--color-success-text)]">ID {selectedEnrollment.studentId}</p>
                    )}
                    {selectedEnrollment.source === 'website' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-[var(--color-payment-bg)] text-[var(--color-payment-text)]">
                        <Globe className="w-3 h-3" /> Submitted Online
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button onClick={() => setShowModal(false)} className="icon-btn-ghost"><X className="w-5 h-5" /></button>
            </div>
            <div className="overflow-y-auto flex-1 p-5 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={selectedEnrollment.status} />
                <span className="text-xs text-[var(--color-text-muted)]">Submitted: {fmtDate(selectedEnrollment.submittedDate)}</span>
              </div>
              <InfoSection title="Enrollment Details" icon={<GraduationCap className="w-4 h-4"/>}>
                <InfoGrid fields={[['Campus', selectedEnrollment.enrollment.campus],['Grade / Program', selectedEnrollment.enrollment.gradeLevel],['Student Type', selectedEnrollment.enrollment.studentType],['School Year', selectedEnrollment.enrollment.schoolYear]]} />
              </InfoSection>
              <InfoSection title="Student Information" icon={<User className="w-4 h-4"/>}>
                <InfoGrid fields={[['Full Name', formatStudentName(selectedEnrollment.student), true],['Birthdate / Age', selectedEnrollment.student.birthDate ? `${new Date(selectedEnrollment.student.birthDate).toLocaleDateString()} (${selectedEnrollment.student.age || '?'} yrs)` : '—'],['Gender', selectedEnrollment.student.gender],['Religion', selectedEnrollment.student.religion],['Nationality', selectedEnrollment.student.nationality],['Contact', selectedEnrollment.student.contactNumber],['Email', selectedEnrollment.student.email, true],['Address', selectedEnrollment.student.address, true]]} />
              </InfoSection>
              <InfoSection title="Parents / Guardian" icon={<User className="w-4 h-4"/>}>
                <div className="space-y-3">
                  {[['Father', selectedEnrollment.father],['Mother', selectedEnrollment.mother],['Guardian', selectedEnrollment.guardian]].map(([lbl, p]) => p && p.name && p.name !== 'N/A' && (
                    <div key={lbl}>
                      <p className="text-xs font-bold text-[var(--color-text-muted)] uppercase tracking-wide mb-1.5">{lbl}</p>
                      <InfoGrid fields={[['Name', p.name],['Contact', p.contactNumber],['Occupation', p.occupation || '—']]} />
                    </div>
                  ))}
                </div>
              </InfoSection>
              <InfoSection title="Previous School" icon={<BookOpen className="w-4 h-4"/>}>
                <InfoGrid fields={
                  Object.entries(selectedEnrollment.previousSchool || {})
                    .flatMap(([k, v]) => {
                      if (v === null || v === undefined) return []
                      if (typeof v === 'object' && !Array.isArray(v)) {
                        const label = k.replace(/([A-Z])/g,' $1').replace(/^./,s=>s.toUpperCase())
                        return Object.entries(v)
                          .filter(([,val]) => val)
                          .map(([subK, subV]) => [
                            `${label} — ${subK.replace(/([A-Z])/g,' $1').replace(/^./,s=>s.toUpperCase())}`,
                            String(subV)
                          ])
                      }
                      return [[k.replace(/([A-Z])/g,' $1').replace(/^./,s=>s.toUpperCase()), String(v || '—')]]
                    })
                } />
              </InfoSection>
            </div>
            <div className="px-5 py-4 border-t border-[var(--color-border)] bg-[var(--color-bg-subtle)] flex flex-col-reverse sm:flex-row justify-between items-stretch sm:items-center gap-3 flex-shrink-0">
              <button onClick={() => setShowModal(false)} className="btn-cancel">Close</button>
              <div className="flex gap-2">
                {canMarkPayment(selectedEnrollment) && (
                  <button onClick={() => handleMarkPayment(selectedEnrollment.id)}
                    className="flex-1 sm:flex-none px-5 py-2.5 text-sm bg-[var(--color-info)] text-[var(--color-info-contrast)] rounded-xl hover:bg-[var(--color-info-hover)] transition flex items-center justify-center gap-2 font-medium">
                    <CreditCard className="w-4 h-4" /> Record Payment
                  </button>
                )}
                {canApproveReject(selectedEnrollment) && (
                  <button onClick={() => handleApprove(selectedEnrollment.id)}
                    className="flex-1 sm:flex-none px-5 py-2.5 text-sm bg-[var(--color-success)] text-[var(--color-success-contrast)] rounded-xl hover:bg-[var(--color-success-hover)] transition flex items-center justify-center gap-2 font-medium">
                    <CheckCircle className="w-4 h-4" /> Approve Enrollment
                  </button>
                )}
                {selectedEnrollment.status === 'approved' && (
                  <div className="px-3 py-1.5 rounded-lg text-sm font-medium flex items-center gap-1.5 bg-[var(--color-approved-bg)] text-[var(--color-approved-text)]">
                    <CheckCircle className="w-4 h-4" /> Enrollment Approved
                  </div>
                )}
                {selectedEnrollment.status === 'rejected' && (
                  <div className="px-3 py-1.5 rounded-lg text-sm font-medium flex items-center gap-1.5 bg-[var(--color-rejected-bg)] text-[var(--color-rejected-text)]">
                    <XCircle className="w-4 h-4" /> Enrollment Rejected
                  </div>
                )}
                {selectedEnrollment.status === 'payment_received' && !canApproveReject(selectedEnrollment) && (
                  <div className="px-3 py-1.5 rounded-lg text-sm font-medium flex items-center gap-1.5 bg-[var(--color-payment-bg)] text-[var(--color-payment-text)]">
                    <DollarSign className="w-4 h-4" /> Payment Received — Awaiting Registrar
                  </div>
                )}
                {selectedEnrollment.status === 'pending' && !canMarkPayment(selectedEnrollment) && !canApproveReject(selectedEnrollment) && (
                  <div className="px-3 py-1.5 rounded-lg text-sm font-medium flex items-center gap-1.5 bg-[var(--color-pending-bg)] text-[var(--color-pending-text)]">
                    <Clock className="w-4 h-4" /> Awaiting Payment at Accounting
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </ModalPortal>
      )}

      <ConfirmDialog open={confirm.open}
        title={confirm.type === 'approve' ? 'Approve Enrollment' : confirm.type === 'mark_payment' ? 'Record Payment' : 'Reject Enrollment'}
        message={confirm.type === 'approve' ? 'Are you sure you want to approve this enrollment?' : 'Are you sure you want to reject this enrollment?'}
        confirmLabel={confirm.type === 'approve' ? 'Approve' : confirm.type === 'mark_payment' ? 'Record Payment' : 'Reject'}
        danger={confirm.type !== 'approve' && confirm.type !== 'mark_payment'}
        loading={actionLoading} onConfirm={confirmAction}
        onCancel={() => setConfirm({ open: false, type: null, id: null })} />

      {/* Fee Assessment Modal */}
      {showFeeModal && feeModalEnroll && (
        <FeeAssessmentModal
          enrollment={feeModalEnroll}
          campusDiscounts={campusDiscounts}
          feeStructure={feeStructure}
          onConfirm={handleFeeAssessmentConfirm}
          onClose={() => { setShowFeeModal(false); setFeeModalEnroll(null) }}
        />
      )}

      {/* Receipt Modal — auto-shown after payment + re-printable from detail drawer */}
      {showReceiptModal && receiptData && (
        <ReceiptModal
          enrollment={receiptData.enrollment}
          paymentData={receiptData.paymentData}
          cashierName={cashierName}
          schoolYear={receiptData.enrollment?.enrollment?.schoolYear || currentSchoolYear}
          onPopupBlocked={() => addToast('Pop-up blocked — allow pop-ups for this site to print the receipt.', 'error')}
          onClose={() => {
            const wasReprint = receiptData?.isReprint
            setShowReceiptModal(false); setReceiptData(null)
            if (!wasReprint) addToast('Payment recorded — registrar has been notified! ✓', 'success')
            window.dispatchEvent(new CustomEvent('almirene_enrollment_updated')); loadBridge()
          }}
        />
      )}

      {/* Accounting Detail Drawer */}
      {showDetailDrawer && drawerEnrollment && (
        <AccountingDetailDrawer
          enrollment={drawerEnrollment}
          onClose={() => { setShowDetailDrawer(false); setDrawerEnrollment(null) }}
          onPrintReceipt={handleReprintReceipt}
          cashierName={cashierName}
          schoolYear={drawerEnrollment.enrollment?.schoolYear || currentSchoolYear}
        />
      )}

      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  )
}

// ── Shared sub-components ──────────────────────────────────────────
function Pill({ label, onRemove }) {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-1 bg-primary/10 text-[var(--color-primary-readable)] dark:bg-primary/20 text-xs font-medium rounded-full">
      {label}<button onClick={onRemove} className="hover:text-[var(--color-primary-hover)] transition"><X className="w-3 h-3" /></button>
    </span>
  )
}
function InfoSection({ title, icon, children }) {
  return (
    <div className="bg-[var(--color-bg-subtle)] rounded-xl p-4">
      <h3 className="text-sm font-semibold text-[var(--color-text-primary)] flex items-center gap-2 mb-3">{icon}{title}</h3>
      {children}
    </div>
  )
}
function InfoGrid({ fields, cols = 2 }) {
  const colCls = { 2:'sm:grid-cols-2', 3:'sm:grid-cols-3' }[cols] || 'sm:grid-cols-2'
  return (
    <div className={`grid grid-cols-1 ${colCls} gap-x-6 gap-y-2`}>
      {fields.map(([label, value, full]) => (
        <div key={label} className={full ? 'sm:col-span-full' : ''}>
          <p className="text-xs text-[var(--color-text-muted)] mb-0.5">{label}</p>
          <p className="text-sm font-medium text-[var(--color-text-primary)]">{value || '—'}</p>
        </div>
      ))}
    </div>
  )
}