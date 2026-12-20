import { useState, useEffect, useRef, useCallback } from 'react'
import {
  Calendar, DollarSign, Building2, GraduationCap,
  Users, Plus, Edit, Check, Save, Receipt,
  X, ChevronDown, ChevronUp, AlertCircle, Info, Trash2, Tag, Percent, BookOpen,
  ChevronRight, Clock, MapPin, Paintbrush, School, Image, Upload,
  Shield, Bug, UserPlus, HelpCircle, MessageSquare, Send, ClipboardList, FileText, FolderOpen, GitBranch, Lock, RotateCcw
} from 'lucide-react'
import { PageSkeleton, useToast, ToastContainer, ModalPortal, ConfirmDialog, TypeToConfirmDialog } from '../components/UIComponents'
import { useTheme } from '../context/ThemeContext'
import { refreshCampusSections } from '../utils/subjectLoadBridge'
import { useAppConfig } from '../context/AppConfigContext'
import { useCampusFilter } from '../context/CampusFilterContext'
import { useAuth, getSessionTimeoutMinutes, SESSION_TIMEOUT_CHOICES } from '../context/AuthContext'
import GradeLevelsTab from '../components/settings/GradeLevelsTab'
import SchoolYearTab from '../components/settings/SchoolYearTab'
import { DEFAULT_DISCOUNTS, applyDiscountsCascading, FEE_STRUCTURE as DEFAULT_FEE_STRUCTURE, CUSTOM_FEE_ID_START, previewCollegeFee, getLoadStatus, ROLE_DEFINITIONS, CLEARANCE_DEPARTMENT_SCOPES, CLEARANCE_DUTY_ROLE_ACCESS, MODULE_DUTY_OPTIONS, getClearanceDutyOptions, getClearanceDepartments, getUserPermissions, getCustomRoles, getAllRoleDefinitions, ALL_PAGES, ALL_TABS as ALL_SETTINGS_TABS, DEFAULT_PERMISSIONS, DEFAULT_WEBSITE_CONTENT, DEFAULT_MINIMUM_PAYMENT, MINIMUM_PAYMENT_RULES, getMinimumPaymentRule, getDueDatePolicy, resolveDueDate, todayYMD, getExtensionPolicy, sanitizeExtensionPolicy, MAX_EXTENSION_QUICK_BUTTONS, MAX_EXTENSION_DAYS_SETTING, EXTENSION_OTHER_REASON } from '../config/appConfig'
import GroupedSelect from '../components/GroupedSelect'
import PromptDialog from '../components/PromptDialog'
import SlidingTabs from '../components/SlidingTabs'
import DatePicker from '../components/DatePicker'
import ColorPicker from '../components/ColorPicker'
import AccordionBody from '../components/AccordionBody'
import SchoolLogo from '../components/SchoolLogo'
import { applyTheme } from '../utils/themeInitializer'
import { useLocation, useNavigate } from 'react-router-dom'
import { loadCampusCfg, saveCampusCfg } from '../utils/campusConfigBridge'
// Imported under another name: this page has its own saveWebsiteContent (the Save button handler)
import { getWebsiteContent, saveWebsiteContent as storeWebsiteContent } from '../utils/websiteContentBridge'
import { getFormTemplates, saveFormTemplates, getCustomFormTypes, saveCustomFormTypes, templateGrades, templateGradeOverlaps, getSubjectsForGrades } from '../utils/teacherFormsBridge'
import { templateFileProblem, SF_TEMPLATE_EXTENSION } from '../utils/sfTemplateFill'
import { SF_TEMPLATE_FILLABLE } from '../config/sfTemplateMappings'
import SfTemplateMapper from '../components/settings/SfTemplateMapper'
import { CUSTOM_FORM_KINDS, LIST_LAYOUTS, REPLACEABLE_FORMS, RESERVED_FORM_IDS, normaliseCustomForm, describeCustomForm, customMappingFields, mappingMatchesForm } from '../config/customForms'
import { getWebsiteSubmissions } from '../utils/enrollmentBridge'
import { markUnsaved, clearUnsaved, clearUnsavedStartingWith } from '../utils/unsavedWork'
import useLeaveGuard from '../hooks/useLeaveGuard'
import { resolveSettingsCampus, picksCampusInHeader, canEditFees, canResetFees } from '../utils/settingsCampus'
import { frameworksInUse, changedLockedFrameworks } from '../utils/schoolYearLock'
import WorkflowConfigTab from '../components/settings/WorkflowConfigTab'
import RolePermissionsTab from '../components/settings/RolePermissionsTab'
import WebsiteColorsEditor from '../components/settings/WebsiteColorsEditor'
import { getGradingFrameworks, saveGradingFrameworks, DEFAULT_TRANSMUTATION_TABLE, DEFAULT_GRADING_FRAMEWORKS, getCollegeGradingFrameworks, saveCollegeGradingFrameworks, DEFAULT_COLLEGE_GRADING_FRAMEWORKS } from '../engines/gradingEngine'

// Remembers which grading-framework tab was open (Settings → Grade Levels), so it survives logout/login
const FW_ACTIVE_KEY_BASIC = 'almirene_settings_active_framework_basic'
const FW_ACTIVE_KEY_COLLEGE = 'almirene_settings_active_framework_college'
function readSavedFrameworkId(key, frameworks) {
  try {
    const saved = localStorage.getItem(key)
    if (saved && frameworks.some(f => f.id === saved)) return saved
  } catch { /* storage unavailable */ }
  return frameworks[0]?.id
}



// Campus-scoped settings (almirene_campus_cfg_{campusKey}) live in utils/campusConfigBridge.js

// ─────────────────────────────────────────────────────────────────────
// DISCOUNTS TAB
// Accounting can add, edit, delete discount types.
// Discounts are stackable and applied cascading (each % on remaining).
// Applies to TUITION FEE ONLY.
// ─────────────────────────────────────────────────────────────────────
function DiscountsTab({ discounts, setDiscounts, userCampus, userRole, onDirtyChange }) {
  const [editingId,  setEditingId]  = useState(null)
  const [showAdd,    setShowAdd]    = useState(false)
  const [newDiscount, setNewDiscount] = useState({ name: '', description: '', defaultRate: 0, discountType: 'percentage', isActive: true })
  // Most changes save at once; unsaved are a rate being edited and a new discount being typed
  const dirty = editingId !== null || (showAdd && !!(newDiscount.name.trim() || newDiscount.description.trim()))
  useEffect(() => { onDirtyChange?.(dirty) }, [dirty]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onDirtyChange?.(false), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [errors,     setErrors]     = useState({})
  const [saved,      setSaved]      = useState(false)

  // Preview: show cascading effect with sample tuition
  const SAMPLE_TUITION = 15000
  const activeDiscounts = discounts.filter(d => d.isActive)

  const saveToStorage = (updated) => {
    // Save scoped to this campus — never affects other campuses
    const ok = saveCampusCfg(userCampus, { discounts: updated })
    if (ok) { setSaved(true); setTimeout(() => setSaved(false), 2000) }
  }

  const handleToggle = (id) => {
    const updated = discounts.map(d => d.id === id ? { ...d, isActive: !d.isActive } : d)
    setDiscounts(updated)
    saveToStorage(updated)
  }

  const handleDelete = (id) => {
    const d = discounts.find(x => x.id === id)
    if (!d?.isCustom) return // can't delete system defaults
    const updated = discounts.filter(x => x.id !== id)
    setDiscounts(updated)
    saveToStorage(updated)
  }

  const handleRateChange = (id, rate) => {
    const updated = discounts.map(d => d.id === id ? { ...d, defaultRate: Number(rate) } : d)
    setDiscounts(updated)
  }

  const handleRateSave = (id) => {
    setEditingId(null)
    saveToStorage(discounts)
  }

  const validateNew = () => {
    const e = {}
    if (!newDiscount.name.trim()) e.name = 'Name is required'
    if (newDiscount.discountType === 'percentage') {
      if (newDiscount.defaultRate <= 0 || newDiscount.defaultRate > 100)
        e.rate = 'Rate must be between 1 and 100'
    } else {
      if (newDiscount.defaultRate <= 0)
        e.rate = 'Amount must be greater than 0'
    }
    setErrors(e)
    return Object.keys(e).length === 0
  }

  const handleAdd = () => {
    if (!validateNew()) return
    const created = {
      ...newDiscount,
      id:        `custom_${Date.now()}`,
      type:       newDiscount.discountType,  // 'percentage' | 'fixed'
      appliesTo: 'tuition',
      isCustom:  true,
    }
    const updated = [...discounts, created]
    setDiscounts(updated)
    saveToStorage(updated)
    setShowAdd(false)
    setNewDiscount({ name: '', description: '', defaultRate: 0, discountType: 'percentage', isActive: true })
    setErrors({})
  }

  const php = (n) => `₱${(n||0).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`

  // Cascading preview calculation
  const previewResult = applyDiscountsCascading(SAMPLE_TUITION, activeDiscounts.map(d => ({ name: d.name, rate: d.defaultRate, type: d.type || 'percentage' })))

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-[var(--color-bg-card)] rounded-2xl shadow-sm border border-[var(--color-border)] p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg font-bold text-[var(--color-text-primary)] flex items-center gap-2">
              <Tag className="w-5 h-5 text-[var(--color-primary-readable)]"/> Discount Types
              {userCampus && userCampus !== 'all' && (
                <span className="text-xs font-normal bg-primary/10 text-[var(--color-primary-readable)] dark:bg-primary/20 px-2.5 py-1 rounded-full ml-1">
                  {userCampus}
                </span>
              )}
            </h2>
            <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
              Discounts for <strong>{userCampus && userCampus !== 'all' ? userCampus : 'this campus'}</strong> only.
              Changes here do not affect other campuses. Applied to tuition fee only, cascading order.
            </p>
          </div>
          <button onClick={() => setShowAdd(v => !v)}
            className="self-start flex items-center gap-2 px-4 py-2 bg-[var(--color-action)] text-[var(--color-action-contrast)] text-sm font-semibold rounded-xl hover:bg-[var(--color-action-hover)] transition shadow-sm">
            <Plus className="w-4 h-4"/> Add Custom Discount
          </button>
        </div>

        {/* Info box */}
        <div className="flex items-start gap-2 bg-[var(--color-info-light)] border border-[var(--color-info-border)] rounded-xl px-4 py-3">
          <Info className="w-4 h-4 text-[var(--color-info-text)] flex-shrink-0 mt-0.5"/>
          <div className="text-xs text-[var(--color-info-text)] space-y-0.5">
            <p><strong>Cascading discounts:</strong> each percentage is applied to the amount remaining after the previous discount.</p>
            <p>Example: ₱15,000 tuition → 35% off = ₱9,750 → then 15% off ₱9,750 = <strong>₱8,287.50 final</strong></p>
          </div>
        </div>
      </div>

      {/* Add custom discount form */}
      {showAdd && (
        <div className="bg-[var(--color-bg-card)] rounded-2xl shadow-sm border-2 border-primary/30 dark:border-primary/20 p-5">
          <h3 className="text-sm font-semibold text-[var(--color-text-primary)] mb-4 flex items-center gap-2">
            <Plus className="w-4 h-4 text-[var(--color-primary-readable)]"/> New Custom Discount
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            {/* Discount Name */}
            <div>
              <label className="form-label">
                Discount Name <span className="text-[var(--color-error-text)]">*</span>
              </label>
              <input type="text" value={newDiscount.name}
                onChange={e => setNewDiscount(p => ({ ...p, name: e.target.value }))}
                placeholder="e.g. ESC, Sports Award..."
                className={`w-full px-3 py-2.5 text-sm border rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none transition
                  ${errors.name ? 'border-[var(--color-error)]' : 'border-[var(--color-border)] focus:border-[var(--color-primary-readable)] focus:ring-2 focus:ring-primary/20'}`}
              />
              {errors.name && <p className="text-xs text-[var(--color-error-text)] mt-1">{errors.name}</p>}
            </div>

            {/* Discount Type toggle + Value */}
            <div>
              <label className="form-label">
                Discount Type &amp; Value <span className="text-[var(--color-error-text)]">*</span>
              </label>
              {/* Type toggle */}
              <div className="flex rounded-xl overflow-hidden border border-[var(--color-border)] mb-2">
                {[
                  { val: 'percentage', label: '% Rate',       icon: <Percent className="w-3.5 h-3.5"/> },
                  { val: 'fixed',      label: '₱ Fixed Amt',  icon: <DollarSign className="w-3.5 h-3.5"/> },
                ].map(opt => (
                  <button key={opt.val} type="button"
                    onClick={() => setNewDiscount(p => ({ ...p, discountType: opt.val, defaultRate: 0 }))}
                    className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-semibold transition
                      ${newDiscount.discountType === opt.val
                        ? 'is-selected'
                        : 'bg-[var(--color-bg-subtle)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-muted)]'
                      }`}>
                    {opt.icon} {opt.label}
                  </button>
                ))}
              </div>
              {/* Value input — changes based on type */}
              <div className="relative">
                {newDiscount.discountType === 'percentage'
                  ? <>
                      <input type="number" min="1" max="100" value={newDiscount.defaultRate}
                        onChange={e => setNewDiscount(p => ({ ...p, defaultRate: Number(e.target.value) }))}
                        placeholder="e.g. 15"
                        className={`w-full px-3 py-2.5 pr-8 text-sm border rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none transition
                          ${errors.rate ? 'border-[var(--color-error)]' : 'border-[var(--color-border)] focus:border-[var(--color-primary-readable)] focus:ring-2 focus:ring-primary/20'}`}
                      />
                      <Percent className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--color-text-muted)]"/>
                    </>
                  : <>
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-[var(--color-text-muted)] font-medium">₱</span>
                      <input type="number" min="1" value={newDiscount.defaultRate}
                        onChange={e => setNewDiscount(p => ({ ...p, defaultRate: Number(e.target.value) }))}
                        placeholder="e.g. 9000"
                        className={`w-full pl-7 pr-3 py-2.5 text-sm border rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none transition
                          ${errors.rate ? 'border-[var(--color-error)]' : 'border-[var(--color-border)] focus:border-[var(--color-primary-readable)] focus:ring-2 focus:ring-primary/20'}`}
                      />
                    </>
                }
              </div>
              {errors.rate && <p className="text-xs text-[var(--color-error-text)] mt-1">{errors.rate}</p>}
              <p className="text-xs text-[var(--color-text-muted)] mt-1">
                {newDiscount.discountType === 'percentage'
                  ? 'Percentage deducted from tuition (1–100%)'
                  : 'Fixed amount deducted directly from tuition fee'
                }
              </p>
            </div>

            {/* Description */}
            <div className="sm:col-span-2">
              <label className="form-label">Description (optional)</label>
              <input type="text" value={newDiscount.description}
                onChange={e => setNewDiscount(p => ({ ...p, description: e.target.value }))}
                placeholder="Brief description of who qualifies"
                className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:border-[var(--color-primary-readable)] focus:ring-2 focus:ring-primary/20 transition"
              />
            </div>
          </div>
          <div className="flex gap-2 justify-end">
            <button onClick={() => { setShowAdd(false); setErrors({}) }}
              className="btn-cancel" style={{ flex: 'none' }}>
              Cancel
            </button>
            <button onClick={handleAdd}
              className="btn-action flex items-center gap-2" style={{ flex: 'none' }}>
              <Check className="w-4 h-4"/> Add Discount
            </button>
          </div>
        </div>
      )}

      {/* Discount list */}
      <div className="bg-[var(--color-bg-card)] rounded-2xl shadow-sm border border-[var(--color-border)] divide-y divide-[var(--color-border)] overflow-hidden">
        {discounts.length === 0 && (
          <div className="py-12 text-center text-[var(--color-text-muted)]">
            <Tag className="w-8 h-8 mx-auto mb-2 opacity-30"/>
            <p className="text-sm">No discounts configured yet</p>
          </div>
        )}
        {discounts.map((d, idx) => {
          const isEditing = editingId === d.id
          return (
            <div key={d.id} className={`px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3 transition
              ${!d.isActive ? 'opacity-50' : ''}`}>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-sm font-semibold text-[var(--color-text-primary)]">{d.name}</p>
                  {d.isCustom && (
                    <span className="text-[10px] px-2 py-0.5 bg-[var(--color-cat-purple-bg)] text-[var(--color-cat-purple-text)] rounded-full font-medium">Custom</span>
                  )}
                  {!d.isActive && (
                    <span className="text-[10px] px-2 py-0.5 bg-[var(--color-bg-subtle)] text-[var(--color-text-muted)] rounded-full">Disabled</span>
                  )}
                </div>
                {d.description && <p className="text-xs text-[var(--color-text-muted)] mt-0.5">{d.description}</p>}
                <p className="text-xs text-[var(--color-text-muted)] mt-0.5">Applies to: <span className="font-medium text-[var(--color-text-secondary)]">tuition fee only</span></p>
              </div>

              {/* Rate editor */}
              <div className="flex items-center gap-3">
                {isEditing ? (
                  <div className="flex items-center gap-2">
                    <div className="relative">
                      <input type="number" min="1" max="100"
                        value={d.defaultRate}
                        onChange={e => handleRateChange(d.id, e.target.value)}
                        className="w-20 px-2 py-1.5 pr-6 text-sm font-mono border border-[var(--color-primary-readable)] rounded-lg bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none text-right"
                      />
                      <Percent className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-[var(--color-text-muted)]"/>
                    </div>
                    <button onClick={() => handleRateSave(d.id)}
                      className="p-1.5 bg-[var(--color-success-solid)] text-[var(--color-success-contrast)] rounded-lg hover:bg-[var(--color-success-solid-hover)] transition">
                      <Check className="w-3.5 h-3.5"/>
                    </button>
                    <button aria-label="Cancel editing" onClick={() => setEditingId(null)}
                      className="p-1.5 text-[var(--color-text-muted)] border border-[var(--color-border)] rounded-lg hover:bg-[var(--color-bg-subtle)] transition">
                      <X className="w-3.5 h-3.5"/>
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1 bg-primary/10 dark:bg-primary/20 text-[var(--color-primary-readable)] px-3 py-1.5 rounded-lg">
                      {d.type === 'fixed'
                        ? <><span className="text-sm font-bold font-mono leading-none">₱{(d.defaultRate||0).toLocaleString()}</span></>
                        : <><span className="text-lg font-bold font-mono leading-none">{d.defaultRate}</span><Percent className="w-3.5 h-3.5"/></>
                      }
                    </div>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${d.type === 'fixed' ? 'bg-[var(--color-warning-light)] text-[var(--color-warning-text)]' : 'bg-[var(--color-info-light)] text-[var(--color-info-text)]'}`}>
                      {d.type === 'fixed' ? 'Fixed' : '%'}
                    </span>
                    <button onClick={() => setEditingId(d.id)}
                      className="p-1.5 text-[var(--color-text-muted)] hover:text-[var(--color-primary-readable)] border border-[var(--color-border)] rounded-lg hover:border-[var(--color-primary-readable)] hover:bg-primary/5 transition"
                      title="Edit rate">
                      <Edit className="w-3.5 h-3.5"/>
                    </button>
                  </div>
                )}

                {/* Toggle active */}
                <button onClick={() => handleToggle(d.id)}
                  className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 ${d.isActive ? 'bg-[var(--color-success)]' : 'bg-[var(--color-border-strong)]'}`}
                  title={d.isActive ? 'Click to disable' : 'Click to enable'}>
                  <span className={`absolute top-1 left-1 w-4 h-4 bg-[var(--color-text-inverse)] rounded-full shadow transition-transform ${d.isActive ? 'translate-x-5' : 'translate-x-0'}`}/>
                </button>

                {/* Delete — custom only */}
                {d.isCustom && (
                  <button onClick={() => handleDelete(d.id)}
                    className="p-1.5 text-[var(--color-error-text)] border border-[var(--color-border)] hover:border-[var(--color-error)] rounded-lg transition"
                    title="Delete discount">
                    <Trash2 className="w-3.5 h-3.5"/>
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* Cascading preview */}
      {activeDiscounts.length > 0 && (() => {
        const SAMPLE_ENROLLMENT = 2500
        const SAMPLE_MISC       = 1800
        return (
          <div className="bg-[var(--color-bg-card)] rounded-2xl shadow-sm border border-[var(--color-border)] p-5">
            <h3 className="text-sm font-semibold text-[var(--color-text-primary)] mb-1 flex items-center gap-2">
              <Percent className="w-4 h-4 text-[var(--color-primary-readable)]"/> Cascading Discount Preview
            </h3>
            <p className="text-xs text-[var(--color-text-muted)] mb-3">
              Sample: tuition ₱{SAMPLE_TUITION.toLocaleString()} + enrollment ₱{SAMPLE_ENROLLMENT.toLocaleString()} + misc ₱{SAMPLE_MISC.toLocaleString()}.
              Discounts apply to <strong className="text-[var(--color-primary-readable)]">tuition only</strong> — enrollment &amp; misc are fixed charges.
            </p>
            <div className="space-y-1.5">
              {/* Base tuition */}
              <div className="flex justify-between text-xs pb-2 border-b border-[var(--color-border)]">
                <span className="text-[var(--color-text-muted)]">Base tuition</span>
                <span className="font-mono font-semibold text-[var(--color-text-primary)]">{php(SAMPLE_TUITION)}</span>
              </div>
              {/* Discount steps */}
              {previewResult.breakdown.map((b, i) => (
                <div key={i} className="flex justify-between text-xs">
                  <span className="text-[var(--color-text-secondary)]">
                    {i + 1}. {b.name}{' '}
                    <span className="text-[var(--color-text-muted)]">
                      ({b.type === 'fixed' ? `₱${b.rate.toLocaleString()} fixed` : `${b.rate}% off`})
                    </span>
                  </span>
                  <span className="font-mono text-[var(--color-error-text)]">- {php(b.deduction)}</span>
                </div>
              ))}
              {/* Tuition after discounts */}
              <div className="flex justify-between text-xs font-semibold pt-1.5 border-t border-[var(--color-border)]">
                <span className="text-[var(--color-text-primary)]">Tuition after discounts</span>
                <span className="font-mono text-[var(--color-primary-readable)]">{php(previewResult.finalAmount)}</span>
              </div>
              {/* Fixed fees — unaffected */}
              <div className="flex justify-between text-xs text-[var(--color-text-muted)] mt-1">
                <span>+ Enrollment fee <span className="italic">(fixed)</span></span>
                <span className="font-mono">{php(SAMPLE_ENROLLMENT)}</span>
              </div>
              <div className="flex justify-between text-xs text-[var(--color-text-muted)]">
                <span>+ Misc fee <span className="italic">(fixed)</span></span>
                <span className="font-mono">{php(SAMPLE_MISC)}</span>
              </div>
              {/* Grand total */}
              <div className="flex justify-between text-sm font-bold pt-2 border-t-2 border-[var(--color-border)] mt-1">
                <span className="text-[var(--color-text-primary)]">Grand Total</span>
                <span className="font-mono text-[var(--color-success-text)]">
                  {php(previewResult.finalAmount + SAMPLE_ENROLLMENT + SAMPLE_MISC)}
                </span>
              </div>
              <p className="text-[10px] text-[var(--color-text-muted)] pt-1">
                Total saved: {php(previewResult.totalDeducted)} off tuition
                {' '}({Math.round(previewResult.totalDeducted / SAMPLE_TUITION * 100)}% of original tuition)
              </p>
            </div>
          </div>
        )
      })()}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────
// FEE STRUCTURE TAB — full inline editor
// Always one campus: the header Campus menu for the Technical Admin and the School Owner,
// the account's own campus for everyone else (docs 26.6). The School Owner is view-only.
// ─────────────────────────────────────────────────────────────────────
function FeeInput({ value, onChange, disabled, noPrefix }) {
  return (
    <div className="relative">
      {!noPrefix && <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-[var(--color-text-muted)] font-medium">₱</span>}
      <input
        type="number" min="0" step={noPrefix ? 1 : 100}
        value={value} onChange={e => onChange(Number(e.target.value))}
        disabled={disabled}
        className={`w-full ${noPrefix ? 'px-2' : 'pl-6 pr-2'} py-1.5 text-sm border rounded-lg text-right font-mono
          bg-[var(--color-bg-card)] text-[var(--color-text-primary)] outline-none transition
          ${disabled
            ? 'border-[var(--color-border)] bg-[var(--color-bg-subtle)] text-[var(--color-text-muted)] cursor-not-allowed'
            : 'border-[var(--color-border)] focus:border-[var(--color-primary-readable)] focus:ring-2 focus:ring-primary/20'
          }`}
      />
      {noPrefix && <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-[var(--color-text-muted)]">u</span>}
    </div>
  )
}

function FeeStructureTab({ fees, setFees, campuses, campusName, canEdit, canReset, groups, programYears, onSave, saved, defaultFees, schoolName, addToast, onDirtyChange }) {
  const [showResetConfirm, setShowResetConfirm] = useState(false)

  // The campus whose fees this tab shows. Settings resolves it (utils/settingsCampus.js); there is
  // no campus picker in this tab and no all-campuses list.
  const campusFilter = campusName || ''

  const handleReset = () => {
    if (!canReset || !campusFilter) return
    // Only this campus: its own rows go away (Basic Ed goes back to the shared fees) and its
    // shipped College rows are put back. Other campuses are not touched.
    setFees(prev => [
      ...prev.filter(f => f.campus !== campusFilter),
      ...defaultFees.filter(f => f.campus === campusFilter).map(f => ({ ...f })),
    ])
    addToast?.(`${campusFilter} fees reset. Click "Save Changes" to apply.`, 'info')
    setShowResetConfirm(false)
  }
  const [editingId,  setEditingId]  = useState(null)
  const [editBuffer, setEditBuffer] = useState({})
  const [hasChanges, setHasChanges] = useState(false)
  // Settings asks "Leave without saving?" while this is true
  useEffect(() => { onDirtyChange?.(hasChanges) }, [hasChanges]) // eslint-disable-line react-hooks/exhaustive-deps
  // Accordion: one fee group / program open at a time. 'auto' = nothing picked yet → first visible card is open.
  const [expandedGroup, setExpandedGroup] = useState('auto')

  // Fee groups for display
  // Basic Ed groups come from the campus's own grade levels (Settings → Grade Levels)
  const FEE_GROUPS = [
    ...(groups || []).map((g, i) => ({ key: `basic-${i}-${g.label}`, label: g.label, type: 'basic', grades: g.options })),
    { key: 'college',  label: 'College',             type: 'college', grades: [] },
  ]

  // Basic ed fee columns — includes books and other fees
  const BASIC_FEE_COLS = [
    { key: 'tuition',    label: 'Tuition'        },
    { key: 'enrollment', label: 'Enrollment Fee' },
    { key: 'misc',       label: 'Misc Fee'       },
    { key: 'lab',        label: 'Lab Fee'        },
    { key: 'books',      label: 'Books'          },
    { key: 'other',      label: 'Other Fees'     },
  ]

  // College rate-based columns (editable rates + fixed fees)
  const COLLEGE_RATE_COLS = [
    { key: 'tuitionRatePerUnit', label: 'Rate/Unit (Tuition)', type: 'rate' },
    { key: 'labRatePerUnit',     label: 'Rate/Unit (Lab)',     type: 'rate' },
    { key: 'typicalUnits',       label: 'Typical Units',       type: 'units' },
    { key: 'typicalLabUnits',    label: 'Typical Lab Units',   type: 'units' },
    { key: 'enrollment',         label: 'Enrollment Fee',      type: 'fixed' },
    { key: 'misc',               label: 'Misc Fee',            type: 'fixed' },
  ]

  // The campus object for this campus
  const activeCampusObj = (campuses || []).find(c => c.name === campusFilter) || null

  // Programs this campus actually offers (from campus config, not just fee entries)
  const campusOfferedPrograms = activeCampusObj
    ? (activeCampusObj.college?.programs ?? activeCampusObj.collegePrograms ?? [])
    : []

  // Filter college fees strictly by:
  // 1. Has a program field (is a college fee)
  // 2. Matches campus filter
  // 3. Campus actually offers that program (prevents cross-campus bleed)
  const collegeCampusFees = fees.filter(f => {
    if (!f.program) return false
    if (f.campus !== campusFilter) return false
    if (!campusOfferedPrograms.includes(f.program)) return false
    return true
  })
  const collegePrograms = [...new Set(collegeCampusFees.map(f => f.program))]
  // Year levels are per program (Settings → Grade Levels)
  const yearsOfProgram = (program) => (programYears ? programYears(program) : null) || ['1st Year', '2nd Year', '3rd Year', '4th Year']

  // This campus's own rows, plus the shared ('all') rows of the grade levels it has not changed yet.
  const ownGradeLevels = new Set(fees.filter(f => !f.program && f.campus === campusFilter).map(f => f.gradeLevel))
  const visibleFees = fees.filter(f => {
    if (f.campus === campusFilter) return true
    return f.campus === 'all' && !ownGradeLevels.has(f.gradeLevel)
  })

  // Group fees — basic ed groups filter by gradeLevel, college groups filter by program
  const getGroupFees = (group) => {
    if (group.type === 'college') return [] // college handled separately
    const rows = visibleFees.filter(f => !f.program && group.grades.includes(f.gradeLevel))
    // A level with no fee row yet (a newly added or renamed level) gets an empty row to fill in;
    // saving it creates the campus's own row.
    const placeholders = group.grades
      .filter(l => !rows.some(r => r.gradeLevel === l))
      .map(l => ({ id: `new:${l}`, gradeLevel: l, tuition: 0, enrollment: 0, misc: 0, lab: 0, books: 0, other: 0, campus: campusFilter, __new: true }))
    return [...rows, ...placeholders].sort((a, b) => group.grades.indexOf(a.gradeLevel) - group.grades.indexOf(b.gradeLevel))
  }

  // Which card is open: the one the user picked, or — until they pick — the first visible one.
  const firstVisibleKey = FEE_GROUPS.find(g => getGroupFees(g).length > 0)?.key ?? collegePrograms[0] ?? null
  const openKey = expandedGroup === 'auto' ? firstVisibleKey : expandedGroup
  const toggleGroup = (key) => setExpandedGroup(openKey === key ? null : key)

  const startEdit = (fee) => {
    if (!canEdit) return
    setEditingId(fee.id)
    setEditBuffer({
      tuition:    fee.tuition    ?? 0,
      enrollment: fee.enrollment ?? 0,
      misc:       fee.misc       ?? 0,
      lab:        fee.lab        ?? 0,
      books:      fee.books      ?? 0,
      other:      fee.other      ?? 0,
    })
  }

  const cancelEdit = () => { setEditingId(null); setEditBuffer({}) }

  const commitEdit = (feeId) => {
    if (!canEdit) return
    setFees(prev => {
      // A level with no fee row yet: the first save creates this campus's own row for it
      if (typeof feeId === 'string' && feeId.startsWith('new:')) {
        const nextId = Math.max(CUSTOM_FEE_ID_START, ...prev.map(f => Number(f.id) || 0)) + 1
        return [{ id: nextId, gradeLevel: feeId.slice(4), tuition: 0, enrollment: 0, misc: 0, lab: 0, books: 0, other: 0, ...editBuffer, campus: campusFilter }, ...prev]
      }
      const row = prev.find(f => f.id === feeId)
      // A shared row changed for one campus becomes that campus's own copy; the shared row stays
      // as it is for every other campus. Campus rows go first in the list.
      if (row && row.campus === 'all') {
        const nextId = Math.max(CUSTOM_FEE_ID_START, ...prev.map(f => Number(f.id) || 0)) + 1
        return [{ ...row, ...editBuffer, id: nextId, campus: campusFilter }, ...prev]
      }
      return prev.map(f => f.id === feeId ? { ...f, ...editBuffer } : f)
    })
    setEditingId(null)
    setEditBuffer({})
    setHasChanges(true)
  }

  const bufferTotal = (cols) =>
    cols.reduce((sum, c) => sum + (Number(editBuffer[c.key])||0), 0)

  const feeTotal = (f) =>
    (f.tuition||0) + (f.enrollment||0) + (f.misc||0) + (f.lab||0) + (f.books||0) + (f.other||0)

  const php = (n) => `₱${(n||0).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`

  const handleSave = () => { if (!canEdit) return; onSave(); setHasChanges(false) }

  // Small line under a grade level: say when a row is still the shared fee.
  const feeTag = (fee) => {
    if (fee.__new) return <p className="text-xs text-[var(--color-text-muted)]">No fee set yet</p>
    return fee.campus === 'all'
      ? <p className="text-xs text-[var(--color-text-muted)]">Shared fee</p>
      : null
  }

  // An account with no campus of its own and no header Campus menu has no campus fees to show.
  if (!campusFilter) {
    return (
      <div className="bg-[var(--color-bg-card)] rounded-2xl shadow-sm border border-[var(--color-border)] p-5">
        <h2 className="text-lg font-bold text-[var(--color-text-primary)]">Fee Structure</h2>
        <p className="text-sm text-[var(--color-text-muted)] mt-1">
          Fees are set per campus, and this account has no campus. Ask the Technical Admin to set a campus on the account.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-[var(--color-bg-card)] rounded-2xl shadow-sm border border-[var(--color-border)] p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg font-bold text-[var(--color-text-primary)]">Fee Structure</h2>
            <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
              {canEdit ? `Fees for ${campusFilter} only` : `Fees for ${campusFilter} · view only`}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {/* Reset to default — Technical Admin only; this wipes real pricing, so it's
                gated behind a type-to-confirm dialog, not a one-click confirm */}
            {canReset && (
              <button
                onClick={() => setShowResetConfirm(true)}
                className="text-xs text-[var(--color-text-muted)] font-medium flex items-center gap-1 hover:text-[var(--color-error-text)]"
              ><RotateCcw className="w-3.5 h-3.5" /> Reset to Default</button>
            )}
            {/* Save button */}
            {canEdit && hasChanges && (
              <button onClick={handleSave}
                className="flex items-center gap-2 px-4 py-2 bg-[var(--color-action)] text-[var(--color-action-contrast)] text-sm font-semibold rounded-xl hover:bg-[var(--color-action-hover)] transition shadow-sm">
                {saved ? <><Check className="w-4 h-4"/>Saved!</> : <><Save className="w-4 h-4"/>Save Changes</>}
              </button>
            )}
            {canEdit && !hasChanges && saved && (
              <span className="flex items-center gap-1.5 text-sm text-[var(--color-success-text)] font-medium">
                <Check className="w-4 h-4"/> Up to date
              </span>
            )}
          </div>
        </div>

        {/* Info banner */}
        <div className="flex items-start gap-2 bg-[var(--color-warning-light)] border border-[var(--color-warning-border)] rounded-xl px-4 py-3">
          <Info className="w-4 h-4 text-[var(--color-warning-text)] flex-shrink-0 mt-0.5"/>
          {canEdit ? (
            <p className="text-xs text-[var(--color-warning-text)]">
              Fee changes apply to <strong>new enrollments only</strong>.
              Existing student balances are not affected. Click Edit on any row to update fees.
              Rows marked "Shared fee" are used by every campus until you edit them here; editing makes a copy for this campus only.
            </p>
          ) : (
            <p className="text-xs text-[var(--color-warning-text)]">
              <strong>View only.</strong> These are the fees {campusFilter} charges new enrollments.
              Fees are set by Accounting or the Technical Admin. Rows marked "Shared fee" use the fee shared by every campus.
              To see another campus, pick it in the Campus menu at the top of the page.
            </p>
          )}
        </div>
      </div>

      {/* Fee groups */}
      {FEE_GROUPS.map(group => {
        const groupFees = getGroupFees(group)
        if (groupFees.length === 0) return null
        const isExpanded = openKey === group.key

        return (
          <div key={group.key} className="bg-[var(--color-bg-card)] rounded-2xl shadow-sm border border-[var(--color-border)] overflow-hidden">
            {/* Group header */}
            <button
              onClick={() => toggleGroup(group.key)}
              aria-expanded={isExpanded}
              className="w-full flex items-center justify-between px-5 py-4 row-hover transition">
              <div className="flex items-center gap-3">
                <div className="w-2 h-2 rounded-full bg-primary"/>
                <span className="font-semibold text-sm text-[var(--color-text-primary)]">{group.label}</span>
                <span className="text-xs text-[var(--color-text-muted)] bg-[var(--color-bg-subtle)] px-2 py-0.5 rounded-full">
                  {groupFees.length} level{groupFees.length !== 1 ? 's' : ''}
                </span>
              </div>
              {isExpanded
                ? <ChevronUp className="w-4 h-4 text-[var(--color-text-muted)]"/>
                : <ChevronDown className="w-4 h-4 text-[var(--color-text-muted)]"/>
              }
            </button>

            <AccordionBody open={isExpanded}>
              <div className="border-t border-[var(--color-border)]">
                {/* Mobile: card layout */}
                <div className="block sm:hidden divide-y divide-[var(--color-border)]">
                  {groupFees.map(fee => {
                    const isEditing = editingId === fee.id
                    const cols = BASIC_FEE_COLS   // college groups never reach here — getGroupFees() returns [] for them
                    return (
                      <div key={fee.id} className="p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm font-semibold text-[var(--color-text-primary)]">{fee.gradeLevel}</p>
                            {feeTag(fee)}
                          </div>
                          {!canEdit ? null : !isEditing ? (
                            <button onClick={() => startEdit(fee)}
                              className="flex items-center gap-1.5 text-xs px-3 py-1.5 bg-primary/10 text-[var(--color-primary-readable)] dark:bg-primary/20 rounded-lg hover:bg-primary hover:text-[var(--color-primary-contrast)] transition font-medium">
                              <Edit className="w-3 h-3"/> Edit
                            </button>
                          ) : (
                            <div className="flex gap-2">
                              <button onClick={() => commitEdit(fee.id)}
                                className="text-xs px-3 py-1.5 bg-[var(--color-success-solid)] text-[var(--color-success-contrast)] rounded-lg hover:bg-[var(--color-success-solid-hover)] transition font-medium">Save</button>
                              <button aria-label="Cancel editing" onClick={cancelEdit}
                                className="text-xs px-2 py-1.5 text-[var(--color-text-muted)] border border-[var(--color-border)] rounded-lg transition">
                                <X className="w-3 h-3"/></button>
                            </div>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          {cols.map(({ label, key }) => (
                            <div key={key}>
                              <p className="text-[10px] text-[var(--color-text-muted)] uppercase tracking-wide mb-1">{label}</p>
                              {isEditing
                                ? <FeeInput value={editBuffer[key] || 0} onChange={v => setEditBuffer(b => ({ ...b, [key]: v }))}/>
                                : <p className="text-sm font-mono text-[var(--color-text-primary)]">{php(fee[key] || 0)}</p>
                              }
                            </div>
                          ))}
                        </div>
                        <div className="flex justify-between items-center pt-2 border-t border-[var(--color-border)]">
                          <span className="text-xs text-[var(--color-text-muted)]">Total</span>
                          <span className="text-sm font-bold text-[var(--color-primary-readable)]">
                            {isEditing ? php(bufferTotal(cols)) : php(feeTotal(fee))}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>

                {/* Desktop: table layout */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-subtle-soft">
                      <tr>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wide">
                          Grade Level
                        </th>
                        {BASIC_FEE_COLS.map(c => (
                          <th key={c.key} className="px-4 py-3 text-left text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wide">
                            {c.label}
                          </th>
                        ))}
                        <th className="px-4 py-3 text-left text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wide">Total</th>
                        {canEdit && <th className="px-4 py-3"></th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-border)]">
                      {groupFees.map(fee => {
                        const isEditing = editingId === fee.id
                        return (
                          <tr key={fee.id}
                            className={`transition ${isEditing ? 'bg-primary/5 dark:bg-primary/10' : 'row-hover'}`}>
                            <td className="px-4 py-3">
                              <p className="text-sm font-semibold text-[var(--color-text-primary)]">{fee.gradeLevel}</p>
                              {feeTag(fee)}
                            </td>
                            {BASIC_FEE_COLS.map(col => (
                              <td key={col.key} className="px-4 py-3">
                                {isEditing
                                  ? <FeeInput value={editBuffer[col.key] || 0} onChange={v => setEditBuffer(b => ({ ...b, [col.key]: v }))}/>
                                  : <span className="text-sm font-mono text-[var(--color-text-secondary)]">{php(fee[col.key] || 0)}</span>
                                }
                              </td>
                            ))}
                            <td className="px-4 py-3">
                              <span className={`text-sm font-bold ${isEditing ? 'text-[var(--color-success-text)]' : 'text-[var(--color-primary-readable)]'}`}>
                                {isEditing ? php(bufferTotal(BASIC_FEE_COLS)) : php(feeTotal(fee))}
                              </span>
                            </td>
                            {canEdit && <td className="px-4 py-3 text-right">
                              {!isEditing ? (
                                <button onClick={() => startEdit(fee)}
                                  className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 bg-primary/10 text-[var(--color-primary-readable)] dark:bg-primary/20 rounded-lg hover:bg-primary hover:text-[var(--color-primary-contrast)] transition font-medium">
                                  <Edit className="w-3 h-3"/> Edit
                                </button>
                              ) : (
                                <div className="flex items-center gap-2 justify-end">
                                  <button onClick={() => commitEdit(fee.id)}
                                    className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 bg-[var(--color-success-solid)] text-[var(--color-success-contrast)] rounded-lg hover:bg-[var(--color-success-solid-hover)] transition font-medium">
                                    <Check className="w-3 h-3"/> Save row
                                  </button>
                                  <button aria-label="Cancel editing" onClick={cancelEdit}
                                    className="p-1.5 text-[var(--color-text-muted)] border border-[var(--color-border)] rounded-lg hover:bg-[var(--color-bg-subtle)] transition">
                                    <X className="w-3.5 h-3.5"/>
                                  </button>
                                </div>
                              )}
                            </td>}
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </AccordionBody>
          </div>
        )
      })}

      {/* College semester fee tables */}
      {collegePrograms.length > 0 && collegePrograms.map(program => (
        <div key={program} className="bg-[var(--color-bg-card)] rounded-2xl shadow-sm border border-[var(--color-border)] overflow-hidden">
          {/* Program header */}
          <button
            onClick={() => toggleGroup(program)}
            aria-expanded={openKey === program}
            className="w-full flex items-center justify-between px-5 py-4 row-hover transition">
            <div className="flex items-center gap-3 flex-wrap">
              <div className="w-2 h-2 rounded-full bg-secondary flex-shrink-0"/>
              <span className="font-semibold text-sm text-[var(--color-text-primary)]">{program}</span>
              <span className="text-xs text-[var(--color-text-muted)] bg-[var(--color-bg-subtle)] px-2 py-0.5 rounded-full">College · Unit-based</span>
              <span className="text-xs bg-[var(--color-info-light)] text-[var(--color-info-text)] px-2 py-0.5 rounded-full">
                Tuition = Rate/Unit × Actual Units
              </span>
            </div>
            {openKey === program
              ? <ChevronUp className="w-4 h-4 text-[var(--color-text-muted)]"/>
              : <ChevronDown className="w-4 h-4 text-[var(--color-text-muted)]"/>
            }
          </button>

          <AccordionBody open={openKey === program}>
            <div className="mx-5 mb-3 p-3 bg-[var(--color-info-light)] border border-[var(--color-info-border)] rounded-xl text-xs text-[var(--color-info-text)]">
              <strong>Unit-based billing:</strong> Tuition = Rate/Unit × units enrolled · Lab = Lab Rate/Unit × lab units enrolled · Enrollment &amp; Misc are fixed.
              <br/>
              <span className="text-[var(--color-info-text)]">
                Regular students use <em>Typical Units</em> as their load. Transferees may be <strong>underload</strong> (fewer units) or <strong>overload</strong> (more units) — same rate applies either way.
              </span>
            </div>
          </AccordionBody>

          <AccordionBody open={openKey === program}>
            <div className="border-t border-[var(--color-border)]">
              {/* Year level tabs */}
              {yearsOfProgram(program).map(yr => {
                const sem1 = fees.find(f =>
                  f.program === program && f.yearLevel === yr && f.semester === '1st' &&
                  f.campus === campusFilter &&
                  campusOfferedPrograms.includes(f.program)
                )
                const sem2 = fees.find(f =>
                  f.program === program && f.yearLevel === yr && f.semester === '2nd' &&
                  f.campus === campusFilter &&
                  campusOfferedPrograms.includes(f.program)
                )
                if (!sem1 && !sem2) return null

                return (
                  <div key={yr} className="border-b border-[var(--color-border)] last:border-0">
                    {/* Year level label */}
                    <div className="px-5 py-2 bg-[var(--color-bg-subtle)]">
                      <p className="text-xs font-semibold text-[var(--color-text-secondary)] uppercase tracking-wide">{yr}</p>
                    </div>

                    {/* Mobile: 2 cards per year level */}
                    <div className="block sm:hidden divide-y divide-[var(--color-border)]">
                      {[{sem: sem1, label:'1st Semester'},{sem: sem2, label:'2nd Semester'}].filter(x=>x.sem).map(({sem, label}) => {
                        const isEditing = editingId === sem.id
                        const preview   = previewCollegeFee(isEditing ? {...sem,...editBuffer} : sem)
                        return (
                          <div key={sem.id} className="p-4 space-y-3">
                            <div className="flex items-center justify-between">
                              <p className="text-xs font-semibold text-[var(--color-secondary-readable)]">{label}</p>
                              {!canEdit ? null : !isEditing
                                ? <button onClick={() => startEdit(sem)} className="text-xs px-3 py-1.5 bg-primary/10 text-[var(--color-primary-readable)] rounded-lg hover:bg-primary hover:text-[var(--color-primary-contrast)] transition font-medium flex items-center gap-1"><Edit className="w-3 h-3"/>Edit</button>
                                : <div className="flex gap-2">
                                    <button onClick={() => commitEdit(sem.id)} className="text-xs px-3 py-1.5 bg-[var(--color-success-solid)] text-[var(--color-success-contrast)] rounded-lg">Save</button>
                                    <button aria-label="Cancel editing" onClick={cancelEdit} className="text-xs px-2 py-1.5 border border-[var(--color-border)] rounded-lg text-[var(--color-text-muted)]"><X className="w-3 h-3"/></button>
                                  </div>
                              }
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              {COLLEGE_RATE_COLS.map(({label:l, key, type}) => (
                                <div key={key}>
                                  <p className="text-[10px] text-[var(--color-text-muted)] uppercase tracking-wide mb-1">{l}</p>
                                  {isEditing
                                    ? <FeeInput value={editBuffer[key]||0} onChange={v => setEditBuffer(b=>({...b,[key]:v}))} prefix={type==='units'?'':undefined}/>
                                    : <p className="text-sm font-mono text-[var(--color-text-primary)]">
                                        {type === 'units' ? (sem[key]||0) : php(sem[key]||0)}
                                      </p>
                                  }
                                </div>
                              ))}
                            </div>
                            {/* Computed preview */}
                            <div className="bg-[var(--color-bg-subtle)] rounded-lg p-3 space-y-1">
                              <p className="text-[10px] font-semibold text-[var(--color-text-muted)] uppercase tracking-wide">Estimated sem total (typical units)</p>
                              <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs">
                                <span className="text-[var(--color-text-muted)]">Tuition ({(isEditing?editBuffer.typicalUnits:sem.typicalUnits)||0} units)</span>
                                <span className="font-mono text-right">{php(preview.tuition)}</span>
                                <span className="text-[var(--color-text-muted)]">Lab ({(isEditing?editBuffer.typicalLabUnits:sem.typicalLabUnits)||0} units)</span>
                                <span className="font-mono text-right">{php(preview.lab)}</span>
                                <span className="text-[var(--color-text-muted)]">Enrollment</span>
                                <span className="font-mono text-right">{php(preview.enrollment)}</span>
                                <span className="text-[var(--color-text-muted)]">Misc</span>
                                <span className="font-mono text-right">{php(preview.misc)}</span>
                              </div>
                              <div className="flex justify-between font-bold text-sm pt-1 border-t border-[var(--color-border)]">
                                <span className="text-[var(--color-secondary-readable)]">Est. Sem Total</span>
                                <span className="font-mono text-[var(--color-secondary-readable)]">{php(preview.semTotal ?? preview.total)}</span>
                              </div>
                              {preview.enrollment > 0 && (
                                <div className="flex justify-between text-xs text-[var(--color-warning-text)]">
                                  <span>+ Enrollment fee (separate)</span>
                                  <span className="font-mono">{php(preview.enrollment)}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        )
                      })}
                      {sem1 && sem2 && (() => {
                        const p1 = previewCollegeFee(sem1), p2 = previewCollegeFee(sem2)
                        const annualSem = (p1.semTotal ?? p1.total) + (p2.semTotal ?? p2.total)
                        return (
                          <div className="px-4 py-2.5 bg-[var(--color-bg-subtle)]">
                            <div className="flex justify-between">
                              <span className="text-xs text-[var(--color-text-muted)] font-medium">Est. annual sem total ({yr})</span>
                              <span className="text-sm font-bold text-[var(--color-primary-readable)]">{php(annualSem)}</span>
                            </div>
                            {(p1.enrollment + p2.enrollment) > 0 && (
                              <div className="flex justify-between text-[10px] text-[var(--color-warning-text)] mt-0.5">
                                <span>+ Enrollment fees (both sems)</span>
                                <span className="font-mono">{php(p1.enrollment + p2.enrollment)}</span>
                              </div>
                            )}
                          </div>
                        )
                      })()}
                    </div>

                    {/* Desktop: side-by-side semesters — rate-based */}
                    <div className="hidden sm:block overflow-x-auto">
                      <table className="w-full">
                        <thead className="bg-[var(--color-bg-subtle)]">
                          <tr>
                            <th className="px-4 py-2.5 text-left text-xs font-semibold text-[var(--color-text-muted)] uppercase">Semester</th>
                            {COLLEGE_RATE_COLS.map(c => (
                              <th key={c.key} className="px-4 py-2.5 text-left text-xs font-semibold text-[var(--color-text-muted)] uppercase whitespace-nowrap">{c.label}</th>
                            ))}
                            <th className="px-4 py-2.5 text-left text-xs font-semibold text-[var(--color-text-muted)] uppercase whitespace-nowrap">Est. Sem Total</th>
                            {canEdit && <th className="px-4 py-2.5"></th>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--color-border)]">
                          {[{sem: sem1, label:'1st Semester'},{sem: sem2, label:'2nd Semester'}].filter(x=>x.sem).map(({sem, label}) => {
                            const isEditing = editingId === sem.id
                            const cur       = isEditing ? {...sem, ...editBuffer} : sem
                            const preview   = previewCollegeFee(cur)
                            return (
                              <tr key={sem.id} className={`transition ${isEditing ? 'bg-primary/5 dark:bg-primary/10' : 'row-hover'}`}>
                                <td className="px-4 py-3">
                                  <span className="text-xs font-semibold text-[var(--color-secondary-readable)]">{label}</span>
                                </td>
                                {COLLEGE_RATE_COLS.map(col => (
                                  <td key={col.key} className="px-4 py-3">
                                    {isEditing
                                      ? <FeeInput
                                          value={editBuffer[col.key] ?? sem[col.key] ?? 0}
                                          onChange={v => setEditBuffer(b => ({...b, [col.key]: v}))}
                                          noPrefix={col.type === 'units'}
                                        />
                                      : <span className="text-sm font-mono text-[var(--color-text-secondary)]">
                                          {col.type === 'units'
                                            ? <span className="text-[var(--color-text-muted)]">{sem[col.key] ?? 0} <span className="text-xs">units</span></span>
                                            : php(sem[col.key] ?? 0)
                                          }
                                        </span>
                                    }
                                  </td>
                                ))}
                                {/* Estimated sem total — tuition + lab + misc only, enrollment fee excluded */}
                                <td className="px-4 py-3">
                                  <div className={`text-sm font-bold ${isEditing ? 'text-[var(--color-success-text)]' : 'text-[var(--color-secondary-readable)]'}`}>
                                    {php(preview.semTotal ?? preview.total)}
                                  </div>
                                  <div className="text-[10px] text-[var(--color-text-muted)] mt-0.5 space-y-0.5">
                                    <div>T: {php(preview.tuition)}</div>
                                    <div>L: {php(preview.lab)}</div>
                                    <div>M: {php(preview.misc)}</div>
                                    {preview.enrollment > 0 && (
                                      <div className="text-[var(--color-warning-text)]">+Enroll: {php(preview.enrollment)}</div>
                                    )}
                                  </div>
                                </td>
                                {canEdit && <td className="px-4 py-3 text-right">
                                  {!isEditing
                                    ? <button onClick={() => startEdit(sem)} className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 bg-primary/10 text-[var(--color-primary-readable)] dark:bg-primary/20 rounded-lg hover:bg-primary hover:text-[var(--color-primary-contrast)] transition font-medium"><Edit className="w-3 h-3"/>Edit</button>
                                    : <div className="flex items-center gap-2 justify-end">
                                        <button onClick={() => commitEdit(sem.id)} className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 bg-[var(--color-success-solid)] text-[var(--color-success-contrast)] rounded-lg hover:bg-[var(--color-success-solid-hover)] transition font-medium"><Check className="w-3 h-3"/>Save row</button>
                                        <button aria-label="Cancel editing" onClick={cancelEdit} className="p-1.5 text-[var(--color-text-muted)] border border-[var(--color-border)] rounded-lg hover:bg-[var(--color-bg-subtle)] transition"><X className="w-3.5 h-3.5"/></button>
                                      </div>
                                  }
                                </td>}
                              </tr>
                            )
                          })}
                          {/* Annual estimated total row — excludes enrollment fee */}
                          {sem1 && sem2 && (() => {
                            const p1 = previewCollegeFee(sem1)
                            const p2 = previewCollegeFee(sem2)
                            const annualSem    = (p1.semTotal ?? p1.total) + (p2.semTotal ?? p2.total)
                            const annualEnroll = p1.enrollment + p2.enrollment
                            return (
                              <tr className="bg-[var(--color-bg-subtle)]">
                                <td className="px-4 py-2.5 text-xs font-bold text-[var(--color-text-secondary)]" colSpan={COLLEGE_RATE_COLS.length + 1}>
                                  Est. Annual Sem Total ({yr}) <span className="font-normal text-[var(--color-text-muted)]">— tuition + lab + misc only</span>
                                </td>
                                <td className="px-4 py-2.5">
                                  <div className="text-sm font-bold text-[var(--color-primary-readable)]">{php(annualSem)}</div>
                                  {annualEnroll > 0 && (
                                    <div className="text-[10px] text-[var(--color-warning-text)]">+{php(annualEnroll)} enrollment fee</div>
                                  )}
                                </td>
                                {canEdit && <td/>}
                              </tr>
                            )
                          })()}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )
              })}
            </div>
          </AccordionBody>
        </div>
      ))}

      {/* Save footer — editors only */}
      {canEdit && <div className="bg-[var(--color-bg-card)] rounded-2xl shadow-sm border border-[var(--color-border)] px-5 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <p className="text-xs text-[var(--color-text-muted)]">
          {hasChanges
            ? <span className="flex items-center gap-1.5 text-[var(--color-warning-text)]"><AlertCircle className="w-3.5 h-3.5"/> You have unsaved changes</span>
            : 'All fees saved — changes apply to new enrollments only'
          }
        </p>
        <button
          onClick={handleSave}
          disabled={!hasChanges}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl transition shadow-sm
            ${hasChanges
              ? 'bg-[var(--color-action)] text-[var(--color-action-contrast)] hover:bg-[var(--color-action-hover)]'
              : 'bg-[var(--color-bg-subtle)] text-[var(--color-text-muted)] cursor-not-allowed'
            }`}>
          {saved && !hasChanges ? <><Check className="w-4 h-4"/>Up to date</> : <><Save className="w-4 h-4"/>Save All Changes</>}
        </button>
      </div>}

      <TypeToConfirmDialog
        open={canReset && showResetConfirm}
        title={`Reset ${campusFilter} fees?`}
        message="This removes the fees this campus set for itself: Basic Education goes back to the shared fees and College goes back to the shipped rates. Other campuses are not affected. This can't be undone once saved."
        matchText={schoolName}
        matchLabel="school name"
        confirmLabel="Reset this campus"
        onConfirm={handleReset}
        onCancel={() => setShowResetConfirm(false)}
      />
    </div>
  )
}

// The parts of Settings that can hold unsaved edits, named as the warnings show them
const UNSAVED_TAB_LABELS = {
  users: 'Users', schoolInfo: 'School Info', website: 'School Info (website and branding)',
  receipt: 'Receipt & Payment', fees: 'Fee Structure', grades: 'Grade Levels', discounts: 'Discounts',
  schoolYear: 'School Year', frameworks: 'School Year (Basic Ed grading framework)',
  collegeFrameworks: 'School Year (College grading framework)', workflow: 'Workflow Config',
  rolePermissions: 'Role Permissions',
}
// Edits that belong to one campus: switching campus in the header asks first only for these
// (users, school info, website, grading frameworks and role permissions are school-wide and stay)
const CAMPUS_SCOPED_EDITS = ['receipt', 'fees', 'grades', 'discounts', 'schoolYear', 'workflow']

export default function Settings() {
  const { user, staySignedIn } = useAuth()
  // A dashboard card can ask for a tab: navigate('/settings', { state: { tab: 'users' } })
  const location = useLocation()
  const navigate = useNavigate()
  const requestedTab = location.state?.tab
  const { theme, toggleTheme } = useTheme()
  const {
    schoolYears, getCampusSchoolYears, schoolWideSchoolYears, campusSchoolYears, currentYearsByCampus, updateCampusSchoolYears, resetCampusSchoolYears,
    campuses, feeStructure, systemUsers, basicEdGroups,
    schoolBasicEdGroups, getCampusBasicEdGroups, campusGradeLevels, schoolCollegeYearLevels, getProgramYearLevels, getSectionNames,
    updateConfig, resetSection, activeCampuses, currentSchoolYear, getCampusCurrentSchoolYear
  } = useAppConfig()

  // Campus being configured. Accounts without a campus of their own (Technical Admin and the
  // School Owner) pick one in the header Campus menu, and what they see or save here belongs to
  // that campus. Everyone else works on their own campus. Rules: utils/settingsCampus.js.
  const { campusFilter } = useCampusFilter()
  const headerPicksCampus = picksCampusInHeader(user)
  const {
    key: settingsCampusKey,
    name: settingsCampusName,
    needsPick: settingsNeedsCampus,
  } = resolveSettingsCampus(user, campusFilter, activeCampuses)

  const [loading, setLoading] = useState(true)
  const { toasts, addToast, removeToast } = useToast()
  const [syDeptView, setSyDeptView] = useState(() =>
    user?.role === 'program_head' ? 'college' : 'basic_ed'
  )
  const [showAddCampus, setShowAddCampus] = useState(false)
  const [editCampusId, setEditCampusId] = useState(null)       // campus id being edited
  const [campusForm, setCampusForm] = useState({               // shared form for add/edit
    name: '', key: '', address: '', contactNumber: '', email: '',
    hasBasicEd: true, hasCollege: false, collegePrograms: [], newProgram: '',
  })
  // Collapsible sections for School Info tab
  const [infoSections, setInfoSections] = useState({ general: true, branding: false, websiteColors: false, loginPage: false, campuses: false, faq: false, about: false, programs: false, admissions: false })
  // Accordion: opening a card closes the others; clicking the open card closes it.
  const toggleInfoSection = (key) => {
    const opening = !infoSections[key]
    setInfoSections(prev => {
      const next = Object.fromEntries(Object.keys(prev).map(k => [k, false]))
      next[key] = !prev[key]
      return next
    })
    if (opening) {
      // The card that was open above collapses and shifts the layout — once that
      // finishes, make sure the card the user just opened is still on screen.
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      setTimeout(() => {
        document.getElementById(`info-section-${key}`)
          ?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' })
      }, 260)
    }
  }

  // Website content — CMS for school website (stored in localStorage almirene_website_content)
  const [websiteContent, setWebsiteContent] = useState(() => {
    try {
      const saved = getWebsiteContent()
      return {
        schoolName:  saved.schoolName  || DEFAULT_WEBSITE_CONTENT.schoolName,
        referenceNumberPrefix: saved.referenceNumberPrefix || DEFAULT_WEBSITE_CONTENT.referenceNumberPrefix,
        motto:       saved.motto       || DEFAULT_WEBSITE_CONTENT.motto,
        email:       saved.email       || DEFAULT_WEBSITE_CONTENT.email,
        phone:       saved.phone       || DEFAULT_WEBSITE_CONTENT.phone,
        website:     saved.website     || DEFAULT_WEBSITE_CONTENT.website,
        schoolYear:  saved.schoolYear  || DEFAULT_WEBSITE_CONTENT.schoolYear,
        portalLabel: saved.portalLabel || DEFAULT_WEBSITE_CONTENT.portalLabel,
        supportLabel:saved.supportLabel|| DEFAULT_WEBSITE_CONTENT.supportLabel,
        logoUrl:     saved.logoUrl     || DEFAULT_WEBSITE_CONTENT.logoUrl,
        faq:         saved.faq         || DEFAULT_WEBSITE_CONTENT.faq,
        mission:     saved.mission     || DEFAULT_WEBSITE_CONTENT.mission,
        vision:      saved.vision      || DEFAULT_WEBSITE_CONTENT.vision,
        goals:       saved.goals       || DEFAULT_WEBSITE_CONTENT.goals,
        coreValues:  saved.coreValues  || DEFAULT_WEBSITE_CONTENT.coreValues,
        programs:    saved.programs    || DEFAULT_WEBSITE_CONTENT.programs,
        requirements: saved.requirements || DEFAULT_WEBSITE_CONTENT.requirements,
        steps: saved.steps || DEFAULT_WEBSITE_CONTENT.steps,
        // The school's System Colors. Loaded only when saved: unset means "use the defaults", and Save
        // would otherwise write the defaults over colours the school chose.
        ...(saved.primaryColor   ? { primaryColor:   saved.primaryColor }   : {}),
        ...(saved.secondaryColor ? { secondaryColor: saved.secondaryColor } : {}),
        // The website's own colours (Website Colors section); left out until the school picks some
        ...(saved.websiteTheme ? { websiteTheme: saved.websiteTheme } : {}),
      }
    } catch { return { ...DEFAULT_WEBSITE_CONTENT } }
  })
  const [showResetContentConfirm, setShowResetContentConfirm] = useState(false)
  const handleResetWebsiteContent = () => {
    setWebsiteContent({ ...DEFAULT_WEBSITE_CONTENT })
    setShowResetContentConfirm(false)
    addToast?.('School Info reset to defaults. Click "Save" to apply.', 'info')
  }
  const [newFaqQ, setNewFaqQ] = useState('')
  const [newFaqA, setNewFaqA] = useState('')
  const [editFaqId, setEditFaqId] = useState(null)
  const [newGoal, setNewGoal] = useState('')
  const [newValue, setNewValue] = useState('')
  const [editProgramId, setEditProgramId] = useState(null)
  const [showAddProgram, setShowAddProgram] = useState(false)
  const [showAddRequirement, setShowAddRequirement] = useState(false)
  const [showAddStep, setShowAddStep] = useState(false)

  // As last saved, to tell when the website and branding fields have unsaved edits
  const [savedWebsite, setSavedWebsite] = useState(() => websiteContent)

  const saveWebsiteContent = () => {
    // The pickers show the default colour while a colour is unset. If the school set only one of the two,
    // save the other one explicitly too, so both colours are stored and nothing falls back later.
    const chosen = !!(websiteContent.primaryColor || websiteContent.secondaryColor)
    const toSave = chosen
      ? { ...websiteContent,
          primaryColor:   websiteContent.primaryColor   || DEFAULT_WEBSITE_CONTENT.primaryColor,
          secondaryColor: websiteContent.secondaryColor || DEFAULT_WEBSITE_CONTENT.secondaryColor }
      : websiteContent
    if (toSave !== websiteContent) setWebsiteContent(toSave)
    storeWebsiteContent(toSave)
    setSavedWebsite(toSave)
    // Apply brand colors immediately — no refresh needed
    applyTheme({ primaryColor: toSave.primaryColor, secondaryColor: toSave.secondaryColor })
    addToast('Website content saved! Changes applied to the system.', 'success')
  }

  // ── Form Templates state ────────────────────────────────────
  const [formTemplates, setFormTemplates] = useState(() => {
    return getFormTemplates()
  })

  // Default form types + any custom ones the admin added
  // Teacher Forms always has its built-in exports (SF1–SF10). This tab lists only the forms a school
  // adds with its own file; one can replace a built-in export (Replaces built-in form).

  const [customFormTypes, setCustomFormTypes] = useState(() => {
    return getCustomFormTypes()
  })
  // Add / edit a custom form: null = closed; { id?, label, description, kind, listLayout, needsMonth }
  // (id is set when editing an existing form)
  const BLANK_FORM = { label: '', description: '', kind: 'classList', listLayout: 'all', needsMonth: false, replaces: '' }
  const [formDraft, setFormDraft] = useState(null)
  const [removingForm, setRemovingForm] = useState(null)   // custom form id waiting for "Remove?"

  // Campus-only: a template or custom form type saved with a campus belongs to that campus.
  // Ones saved before this (no campus) are shared by every campus until a campus uploads its own.
  const tplCampus = settingsCampusKey || ''
  const ownsRow = (r) => (r.campusKey || '') === tplCampus
  const isSharedRow = (r) => !r.campusKey && !!tplCampus
  const visibleCustomTypes = customFormTypes.filter(t => !tplCampus || ownsRow(t) || isSharedRow(t))
  const TEMPLATE_TYPES = visibleCustomTypes
  // Built-in exports already taken over by another of this campus's forms (one replacement each)
  const replacedBy = (builtIn, exceptId) => visibleCustomTypes.find(t => t.id !== exceptId && normaliseCustomForm(t).replaces === builtIn)
  // The files a campus sees for a form: its own; with none of its own, the shared ones (read-only).
  // A form can have several files, each for some grade levels (SF9 has a version per grade group).
  const templatesOf = (type) => {
    const own = formTemplates.filter(t => t.type === type && ownsRow(t))
    return own.length || !tplCampus ? own : formTemplates.filter(t => t.type === type && !t.campusKey)
  }
  const newTemplateId = () => `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  // Grade levels editor: null = closed; { id, grades }
  const [gradesFor, setGradesFor] = useState(null)
  const templateGradeGroups = (settingsCampusKey ? getCampusBasicEdGroups(settingsCampusKey) : basicEdGroups) || []
  // 'Grade 4, Grade 5' — or a group's name when every grade of it is chosen ('Junior High School')
  const gradeSummary = (grades) => {
    if (!grades.length) return 'All grade levels'
    const parts = []
    const left = new Set(grades)
    for (const g of templateGradeGroups) {
      const opts = g.options || []
      if (opts.length && opts.every(o => left.has(o))) { parts.push(g.label); opts.forEach(o => left.delete(o)) }
    }
    return [...parts, ...grades.filter(g => left.has(g))].join(', ')
  }

  // Add a custom form, or save the settings of one (formDraft.id set). Basic Ed only for now.
  const saveCustomFormType = () => {
    const name = formDraft.label.trim()
    if (!name) { addToast('Please enter a form name', 'error'); return }
    const settings = {
      label: name, description: formDraft.description.trim() || 'Custom form template',
      kind: formDraft.kind, listLayout: formDraft.kind === 'classList' ? formDraft.listLayout : 'all',
      needsMonth: !!formDraft.needsMonth, replaces: formDraft.replaces || '', department: 'basicEd',
    }
    const taken = settings.replaces && replacedBy(settings.replaces, formDraft.id)
    if (taken) { addToast(`"${taken.label}" already replaces ${settings.replaces.toUpperCase()}. Change that form first.`, 'error'); return }
    let updated
    if (formDraft.id) {
      updated = customFormTypes.map(t => (t.id === formDraft.id && ownsRow(t)) ? { ...t, ...settings } : t)
    } else {
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
      if (!slug) { addToast('Use at least one letter or number in the name', 'error'); return }
      // 'sf2', 'e-class-record' … name the built-in forms: a school's form gets its own id
      const id = RESERVED_FORM_IDS.has(slug) ? `school-${slug}` : slug
      if (TEMPLATE_TYPES.find(t => t.id === id)) { addToast('A form with this name already exists', 'error'); return }
      updated = [...customFormTypes, { id, isDefault: false, ...settings, ...(tplCampus ? { campusKey: tplCampus, campus: settingsCampusName } : {}) }]
    }
    setCustomFormTypes(updated)
    saveCustomFormTypes(updated)
    setFormDraft(null)
    addToast(formDraft.id ? `"${name}" updated` : `Form type "${name}" added`, 'success')
  }

  const removeCustomFormType = (formId) => {
    // Only this campus's own form type can be removed here (a shared one belongs to every campus)
    const updated = customFormTypes.filter(t => !(t.id === formId && ownsRow(t)))
    setCustomFormTypes(updated)
    saveCustomFormTypes(updated)
    // Also remove this campus's uploaded template for this type
    const updatedTemplates = formTemplates.filter(t => !(t.type === formId && ownsRow(t)))
    setFormTemplates(updatedTemplates)
    saveFormTemplates(updatedTemplates)
    addToast('Form type removed', 'success')
  }

  // Upload a file for a form. `replaceId` = one of this campus's files to replace: it keeps its grade
  // levels, and its mapping starts again (a new file can be laid out differently). Without it the file
  // is added next to the form's other files, for every grade level until the Tech Admin narrows it.
  const handleTemplateUpload = (templateType, file, replaceId = null) => {
    if (!file) return
    // Templates are filled with ExcelJS, which reads .xlsx only (an old .xls file is one Save As away)
    const problem = templateFileProblem(file)
    if (problem) { addToast(problem, 'error'); return }
    const reader = new FileReader()
    reader.onload = (e) => {
      const upload = {
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type,
        fileData: e.target.result,
        uploadedAt: new Date().toISOString(),
        uploadedBy: user?.name || 'Admin',
      }
      const old = replaceId ? formTemplates.find(t => t.id === replaceId && ownsRow(t)) : null
      // A shared file stays for the other campuses: this campus gets its own copy
      const updated = old
        ? formTemplates.map(t => t === old ? { id: old.id, type: old.type, ...(tplCampus ? { campusKey: tplCampus, campus: settingsCampusName } : {}), gradeLevels: templateGrades(old), ...upload } : t)
        : [...formTemplates, { id: newTemplateId(), type: templateType, ...(tplCampus ? { campusKey: tplCampus, campus: settingsCampusName } : {}), gradeLevels: [], ...upload }]
      try {
        saveFormTemplates(updated)
        setFormTemplates(updated)
        addToast(`Template uploaded: ${file.name}`, 'success')
      } catch {
        addToast('The file could not be saved: browser storage is full.', 'error')
      }
    }
    reader.readAsDataURL(file)
  }

  // Which grade levels one file is for ([] = every grade level)
  const saveTemplateGrades = (id, grades) => {
    const updated = formTemplates.map(t => (t.id === id && ownsRow(t)) ? { ...t, gradeLevels: grades } : t)
    saveFormTemplates(updated)
    setFormTemplates(updated)
    setGradesFor(null)
    addToast(grades.length ? `This file is now used for ${gradeSummary(grades)}.` : 'This file is now used for every grade level.', 'success')
  }

  // Map fields (SF2/SF5): where each value goes on this campus's uploaded template
  const [mapperFor, setMapperFor] = useState(null)        // id of the template file being mapped
  const saveTemplateMapping = (id, mapping) => {
    const updated = formTemplates.map(t => (t.id === id && ownsRow(t)) ? { ...t, mapping, mappedAt: new Date().toISOString(), mappedBy: user?.name || 'Admin' } : t)
    try {
      saveFormTemplates(updated)
      setFormTemplates(updated)
      setMapperFor(null)
      addToast('Mapping saved. Exports of this form now use it.', 'success')
    } catch {
      addToast('The mapping could not be saved: browser storage is full.', 'error')
    }
  }

  const removeTemplate = (id) => {
    const updated = formTemplates.filter(t => !(t.id === id && ownsRow(t)))
    setFormTemplates(updated)
    saveFormTemplates(updated)
    addToast('Template removed', 'success')
  }

  // ── College programs (Settings → Grade Levels), saved for the campus being configured ──
  // Adding a program lists it for this campus (enrollment, Subject Load, Students) and creates empty
  // fee rows for it in Fee Structure so the fees can be filled in. Returns an error text, or null.
  const addCollegeProgram = (name) => {
    const campus = campuses.find(c => c.key === settingsCampusKey)
    if (!campus) return 'Choose a campus first.'
    const current = campus.college?.programs ?? campus.collegePrograms ?? []
    if (current.some(p => p.toLowerCase() === name.toLowerCase())) return `${name} is already offered here.`
    const nextCampuses = campuses.map(c => c.key !== settingsCampusKey ? c : {
      ...c, hasCollege: true, collegePrograms: [...current, name],
      ...(c.college ? { college: { ...c.college, programs: [...(c.college.programs ?? current), name] } } : {}),
    })
    updateConfig('campuses', nextCampuses)
    setEditCampuses(nextCampuses)
    // Empty fee rows: every year level, both semesters (this campus's own rows)
    let nextId = Math.max(CUSTOM_FEE_ID_START, ...feeStructure.map(f => Number(f.id) || 0), ...editFees.map(f => Number(f.id) || 0))
    const rows = getProgramYearLevels(settingsCampusKey, name).flatMap(yearLevel => ['1st', '2nd'].map(semester => ({
      id: ++nextId, program: name, yearLevel, semester,
      tuitionRatePerUnit: 0, labRatePerUnit: 0, typicalUnits: 0, typicalLabUnits: 0, enrollment: 0, misc: 0,
      campus: settingsCampusName,
    })))
    updateConfig('feeStructure', [...rows, ...feeStructure])
    setEditFees(prev => [...rows, ...prev])
    addToast(`${name} added to ${settingsCampusName}. Set its fees in Fee Structure.`, 'success')
    return null
  }

  // Saves this campus's Basic Ed levels and the year levels of the programs edited. Year levels are per
  // program. A new year level gets empty fee rows (both semesters) for that program only, so its fees
  // can be set in Fee Structure. `editedYears` / `previousYears`: { [program]: [years] }.
  const saveGradeLevels = (groups, editedYears = {}, previousYears = {}, sections = {}, capacity = {}, defaultCapacity = null) => {
    const entry = campusGradeLevels?.[settingsCampusKey] || {}
    const nextGradeLevels = { ...campusGradeLevels, [settingsCampusKey]: {
      ...entry, basicEdGroups: groups, programYears: { ...(entry.programYears || {}), ...editedYears }, sections,
      capacity, defaultCapacity: defaultCapacity ?? undefined,   // seats per section, per level and the campus default
    } }
    updateConfig('campusGradeLevels', nextGradeLevels)
    // New seats or names → re-cut this campus's sections now, so e-Class Record follows without a Subject Load visit
    const campusObj = campuses.find(c => c.key === settingsCampusKey)
    if (campusObj) refreshCampusSections({
      campus: campusObj, schoolYear: getCampusCurrentSchoolYear(settingsCampusKey),
      campusGradeLevels: nextGradeLevels, schoolWideYearLevels: schoolCollegeYearLevels,
    })
    const have = (f, program, yearLevel, semester) =>
      f.program === program && f.yearLevel === yearLevel && f.semester === semester && f.campus === settingsCampusName
    const all = [...feeStructure, ...editFees]
    let nextId = Math.max(CUSTOM_FEE_ID_START, ...all.map(f => Number(f.id) || 0))
    const rows = Object.keys(editedYears).flatMap(program =>
      editedYears[program].filter(y => !(previousYears[program] || []).includes(y)).flatMap(yearLevel => ['1st', '2nd']
        .filter(semester => !all.some(f => have(f, program, yearLevel, semester)))
        .map(semester => ({
          id: ++nextId, program, yearLevel, semester,
          tuitionRatePerUnit: 0, labRatePerUnit: 0, typicalUnits: 0, typicalLabUnits: 0, enrollment: 0, misc: 0,
          campus: settingsCampusName,
        }))))
    if (!rows.length) return
    updateConfig('feeStructure', [...rows, ...feeStructure])
    setEditFees(prev => [...rows, ...prev])
  }

  const removeCollegeProgram = (name) => {
    const campus = campuses.find(c => c.key === settingsCampusKey)
    if (!campus) return 'Choose a campus first.'
    const nextCampuses = campuses.map(c => c.key !== settingsCampusKey ? c : {
      ...c, collegePrograms: (c.college?.programs ?? c.collegePrograms ?? []).filter(p => p !== name),
      ...(c.college ? { college: { ...c.college, programs: (c.college.programs ?? []).filter(p => p !== name) } } : {}),
    })
    updateConfig('campuses', nextCampuses)
    setEditCampuses(nextCampuses)
    // Drop the program's own year-level list too
    const entry = campusGradeLevels?.[settingsCampusKey]
    if (entry?.programYears?.[name]) {
      const { [name]: _gone, ...rest } = entry.programYears
      updateConfig('campusGradeLevels', { ...campusGradeLevels, [settingsCampusKey]: { ...entry, programYears: rest } })
    }
    addToast(`${name} removed from ${settingsCampusName}.`, 'success')
    return null
  }

  useEffect(() => {
    const t = setTimeout(() => setLoading(false), 150)
    return () => clearTimeout(t)
  }, [])

  const [activeTab, setActiveTab] = useState(() => {
    // Restore last active tab from sessionStorage (survives refresh)
    const saved = sessionStorage.getItem('almirene_settings_tab')
    const perms = getUserPermissions(user)
    const availTabs = perms.tabs || []
    // A tab asked for by a dashboard card wins, if this user has it
    if (requestedTab && availTabs.includes(requestedTab)) return requestedTab
    // Use saved tab if it's still available for this user
    if (saved && availTabs.includes(saved)) return saved
    // Otherwise pick first available
    if (availTabs.includes('users')) return 'users'
    if (availTabs.includes('fees')) return 'fees'
    if (availTabs.includes('schoolYear')) return 'schoolYear'
    return availTabs[0] || 'users'
  })

  // Save active tab to sessionStorage whenever it changes
  useEffect(() => {
    sessionStorage.setItem('almirene_settings_tab', activeTab)
  }, [activeTab])

  // ── Unsaved changes: ask before leaving ─────────────────────────────
  // A tab with edits not saved yet is "dirty". Switching tabs, following an in-app link (sidebar,
  // header) or closing / refreshing the page first asks "Leave without saving?". Leaving throws the
  // edits away, so coming back shows what is saved. (The app uses BrowserRouter, where React
  // Router's useBlocker is not available, so in-app links are caught here instead.)
  const dirtyTabsRef = useRef({})
  // Unsaved tabs are also listed for the sign-out warning ("Settings → Fee Structure has changes…")
  const reportDirty = useCallback((tab, dirty) => {
    dirtyTabsRef.current = { ...dirtyTabsRef.current, [tab]: !!dirty }
    if (dirty) markUnsaved(`settings:${tab}`, `Settings → ${UNSAVED_TAB_LABELS[tab] || tab}`)
    else clearUnsaved(`settings:${tab}`)
  }, [])
  useEffect(() => () => clearUnsavedStartingWith('settings:'), [])
  const dirtyTab = (reason) => Object.keys(dirtyTabsRef.current)
    .find(t => dirtyTabsRef.current[t] && (reason !== 'campus' || CAMPUS_SCOPED_EDITS.includes(t))) || null
  // Tabs that keep their draft inside themselves are thrown away by opening them afresh
  const [resetKey, setResetKey] = useState(0)
  const [leaveAsk, setLeaveAsk] = useState(null)       // { tab, go } while asking
  const discardTab = (tab) => {
    if (tab === 'fees')       setEditFees(buildEditFees())
    if (tab === 'users')      setEditUsers(systemUsers)
    if (tab === 'schoolInfo') setEditCampuses(campuses)
    if (tab === 'receipt')    reloadCampusSettings()
    if (tab === 'website')    setWebsiteContent(savedWebsite)
    if (tab === 'frameworks') setEditFrameworks(getGradingFrameworks())
    if (tab === 'collegeFrameworks') setEditCollegeFrameworks(getCollegeGradingFrameworks())
    if (tab === 'discounts')  setDiscounts(loadCampusCfg(settingsCampusName).discounts || DEFAULT_DISCOUNTS)
    if (['schoolYear', 'discounts', 'workflow', 'rolePermissions'].includes(tab)) setResetKey(k => k + 1)
    // 'grades': Grade Levels keeps its own draft, which goes when the tab closes
    dirtyTabsRef.current = { ...dirtyTabsRef.current, [tab]: false }
    clearUnsaved(`settings:${tab}`)
  }
  const askBeforeLeaving = (go, reason) => {
    const tab = dirtyTab(reason)
    if (!tab) { go(); return }
    setLeaveAsk({ tab, go: () => { discardTab(tab); go() } })
  }
  const requestTab = (next) => { if (next !== activeTab) askBeforeLeaving(() => setActiveTab(next)) }


  // In-app links (sidebar, header), the campus switch in the header, and closing / refreshing the page
  useLeaveGuard((reason) => dirtyTab(reason), askBeforeLeaving)

  // The card's request is used once: clear it so a refresh (F5) keeps the tab you moved to
  useEffect(() => {
    if (requestedTab) navigate(location.pathname, { replace: true, state: null })
  }, [requestedTab, navigate, location.pathname])

  // Local editable copies — committed to context on Save
  const [confirmDialog, setConfirmDialog] = useState(null)
  const [editFrameworks, setEditFrameworks] = useState(() => getGradingFrameworks())
  // The framework tab last opened is remembered (per browser) so Settings reopens where the admin left off
  const [activeFrameworkId, setActiveFrameworkId] = useState(() => readSavedFrameworkId(FW_ACTIVE_KEY_BASIC, getGradingFrameworks()))
  const [frameworksSaved, setFrameworksSaved] = useState(false)
  const [showAddFramework, setShowAddFramework] = useState(false)
  // "Duplicate as New Framework" asks for the copy's name in a dialog (a dialog, not a browser prompt)
  const [dupFramework, setDupFramework] = useState({ open: false, kind: null })   // kind: 'basic' | 'college'
  const [newFwLabel, setNewFwLabel] = useState('')
  const [newFwComponents, setNewFwComponents] = useState([{ label: 'Written Works' }, { label: 'Performance Tasks' }, { label: 'Quarterly Assessment' }])
  const [newFwGroups, setNewFwGroups] = useState([])
  const [editCollegeFrameworks, setEditCollegeFrameworks] = useState(() => getCollegeGradingFrameworks())
  const [activeCollegeFrameworkId, setActiveCollegeFrameworkId] = useState(() => readSavedFrameworkId(FW_ACTIVE_KEY_COLLEGE, getCollegeGradingFrameworks()))
  useEffect(() => { try { if (activeFrameworkId) localStorage.setItem(FW_ACTIVE_KEY_BASIC, activeFrameworkId) } catch { /* storage unavailable */ } }, [activeFrameworkId])
  useEffect(() => { try { if (activeCollegeFrameworkId) localStorage.setItem(FW_ACTIVE_KEY_COLLEGE, activeCollegeFrameworkId) } catch { /* storage unavailable */ } }, [activeCollegeFrameworkId])

  // Duplicate as New Framework: the framework being copied, and the copy made once a name is given
  const dupSource = dupFramework.kind === 'college'
    ? (editCollegeFrameworks.find(f => f.id === activeCollegeFrameworkId) || editCollegeFrameworks[0])
    : (editFrameworks.find(f => f.id === activeFrameworkId) || editFrameworks[0])
  const duplicateFramework = (label) => {
    if (!dupSource) return
    const id = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') + '_' + Date.now().toString(36)
    if (dupFramework.kind === 'college') {
      const copy = {
        ...dupSource, id, label,
        components: dupSource.components.map(c => ({ ...c })),
        scale: dupSource.scale.map(r => ({ ...r })),
      }
      setEditCollegeFrameworks(prev => [...prev, copy])
      setActiveCollegeFrameworkId(id)
    } else {
      const copy = {
        ...dupSource, id, label,
        subjectGroups: dupSource.subjectGroups.map(g => ({ ...g, weights: { ...g.weights } })),
      }
      setEditFrameworks(prev => [...prev, copy])
      setActiveFrameworkId(id)
    }
    setDupFramework({ open: false, kind: null })
    addToast('Framework duplicated — edit weights below, then Save', 'info')
  }
  const [collegeFrameworksSaved, setCollegeFrameworksSaved] = useState(false)
  const [showAddCollegeFramework, setShowAddCollegeFramework] = useState(false)
  const [newCfLabel, setNewCfLabel] = useState('')
  const [newCfComponents, setNewCfComponents] = useState([{ label: 'Prelim', weight: 30 }, { label: 'Midterm', weight: 30 }, { label: 'Finals', weight: 40 }])
  const [newCfScale, setNewCfScale] = useState([])
  const [editCampuses,    setEditCampuses]    = useState(() => campuses)
  // The fee draft built from what is saved (also used to throw away unsaved edits)
  const buildEditFees = () => {
    const allSaved = feeStructure || []
    // Rows a campus made for itself (id from CUSTOM_FEE_ID_START up) are kept as they are
    const customRows = allSaved.filter(f => f.id >= CUSTOM_FEE_ID_START && (f.gradeLevel || f.program) && f.campus && f.campus !== 'all')
    const saved = allSaved.filter(f => !(f.id >= CUSTOM_FEE_ID_START))
    // Stale if: has flat BS entries without semester, or missing new entries
    const hasStale =
      saved.some(f => f.gradeLevel?.startsWith('BS') && !f.semester) ||
      saved.length < DEFAULT_FEE_STRUCTURE.length

    // Build safe map: only allow saved entry to override if structures match
    const savedMap = hasStale ? {} : Object.fromEntries(
      saved
        .filter(sf => {
          const def = DEFAULT_FEE_STRUCTURE.find(d => d.id === sf.id)
          return def && !(!sf.semester && def.semester) // block flat→semester collisions
        })
        .map(f => [f.id, f])
    )
    const shipped = DEFAULT_FEE_STRUCTURE.map(f => {
      const sv = savedMap[f.id] || {}
      return {
        ...f, ...sv,
        tuition:    sv.tuition    ?? sv.tuitionFee    ?? f.tuition    ?? 0,
        enrollment: sv.enrollment ?? sv.enrollmentFee ?? f.enrollment ?? 0,
        misc:       sv.misc       ?? sv.miscFee       ?? f.misc       ?? 0,
        lab:        sv.lab        ?? f.lab   ?? 0,
        books:      sv.books      ?? f.books ?? 0,
        other:      sv.other      ?? f.other ?? 0,
      }
    })
    return [...customRows, ...shipped]
  }
  const [editFees, setEditFees] = useState(buildEditFees)
  const [editUsers,       setEditUsers]       = useState(() => systemUsers)
  const [cashierName,     setCashierName]     = useState(() => {
    try {
      // Load campus-scoped cashier name
      return loadCampusCfg(settingsCampusName).cashierName || ''
    } catch { return '' }
  })
  const [cashierSaved,    setCashierSaved]    = useState(false)
  // Minimum down payment (campus-scoped, default ₱500) — kept as a string so the
  // field can be cleared while typing
  const [minPayment,      setMinPayment]      = useState(() => {
    try {
      const n = Number(loadCampusCfg(settingsCampusName).minimumPayment)
      return String(Number.isFinite(n) && n > 0 ? n : DEFAULT_MINIMUM_PAYMENT)
    } catch { return String(DEFAULT_MINIMUM_PAYMENT) }
  })
  const [minPaymentError, setMinPaymentError] = useState('')
  // Which payments the minimum applies to (campus-scoped): 'first' | 'every' | 'none'
  const [minRule,         setMinRule]         = useState(() => getMinimumPaymentRule(settingsCampusName))
  // Payment due-date policy (campus-scoped): 'exam' = next exam on the school calendar, 'fixed' = one date
  const [duePolicy,       setDuePolicy]       = useState(() => getDueDatePolicy(settingsCampusName))
  const [dueError,        setDueError]        = useState('')
  // Receipt & Payment has edits not saved yet (Settings asks before leaving the tab)
  const [receiptDirty, setReceiptDirty] = useState(false)
  const markReceiptEdited = () => { setCashierSaved(false); setReceiptDirty(true) }
  const patchDuePolicy = (patch) => { setDuePolicy(p => ({ ...p, ...patch })); markReceiptEdited(); setDueError('') }
  // Due-date extension settings (campus-scoped): what Payments -> Extend Due Date offers (Step 6.4).
  // Edited without "Other (specify)", which is always added back last when saving.
  const loadExtDraft = (campus) => {
    const p = getExtensionPolicy(campus)
    return { warnAfterDays: p.warnAfterDays, quickDays: [...p.quickDays], reasons: p.reasons.filter(r => r.value !== EXTENSION_OTHER_REASON.value) }
  }
  const [extDraft,        setExtDraft]        = useState(() => loadExtDraft(settingsCampusName))
  const [extError,        setExtError]        = useState('')
  const patchExt = (patch) => { setExtDraft(p => ({ ...p, ...patch })); markReceiptEdited(); setExtError('') }
  const [discounts,       setDiscounts]       = useState(() => {
    try {
      // Load campus-scoped discounts — each campus manages their own
      const campusCfg = loadCampusCfg(settingsCampusName)
      return campusCfg.discounts || DEFAULT_DISCOUNTS
    } catch { return DEFAULT_DISCOUNTS }
  })
  const [savedSection,    setSavedSection]    = useState(null)

  // Switching campus reloads the campus-scoped settings (receipt, payment, discounts) for that campus.
  // Also used to throw away unsaved Receipt & Payment edits.
  const reloadCampusSettings = () => {
    if (!settingsCampusName) return
    const cfg = loadCampusCfg(settingsCampusName)
    const n = Number(cfg.minimumPayment)
    setCashierName(cfg.cashierName || '')
    setMinPayment(String(Number.isFinite(n) && n > 0 ? n : DEFAULT_MINIMUM_PAYMENT))
    setMinRule(getMinimumPaymentRule(settingsCampusName))
    setDuePolicy(getDueDatePolicy(settingsCampusName))
    setExtDraft(loadExtDraft(settingsCampusName))
    setDiscounts(cfg.discounts || DEFAULT_DISCOUNTS)
    setCashierSaved(false); setMinPaymentError(''); setDueError(''); setExtError('')
    setReceiptDirty(false)
  }
  useEffect(reloadCampusSettings, [settingsCampusName]) // eslint-disable-line react-hooks/exhaustive-deps

  // Drafts kept in this page: dirty while they differ from what is saved
  // (compared by content: a save can hand back an equal list that is a different object)
  const sameContent = (a, b) => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
  useEffect(() => { reportDirty('users', !sameContent(editUsers, systemUsers)) }, [editUsers, systemUsers, reportDirty])
  useEffect(() => { reportDirty('schoolInfo', !sameContent(editCampuses, campuses)) }, [editCampuses, campuses, reportDirty])
  useEffect(() => { reportDirty('receipt', receiptDirty) }, [receiptDirty, reportDirty])
  useEffect(() => { reportDirty('website', !sameContent(websiteContent, savedWebsite)) }, [websiteContent, savedWebsite, reportDirty])
  // Grading frameworks: compared with what is stored; re-checked after a save ("Saved!" flag)
  useEffect(() => { reportDirty('frameworks', !sameContent(editFrameworks, getGradingFrameworks())) }, [editFrameworks, frameworksSaved, reportDirty])
  useEffect(() => { reportDirty('collegeFrameworks', !sameContent(editCollegeFrameworks, getCollegeGradingFrameworks())) }, [editCollegeFrameworks, collegeFrameworksSaved, reportDirty])

  const saveSection = (section, value) => {
    updateConfig(section, value)
    setSavedSection(section)
    setTimeout(() => setSavedSection(null), 2000)
  }


  // Tab configuration — filtered by user's permissions
  const isAccounting = user?.role === 'accounting'
  const userPerms = getUserPermissions(user)
  const userTabs = userPerms.tabs || []

  const allTabs = [
    { id: 'users',         label: 'Users',            icon: Users },
    { id: 'schoolInfo',    label: 'School Info',       icon: School },
    { id: 'formTemplates', label: 'Form Templates',    icon: FileText },
    { id: 'schoolYear',    label: 'School Year',       icon: Calendar },
    { id: 'grades',        label: 'Grade Levels',      icon: GraduationCap },
    { id: 'fees',          label: 'Fee Structure',     icon: DollarSign },
    { id: 'discounts',     label: 'Discounts',         icon: Tag },
    { id: 'receipt',       label: 'Receipt & Payment',  icon: Receipt },
    { id: 'workflow',      label: 'Workflow Config',   icon: GitBranch },
    { id: 'rolePermissions', label: 'Role Permissions', icon: Shield },
  ]
  // Alphabetical by the label shown
  const tabs = allTabs
    .filter(t => userTabs.includes(t.id))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }))

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('en-PH', {
      style: 'currency',
      currency: 'PHP',
      minimumFractionDigits: 0
    }).format(amount)
  }

  if (loading) return <PageSkeleton title="Settings" />

  // Tabs whose settings belong to one campus. The rest are saved once for the whole school.
  const CAMPUS_SCOPED_TABS = ['discounts', 'fees', 'formTemplates', 'grades', 'receipt', 'schoolYear', 'users', 'workflow']

  // The Technical Admin and the School Owner must choose a campus before opening any setting, so
  // a change never lands on a campus they did not mean.
  if (settingsNeedsCampus) {
    return (
      <div className="animate-fade-in">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-[var(--color-text-primary)] mb-1">Settings</h1>
          <p className="text-[var(--color-text-secondary)]">Manage system configuration and preferences</p>
        </div>
        <div className="max-w-xl bg-[var(--color-bg-card)] rounded-2xl border border-[var(--color-border)] p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 bg-primary/10 rounded-xl flex items-center justify-center shrink-0">
              <School className="w-5 h-5 text-[var(--color-primary-readable)]" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[var(--color-text-primary)]">Select a campus first</h2>
              <p className="text-sm text-[var(--color-text-muted)] mt-1">
                Settings are kept per campus. Choose a campus from the Campus menu at the top of the page. Nothing you change there will reach the other campuses.
              </p>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="animate-fade-in">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-[var(--color-text-primary)] mb-1">
          {isAccounting ? 'Accounting Settings' : 'Settings'}
        </h1>
        <p className="text-[var(--color-text-secondary)]">
          Manage system configuration and preferences
        </p>
      </div>

      {/* Which campus a Technical Admin or School Owner is on, and whether this tab is campus-only */}
      {headerPicksCampus && (
        <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)]">
          {activeTab === 'fees' && !canEditFees(user) ? (
            <p className="text-sm text-[var(--color-text-secondary)]">
              Viewing <strong className="text-[var(--color-text-primary)]">{settingsCampusName}</strong>. This tab is view only for your account.
            </p>
          ) : (
            <p className="text-sm text-[var(--color-text-secondary)]">
              Configuring <strong className="text-[var(--color-text-primary)]">{settingsCampusName}</strong>.{' '}
              {CAMPUS_SCOPED_TABS.includes(activeTab)
                ? 'What you change on this tab applies to this campus only.'
                : 'This tab is school-wide: what you change here applies to every campus.'}
            </p>
          )}
        </div>
      )}

      {/* Tabs */}
      <div className="bg-[var(--color-bg-card)] rounded-lg shadow-lg mb-6">
        <SlidingTabs size="lg" tabs={tabs} value={activeTab} onChange={requestTab} ariaLabel="Settings sections" />
      </div>

      {/* Tab Content */}
      <div className="space-y-6">


        {/* School Year Tab */}
        {activeTab === 'schoolYear' && (() => {
          const role = user?.role
          const canSeeBoth = role === 'technical_admin'
          const visibleDept = (role === 'principal_basic' || role === 'registrar_basic') ? 'basic_ed'
                             : (role === 'program_head' || role === 'registrar_college') ? 'college'
                             : syDeptView
          // Grading frameworks are department-specific settings, not a single
          // combined panel — a Basic Ed principal/registrar shouldn't see (or
          // be able to touch) College's Prelim/Midterm/Finals weights, and
          // vice versa. Only technical_admin sees both.
          const canManageBasicEd = role === 'technical_admin' || role === 'principal_basic' || role === 'registrar_basic'
          const canManageCollege = role === 'technical_admin' || role === 'program_head' || role === 'registrar_college'

          return (
          <>
          <SchoolYearTab
            key={`${settingsCampusKey}-${resetKey}`}
            onDirtyChange={(d) => reportDirty('schoolYear', d)}
            campusKey={settingsCampusKey}
            campusName={settingsCampusName}
            years={getCampusSchoolYears(settingsCampusKey)}   // read for THIS campus directly, not the context's working campus (which updates one render later)
            hasOwnList={!!campusSchoolYears?.[settingsCampusKey]?.length}
            schoolWideYears={schoolWideSchoolYears}
            currentYearsByCampus={currentYearsByCampus}
            canSeeBoth={canSeeBoth}
            visibleDept={visibleDept}
            onDeptChange={setSyDeptView}
            onSave={(list) => updateCampusSchoolYears(settingsCampusKey, list)}
            onReset={() => {
              resetCampusSchoolYears(settingsCampusKey)
              addToast(`${settingsCampusName} now uses the school-wide school years.`, 'success')
            }}
            addToast={addToast}
          />

          {(canManageBasicEd || canManageCollege) && (() => {
            const activeFramework = editFrameworks.find(f => f.id === activeFrameworkId) || editFrameworks[0]
            const activeCollegeFramework = editCollegeFrameworks.find(f => f.id === activeCollegeFrameworkId) || editCollegeFrameworks[0]
            // A framework used by a school year that has started (any campus) is view-only
            // (utils/schoolYearLock.js). Changes go into a duplicate assigned to a future year.
            const inUse = frameworksInUse({ campuses, schoolWideYears: schoolWideSchoolYears, campusSchoolYears })
            const basicLockedBy   = activeFramework ? inUse.basic[activeFramework.id] : null
            const collegeLockedBy = activeCollegeFramework ? inUse.college[activeCollegeFramework.id] : null
            const lockNotice = () => (
              <div className="flex items-start gap-2 p-3 mb-4 rounded-xl border border-[var(--color-warning-border)] bg-[var(--color-warning-light)] text-xs text-[var(--color-warning-text)]">
                <Lock className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span>
                  <strong>View only.</strong> A school year that has started uses this framework, so it can't be edited or deleted.
                  To change it, use Duplicate as New Framework and assign the copy to a future school year.
                </span>
              </div>
            )

            const updateFramework = (updater) => {
              setEditFrameworks(prev => prev.map(f => f.id === activeFramework.id ? updater({ ...f, subjectGroups: f.subjectGroups.map(g => ({ ...g, weights: { ...g.weights } })) }) : f))
            }
            const updateGroupWeight = (groupId, compKey, value) => {
              updateFramework(f => ({
                ...f,
                subjectGroups: f.subjectGroups.map(g => g.id === groupId
                  ? { ...g, weights: { ...g.weights, [compKey]: value === '' ? 0 : Number(value) / 100 } }
                  : g),
              }))
            }
            const weightSum = (group) => Object.values(group.weights).reduce((s, w) => s + (w || 0), 0)

            return (
            <>
            {canManageBasicEd && activeFramework && (
            <div className="bg-[var(--color-bg-card)] rounded-2xl shadow-sm p-6 border border-[var(--color-border)] mt-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-xl font-bold text-[var(--color-text-primary)]">Grading Frameworks</h2>
                  <p className="text-sm text-[var(--color-text-muted)] mt-1">
                    Fully configurable — component names, per-subject weights, and whether transmutation
                    is even used at all. When DepEd revises grading again (including their stated plan to
                    drop transmutation entirely for zero-based grading), duplicate a framework and edit it
                    here — no code changes needed.
                  </p>
                </div>
                <div className="flex gap-2 self-start">
                  <button onClick={() => {
                    setNewFwLabel('')
                    setNewFwComponents([{ label: 'Written Works' }, { label: 'Performance Tasks' }, { label: 'Quarterly Assessment' }])
                    setNewFwGroups(activeFramework.subjectGroups.map(g => ({ label: g.label })))
                    setShowAddFramework(true)
                  }} className="px-3 py-1.5 text-xs font-medium border border-[var(--color-border)] rounded-lg hover:bg-[var(--color-bg-subtle)] transition flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5" /> Add Framework
                  </button>
                  <button onClick={() => setDupFramework({ open: true, kind: 'basic' })} className="px-3 py-1.5 text-xs font-medium border border-[var(--color-border)] rounded-lg hover:bg-[var(--color-bg-subtle)] transition flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5" /> Duplicate as New Framework
                  </button>
                </div>
              </div>

              {/* Framework tabs */}
              <div className="flex flex-wrap gap-2 mb-5 border-b border-[var(--color-border)] pb-3">
                {editFrameworks.map(f => (
                  <button key={f.id} onClick={() => setActiveFrameworkId(f.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition ${
                      activeFrameworkId === f.id ? 'is-selected' : 'border border-[var(--color-border)] hover:bg-[var(--color-bg-subtle)] text-[var(--color-text-secondary)]'
                    }`}>
                    {f.label}
                  </button>
                ))}
              </div>

              {basicLockedBy && lockNotice()}

              <fieldset disabled={!!basicLockedBy} className="min-w-0 border-0 p-0 m-0 disabled:opacity-70">
              {/* Label + delete */}
              <div className="flex items-center gap-3 mb-4">
                <input value={activeFramework.label}
                  onChange={e => updateFramework(f => ({ ...f, label: e.target.value }))}
                  className="flex-1 px-3 py-2 text-sm font-semibold border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary" />
                {editFrameworks.length > 1 && !basicLockedBy && (
                  <button onClick={() => setConfirmDialog({
                    title: 'Delete Grading Framework?',
                    message: `Delete "${activeFramework.label}"? School years using it will need to be reassigned.`,
                    danger: true,
                    confirmLabel: 'Delete',
                    onConfirm: () => {
                      setEditFrameworks(prev => prev.filter(f => f.id !== activeFramework.id))
                      setActiveFrameworkId(editFrameworks.find(f => f.id !== activeFramework.id)?.id)
                    },
                  })} className="icon-btn-ghost text-[var(--color-error-text)]" title="Delete framework">
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Components list */}
              <div className="mb-4">
                <p className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wider mb-2">
                  Components: {activeFramework.components.map(c => c.label).join(' · ')}
                </p>
                {activeFramework.components.some(c => c.subcomponents?.length) && (
                  <p className="text-[10px] text-[var(--color-text-muted)]">
                    Note: sub-assessment splits (e.g. Summative Test 1/2 + Term Exam within Examinations)
                    are set per-component and shared across subject groups, with the exception of any
                    group already configured with its own override (e.g. SHS Field Exposure — Term Exam
                    only). Editing those isn't available in this screen yet.
                  </p>
                )}
              </div>

              {/* Weight editor per subject group */}
              <div className="max-h-96 overflow-y-auto border border-[var(--color-border)] rounded-xl mb-2">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-[var(--color-bg-subtle)]">
                    <tr>
                      <th className="text-left px-3 py-2 text-xs font-semibold text-[var(--color-text-muted)]">Subject Group</th>
                      {activeFramework.components.map(c => (
                        <th key={c.key} className="text-center px-3 py-2 text-xs font-semibold text-[var(--color-text-muted)]">{c.label} %</th>
                      ))}
                      <th className="text-center px-3 py-2 text-xs font-semibold text-[var(--color-text-muted)]">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeFramework.subjectGroups.map(group => {
                      const sum = weightSum(group)
                      const sumOff = Math.abs(sum - 1) > 0.001
                      return (
                        <tr key={group.id} className="border-t border-[var(--color-border)]">
                          <td className="px-3 py-2 text-[var(--color-text-secondary)]">{group.label}</td>
                          {activeFramework.components.map(c => (
                            <td key={c.key} className="px-3 py-1.5 text-center">
                              <input type="number" step="1" min="0" max="100"
                                value={group.weights[c.key] != null ? Math.round(group.weights[c.key] * 100) : ''}
                                placeholder="—"
                                onChange={e => updateGroupWeight(group.id, c.key, e.target.value)}
                                className="w-16 px-2 py-1 text-sm text-center border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary" />
                            </td>
                          ))}
                          <td className={`px-3 py-1.5 text-center text-xs font-mono ${sumOff ? 'text-[var(--color-error-text)] font-bold' : 'text-[var(--color-text-muted)]'}`}>
                            {Math.round(sum * 100)}%
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <p className="text-[10px] text-[var(--color-text-muted)] mb-4">Each row's weights should total 100% — rows shown in red don't. Leave a component blank (—) if that subject group doesn't use it.</p>

              {/* Transmutation toggle + table */}
              <div className="border-t border-[var(--color-border)] pt-4">
                <label className="flex items-center gap-3 mb-3 cursor-pointer">
                  <input type="checkbox" checked={activeFramework.useTransmutation !== false}
                    onChange={e => updateFramework(f => ({ ...f, useTransmutation: e.target.checked }))}
                    className="w-4 h-4 rounded border-[var(--color-border)] text-[var(--color-primary-readable)] focus:ring-primary" />
                  <span className="text-sm font-semibold text-[var(--color-text-primary)]">Use Transmutation Table</span>
                </label>

                {activeFramework.useTransmutation === false ? (
                  <div className="flex items-start gap-2 p-3 bg-[var(--color-info-light)] border border-[var(--color-info-border)] rounded-xl text-xs text-[var(--color-info-text)]">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    Zero-based grading — the computed Initial Grade IS the Final Grade, rounded to the
                    nearest whole number. No lookup table used. This is DepEd's stated direction for a
                    future school year; flip this on when they confirm it.
                  </div>
                ) : (
                  <>
                    <div className="flex items-start gap-2 p-3 mb-3 bg-[var(--color-warning-light)] border border-[var(--color-warning-border)] rounded-xl text-xs text-[var(--color-warning-text)]">
                      <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                      <span>
                        Empty uses the verified DepEd 8, s.2015 default table. If this framework's DepEd
                        order has its own "adjusted" table (e.g. DO 015, s.2026's SY 2026-2027 transitional
                        table), enter its exact rows from the official annex here — don't guess at the
                        breakpoints, grade cutoffs are too high-stakes.
                      </span>
                    </div>
                    <div className="max-h-64 overflow-y-auto border border-[var(--color-border)] rounded-xl">
                      <table className="w-full text-sm">
                        <thead className="sticky top-0 bg-[var(--color-bg-subtle)]">
                          <tr>
                            <th className="text-left px-3 py-2 text-xs font-semibold text-[var(--color-text-muted)]">Min Initial</th>
                            <th className="text-left px-3 py-2 text-xs font-semibold text-[var(--color-text-muted)]">Max Initial</th>
                            <th className="text-left px-3 py-2 text-xs font-semibold text-[var(--color-text-muted)]">Transmuted Grade</th>
                            <th className="px-3 py-2"></th>
                          </tr>
                        </thead>
                        <tbody>
                          {(activeFramework.transmutationTable || DEFAULT_TRANSMUTATION_TABLE).map((row, idx) => (
                            <tr key={idx} className="border-t border-[var(--color-border)]">
                              {[0, 1, 2].map(col => (
                                <td key={col} className="px-3 py-1.5">
                                  <input type="number" step={col === 2 ? '1' : '0.01'} value={row[col]}
                                    onChange={e => updateFramework(f => {
                                      const table = (f.transmutationTable || DEFAULT_TRANSMUTATION_TABLE).map(r => [...r])
                                      table[idx][col] = Number(e.target.value)
                                      return { ...f, transmutationTable: table }
                                    })}
                                    className="w-24 px-2 py-1 text-sm border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary" />
                                </td>
                              ))}
                              <td className="px-3 py-1.5">
                                <button onClick={() => updateFramework(f => ({
                                  ...f, transmutationTable: (f.transmutationTable || DEFAULT_TRANSMUTATION_TABLE).filter((_, i) => i !== idx),
                                }))} className="icon-btn-ghost" title="Remove row">
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="flex gap-2 mt-3">
                      <button onClick={() => updateFramework(f => ({
                        ...f, transmutationTable: [...(f.transmutationTable || DEFAULT_TRANSMUTATION_TABLE), [0, 0, 60]],
                      }))} className="px-3 py-1.5 text-xs font-medium border border-[var(--color-border)] rounded-lg hover:bg-[var(--color-bg-subtle)] transition flex items-center gap-1.5">
                        <Plus className="w-3.5 h-3.5" /> Add Row
                      </button>
                      <button onClick={() => { updateFramework(f => ({ ...f, transmutationTable: null })); addToast('Reset to DepEd 8, s.2015 default table', 'info') }}
                        className="px-3 py-1.5 text-xs font-medium border border-[var(--color-border)] rounded-lg hover:bg-[var(--color-bg-subtle)] transition">
                        Reset to DepEd Default
                      </button>
                    </div>
                  </>
                )}
              </div>
              </fieldset>

              <div className="flex justify-end mt-5 pt-4 border-t border-[var(--color-border)]">
                <button onClick={() => {
                  const lockedChanged = changedLockedFrameworks(getGradingFrameworks(), editFrameworks, inUse.basic)
                  if (lockedChanged.length) {
                    addToast(`Not saved: ${lockedChanged.join(', ')} is used by a school year that has started and can't change.`, 'error')
                    return
                  }
                  saveGradingFrameworks(editFrameworks)
                  setFrameworksSaved(true)
                  setTimeout(() => setFrameworksSaved(false), 2000)
                  addToast('Grading frameworks saved', 'success')
                }} className="px-5 py-2 bg-[var(--color-action)] text-[var(--color-action-contrast)] rounded-lg hover:bg-[var(--color-action-hover)] transition-colors flex items-center gap-2 text-sm font-semibold">
                  {frameworksSaved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
                  {frameworksSaved ? 'Saved!' : 'Save Changes'}
                </button>
              </div>
            </div>
            )}

            {canManageCollege && activeCollegeFramework && (
            <div className="bg-[var(--color-bg-card)] rounded-2xl shadow-sm p-6 border border-[var(--color-border)] mt-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-xl font-bold text-[var(--color-text-primary)]">College Grading</h2>
                  <p className="text-sm text-[var(--color-text-muted)] mt-1">
                    Fully configurable — component names, weights, and the CHED point-scale conversion. Separate
                    from Basic Ed since college follows the 1.00–5.00 scale, not DepEd transmutation. When CHED
                    revises the split or scale, duplicate a framework and edit it here — no code changes needed.
                  </p>
                </div>
                <div className="flex gap-2 self-start">
                  <button onClick={() => {
                    setNewCfLabel('')
                    setNewCfComponents([{ label: 'Prelim', weight: 30 }, { label: 'Midterm', weight: 30 }, { label: 'Finals', weight: 40 }])
                    setNewCfScale(activeCollegeFramework.scale.map(r => ({ ...r })))
                    setShowAddCollegeFramework(true)
                  }} className="px-3 py-1.5 text-xs font-medium border border-[var(--color-border)] rounded-lg hover:bg-[var(--color-bg-subtle)] transition flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5" /> Add Framework
                  </button>
                  <button onClick={() => setDupFramework({ open: true, kind: 'college' })} className="px-3 py-1.5 text-xs font-medium border border-[var(--color-border)] rounded-lg hover:bg-[var(--color-bg-subtle)] transition flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5" /> Duplicate as New Framework
                  </button>
                </div>
              </div>

              {editCollegeFrameworks.length > 1 && (
                <div className="flex flex-wrap gap-2 mb-4">
                  {editCollegeFrameworks.map(f => (
                    <button key={f.id} onClick={() => setActiveCollegeFrameworkId(f.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition ${f.id === activeCollegeFrameworkId
                        ? 'bg-[var(--color-secondary)] text-[var(--color-secondary-contrast)] border-[var(--color-secondary)]'
                        : 'border-[var(--color-border)] text-[var(--color-text-secondary)] hover:border-[var(--color-primary-readable)]'}`}>
                      {f.label}
                    </button>
                  ))}
                </div>
              )}

              {collegeLockedBy && lockNotice()}

              <fieldset disabled={!!collegeLockedBy} className="min-w-0 border-0 p-0 m-0 disabled:opacity-70">
              <div className="flex items-center justify-between mb-1.5">
                <label className="form-label">{activeCollegeFramework.label}</label>
                {editCollegeFrameworks.length > 1 && !collegeLockedBy && (
                  <button onClick={() => {
                    setConfirmDialog({
                      title: 'Delete Framework?',
                      message: `Delete "${activeCollegeFramework.label}"? This can't be undone.`,
                      onConfirm: () => {
                        const remaining = editCollegeFrameworks.filter(f => f.id !== activeCollegeFramework.id)
                        setEditCollegeFrameworks(remaining)
                        setActiveCollegeFrameworkId(remaining[0]?.id)
                        setConfirmDialog(null)
                      },
                    })
                  }} className="icon-btn-ghost text-[var(--color-error-text)]" title="Delete this framework">
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              <label className="form-label mb-1.5">Components &amp; Weights</label>
              <div className="space-y-2 mb-2">
                {activeCollegeFramework.components.map((c, idx) => (
                  <div key={c.key} className="flex items-center gap-2">
                    <input type="text" value={c.label}
                      onChange={e => setEditCollegeFrameworks(prev => prev.map(f => f.id === activeCollegeFramework.id
                        ? { ...f, components: f.components.map((x, xi) => xi === idx ? { ...x, label: e.target.value } : x) } : f))}
                      placeholder="Component name"
                      className="flex-1 px-3 py-2 text-sm border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" />
                    <div className="relative w-24">
                      <input type="number" min="0" max="100" value={Math.round((c.weight || 0) * 100)}
                        onChange={e => setEditCollegeFrameworks(prev => prev.map(f => f.id === activeCollegeFramework.id
                          ? { ...f, components: f.components.map((x, xi) => xi === idx ? { ...x, weight: (Number(e.target.value) || 0) / 100 } : x) } : f))}
                        className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[var(--color-text-muted)]">%</span>
                    </div>
                    {activeCollegeFramework.components.length > 1 && (
                      <button aria-label="Remove component" onClick={() => setEditCollegeFrameworks(prev => prev.map(f => f.id === activeCollegeFramework.id
                        ? { ...f, components: f.components.filter((_, xi) => xi !== idx) } : f))} className="icon-btn-ghost text-[var(--color-error-text)]" title="Remove component">
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <button onClick={() => setEditCollegeFrameworks(prev => prev.map(f => f.id === activeCollegeFramework.id
                ? { ...f, components: [...f.components, { key: `component_${Date.now().toString(36)}`, label: '', weight: 0 }] } : f))}
                className="px-3 py-1.5 text-xs font-medium border border-[var(--color-border)] rounded-lg hover:bg-[var(--color-bg-subtle)] transition flex items-center gap-1.5 mb-2">
                <Plus className="w-3.5 h-3.5" /> Add Component
              </button>
              {(() => {
                const sum = Math.round(activeCollegeFramework.components.reduce((s, c) => s + (c.weight || 0), 0) * 100)
                return (
                  <p className={`text-xs mb-5 ${sum === 100 ? 'text-[var(--color-text-muted)]' : 'text-[var(--color-error-text)] font-medium'}`}>
                    Total: {sum}% {sum !== 100 && '— weights should sum to 100%'}
                  </p>
                )
              })()}

              <label className="form-label mb-1.5">Point Scale</label>
              <div className="overflow-x-auto mb-3">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[var(--color-border)]">
                      <th className="text-left px-3 py-1.5 text-xs font-semibold text-[var(--color-text-muted)]">Min %</th>
                      <th className="text-left px-3 py-1.5 text-xs font-semibold text-[var(--color-text-muted)]">Max %</th>
                      <th className="text-left px-3 py-1.5 text-xs font-semibold text-[var(--color-text-muted)]">Point Grade</th>
                      <th className="text-left px-3 py-1.5 text-xs font-semibold text-[var(--color-text-muted)]">Descriptor</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeCollegeFramework.scale.map((row, idx) => (
                      <tr key={idx} className="border-b border-[var(--color-border)]">
                        {['min', 'max'].map(field => (
                          <td key={field} className="px-3 py-1.5">
                            <input type="number" min="0" max="100" value={row[field]}
                              onChange={e => setEditCollegeFrameworks(prev => prev.map(f => f.id === activeCollegeFramework.id
                                ? { ...f, scale: f.scale.map((r, i) => i === idx ? { ...r, [field]: Number(e.target.value) || 0 } : r) } : f))}
                              className="w-20 px-2 py-1 text-sm border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" />
                          </td>
                        ))}
                        <td className="px-3 py-1.5">
                          <input type="text" value={row.grade}
                            onChange={e => setEditCollegeFrameworks(prev => prev.map(f => f.id === activeCollegeFramework.id
                              ? { ...f, scale: f.scale.map((r, i) => i === idx ? { ...r, grade: e.target.value } : r) } : f))}
                            className="w-20 px-2 py-1 text-sm border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" />
                        </td>
                        <td className="px-3 py-1.5">
                          <input type="text" value={row.descriptor}
                            onChange={e => setEditCollegeFrameworks(prev => prev.map(f => f.id === activeCollegeFramework.id
                              ? { ...f, scale: f.scale.map((r, i) => i === idx ? { ...r, descriptor: e.target.value } : r) } : f))}
                            className="w-36 px-2 py-1 text-sm border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" />
                        </td>
                        <td className="px-3 py-1.5">
                          {activeCollegeFramework.scale.length > 1 && (
                            <button onClick={() => setEditCollegeFrameworks(prev => prev.map(f => f.id === activeCollegeFramework.id
                              ? { ...f, scale: f.scale.filter((_, i) => i !== idx) } : f))} className="icon-btn-ghost" title="Remove row">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button onClick={() => setEditCollegeFrameworks(prev => prev.map(f => f.id === activeCollegeFramework.id
                ? { ...f, scale: [...f.scale, { min: 0, max: 0, grade: '', descriptor: '' }] } : f))}
                className="px-3 py-1.5 text-xs font-medium border border-[var(--color-border)] rounded-lg hover:bg-[var(--color-bg-subtle)] transition flex items-center gap-1.5 mb-4">
                <Plus className="w-3.5 h-3.5" /> Add Row
              </button>
              </fieldset>

              <div className="flex justify-end pt-4 border-t border-[var(--color-border)]">
                <button onClick={() => {
                  const sum = Math.round(activeCollegeFramework.components.reduce((s, c) => s + (c.weight || 0), 0) * 100)
                  if (sum !== 100) { addToast('Weights must sum to 100% before saving', 'error'); return }
                  const lockedChanged = changedLockedFrameworks(getCollegeGradingFrameworks(), editCollegeFrameworks, inUse.college)
                  if (lockedChanged.length) {
                    addToast(`Not saved: ${lockedChanged.join(', ')} is used by a school year that has started and can't change.`, 'error')
                    return
                  }
                  saveCollegeGradingFrameworks(editCollegeFrameworks)
                  setCollegeFrameworksSaved(true)
                  setTimeout(() => setCollegeFrameworksSaved(false), 2000)
                  addToast('College grading frameworks saved', 'success')
                }} className="px-5 py-2 bg-[var(--color-action)] text-[var(--color-action-contrast)] rounded-lg hover:bg-[var(--color-action-hover)] transition-colors flex items-center gap-2 text-sm font-semibold">
                  {collegeFrameworksSaved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
                  {collegeFrameworksSaved ? 'Saved!' : 'Save Changes'}
                </button>
              </div>
            </div>
            )}

            {canManageCollege && showAddCollegeFramework && (
              <ModalPortal>
                <div className="modal-backdrop-center">
                  <div className="modal-panel-sm" style={{ maxWidth: '32rem' }}>
                    <h3 className="text-base font-bold text-[var(--color-text-primary)] mb-0.5">Add College Framework</h3>
                    <p className="text-xs text-[var(--color-text-muted)] mb-5">
                      Start from a blank slate — define the components, weights, and point scale yourself.
                      For a small tweak to an existing framework's numbers, Duplicate is faster.
                    </p>

                    <label className="form-label">Framework Name</label>
                    <input type="text" value={newCfLabel} onChange={e => setNewCfLabel(e.target.value)}
                      placeholder='e.g. "CHED Zero-Based Grading, s.2027"'
                      className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition mb-4" />

                    <label className="form-label mb-1.5">Components &amp; Weights</label>
                    <div className="space-y-2 mb-2">
                      {newCfComponents.map((c, i) => (
                        <div key={i} className="flex items-center gap-2">
                          <input type="text" value={c.label}
                            onChange={e => setNewCfComponents(prev => prev.map((x, xi) => xi === i ? { ...x, label: e.target.value } : x))}
                            placeholder="Component name"
                            className="flex-1 px-3 py-2 text-sm border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" />
                          <div className="relative w-24">
                            <input type="number" min="0" max="100" value={c.weight}
                              onChange={e => setNewCfComponents(prev => prev.map((x, xi) => xi === i ? { ...x, weight: Number(e.target.value) || 0 } : x))}
                              className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" />
                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[var(--color-text-muted)]">%</span>
                          </div>
                          {newCfComponents.length > 1 && (
                            <button aria-label="Remove component" onClick={() => setNewCfComponents(prev => prev.filter((_, xi) => xi !== i))} className="icon-btn-ghost text-[var(--color-error-text)]" title="Remove component">
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    <button onClick={() => setNewCfComponents(prev => [...prev, { label: '', weight: 0 }])}
                      className="px-3 py-1.5 text-xs font-medium border border-[var(--color-border)] rounded-lg hover:bg-[var(--color-bg-subtle)] transition flex items-center gap-1.5 mb-4">
                      <Plus className="w-3.5 h-3.5" /> Add Component
                    </button>

                    <p className="text-[10px] text-[var(--color-text-muted)] mb-5">
                      Point scale pre-filled from {activeCollegeFramework?.label} — you can adjust it after creating the framework, below.
                    </p>

                    <div className="action-row">
                      <button onClick={() => setShowAddCollegeFramework(false)} className="btn-cancel">Cancel</button>
                      <button className="btn-action" onClick={() => {
                        const label = newCfLabel.trim()
                        if (!label) { addToast('Please enter a framework name', 'error'); return }
                        const comps = newCfComponents.filter(c => c.label.trim())
                        if (comps.length < 1) { addToast('Add at least one component', 'error'); return }
                        const sum = Math.round(comps.reduce((s, c) => s + (Number(c.weight) || 0), 0))
                        if (sum !== 100) { addToast('Component weights must sum to 100%', 'error'); return }

                        const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
                        const dedupe = (base, used) => {
                          let key = base || 'component', n = 2
                          while (used.has(key)) { key = `${base}_${n}`; n++ }
                          used.add(key)
                          return key
                        }
                        const usedKeys = new Set()
                        const components = comps.map(c => ({ key: dedupe(slugify(c.label.trim()), usedKeys), label: c.label.trim(), weight: (Number(c.weight) || 0) / 100 }))

                        const id = dedupe(slugify(label), new Set(editCollegeFrameworks.map(f => f.id))) + '_' + Date.now().toString(36)
                        const framework = { id, label, components, scale: newCfScale }

                        setEditCollegeFrameworks(prev => [...prev, framework])
                        setActiveCollegeFrameworkId(id)
                        setShowAddCollegeFramework(false)
                        addToast('Framework created — set weights below, then Save', 'info')
                      }}>Create Framework</button>
                    </div>
                  </div>
                </div>
              </ModalPortal>
            )}


            {canManageBasicEd && showAddFramework && (
              <ModalPortal>
                <div className="modal-backdrop-center">
                  <div className="modal-panel-sm" style={{ maxWidth: '32rem' }}>
                    <h3 className="text-base font-bold text-[var(--color-text-primary)] mb-0.5">Add Framework</h3>
                    <p className="text-xs text-[var(--color-text-muted)] mb-5">
                      Start from a blank slate — define the components and subject groups yourself.
                      For a small tweak to an existing framework's numbers, Duplicate is faster.
                    </p>

                    <label className="form-label">Framework Name</label>
                    <input type="text" value={newFwLabel} onChange={e => setNewFwLabel(e.target.value)}
                      placeholder='e.g. "CHED Zero-Based Grading, s.2027"'
                      className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition mb-4" />

                    <label className="form-label mb-1.5">
                      Components <span className="text-[var(--color-text-muted)] font-normal">(e.g. Written Works, Performance Tasks)</span>
                    </label>
                    <div className="space-y-2 mb-2">
                      {newFwComponents.map((c, i) => (
                        <div key={i} className="flex items-center gap-2">
                          <input type="text" value={c.label}
                            onChange={e => setNewFwComponents(prev => prev.map((x, xi) => xi === i ? { label: e.target.value } : x))}
                            placeholder="Component name"
                            className="flex-1 px-3 py-2 text-sm border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" />
                          {newFwComponents.length > 1 && (
                            <button aria-label="Remove component" onClick={() => setNewFwComponents(prev => prev.filter((_, xi) => xi !== i))} className="icon-btn-ghost text-[var(--color-error-text)]" title="Remove component">
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    <button onClick={() => setNewFwComponents(prev => [...prev, { label: '' }])}
                      className="px-3 py-1.5 text-xs font-medium border border-[var(--color-border)] rounded-lg hover:bg-[var(--color-bg-subtle)] transition flex items-center gap-1.5 mb-4">
                      <Plus className="w-3.5 h-3.5" /> Add Component
                    </button>

                    <label className="form-label mb-1.5">
                      Subject Groups <span className="text-[var(--color-text-muted)] font-normal">(pre-filled from {activeFramework.label} — edit freely)</span>
                    </label>
                    <div className="space-y-2 mb-2 max-h-48 overflow-y-auto pr-1">
                      {newFwGroups.map((g, i) => (
                        <div key={i} className="flex items-center gap-2">
                          <input type="text" value={g.label}
                            onChange={e => setNewFwGroups(prev => prev.map((x, xi) => xi === i ? { label: e.target.value } : x))}
                            placeholder="Subject group name"
                            className="flex-1 px-3 py-2 text-sm border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" />
                          {newFwGroups.length > 1 && (
                            <button aria-label="Remove subject group" onClick={() => setNewFwGroups(prev => prev.filter((_, xi) => xi !== i))} className="icon-btn-ghost text-[var(--color-error-text)]" title="Remove subject group">
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    <button onClick={() => setNewFwGroups(prev => [...prev, { label: '' }])}
                      className="px-3 py-1.5 text-xs font-medium border border-[var(--color-border)] rounded-lg hover:bg-[var(--color-bg-subtle)] transition flex items-center gap-1.5 mb-5">
                      <Plus className="w-3.5 h-3.5" /> Add Subject Group
                    </button>

                    <div className="action-row">
                      <button onClick={() => setShowAddFramework(false)} className="btn-cancel">Cancel</button>
                      <button className="btn-action" onClick={() => {
                        const label = newFwLabel.trim()
                        if (!label) { addToast('Please enter a framework name', 'error'); return }
                        const comps = newFwComponents.map(c => c.label.trim()).filter(Boolean)
                        if (comps.length < 1) { addToast('Add at least one component', 'error'); return }
                        const groups = newFwGroups.map(g => g.label.trim()).filter(Boolean)
                        if (groups.length < 1) { addToast('Add at least one subject group', 'error'); return }

                        const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
                        const dedupe = (base, used) => {
                          let key = base || 'item', n = 2
                          while (used.has(key)) { key = `${base}_${n}`; n++ }
                          used.add(key)
                          return key
                        }
                        const usedCompKeys = new Set()
                        const components = comps.map(label => ({ key: dedupe(slugify(label), usedCompKeys), label }))
                        const usedGroupIds = new Set()
                        const zeroWeights = Object.fromEntries(components.map(c => [c.key, 0]))
                        const subjectGroups = groups.map(label => ({ id: dedupe(slugify(label), usedGroupIds), label, weights: { ...zeroWeights } }))

                        const id = dedupe(slugify(label), new Set(editFrameworks.map(f => f.id))) + '_' + Date.now().toString(36)
                        const framework = { id, label, components, subjectGroups, useTransmutation: true, transmutationTable: null }

                        setEditFrameworks(prev => [...prev, framework])
                        setActiveFrameworkId(id)
                        setShowAddFramework(false)
                        addToast('Framework created — set weights below, then Save', 'info')
                      }}>Create Framework</button>
                    </div>
                  </div>
                </div>
              </ModalPortal>
            )}
          </>
            )
        })()}

          </>
          )
        })()}

        {/* Fee Structure Tab */}
        {activeTab === 'fees' && (
          <FeeStructureTab
            fees={editFees}
            setFees={setEditFees}
            campuses={activeCampuses}
            campusName={settingsCampusName}
            canEdit={canEditFees(user)}
            canReset={canResetFees(user)}
            groups={settingsCampusKey ? getCampusBasicEdGroups(settingsCampusKey) : basicEdGroups}
            programYears={(prog) => getProgramYearLevels(settingsCampusKey || undefined, prog)}
            onSave={() => saveSection('feeStructure', editFees)}
            onDirtyChange={(d) => reportDirty('fees', d)}
            saved={savedSection === 'feeStructure'}
            defaultFees={DEFAULT_FEE_STRUCTURE}
            schoolName={websiteContent.schoolName || 'RESET'}
            addToast={addToast}
          />
        )}

        {/* Campuses Tab */}

        {/* ═══ SCHOOL INFO TAB — collapsible sections ═══ */}

        {/* ═══ SCHOOL INFO TAB — CMS for school website ═══ */}
        {activeTab === 'schoolInfo' && (
          <div className="space-y-3">

            <div className="flex items-center justify-between px-1">
              <p className="text-xs text-[var(--color-text-muted)]">Content shown on your public website and enrollment page.</p>
              <button
                onClick={() => setShowResetContentConfirm(true)}
                className="text-xs text-[var(--color-text-muted)] font-medium hover:text-[var(--color-error-text)] flex items-center gap-1"
              ><RotateCcw className="w-3.5 h-3.5" /> Reset to Default</button>
            </div>

            {/* ── Section 1: General Information ── */}
            <div id="info-section-general" className="scroll-mt-20 bg-[var(--color-bg-card)] rounded-2xl shadow-sm border border-[var(--color-border)] overflow-hidden">
              <button onClick={() => toggleInfoSection('general')} aria-expanded={infoSections.general} className="w-full flex items-center justify-between p-5 row-hover transition text-left">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 bg-primary/10 rounded-lg flex items-center justify-center"><School className="w-4 h-4 text-[var(--color-primary-readable)]" /></div>
                  <div><h3 className="text-sm font-bold text-[var(--color-text-primary)]">General Information</h3><p className="text-xs text-[var(--color-text-muted)]">School name, motto, contact details, school year</p></div>
                </div>
                <ChevronDown className={`w-5 h-5 text-[var(--color-text-muted)] transition-transform ${infoSections.general ? 'rotate-180' : ''}`} />
              </button>
              <AccordionBody open={infoSections.general}>
                <div className="border-t border-[var(--color-border)] p-5 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div><label className="form-label">School Name</label><input type="text" value={websiteContent.schoolName} onChange={e => setWebsiteContent({ ...websiteContent, schoolName: e.target.value })} className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" /></div>
                    <div><label className="form-label">Current School Year</label><input type="text" value={websiteContent.schoolYear} onChange={e => setWebsiteContent({ ...websiteContent, schoolYear: e.target.value })} placeholder="e.g. 2025-2026" className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" /></div>
                  </div>
                  <div><label className="form-label">School Motto</label><input type="text" value={websiteContent.motto} onChange={e => setWebsiteContent({ ...websiteContent, motto: e.target.value })} className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" /></div>
                  <div>
                    <label className="form-label">Reference Number Prefix</label>
                    <input
                      type="text"
                      value={websiteContent.referenceNumberPrefix}
                      onChange={e => setWebsiteContent({ ...websiteContent, referenceNumberPrefix: e.target.value.toUpperCase().slice(0, 12) })}
                      placeholder="ALMIRENE"
                      className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition uppercase"
                    />
                    <p className="text-xs text-[var(--color-text-muted)] mt-1">Shown on enrollment reference numbers, e.g. "{(websiteContent.referenceNumberPrefix || 'ALMIRENE')}-{new Date().getFullYear()}-W1000". Applies to both website and walk-in enrollments.</p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div><label className="form-label">Email</label><input type="email" value={websiteContent.email} onChange={e => setWebsiteContent({ ...websiteContent, email: e.target.value })} className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" /></div>
                    <div><label className="form-label">Phone</label><input type="text" value={websiteContent.phone} onChange={e => setWebsiteContent({ ...websiteContent, phone: e.target.value })} className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" /></div>
                    <div><label className="form-label">Website</label><input type="text" value={websiteContent.website} onChange={e => setWebsiteContent({ ...websiteContent, website: e.target.value })} className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" /></div>
                  </div>
                  <div className="flex justify-end"><button onClick={saveWebsiteContent} className="px-4 py-2 bg-[var(--color-action)] text-[var(--color-action-contrast)] rounded-lg hover:bg-[var(--color-action-hover)] transition-colors flex items-center gap-2 text-sm font-semibold"><Save className="w-4 h-4" /> Save Changes</button></div>
                </div>
              </AccordionBody>
            </div>

            {/* ── Section 2: System Branding ── */}
            <div id="info-section-branding" className="scroll-mt-20 bg-[var(--color-bg-card)] rounded-2xl shadow-sm border border-[var(--color-border)] overflow-hidden">
              <button onClick={() => toggleInfoSection('branding')} aria-expanded={infoSections.branding} className="w-full flex items-center justify-between p-5 row-hover transition text-left">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 bg-primary/10 rounded-lg flex items-center justify-center"><Paintbrush className="w-4 h-4 text-[var(--color-primary-readable)]" /></div>
                  <div><h3 className="text-sm font-bold text-[var(--color-text-primary)]">System Branding</h3><p className="text-xs text-[var(--color-text-muted)]">Logo, banner, and system colors</p></div>
                </div>
                <ChevronDown className={`w-5 h-5 text-[var(--color-text-muted)] transition-transform ${infoSections.branding ? 'rotate-180' : ''}`} />
              </button>
              <AccordionBody open={infoSections.branding}>
                <div className="border-t border-[var(--color-border)] p-5 space-y-5">
                  <div>
                    <h4 className="text-sm font-semibold text-[var(--color-text-primary)] mb-3 flex items-center gap-2"><Image className="w-4 h-4 text-[var(--color-text-muted)]" /> School Logo</h4>
                    <div className="flex flex-col sm:flex-row items-start gap-4">
                      <div className="w-20 h-20 bg-[var(--color-bg-subtle)] border-2 border-dashed border-[var(--color-border)] rounded-xl flex items-center justify-center flex-shrink-0 overflow-hidden"><SchoolLogo src={websiteContent.logoUrl} alt="Logo" className="w-16 h-16 object-contain" /></div>
                      <div><p className="text-xs text-[var(--color-text-muted)] mb-2">512×512px PNG, transparent background. Max 2MB.</p><button className="flex items-center gap-2 px-3 py-2 text-xs font-medium border border-[var(--color-border)] rounded-lg hover:bg-[var(--color-bg-subtle)] transition text-[var(--color-text-secondary)]" onClick={() => addToast('Logo upload available when backend is connected', 'info')}><Upload className="w-3.5 h-3.5" /> Upload Logo</button></div>
                    </div>
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-[var(--color-text-primary)] mb-3 flex items-center gap-2"><Image className="w-4 h-4 text-[var(--color-text-muted)]" /> School Banner</h4>
                    <div className="w-full h-24 bg-[var(--color-bg-subtle)] border-2 border-dashed border-[var(--color-border)] rounded-xl flex items-center justify-center mb-3 overflow-hidden"><img src="/assets/bg-image.jpg" alt="Banner" className="w-full h-full object-cover" onError={(e) => { e.target.style.display='none' }} /></div>
                    <button className="flex items-center gap-2 px-3 py-2 text-xs font-medium border border-[var(--color-border)] rounded-lg hover:bg-[var(--color-bg-subtle)] transition text-[var(--color-text-secondary)]" onClick={() => addToast('Banner upload available when backend is connected', 'info')}><Upload className="w-3.5 h-3.5" /> Upload Banner</button>
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-[var(--color-text-primary)] mb-3 flex items-center gap-2"><Paintbrush className="w-4 h-4 text-[var(--color-text-muted)]" /> System Colors</h4>
                    <p className="text-xs text-[var(--color-text-muted)] mb-3">These colors are used throughout the system. The public website has its own colours in Website Colors below.</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <ColorPicker label="Primary Color" value={websiteContent.primaryColor || DEFAULT_WEBSITE_CONTENT.primaryColor} onChange={v => setWebsiteContent({ ...websiteContent, primaryColor: v })} compareValue={websiteContent.secondaryColor || DEFAULT_WEBSITE_CONTENT.secondaryColor} compareLabel="Secondary" />
                        <div className="mt-2 space-y-1">
                          <p className="text-[10px] font-semibold text-[var(--color-text-muted)] uppercase tracking-wider">Applied to:</p>
                          <p className="text-[10px] text-[var(--color-text-muted)]">• Sidebar active navigation</p>
                          <p className="text-[10px] text-[var(--color-text-muted)]">• Buttons (login, save, submit, approve)</p>
                          <p className="text-[10px] text-[var(--color-text-muted)]">• Campus chip badge on the header</p>
                          <p className="text-[10px] text-[var(--color-text-muted)]">• Card left-border accents (stat cards)</p>
                          <p className="text-[10px] text-[var(--color-text-muted)]">• Page headings and section titles</p>
                          <p className="text-[10px] text-[var(--color-text-muted)]">• Active tab indicators</p>
                        </div>
                      </div>
                      <div>
                        <ColorPicker label="Secondary Color" value={websiteContent.secondaryColor || DEFAULT_WEBSITE_CONTENT.secondaryColor} onChange={v => setWebsiteContent({ ...websiteContent, secondaryColor: v })} compareValue={websiteContent.primaryColor || DEFAULT_WEBSITE_CONTENT.primaryColor} compareLabel="Primary" />
                        <div className="mt-2 space-y-1">
                          <p className="text-[10px] font-semibold text-[var(--color-text-muted)] uppercase tracking-wider">Applied to:</p>
                          <p className="text-[10px] text-[var(--color-text-muted)]">• Sidebar background</p>
                          <p className="text-[10px] text-[var(--color-text-muted)]">• Secondary buttons and links</p>
                          <p className="text-[10px] text-[var(--color-text-muted)]">• Input focus ring color</p>
                          <p className="text-[10px] text-[var(--color-text-muted)]">• Secondary headings and subtext</p>
                        </div>
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-[var(--color-text-muted)] mt-3 flex items-center gap-1.5"><Info className="w-3.5 h-3.5 shrink-0" /> Click Save Changes to apply these colors to the system. They are stored on this device until the backend is connected.</p>

                  <div className="flex justify-end"><button onClick={saveWebsiteContent} className="px-4 py-2 bg-[var(--color-action)] text-[var(--color-action-contrast)] rounded-lg hover:bg-[var(--color-action-hover)] transition-colors flex items-center gap-2 text-sm font-semibold"><Save className="w-4 h-4" /> Save Changes</button></div>
                </div>
              </AccordionBody>
            </div>

            {/* ── Section 2b: Website Colors — the public website's own colours ── */}
            <div id="info-section-websiteColors" className="scroll-mt-20 bg-[var(--color-bg-card)] rounded-2xl shadow-sm border border-[var(--color-border)] overflow-hidden">
              <button onClick={() => toggleInfoSection('websiteColors')} aria-expanded={infoSections.websiteColors} className="w-full flex items-center justify-between p-5 row-hover transition text-left">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 bg-primary/10 rounded-lg flex items-center justify-center"><Paintbrush className="w-4 h-4 text-[var(--color-primary-readable)]" /></div>
                  <div><h3 className="text-sm font-bold text-[var(--color-text-primary)]">Website Colors</h3><p className="text-xs text-[var(--color-text-muted)]">Colours of the public website, from backgrounds to text</p></div>
                </div>
                <ChevronDown className={`w-5 h-5 text-[var(--color-text-muted)] transition-transform ${infoSections.websiteColors ? 'rotate-180' : ''}`} />
              </button>
              <AccordionBody open={infoSections.websiteColors}>
                <div className="border-t border-[var(--color-border)] p-5 space-y-5">
                  <WebsiteColorsEditor
                    value={websiteContent.websiteTheme}
                    onChange={theme => setWebsiteContent({ ...websiteContent, websiteTheme: theme })}
                    schoolName={websiteContent.schoolName}
                  />
                  <p className="text-xs text-[var(--color-text-muted)] flex items-center gap-1.5"><Info className="w-3.5 h-3.5 shrink-0" /> Click Save Changes, then reload the website to see the new colours. They are stored on this device until the backend is connected.</p>
                  <div className="flex justify-end"><button onClick={saveWebsiteContent} className="px-4 py-2 bg-[var(--color-action)] text-[var(--color-action-contrast)] rounded-lg hover:bg-[var(--color-action-hover)] transition-colors flex items-center gap-2 text-sm font-semibold"><Save className="w-4 h-4" /> Save Changes</button></div>
                </div>
              </AccordionBody>
            </div>

            {/* ── Section 3: Login Page ── */}
            <div id="info-section-loginPage" className="scroll-mt-20 bg-[var(--color-bg-card)] rounded-2xl shadow-sm border border-[var(--color-border)] overflow-hidden">
              <button onClick={() => toggleInfoSection('loginPage')} aria-expanded={infoSections.loginPage} className="w-full flex items-center justify-between p-5 row-hover transition text-left">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 bg-primary/10 rounded-lg flex items-center justify-center"><Shield className="w-4 h-4 text-[var(--color-primary-readable)]" /></div>
                  <div><h3 className="text-sm font-bold text-[var(--color-text-primary)]">Login Page</h3><p className="text-xs text-[var(--color-text-muted)]">Customize the labels and text shown on the login screen</p></div>
                </div>
                <ChevronDown className={`w-5 h-5 text-[var(--color-text-muted)] transition-transform ${infoSections.loginPage ? 'rotate-180' : ''}`} />
              </button>
              <AccordionBody open={infoSections.loginPage}>
                <div className="border-t border-[var(--color-border)] p-5 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="form-label">Portal Label</label>
                      <input type="text" value={websiteContent.portalLabel} onChange={e => setWebsiteContent({ ...websiteContent, portalLabel: e.target.value })} placeholder="e.g. School Management Portal" className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" />
                      <p className="text-[10px] text-[var(--color-text-muted)] mt-1">Shown as header text on the login page and card eyebrow</p>
                    </div>
                    <div>
                      <label className="form-label">Support Link Text</label>
                      <input type="text" value={websiteContent.supportLabel} onChange={e => setWebsiteContent({ ...websiteContent, supportLabel: e.target.value })} placeholder="e.g. Contact IT Support" className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" />
                      <p className="text-[10px] text-[var(--color-text-muted)] mt-1">Shown at the bottom of the login form as a help link</p>
                    </div>
                  </div>

                  {/* Live preview */}
                  <div>
                    <label className="form-label mb-1.5">Preview</label>
                    <div className="border border-[var(--color-border)] rounded-xl overflow-hidden">
                      <div className="bg-secondary p-4 text-center">
                        <div className="w-12 h-12 rounded-full bg-[var(--color-text-inverse)] border-2 border-[var(--color-primary-readable)] mx-auto mb-2 flex items-center justify-center overflow-hidden">
                          <SchoolLogo src={websiteContent.logoUrl} alt="Logo" size="sm" className="w-10 h-10 object-contain" />
                        </div>
                        <p className="text-[var(--color-secondary-contrast)] text-xs font-bold">{websiteContent.schoolName || 'School Name'}</p>
                        <p className="text-[var(--color-secondary-contrast)] opacity-60 text-[9px] italic mt-0.5">{websiteContent.motto ? `"${websiteContent.motto}"` : ''}</p>
                        <p className="text-[var(--color-secondary-contrast)] opacity-30 text-[8px] uppercase tracking-widest mt-1">{websiteContent.portalLabel || 'School Management Portal'}</p>
                      </div>
                      <div className="p-4 bg-[var(--color-bg-subtle)]">
                        <p className="text-[9px] uppercase tracking-widest text-[var(--color-primary-readable)] font-bold mb-1">{websiteContent.portalLabel || 'School Management Portal'}</p>
                        <p className="text-sm font-bold text-[var(--color-text-primary)] mb-3">Welcome back.</p>
                        <div className="h-7 bg-[var(--color-border)] rounded-lg mb-2" />
                        <div className="h-7 bg-[var(--color-border)] rounded-lg mb-3" />
                        <div className="h-7 bg-primary rounded-lg mb-2" />
                        <p className="text-[9px] text-center text-[var(--color-text-muted)]">Need help? <span className="text-[var(--color-primary-readable)] font-semibold">{websiteContent.supportLabel || 'Contact IT Support'}</span></p>
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end"><button onClick={saveWebsiteContent} className="px-4 py-2 bg-[var(--color-action)] text-[var(--color-action-contrast)] rounded-lg hover:bg-[var(--color-action-hover)] transition-colors flex items-center gap-2 text-sm font-semibold"><Save className="w-4 h-4" /> Save Changes</button></div>
                </div>
              </AccordionBody>
            </div>

            {/* ── Section 4: About — Mission, Vision, Goals, Core Values ── */}
            <div id="info-section-about" className="scroll-mt-20 bg-[var(--color-bg-card)] rounded-2xl shadow-sm border border-[var(--color-border)] overflow-hidden">
              <button onClick={() => toggleInfoSection('about')} aria-expanded={infoSections.about} className="w-full flex items-center justify-between p-5 row-hover transition text-left">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 bg-primary/10 rounded-lg flex items-center justify-center"><BookOpen className="w-4 h-4 text-[var(--color-primary-readable)]" /></div>
                  <div><h3 className="text-sm font-bold text-[var(--color-text-primary)]">About Section</h3><p className="text-xs text-[var(--color-text-muted)]">Mission, vision, goals, and core values shown on the website</p></div>
                </div>
                <ChevronDown className={`w-5 h-5 text-[var(--color-text-muted)] transition-transform ${infoSections.about ? 'rotate-180' : ''}`} />
              </button>
              <AccordionBody open={infoSections.about}>
                <div className="border-t border-[var(--color-border)] p-5 space-y-4">
                  <div><label className="form-label">Mission</label><textarea value={websiteContent.mission} onChange={e => setWebsiteContent({ ...websiteContent, mission: e.target.value })} rows={3} className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition resize-none" /></div>
                  <div><label className="form-label">Vision</label><textarea value={websiteContent.vision} onChange={e => setWebsiteContent({ ...websiteContent, vision: e.target.value })} rows={3} className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition resize-none" /></div>
                  {/* Goals */}
                  <div>
                    <label className="form-label mb-2">Goals</label>
                    <div className="space-y-2 mb-3">
                      {websiteContent.goals.map((goal, idx) => (
                        <div key={idx} className="flex items-start gap-2 p-2.5 bg-[var(--color-bg-subtle)] rounded-lg">
                          <span className="text-xs font-bold text-[var(--color-text-muted)] mt-0.5 w-5 flex-shrink-0">{idx + 1}.</span>
                          <p className="text-sm text-[var(--color-text-primary)] flex-1">{goal}</p>
                          <button onClick={() => setWebsiteContent({ ...websiteContent, goals: websiteContent.goals.filter((_, i) => i !== idx) })} className="icon-btn-ghost flex-shrink-0 hover:!text-[var(--color-error-text)]"><Trash2 className="w-3.5 h-3.5" /></button>
                        </div>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input type="text" value={newGoal} onChange={e => setNewGoal(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && newGoal.trim()) { setWebsiteContent({ ...websiteContent, goals: [...websiteContent.goals, newGoal.trim()] }); setNewGoal('') } }} placeholder="Add a new goal" className="flex-1 px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" />
                      <button onClick={() => { if (newGoal.trim()) { setWebsiteContent({ ...websiteContent, goals: [...websiteContent.goals, newGoal.trim()] }); setNewGoal('') } }} disabled={!newGoal.trim()} className="btn-action" style={{ flex: 'none', padding: '0.625rem 1rem' }}><Plus className="w-4 h-4" /></button>
                    </div>
                  </div>
                  {/* Core Values */}
                  <div>
                    <label className="form-label mb-2">Core Values</label>
                    <div className="flex flex-wrap gap-2 mb-3">
                      {websiteContent.coreValues.map((val, idx) => (
                        <span key={idx} className="inline-flex items-center gap-1 px-3 py-1 text-xs font-medium bg-primary/10 text-[var(--color-primary-readable)] rounded-lg">{val}<button aria-label={`Remove ${val}`} onClick={() => setWebsiteContent({ ...websiteContent, coreValues: websiteContent.coreValues.filter((_, i) => i !== idx) })} className="hover:text-[var(--color-error-text)] transition ml-0.5"><X className="w-3 h-3" /></button></span>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input type="text" value={newValue} onChange={e => setNewValue(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && newValue.trim()) { setWebsiteContent({ ...websiteContent, coreValues: [...websiteContent.coreValues, newValue.trim()] }); setNewValue('') } }} placeholder="Add a core value" className="flex-1 px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" />
                      <button onClick={() => { if (newValue.trim()) { setWebsiteContent({ ...websiteContent, coreValues: [...websiteContent.coreValues, newValue.trim()] }); setNewValue('') } }} disabled={!newValue.trim()} className="btn-action" style={{ flex: 'none', padding: '0.625rem 1rem' }}><Plus className="w-4 h-4" /></button>
                    </div>
                  </div>
                  <div className="flex justify-end"><button onClick={saveWebsiteContent} className="px-4 py-2 bg-[var(--color-action)] text-[var(--color-action-contrast)] rounded-lg hover:bg-[var(--color-action-hover)] transition-colors flex items-center gap-2 text-sm font-semibold"><Save className="w-4 h-4" /> Save Changes</button></div>
                </div>
              </AccordionBody>
            </div>

            {/* ── Section 4: FAQ Management ── */}
            <div id="info-section-faq" className="scroll-mt-20 bg-[var(--color-bg-card)] rounded-2xl shadow-sm border border-[var(--color-border)] overflow-hidden">
              <button onClick={() => toggleInfoSection('faq')} aria-expanded={infoSections.faq} className="w-full flex items-center justify-between p-5 row-hover transition text-left">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 bg-primary/10 rounded-lg flex items-center justify-center"><HelpCircle className="w-4 h-4 text-[var(--color-primary-readable)]" /></div>
                  <div><h3 className="text-sm font-bold text-[var(--color-text-primary)]">FAQ Management</h3><p className="text-xs text-[var(--color-text-muted)]">{websiteContent.faq.length} question{websiteContent.faq.length !== 1 ? 's' : ''} on the school website</p></div>
                </div>
                <ChevronDown className={`w-5 h-5 text-[var(--color-text-muted)] transition-transform ${infoSections.faq ? 'rotate-180' : ''}`} />
              </button>
              <AccordionBody open={infoSections.faq}>
                <div className="border-t border-[var(--color-border)] p-5">
                  {/* Existing FAQs */}
                  <div className="space-y-3 mb-4">
                    {websiteContent.faq.map(item => (
                      <div key={item.id} className="border border-[var(--color-border)] rounded-xl p-4">
                        {editFaqId === item.id ? (
                          <div className="space-y-3">
                            <div><label className="form-label">Question</label><input type="text" defaultValue={item.q} id={`faq-q-${item.id}`} className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" /></div>
                            <div><label className="form-label">Answer</label><textarea defaultValue={item.a} id={`faq-a-${item.id}`} rows={3} className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition resize-none" /></div>
                            <div className="flex gap-2 justify-end">
                              <button onClick={() => setEditFaqId(null)} className="btn-cancel text-xs">Cancel</button>
                              <button onClick={() => {
                                const q = document.getElementById(`faq-q-${item.id}`).value.trim()
                                const a = document.getElementById(`faq-a-${item.id}`).value.trim()
                                if (!q || !a) { addToast('Both question and answer are required', 'error'); return }
                                setWebsiteContent({ ...websiteContent, faq: websiteContent.faq.map(f => f.id === item.id ? { ...f, q, a } : f) })
                                setEditFaqId(null)
                                addToast('FAQ updated', 'success')
                              }} className="btn-action text-xs">Save</button>
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div className="flex items-start justify-between gap-3 mb-2">
                              <h4 className="text-sm font-semibold text-[var(--color-text-primary)]">{item.q}</h4>
                              <div className="flex items-center gap-1 flex-shrink-0">
                                <button onClick={() => setEditFaqId(item.id)} className="icon-btn-ghost" title="Edit"><Edit className="w-3.5 h-3.5" /></button>
                                <button onClick={() => { setWebsiteContent({ ...websiteContent, faq: websiteContent.faq.filter(f => f.id !== item.id) }); addToast('FAQ removed', 'success') }} className="icon-btn-ghost hover:!text-[var(--color-error-text)]" title="Remove"><Trash2 className="w-3.5 h-3.5" /></button>
                              </div>
                            </div>
                            <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">{item.a}</p>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  {/* Add new FAQ */}
                  <div className="border-2 border-dashed border-[var(--color-border)] rounded-xl p-4 space-y-3">
                    <h4 className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wider">Add New Question</h4>
                    <div><input type="text" value={newFaqQ} onChange={e => setNewFaqQ(e.target.value)} placeholder="Question (e.g. What are the tuition fees?)" className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" /></div>
                    <div><textarea value={newFaqA} onChange={e => setNewFaqA(e.target.value)} placeholder="Answer" rows={3} className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition resize-none" /></div>
                    <div className="flex justify-end">
                      <button disabled={!newFaqQ.trim() || !newFaqA.trim()} onClick={() => {
                        setWebsiteContent({ ...websiteContent, faq: [...websiteContent.faq, { id: Date.now(), q: newFaqQ.trim(), a: newFaqA.trim() }] })
                        setNewFaqQ(''); setNewFaqA('')
                        addToast('FAQ added', 'success')
                      }} className="btn-action text-xs flex items-center gap-1.5"><Plus className="w-3.5 h-3.5" /> Add Question</button>
                    </div>
                  </div>
                  <div className="flex justify-end mt-4"><button onClick={saveWebsiteContent} className="px-4 py-2 bg-[var(--color-action)] text-[var(--color-action-contrast)] rounded-lg hover:bg-[var(--color-action-hover)] transition-colors flex items-center gap-2 text-sm font-semibold"><Save className="w-4 h-4" /> Save All FAQs</button></div>
                </div>
              </AccordionBody>
            </div>

            {/* ── Section 5: Academic Programs ── */}
            <div id="info-section-programs" className="scroll-mt-20 bg-[var(--color-bg-card)] rounded-2xl shadow-sm border border-[var(--color-border)] overflow-hidden">
              <button onClick={() => toggleInfoSection('programs')} aria-expanded={infoSections.programs} className="w-full flex items-center justify-between p-5 row-hover transition text-left">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 bg-primary/10 rounded-lg flex items-center justify-center"><GraduationCap className="w-4 h-4 text-[var(--color-primary-readable)]" /></div>
                  <div><h3 className="text-sm font-bold text-[var(--color-text-primary)]">Academic Programs</h3><p className="text-xs text-[var(--color-text-muted)]">{websiteContent.programs.length} program{websiteContent.programs.length !== 1 ? 's' : ''} listed on the website</p></div>
                </div>
                <ChevronDown className={`w-5 h-5 text-[var(--color-text-muted)] transition-transform ${infoSections.programs ? 'rotate-180' : ''}`} />
              </button>
              <AccordionBody open={infoSections.programs}>
                <div className="border-t border-[var(--color-border)] p-5">
                  <div className="space-y-3 mb-4">
                    {websiteContent.programs.map(prog => (
                      <div key={prog.id} className={`border rounded-xl p-4 ${prog.highlight ? 'border-primary/30 bg-primary/5' : 'border-[var(--color-border)]'}`}>
                        {editProgramId === prog.id ? (
                          <div className="space-y-3">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div><label className="form-label">Program Title</label><input type="text" defaultValue={prog.title} id={`prog-title-${prog.id}`} className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" /></div>
                              <div><label className="form-label">Age / Level</label><input type="text" defaultValue={prog.age} id={`prog-age-${prog.id}`} className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" /></div>
                            </div>
                            <div><label className="form-label">Description</label><textarea defaultValue={prog.description} id={`prog-desc-${prog.id}`} rows={2} className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition resize-none" /></div>
                            <div><label className="form-label">Features (comma-separated)</label><input type="text" defaultValue={prog.features.join(', ')} id={`prog-feat-${prog.id}`} className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" /></div>
                            <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" defaultChecked={prog.highlight} id={`prog-hl-${prog.id}`} className="w-4 h-4 rounded border-[var(--color-border)] text-[var(--color-primary-readable)] focus:ring-primary" /><span className="text-sm text-[var(--color-text-secondary)]">Highlight this program on the website</span></label>
                            <div className="flex gap-2 justify-end">
                              <button onClick={() => setEditProgramId(null)} className="btn-cancel text-xs">Cancel</button>
                              <button onClick={() => {
                                const title = document.getElementById(`prog-title-${prog.id}`).value.trim()
                                const age = document.getElementById(`prog-age-${prog.id}`).value.trim()
                                const desc = document.getElementById(`prog-desc-${prog.id}`).value.trim()
                                const feat = document.getElementById(`prog-feat-${prog.id}`).value.split(',').map(f => f.trim()).filter(Boolean)
                                const hl = document.getElementById(`prog-hl-${prog.id}`).checked
                                if (!title) { addToast('Program title is required', 'error'); return }
                                setWebsiteContent({ ...websiteContent, programs: websiteContent.programs.map(p => p.id === prog.id ? { ...p, title, age, description: desc, features: feat, highlight: hl } : p) })
                                setEditProgramId(null); addToast('Program updated', 'success')
                              }} className="btn-action text-xs">Save</button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex-1">
                              <div className="flex items-center gap-2 mb-1">
                                <h4 className="text-sm font-bold text-[var(--color-text-primary)]">{prog.title}</h4>
                                <span className="px-2 py-0.5 text-[9px] font-semibold rounded-full bg-primary/10 text-[var(--color-primary-readable)]">{prog.age}</span>
                                {prog.highlight && <span className="px-2 py-0.5 text-[9px] font-semibold rounded-full bg-[var(--color-warning-light)] text-[var(--color-warning-text)]">Featured</span>}
                              </div>
                              <p className="text-xs text-[var(--color-text-muted)] mb-2">{prog.description}</p>
                              <div className="flex flex-wrap gap-1">{prog.features.map(f => <span key={f} className="px-2 py-0.5 text-[9px] rounded bg-[var(--color-bg-subtle)] text-[var(--color-text-secondary)]">{f}</span>)}</div>
                            </div>
                            <div className="flex items-center gap-1 flex-shrink-0">
                              <button onClick={() => setEditProgramId(prog.id)} className="icon-btn-ghost" title="Edit"><Edit className="w-3.5 h-3.5" /></button>
                              <button onClick={() => { setWebsiteContent({ ...websiteContent, programs: websiteContent.programs.filter(p => p.id !== prog.id) }); addToast('Program removed', 'success') }} className="icon-btn-ghost hover:!text-[var(--color-error-text)]" title="Remove"><Trash2 className="w-3.5 h-3.5" /></button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  {showAddProgram ? (
                    <div className="border-2 border-dashed border-[var(--color-border)] rounded-xl p-4 space-y-3">
                      <h4 className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wider">Add New Program</h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div><label className="form-label">Title</label><input type="text" id="new-prog-title" placeholder="e.g. Senior High School" className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" /></div>
                        <div><label className="form-label">Age / Level</label><input type="text" id="new-prog-age" placeholder="e.g. Grades 11-12" className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" /></div>
                      </div>
                      <div><label className="form-label">Description</label><textarea id="new-prog-desc" rows={2} placeholder="Brief description" className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition resize-none" /></div>
                      <div><label className="form-label">Features (comma-separated)</label><input type="text" id="new-prog-feat" placeholder="e.g. Board exam prep, Practical training" className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" /></div>
                      <div className="flex gap-2 justify-end">
                        <button onClick={() => setShowAddProgram(false)} className="btn-cancel text-xs">Cancel</button>
                        <button onClick={() => {
                          const title = document.getElementById('new-prog-title').value.trim()
                          const age = document.getElementById('new-prog-age').value.trim()
                          const desc = document.getElementById('new-prog-desc').value.trim()
                          const feat = document.getElementById('new-prog-feat').value.split(',').map(f => f.trim()).filter(Boolean)
                          if (!title) { addToast('Program title is required', 'error'); return }
                          setWebsiteContent({ ...websiteContent, programs: [...websiteContent.programs, { id: Date.now(), title, age, description: desc, features: feat, highlight: false }] })
                          setShowAddProgram(false); addToast('Program added', 'success')
                        }} className="btn-action text-xs flex items-center gap-1.5"><Plus className="w-3.5 h-3.5" /> Add Program</button>
                      </div>
                    </div>
                  ) : (
                    <button onClick={() => setShowAddProgram(true)} className="w-full py-3 border-2 border-dashed border-[var(--color-border)] rounded-xl text-xs text-[var(--color-text-muted)] font-medium hover:border-[var(--color-primary-readable)] hover:text-[var(--color-primary-readable)] transition flex items-center justify-center gap-1.5"><Plus className="w-3.5 h-3.5" /> Add New Program</button>
                  )}
                  <div className="flex justify-end mt-4"><button onClick={saveWebsiteContent} className="px-4 py-2 bg-[var(--color-action)] text-[var(--color-action-contrast)] rounded-lg hover:bg-[var(--color-action-hover)] transition-colors flex items-center gap-2 text-sm font-semibold"><Save className="w-4 h-4" /> Save Programs</button></div>
                </div>
              </AccordionBody>
            </div>

            {/* ── Section 6: Admission Requirements & Steps ── */}
            <div id="info-section-admissions" className="scroll-mt-20 bg-[var(--color-bg-card)] rounded-2xl shadow-sm border border-[var(--color-border)] overflow-hidden">
              <button onClick={() => toggleInfoSection('admissions')} aria-expanded={infoSections.admissions} className="w-full flex items-center justify-between p-5 row-hover transition text-left">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 bg-primary/10 rounded-lg flex items-center justify-center"><Tag className="w-4 h-4 text-[var(--color-primary-readable)]" /></div>
                  <div><h3 className="text-sm font-bold text-[var(--color-text-primary)]">Admission</h3><p className="text-xs text-[var(--color-text-muted)]">Enrollment requirements and steps shown on the website</p></div>
                </div>
                <ChevronDown className={`w-5 h-5 text-[var(--color-text-muted)] transition-transform ${infoSections.admissions ? 'rotate-180' : ''}`} />
              </button>
              <AccordionBody open={infoSections.admissions}>
                <div className="border-t border-[var(--color-border)] p-5 space-y-5">
                  {/* Requirements */}
                  <div>
                    <h4 className="text-sm font-semibold text-[var(--color-text-primary)] mb-3">Enrollment Requirements</h4>
                    <div className="space-y-2 mb-3">
                      {websiteContent.requirements.map(req => (
                        <div key={req.id} className="flex items-start gap-3 p-3 bg-[var(--color-bg-subtle)] rounded-lg">
                          <span className="text-lg flex-shrink-0">{req.icon}</span>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-[var(--color-text-primary)]">{req.title}</p>
                            <p className="text-xs text-[var(--color-text-muted)]">{req.desc}</p>
                          </div>
                          <button onClick={() => { setWebsiteContent({ ...websiteContent, requirements: websiteContent.requirements.filter(r => r.id !== req.id) }); addToast('Requirement removed', 'success') }} className="icon-btn-ghost flex-shrink-0 hover:!text-[var(--color-error-text)]"><Trash2 className="w-3.5 h-3.5" /></button>
                        </div>
                      ))}
                    </div>
                    {showAddRequirement ? (
                      <div className="border-2 border-dashed border-[var(--color-border)] rounded-xl p-4 space-y-3">
                        <div className="grid grid-cols-[60px_1fr] gap-3">
                          <div><label className="form-label">Icon</label><input type="text" id="new-req-icon" defaultValue="📄" maxLength={2} className="w-full px-3 py-2.5 text-sm text-center border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" /></div>
                          <div><label className="form-label">Title</label><input type="text" id="new-req-title" placeholder="e.g. Birth Certificate" className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" /></div>
                        </div>
                        <div><label className="form-label">Description</label><input type="text" id="new-req-desc" placeholder="e.g. Original and photocopy (PSA issued)" className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" /></div>
                        <div className="flex gap-2 justify-end">
                          <button onClick={() => setShowAddRequirement(false)} className="btn-cancel text-xs">Cancel</button>
                          <button onClick={() => {
                            const icon = document.getElementById('new-req-icon').value.trim() || '📄'
                            const title = document.getElementById('new-req-title').value.trim()
                            const desc = document.getElementById('new-req-desc').value.trim()
                            if (!title) { addToast('Title is required', 'error'); return }
                            setWebsiteContent({ ...websiteContent, requirements: [...websiteContent.requirements, { id: Date.now(), icon, title, desc }] })
                            setShowAddRequirement(false); addToast('Requirement added', 'success')
                          }} className="btn-action text-xs flex items-center gap-1.5"><Plus className="w-3.5 h-3.5" /> Add</button>
                        </div>
                      </div>
                    ) : (
                      <button onClick={() => setShowAddRequirement(true)} className="text-xs text-[var(--color-primary-readable)] font-medium hover:underline flex items-center gap-1"><Plus className="w-3.5 h-3.5" /> Add Requirement</button>
                    )}
                  </div>

                  {/* Enrollment Steps */}
                  <div>
                    <h4 className="text-sm font-semibold text-[var(--color-text-primary)] mb-3">How to Enroll (Steps)</h4>
                    <div className="space-y-2 mb-3">
                      {websiteContent.steps.map((step, idx) => (
                        <div key={step.id} className="flex items-start gap-3 p-3 bg-[var(--color-bg-subtle)] rounded-lg">
                          <div className="w-7 h-7 rounded-full bg-primary text-[var(--color-primary-contrast)] flex items-center justify-center text-xs font-bold flex-shrink-0">{idx + 1}</div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-[var(--color-text-primary)]">{step.title}</p>
                            <p className="text-xs text-[var(--color-text-muted)]">{step.desc}</p>
                          </div>
                          <button onClick={() => { setWebsiteContent({ ...websiteContent, steps: websiteContent.steps.filter(s => s.id !== step.id) }); addToast('Step removed', 'success') }} className="icon-btn-ghost flex-shrink-0 hover:!text-[var(--color-error-text)]"><Trash2 className="w-3.5 h-3.5" /></button>
                        </div>
                      ))}
                    </div>
                    {showAddStep ? (
                      <div className="border-2 border-dashed border-[var(--color-border)] rounded-xl p-4 space-y-3">
                        <div><label className="form-label">Step Title</label><input type="text" id="new-step-title" placeholder="e.g. Submit Online Form" className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" /></div>
                        <div><label className="form-label">Description</label><input type="text" id="new-step-desc" placeholder="e.g. Fill out our online enrollment form" className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" /></div>
                        <div className="flex gap-2 justify-end">
                          <button onClick={() => setShowAddStep(false)} className="btn-cancel text-xs">Cancel</button>
                          <button onClick={() => {
                            const title = document.getElementById('new-step-title').value.trim()
                            const desc = document.getElementById('new-step-desc').value.trim()
                            if (!title) { addToast('Step title is required', 'error'); return }
                            setWebsiteContent({ ...websiteContent, steps: [...websiteContent.steps, { id: Date.now(), title, desc }] })
                            setShowAddStep(false); addToast('Step added', 'success')
                          }} className="btn-action text-xs flex items-center gap-1.5"><Plus className="w-3.5 h-3.5" /> Add Step</button>
                        </div>
                      </div>
                    ) : (
                      <button onClick={() => setShowAddStep(true)} className="text-xs text-[var(--color-primary-readable)] font-medium hover:underline flex items-center gap-1"><Plus className="w-3.5 h-3.5" /> Add Step</button>
                    )}
                  </div>

                  <div className="flex justify-end"><button onClick={saveWebsiteContent} className="px-4 py-2 bg-[var(--color-action)] text-[var(--color-action-contrast)] rounded-lg hover:bg-[var(--color-action-hover)] transition-colors flex items-center gap-2 text-sm font-semibold"><Save className="w-4 h-4" /> Save Admission Info</button></div>
                </div>
              </AccordionBody>
            </div>

            {/* ── Section 7: Campus Configuration ── */}
            <div id="info-section-campuses" className="scroll-mt-20 bg-[var(--color-bg-card)] rounded-2xl shadow-sm border border-[var(--color-border)] overflow-hidden">
              <button onClick={() => toggleInfoSection('campuses')} aria-expanded={infoSections.campuses} className="w-full flex items-center justify-between p-5 row-hover transition text-left">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 bg-primary/10 rounded-lg flex items-center justify-center"><Building2 className="w-4 h-4 text-[var(--color-primary-readable)]" /></div>
                  <div><h3 className="text-sm font-bold text-[var(--color-text-primary)]">Campus Configuration</h3><p className="text-xs text-[var(--color-text-muted)]">{editCampuses.length} campus{editCampuses.length !== 1 ? 'es' : ''} configured</p></div>
                </div>
                <ChevronDown className={`w-5 h-5 text-[var(--color-text-muted)] transition-transform ${infoSections.campuses ? 'rotate-180' : ''}`} />
              </button>
              <AccordionBody open={infoSections.campuses}>
                <div className="border-t border-[var(--color-border)] p-5">
                  <div className="flex items-center justify-between mb-4">
                    <p className="text-xs text-[var(--color-text-muted)]">Manage campus locations, departments, and programs</p>
                    <button
                      onClick={() => addToast('To add a new campus, please contact platform support — campus provisioning is tied to your subscription.', 'info')}
                      title="Campus provisioning is managed by platform support"
                      className="text-xs text-[var(--color-text-muted)] font-medium flex items-center gap-1 cursor-default hover:text-[var(--color-text-secondary)]"
                    ><Lock className="w-3.5 h-3.5" /> Add Campus</button>
                  </div>
                  <div className="space-y-3">
                    {editCampuses.map(campus => (
                      <div key={campus.id} className={`border rounded-xl p-4 transition-colors ${campus.isActive ? 'border-[var(--color-border)] hover:border-[var(--color-primary-readable)]' : 'border-[var(--color-border)] opacity-60'}`}>
                        <div className="flex items-start justify-between mb-2">
                          <div>
                            <div className="flex items-center gap-2 mb-1">
                              <h4 className="text-sm font-bold text-[var(--color-text-primary)]">{campus.name}</h4>
                              <span className={`px-1.5 py-0.5 text-[9px] font-semibold rounded-full uppercase tracking-wider ${campus.isActive ? 'bg-[var(--color-success-light)] text-[var(--color-success-text)]' : 'bg-[var(--color-bg-subtle)] text-[var(--color-text-muted)]'}`}>{campus.isActive ? 'Active' : 'Inactive'}</span>
                            </div>
                            <p className="text-xs text-[var(--color-text-muted)] font-mono">Key: {campus.key}</p>
                          </div>
                          <div className="flex items-center gap-1">
                            <button onClick={() => { setCampusForm({ name: campus.name, key: campus.key, address: campus.address || '', contactNumber: campus.contactNumber || '', email: campus.email || '', hasBasicEd: campus.hasBasicEd !== false, hasCollege: campus.hasCollege || false, collegePrograms: [...(campus.collegePrograms || [])], newProgram: '' }); setEditCampusId(campus.id); setShowAddCampus(true) }} className="icon-btn-ghost" title="Edit campus details"><Edit className="w-4 h-4" /></button>
                          </div>
                        </div>
                        {campus.address && <p className="text-xs text-[var(--color-text-secondary)] flex items-center gap-1.5 mb-1"><MapPin className="w-3 h-3 text-[var(--color-text-muted)]" /> {campus.address}</p>}
                        {campus.contactNumber && <p className="text-xs text-[var(--color-text-muted)] mb-2">{campus.contactNumber} · {campus.email}</p>}
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {campus.hasBasicEd !== false && <span className="px-2 py-0.5 text-[9px] font-semibold rounded-lg bg-[var(--color-success-light)] text-[var(--color-success-text)] flex items-center gap-1"><BookOpen className="w-2.5 h-2.5" /> Basic Ed</span>}
                          {campus.hasCollege && <span className="px-2 py-0.5 text-[9px] font-semibold rounded-lg bg-[var(--color-info-light)] text-[var(--color-info-text)] flex items-center gap-1"><GraduationCap className="w-2.5 h-2.5" /> College</span>}
                          {(campus.collegePrograms || []).map(prog => <span key={prog} className="px-2 py-0.5 text-[9px] rounded-lg bg-[var(--color-bg-subtle)] text-[var(--color-text-secondary)]">{prog}</span>)}
                        </div>
                        {campus.workflowConfirmed === false && <p className="text-[9px] text-[var(--color-warning-text)] mt-2 flex items-center gap-1"><AlertCircle className="w-3 h-3" /> Workflow not yet confirmed</p>}
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 flex items-center justify-end"><button onClick={() => saveSection('campuses', editCampuses)} className="px-4 py-2 bg-[var(--color-action)] text-[var(--color-action-contrast)] rounded-lg hover:bg-[var(--color-action-hover)] transition-colors flex items-center gap-2 text-sm font-semibold">{savedSection === 'campuses' ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}{savedSection === 'campuses' ? 'Saved!' : 'Save Campuses'}</button></div>
                </div>
              </AccordionBody>
            </div>
          </div>
        )}


        {/* Edit Campus Modal — add/remove is platform-managed (tied to subscription), not a school-side action */}
        {showAddCampus && (
          <ModalPortal>
          <div className="modal-backdrop">
            <div className="modal-panel" style={{ maxWidth: '36rem' }}>
              <div className="modal-header">
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-[var(--color-text-primary)]">Edit Campus</h3>
                  <p className="text-xs text-[var(--color-text-muted)] mt-0.5">Editing {campusForm.name}</p>
                </div>
                <button aria-label="Close" onClick={() => setShowAddCampus(false)} className="icon-btn-ghost ml-2 flex-shrink-0"><X className="w-5 h-5" /></button>
              </div>
              <div className="overflow-y-auto flex-1 p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="form-label flex items-center gap-1.5">Campus Name <Lock className="w-3 h-3 text-[var(--color-text-muted)]" /></label>
                    <input type="text" value={campusForm.name} disabled readOnly className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-muted)] outline-none cursor-not-allowed" />
                    <p className="text-[10px] text-[var(--color-text-muted)] mt-1">Managed by platform support.</p>
                  </div>
                  <div>
                    <label className="form-label flex items-center gap-1.5">Campus Key <Lock className="w-3 h-3 text-[var(--color-text-muted)]" /></label>
                    <input type="text" value={campusForm.key} disabled readOnly className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-muted)] outline-none cursor-not-allowed" />
                    <p className="text-[10px] text-[var(--color-text-muted)] mt-1">Used for data filtering — managed by platform support.</p>
                  </div>
                </div>
                <div><label className="form-label">Address</label><input type="text" value={campusForm.address} onChange={e => setCampusForm({ ...campusForm, address: e.target.value })} placeholder="e.g. Valladolid, Carcar City, Cebu" className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" /></div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div><label className="form-label">Contact Number</label><input type="text" value={campusForm.contactNumber} onChange={e => setCampusForm({ ...campusForm, contactNumber: e.target.value })} placeholder="(032) XXX-XXXX" className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" /></div>
                  <div><label className="form-label">Email</label><input type="email" value={campusForm.email} onChange={e => setCampusForm({ ...campusForm, email: e.target.value })} placeholder="e.g. " className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" /></div>
                </div>
                <div>
                  <label className="form-label mb-2">Departments</label>
                  <div className="flex gap-4">
                    <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={campusForm.hasBasicEd} onChange={e => setCampusForm({ ...campusForm, hasBasicEd: e.target.checked })} className="w-4 h-4 rounded border-[var(--color-border)] text-[var(--color-primary-readable)] focus:ring-primary" /><span className="text-sm text-[var(--color-text-secondary)] flex items-center gap-1.5"><BookOpen className="w-3.5 h-3.5" /> Basic Education</span></label>
                    <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={campusForm.hasCollege} onChange={e => setCampusForm({ ...campusForm, hasCollege: e.target.checked })} className="w-4 h-4 rounded border-[var(--color-border)] text-[var(--color-primary-readable)] focus:ring-primary" /><span className="text-sm text-[var(--color-text-secondary)] flex items-center gap-1.5"><GraduationCap className="w-3.5 h-3.5" /> College</span></label>
                  </div>
                </div>
                {campusForm.hasCollege && (
                  <div>
                    <label className="form-label mb-2">College Programs</label>
                    {campusForm.collegePrograms.length > 0 && (
                      <div className="flex flex-wrap gap-2 mb-3">
                        {campusForm.collegePrograms.map(prog => (
                          <span key={prog} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[var(--color-info-light)] text-[var(--color-info-text)] rounded-lg">
                            {prog}<button aria-label={`Remove ${prog}`} onClick={() => setCampusForm({ ...campusForm, collegePrograms: campusForm.collegePrograms.filter(p => p !== prog) })} className="hover:text-[var(--color-error-text)] transition ml-0.5"><X className="w-3 h-3" /></button>
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <input type="text" value={campusForm.newProgram} onChange={e => setCampusForm({ ...campusForm, newProgram: e.target.value })}
                        onKeyDown={e => { if (e.key !== 'Enter') return; e.preventDefault(); if (campusForm.newProgram.trim()) { const prog = campusForm.newProgram.trim(); if (!campusForm.collegePrograms.includes(prog)) setCampusForm({ ...campusForm, collegePrograms: [...campusForm.collegePrograms, prog], newProgram: '' }) } }}
                        placeholder="e.g. BS Criminology" className="flex-1 px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" />
                      <button onClick={() => { const prog = campusForm.newProgram.trim(); if (prog && !campusForm.collegePrograms.includes(prog)) setCampusForm({ ...campusForm, collegePrograms: [...campusForm.collegePrograms, prog], newProgram: '' }) }} disabled={!campusForm.newProgram.trim()} className="btn-action" style={{ flex: 'none', padding: '0.625rem 1rem' }}><Plus className="w-4 h-4" /></button>
                    </div>
                    <p className="text-[10px] text-[var(--color-text-muted)] mt-1.5">Press Enter or click + to add</p>
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button onClick={() => setShowAddCampus(false)} className="btn-cancel">Cancel</button>
                <button className="btn-action" onClick={() => {
                  // Add-campus is intentionally not possible from this modal — campus
                  // provisioning is platform-managed (tied to subscription). This always
                  // edits the campus that was opened via the Edit button.
                  if (!editCampusId) { addToast('No campus selected to edit.', 'error'); return }
                  const name = campusForm.name.trim(); const key = campusForm.key.trim()
                  if (!name || !key) { addToast('Campus name/key is missing — contact platform support.', 'error'); return }
                  setEditCampuses(editCampuses.map(c => c.id === editCampusId ? { ...c, address: campusForm.address.trim(), contactNumber: campusForm.contactNumber.trim(), email: campusForm.email.trim(), hasBasicEd: campusForm.hasBasicEd, hasCollege: campusForm.hasCollege, collegePrograms: campusForm.hasCollege ? campusForm.collegePrograms : [] } : c))
                  addToast(`${name} updated! Click "Save Campuses" to apply.`, 'success')
                  setShowAddCampus(false)
                }}>Save Changes</button>
              </div>
            </div>
          </div>
          </ModalPortal>
        )}

        <TypeToConfirmDialog
          open={showResetContentConfirm}
          title="Reset School Info?"
          message="This replaces your school's name, logo, mission, vision, programs, and all other website content with the generic shipped defaults. Your actual content will be gone until you re-enter it. This can't be undone once saved."
          matchText={websiteContent.schoolName || 'RESET'}
          matchLabel="school name"
          confirmLabel="Reset Everything"
          onConfirm={handleResetWebsiteContent}
          onCancel={() => setShowResetContentConfirm(false)}
        />

        {/* ═══ TICKETS TAB ═══ */}

        {activeTab === 'grades' && (
          settingsCampusKey ? (
            <GradeLevelsTab
              key={settingsCampusKey}
              campusKey={settingsCampusKey}
              campusName={settingsCampusName}
              effectiveGroups={getCampusBasicEdGroups(settingsCampusKey)}   // read for THIS campus directly: the context's working campus updates one render later, and this tab copies the list when it opens
              schoolGroups={schoolBasicEdGroups}
              hasOwnList={!!campusGradeLevels?.[settingsCampusKey]?.basicEdGroups}
              getProgramYears={(prog) => getProgramYearLevels(settingsCampusKey, prog)}
              getSectionNames={(level) => getSectionNames(settingsCampusKey, level)}
              getCapacity={(level) => campusGradeLevels?.[settingsCampusKey]?.capacity?.[level] ?? null}
              defaultCapacity={campusGradeLevels?.[settingsCampusKey]?.defaultCapacity ?? null}
              schoolYear={getCampusCurrentSchoolYear(settingsCampusKey)}
              schoolYearLevels={schoolCollegeYearLevels}
              programs={(campuses.find(c => c.key === settingsCampusKey)?.college?.programs ?? campuses.find(c => c.key === settingsCampusKey)?.collegePrograms ?? [])}
              onAddProgram={addCollegeProgram}
              onRemoveProgram={removeCollegeProgram}
              onSave={saveGradeLevels}
              onDirtyChange={(d) => reportDirty('grades', d)}
              onReset={() => {
                const { [settingsCampusKey]: _removed, ...rest } = campusGradeLevels || {}
                updateConfig('campusGradeLevels', rest)
                addToast(`${settingsCampusName} now uses the school-wide grade levels.`, 'success')
              }}
              addToast={addToast}
            />
          ) : (
            <div className="bg-[var(--color-bg-card)] rounded-2xl shadow-sm p-6 border border-[var(--color-border)]">
              <h2 className="text-lg font-bold text-[var(--color-text-primary)] mb-1">Grade Levels</h2>
              <p className="text-sm text-[var(--color-text-secondary)]">Grade levels are set for one campus at a time. Choose a campus from the Campus menu in the header.</p>
            </div>
          )
        )}

        {/* Discounts Tab */}
        {activeTab === 'discounts' && (
          <DiscountsTab
            key={`${settingsCampusKey}-${resetKey}`}
            onDirtyChange={(d) => reportDirty('discounts', d)}
            discounts={discounts}
            setDiscounts={setDiscounts}
            userCampus={settingsCampusName}
            userRole={user?.role}
          />
        )}

        {/* Receipt Settings Tab — accounting only */}
        {activeTab === 'receipt' && (
          <div className="bg-[var(--color-bg-card)] rounded-2xl shadow-sm p-6 border border-[var(--color-border)]">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-10 h-10 bg-primary/10 rounded-xl flex items-center justify-center">
                <Receipt className="w-5 h-5 text-[var(--color-primary-readable)]" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-[var(--color-text-primary)]">Receipt &amp; Payment Settings</h2>
                <p className="text-sm text-[var(--color-text-muted)]">
                  Configure receipts for <strong>{settingsCampusName || 'your campus'}</strong> only — other campuses are not affected.
                </p>
              </div>
            </div>

            <div className="max-w-lg space-y-6">
              {/* Cashier Name */}
              <div className="bg-[var(--color-bg-subtle)] rounded-xl p-5">
                <h3 className="text-sm font-semibold text-[var(--color-text-primary)] mb-1">Cashier / Accounting Officer Name</h3>
                <p className="text-xs text-[var(--color-text-muted)] mb-3">
                  This name appears on the signature line of every printed official receipt.
                </p>
                <input
                  type="text"
                  value={cashierName}
                  onChange={e => { setCashierName(e.target.value); markReceiptEdited() }}
                  placeholder="e.g. Maria Santos"
                  className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-card)] text-[var(--color-text-primary)] focus:ring-2 focus:ring-primary outline-none transition"
                />
              </div>

              {/* Minimum payment */}
              <div className="bg-[var(--color-bg-subtle)] rounded-xl p-5">
                <h3 className="text-sm font-semibold text-[var(--color-text-primary)] mb-1">Minimum Payment</h3>
                <p className="text-xs text-[var(--color-text-muted)] mb-3">
                  The least amount accounting can accept, and which payments it applies to. Default is ₱{DEFAULT_MINIMUM_PAYMENT.toLocaleString()} on the
                  first payment (the enrollment down payment). If what is left to pay is lower, that amount is used instead.
                </p>
                <div className="mb-3">
                  <label htmlFor="min-payment-rule" className="form-label">Minimum applies to</label>
                  <GroupedSelect id="min-payment-rule" hideAll value={minRule}
                    onChange={v => { setMinRule(v); markReceiptEdited() }}
                    options={MINIMUM_PAYMENT_RULES} />
                </div>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)] font-semibold text-sm">₱</span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    inputMode="numeric"
                    value={minPayment}
                    disabled={minRule === 'none'}
                    aria-label="Minimum amount"
                    onChange={e => { setMinPayment(e.target.value); setMinPaymentError(''); markReceiptEdited() }}
                    placeholder={String(DEFAULT_MINIMUM_PAYMENT)}
                    className={`w-full pl-7 pr-3 py-2.5 text-sm border rounded-xl bg-[var(--color-bg-card)] text-[var(--color-text-primary)] outline-none transition ${minPaymentError ? 'border-[var(--color-error)]' : 'border-[var(--color-border)] focus:ring-2 focus:ring-primary'}`}
                  />
                </div>
                {minPaymentError && <p className="text-xs text-[var(--color-error-text)] mt-1">{minPaymentError}</p>}
                {String(minPayment) !== String(DEFAULT_MINIMUM_PAYMENT) && (
                  <button
                    type="button"
                    onClick={() => { setMinPayment(String(DEFAULT_MINIMUM_PAYMENT)); setMinPaymentError(''); markReceiptEdited() }}
                    className="mt-2 text-xs text-[var(--color-primary-readable)] hover:underline"
                  >
                    Reset to default (₱{DEFAULT_MINIMUM_PAYMENT.toLocaleString()})
                  </button>
                )}
              </div>

              {/* Payment due date */}
              <div className="bg-[var(--color-bg-subtle)] rounded-xl p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--color-text-primary)] mb-1">Payment Due Date</h3>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    The default date a student's remaining balance is due. Accounting can move an individual
                    student's date (promissory note) from the Payments page — that never changes this default.
                  </p>
                </div>

                <div>
                  <label className="form-label">Default due date is based on</label>
                  <GroupedSelect
                    value={duePolicy.mode}
                    onChange={v => patchDuePolicy({ mode: v })}
                    allLabel={null}
                    options={[
                      { value: 'exam',  label: 'Exam date (from the school calendar)' },
                      { value: 'fixed', label: 'A fixed date' },
                    ]}
                  />
                </div>

                {duePolicy.mode === 'exam' && (
                  <div>
                    <label className="form-label">Days before the exam</label>
                    <input
                      type="number" min="0" step="1" inputMode="numeric"
                      value={duePolicy.offsetDays}
                      onChange={e => patchDuePolicy({ offsetDays: e.target.value === '' ? '' : Math.max(0, parseInt(e.target.value, 10) || 0) })}
                      className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-card)] text-[var(--color-text-primary)] focus:ring-2 focus:ring-primary outline-none transition"
                    />
                    <p className="text-[11px] text-[var(--color-text-muted)] mt-1">0 = due on the first day of the exam. Uses events named "…Exam…" in Settings → School Year.</p>
                  </div>
                )}

                <div>
                  <DatePicker
                    label={duePolicy.mode === 'exam' ? 'Fallback date (used when no exam is scheduled)' : 'Due date'}
                    value={duePolicy.fixedDate}
                    onChange={v => patchDuePolicy({ fixedDate: v })}
                  />
                  {duePolicy.fixedDate && (
                    <button
                      type="button"
                      onClick={() => patchDuePolicy({ fixedDate: '' })}
                      className="mt-1 inline-flex items-center gap-1.5 min-h-[40px] pr-2 text-xs text-[var(--color-primary-readable)] hover:underline"
                    >
                      <X className="w-3 h-3" /> Clear date
                    </button>
                  )}
                </div>

                {/* What the policy gives right now — uses the same logic as Payments/Enrollments */}
                {(() => {
                  const today = todayYMD()
                  const rows = [['basicEd', 'Basic Ed'], ['college', 'College']].map(([dept, label]) => {
                    const r = resolveDueDate(duePolicy, { department: dept, schoolYear: currentSchoolYear, schoolYears, fromDate: today })
                    let text, tone = 'ok'
                    if (r.source === 'exam')          text = `${r.date} (${r.exam.name})`
                    else if (r.source === 'fallback') { text = `${r.date} (fallback — no upcoming exam on the calendar)`; tone = 'warn' }
                    else if (r.source === 'fixed')    text = r.date
                    else { text = duePolicy.mode === 'exam' ? 'Not set — no upcoming exam on the calendar and no fallback date' : 'Not set — pick a date above'; tone = 'error' }
                    if (r.date && r.date < today) { text += ' — already passed'; tone = 'warn' }
                    return { label, text, tone }
                  })
                  const hasError = rows.some(r => r.tone === 'error')
                  const hasWarn  = rows.some(r => r.tone === 'warn')
                  const toneCls  = { ok: 'text-[var(--color-text-muted)]', warn: 'text-[var(--color-warning-text)]', error: 'text-[var(--color-error-text)] font-semibold' }
                  return (
                    <>
                      <div className="border border-dashed border-[var(--color-border)] rounded-xl p-3 text-xs space-y-1">
                        <p className="font-semibold text-[var(--color-text-secondary)]">Right now, a new student's due date would be:</p>
                        {rows.map(r => (
                          <p key={r.label} className={toneCls[r.tone]}><span className="font-semibold text-[var(--color-text-primary)]">{r.label}:</span> {r.text}</p>
                        ))}
                      </div>
                      {(hasError || hasWarn) && (
                        <div className={`flex items-start gap-2 p-3 rounded-xl border text-xs ${hasError ? 'bg-[var(--color-error-light)] border-[var(--color-error-border)] text-[var(--color-error-text)]' : 'bg-[var(--color-warning-light)] border-[var(--color-warning-border)] text-[var(--color-warning-text)]'}`}>
                          <Info className="w-4 h-4 flex-shrink-0 mt-0.5" />
                          <p>
                            {hasError
                              ? 'Students enrolled now would have no due date, so their balance can never become overdue. Add an "…Exam…" event in Settings → School Year, or set a fallback date.'
                              : 'A date is already in the past or comes from the fallback. Check the School Year calendar so new students get the date you expect.'}
                          </p>
                        </div>
                      )}
                      {dueError && <p className="text-xs text-[var(--color-error-text)]">{dueError}</p>}
                    </>
                  )
                })()}
              </div>

              {/* Due date extensions (promissory note) — what Payments -> Extend Due Date offers */}
              <div className="bg-[var(--color-bg-subtle)] rounded-xl p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--color-text-primary)] mb-1">Due Date Extensions</h3>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    What accounting sees in Payments → Extend Due Date for {settingsCampusName || 'this campus'}.
                    Extensions already saved keep the reason they were saved with.
                  </p>
                </div>

                <div>
                  <label className="form-label">Warn after (days)</label>
                  <input
                    type="number" min="1" max={MAX_EXTENSION_DAYS_SETTING} step="1" inputMode="numeric"
                    value={extDraft.warnAfterDays}
                    onChange={e => patchExt({ warnAfterDays: e.target.value === '' ? '' : parseInt(e.target.value, 10) })}
                    className="w-full sm:w-40 px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-card)] text-[var(--color-text-primary)] focus:ring-2 focus:ring-primary outline-none transition"
                  />
                  <p className="text-[11px] text-[var(--color-text-muted)] mt-1">A longer extension still saves; accounting sees a reminder to check that the promissory note covers it.</p>
                </div>

                <div>
                  <label className="form-label">Quick buttons (days)</label>
                  <div className="flex flex-wrap items-center gap-2">
                    {extDraft.quickDays.map((n, i) => (
                      <div key={i} className="flex items-center gap-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] pl-2 pr-1">
                        <span className="text-xs text-[var(--color-text-muted)]">+</span>
                        <input
                          type="number" min="1" max={MAX_EXTENSION_DAYS_SETTING} step="1" inputMode="numeric"
                          aria-label={`Quick button ${i + 1} (days)`}
                          value={n}
                          onChange={e => patchExt({ quickDays: extDraft.quickDays.map((d, j) => j === i ? (e.target.value === '' ? '' : parseInt(e.target.value, 10)) : d) })}
                          className="w-14 py-2 text-sm text-center bg-transparent text-[var(--color-text-primary)] outline-none"
                        />
                        <span className="text-xs text-[var(--color-text-muted)]">days</span>
                        {extDraft.quickDays.length > 1 && (
                          <button type="button" aria-label={`Remove quick button ${i + 1}`}
                            onClick={() => patchExt({ quickDays: extDraft.quickDays.filter((_, j) => j !== i) })}
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[var(--color-text-muted)] hover:text-[var(--color-error-text)] transition">
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                    {extDraft.quickDays.length < MAX_EXTENSION_QUICK_BUTTONS && (
                      <button type="button"
                        onClick={() => patchExt({ quickDays: [...extDraft.quickDays, ''] })}
                        className="min-h-[40px] px-3 inline-flex items-center gap-1.5 text-xs font-medium rounded-xl border border-dashed border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-card)] transition">
                        <Plus className="w-3.5 h-3.5" /> Add button
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--color-text-muted)] mt-1">1 to {MAX_EXTENSION_QUICK_BUTTONS} buttons, counted from the current due date (or today if it has passed).</p>
                </div>

                <div>
                  <label className="form-label">Reasons</label>
                  <div className="space-y-2">
                    {extDraft.reasons.map((r, i) => (
                      <div key={r.value} className="flex items-center gap-2">
                        <input
                          type="text" maxLength={80}
                          aria-label={`Reason ${i + 1}`}
                          value={r.label}
                          onChange={e => patchExt({ reasons: extDraft.reasons.map((x, j) => j === i ? { ...x, label: e.target.value } : x) })}
                          className="flex-1 min-w-0 px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-card)] text-[var(--color-text-primary)] focus:ring-2 focus:ring-primary outline-none transition"
                        />
                        <button type="button" aria-label={`Remove reason ${r.label || i + 1}`}
                          onClick={() => patchExt({ reasons: extDraft.reasons.filter((_, j) => j !== i) })}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[var(--color-text-muted)] hover:text-[var(--color-error-text)] hover:bg-[var(--color-bg-card)] transition">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                    <div className="flex items-center gap-2">
                      <div className="flex-1 min-w-0 px-3 py-2.5 text-sm rounded-xl border border-dashed border-[var(--color-border)] text-[var(--color-text-secondary)]">
                        {EXTENSION_OTHER_REASON.label}
                        <span className="block text-[11px] text-[var(--color-text-muted)]">Always last; asks accounting to type a remark</span>
                      </div>
                      <div className="min-w-[40px]" />
                    </div>
                  </div>
                  <button type="button"
                    onClick={() => patchExt({ reasons: [...extDraft.reasons, { value: `custom_${Date.now()}`, label: '' }] })}
                    className="mt-2 min-h-[40px] px-3 inline-flex items-center gap-1.5 text-xs font-medium rounded-xl border border-dashed border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-card)] transition">
                    <Plus className="w-3.5 h-3.5" /> Add reason
                  </button>
                </div>

                {extError && <p className="text-xs text-[var(--color-error-text)] font-semibold">{extError}</p>}
              </div>

              {/* Receipt preview */}
              <div className="border border-dashed border-[var(--color-border)] rounded-xl p-5">
                <p className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wider mb-3 flex items-center gap-1.5">
                  <Receipt className="w-3.5 h-3.5" /> Receipt Preview
                </p>
                <div className="text-xs space-y-1.5 text-[var(--color-text-secondary)]">
                  <p className="font-bold text-sm text-[var(--color-text-primary)] text-center">{websiteContent.schoolName || 'School Name'}</p>
                  <p className="text-center text-[var(--color-text-muted)]">{settingsCampusName || 'Campus'}</p>
                  <div className="border-t border-[var(--color-border)] mt-2 pt-2">
                    <div className="flex justify-between"><span className="text-[var(--color-text-muted)]">OR No.:</span><span className="font-mono">OR-2526-XXXX</span></div>
                    <div className="flex justify-between mt-1"><span className="text-[var(--color-text-muted)]">Student:</span><span>Juan Dela Cruz</span></div>
                    <div className="flex justify-between mt-1"><span className="text-[var(--color-text-muted)]">Amount:</span><span className="font-bold text-[var(--color-success-text)]">₱5,000.00</span></div>
                  </div>
                  <div className="border-t border-dashed border-[var(--color-border)] pt-2 mt-2 flex justify-between">
                    <div className="text-center">
                      <div className="border-t border-[var(--color-border)] pt-1 w-28">
                        <p className="font-semibold text-[var(--color-text-primary)]">{cashierName || '— not set —'}</p>
                        <p className="text-[var(--color-text-muted)]">Cashier</p>
                      </div>
                    </div>
                    <div className="text-center">
                      <div className="border-t border-[var(--color-border)] pt-1 w-28">
                        <p className="text-[var(--color-text-muted)] italic">Received by</p>
                        <p className="text-[var(--color-text-muted)]">Student/Parent</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Save */}
              <div className="flex items-center justify-between border-t border-[var(--color-border)] pt-4">
                <p className="text-xs text-[var(--color-text-muted)]">Changes apply to all receipts printed from this account</p>
                <button
                  onClick={() => {
                    try {
                      const min = minRule === 'none' ? Number(minPayment) || DEFAULT_MINIMUM_PAYMENT : Number(minPayment)
                      if (!Number.isFinite(min) || min <= 0) {
                        setMinPaymentError('Enter an amount greater than 0')
                        return
                      }
                      if (duePolicy.mode === 'fixed' && !duePolicy.fixedDate) {
                        setDueError('Pick the fixed due date, or switch to "Exam date".')
                        return
                      }
                      // Due date extensions: check what was typed before it is cleaned and saved
                      const isDays = (v) => Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= MAX_EXTENSION_DAYS_SETTING
                      if (!isDays(extDraft.warnAfterDays)) {
                        setExtError(`"Warn after" must be a whole number of days from 1 to ${MAX_EXTENSION_DAYS_SETTING}.`)
                        return
                      }
                      if (extDraft.quickDays.length === 0 || !extDraft.quickDays.every(isDays)) {
                        setExtError(`Each quick button must be a whole number of days from 1 to ${MAX_EXTENSION_DAYS_SETTING}.`)
                        return
                      }
                      if (new Set(extDraft.quickDays.map(Number)).size !== extDraft.quickDays.length) {
                        setExtError('Two quick buttons have the same number of days.')
                        return
                      }
                      const reasonLabels = extDraft.reasons.map(r => String(r.label || '').trim().toLowerCase())
                      if (reasonLabels.some(l => !l)) {
                        setExtError('A reason is empty. Type a reason or remove it.')
                        return
                      }
                      if (new Set([...reasonLabels, EXTENSION_OTHER_REASON.label.toLowerCase()]).size !== reasonLabels.length + 1) {
                        setExtError('Two reasons have the same name.')
                        return
                      }
                      const extensionPolicy = sanitizeExtensionPolicy({
                        warnAfterDays: Number(extDraft.warnAfterDays),
                        quickDays: extDraft.quickDays.map(Number),
                        reasons: [...extDraft.reasons.map(r => ({ value: r.value, label: String(r.label).trim() })), EXTENSION_OTHER_REASON],
                      })
                      // Save scoped to this campus — never affects other campuses
                      saveCampusCfg(settingsCampusName, {
                        cashierName,
                        minimumPayment: Math.round(min * 100) / 100,
                        minimumPaymentRule: minRule,
                        dueDatePolicy: {
                          mode:       duePolicy.mode === 'fixed' ? 'fixed' : 'exam',
                          offsetDays: Math.max(0, parseInt(duePolicy.offsetDays, 10) || 0),
                          fixedDate:  duePolicy.fixedDate || '',
                        },
                        extensionPolicy,
                      })
                      setExtDraft({ warnAfterDays: extensionPolicy.warnAfterDays, quickDays: [...extensionPolicy.quickDays], reasons: extensionPolicy.reasons.filter(r => r.value !== EXTENSION_OTHER_REASON.value) })
                      setCashierSaved(true)
                      setReceiptDirty(false)
                      setTimeout(() => setCashierSaved(false), 2000)
                    } catch {}
                  }}
                  className="btn btn-primary"
                >
                  {cashierSaved ? <><Check className="w-4 h-4" /> Saved!</> : <><Save className="w-4 h-4" /> Save Settings</>}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Form Templates Tab */}
        {activeTab === 'formTemplates' && (
          <div className="space-y-5 animate-fade-in">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[var(--color-text-primary)]">Form Templates</h2>
                <p className="text-xs text-[var(--color-text-muted)] mt-1">Upload your school's Excel templates. When teachers export forms, the system will use these templates to produce files in your exact format.</p>
              </div>
              <button onClick={() => setFormDraft({ ...BLANK_FORM })} className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold bg-[var(--color-action)] text-[var(--color-action-contrast)] rounded-lg hover:bg-[var(--color-action-hover)] transition">
                <Plus className="w-4 h-4" /> Add Form
              </button>
            </div>

            <div className="flex items-center gap-2 p-3 bg-[var(--color-info-light)] border border-[var(--color-info-border)] rounded-xl text-xs text-[var(--color-info-text)]">
              <Info className="w-4 h-4 flex-shrink-0" />
              Teacher Forms already exports SF1, SF2, SF5, SF8, SF9 and SF10 in ALMIRENE's own format, with nothing to upload. To use your school's own Excel file instead, click Add Form, upload the file and click Map fields to place each value. A form can replace a built-in one (its card then exports your file) or be a separate form of its own, and it can have several files, one per group of grade levels. Files are stored in this browser for now; they move to the server when the backend is connected.
            </div>

            {TEMPLATE_TYPES.length === 0 && (
              <div className="card p-8 text-center">
                <FileText className="w-8 h-8 mx-auto text-[var(--color-text-muted)]" />
                <p className="mt-2 text-sm font-semibold text-[var(--color-text-primary)]">No forms of your own yet</p>
                <p className="mt-1 text-xs text-[var(--color-text-muted)] max-w-md mx-auto">Teachers can already export every School Form in ALMIRENE's format. Add a form here only when your school wants its own Excel layout.</p>
                <button onClick={() => setFormDraft({ ...BLANK_FORM })} className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold bg-[var(--color-action)] text-[var(--color-action-contrast)] rounded-lg hover:bg-[var(--color-action-hover)] transition">
                  <Plus className="w-4 h-4" /> Add Form
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4">
              {TEMPLATE_TYPES.map(tmpl => {
                const rows = templatesOf(tmpl.id)
                const sharedOnly = rows.length > 0 && rows.every(isSharedRow)
                const overlap = templateGradeOverlaps(rows.filter(r => !isSharedRow(r)))
                return (
                  <div key={tmpl.id} className="card p-5">
                    <div className="flex items-start gap-4">
                      <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center flex-shrink-0">
                        <FileText className="w-5 h-5 text-[var(--color-primary-readable)]" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-bold text-[var(--color-text-primary)]">{tmpl.label}</h3>
                          {sharedOnly && <span className="px-1.5 py-0.5 text-[8px] font-semibold rounded-full bg-[var(--color-bg-subtle)] text-[var(--color-text-muted)] uppercase tracking-wider">Shared template</span>}
                          {normaliseCustomForm(tmpl).replaces && <span className="px-1.5 py-0.5 text-[8px] font-semibold rounded-full bg-[var(--color-info-light)] text-[var(--color-info-text)] uppercase tracking-wider">Replaces {normaliseCustomForm(tmpl).replaces.toUpperCase()}</span>}
                        </div>
                        <p className="text-xs text-[var(--color-text-muted)] mt-0.5">{tmpl.description}</p>
                        <p className="text-[10px] text-[var(--color-text-muted)] mt-0.5">{describeCustomForm(tmpl)}</p>

                        {rows.map(existing => {
                          const existingShared = isSharedRow(existing)
                          const customMapped = mappingMatchesForm(existing.mapping, tmpl)
                          const grades = templateGrades(existing)
                          return (
                            <div key={existing.id} className="mt-3 flex flex-col sm:flex-row sm:items-center gap-3 p-3 bg-[var(--color-success-light)] border border-[var(--color-success-border)] rounded-lg">
                              <div className="flex items-start gap-3 flex-1 min-w-0">
                                <FileText className="w-4 h-4 mt-0.5 text-[var(--color-success-text)] flex-shrink-0" />
                                <div className="flex-1 min-w-0">
                                  <p className="text-xs font-medium text-[var(--color-success-text)] truncate">{existing.fileName}</p>
                                  <p className="text-[10px] font-semibold text-[var(--color-success-text)]">For: {gradeSummary(grades)}</p>
                                  <p className="text-[10px] text-[var(--color-success-text)] opacity-70">
                                    {(existing.fileSize / 1024).toFixed(1)} KB · Uploaded {new Date(existing.uploadedAt).toLocaleDateString()} by {existing.uploadedBy}
                                    {' · '}{customMapped ? 'Mapped, ready in Teacher Forms' : 'Not mapped yet: teachers cannot export it until you map its fields'}
                                  </p>
                                </div>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {!existingShared && (
                                  <button type="button" onClick={() => setGradesFor({ id: existing.id, grades })}
                                    className="px-2.5 py-1 text-[10px] font-medium rounded-lg bg-[var(--color-bg-subtle)] hover:bg-[var(--color-bg-muted)] transition text-[var(--color-text-secondary)]">
                                    Grade levels
                                  </button>
                                )}
                                {!existingShared && (
                                  <button type="button" onClick={() => setMapperFor(existing.id)} className="px-2.5 py-1 text-[10px] font-semibold rounded-lg bg-[var(--color-action)] text-[var(--color-action-contrast)] hover:bg-[var(--color-action-hover)] transition">
                                    Map fields
                                  </button>
                                )}
                                <label className="px-2.5 py-1 text-[10px] font-medium rounded-lg bg-[var(--color-bg-subtle)] hover:bg-[var(--color-bg-muted)] transition text-[var(--color-text-secondary)] cursor-pointer">
                                  Replace
                                  <input type="file" accept={SF_TEMPLATE_EXTENSION} className="hidden" onChange={e => { handleTemplateUpload(tmpl.id, e.target.files?.[0], existingShared ? null : existing.id); e.target.value = '' }} />
                                </label>
                                {!existingShared && (
                                  <button onClick={() => removeTemplate(existing.id)} className="px-2.5 py-1 text-[10px] font-medium rounded-lg text-[var(--color-error-text)] hover:bg-[var(--color-error-light)] transition">
                                    Remove
                                  </button>
                                )}
                              </div>
                            </div>
                          )
                        })}

                        {(overlap.grades.length > 0 || overlap.allTwice) && (
                          <p className="mt-2 flex items-start gap-1.5 text-[11px] text-[var(--color-warning-text)]" role="alert">
                            <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                            {overlap.allTwice
                              ? 'More than one file is set for every grade level. Only the first is used: set the grade levels of each file.'
                              : `More than one file is set for ${overlap.grades.join(', ')}. Only the first is used for ${overlap.grades.length === 1 ? 'that grade' : 'those grades'}.`}
                          </p>
                        )}

                        {!sharedOnly && (
                          <div className="mt-3">
                            <label className="flex items-center justify-center gap-2 px-4 py-3 border-2 border-dashed border-[var(--color-border)] rounded-xl hover:border-primary/40 hover:bg-primary/5 transition cursor-pointer">
                              <Upload className="w-4 h-4 text-[var(--color-text-muted)]" />
                              <span className="text-xs font-medium text-[var(--color-text-secondary)]">
                                {rows.length ? 'Add another file (for other grade levels)' : 'Upload Excel Template (.xlsx)'}
                              </span>
                              <input type="file" accept={SF_TEMPLATE_EXTENSION} className="hidden" onChange={e => { handleTemplateUpload(tmpl.id, e.target.files?.[0]); e.target.value = '' }} />
                            </label>
                          </div>
                        )}
                      </div>
                      {/* Delete button for custom forms only */}
                      {!isSharedRow(tmpl) && (
                        <div className="flex flex-col sm:flex-row gap-1">
                          <button onClick={() => { const f = normaliseCustomForm(tmpl); setFormDraft({ id: f.id, label: f.label, description: f.description || '', kind: f.kind, listLayout: f.listLayout, needsMonth: f.needsMonth, replaces: f.replaces }) }}
                            className="px-2 py-1.5 rounded-lg text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-subtle)] transition" title="Change this form's settings">
                            Edit
                          </button>
                          <button onClick={() => setRemovingForm(tmpl.id)} className="p-1.5 rounded-lg hover:bg-[var(--color-error-light)] text-[var(--color-text-muted)] hover:text-[var(--color-error-text)] transition" title="Remove this form type" aria-label={`Remove ${tmpl.label}`}>
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>

            <div className="card p-5">
              <h3 className="text-sm font-bold text-[var(--color-text-primary)] mb-2">How Templates Work</h3>
              <div className="space-y-2 text-xs text-[var(--color-text-secondary)]">
                <p>1. Click <strong>Add Form</strong>, name it, and choose whether it <strong>replaces a built-in form</strong> (SF2, SF9 …) or is a separate form.</p>
                <p>2. Upload your school's Excel file. If the form looks different for some grades (like SF9), add one file per group and set each file's <strong>Grade levels</strong>.</p>
                <p>3. Click <strong>Map fields</strong> and place each value on the sheet. A form that replaces SF2 or SF5 can start from the ready-made DepEd mapping.</p>
                <p>4. Teachers export from Teacher Forms as usual: your file for the grades it covers, ALMIRENE's own format for the rest.</p>
              </div>
            </div>

            {mapperFor && (() => {
              const file = formTemplates.find(t => t.id === mapperFor)
              if (!file) return null
              const form = TEMPLATE_TYPES.find(t => t.id === file.type)
              const grades = templateGrades(file)
              // A form replacing SF2 or SF5 can start from the ready-made DepEd mapping
              const replaces = form ? normaliseCustomForm(form).replaces : ''
              return (
                <SfTemplateMapper
                  open
                  formId={SF_TEMPLATE_FILLABLE.includes(replaces) ? replaces : file.type}
                  formLabel={`${form?.label || file.type.toUpperCase()}${grades.length ? ` (${gradeSummary(grades)})` : ''}`}
                  template={file}
                  fields={form ? customMappingFields(form) : undefined}
                  subjects={getSubjectsForGrades(tplCampus || file.campusKey || '', grades)}
                  onSave={(mapping) => saveTemplateMapping(file.id, mapping)}
                  onClose={() => setMapperFor(null)}
                />
              )
            })()}

            {/* Which grade levels one file is for */}
            {gradesFor && (
              <ModalPortal onClose={() => setGradesFor(null)}><div className="modal-backdrop"><div className="modal-panel" style={{ maxWidth: '34rem' }} role="dialog" aria-modal="true" aria-label="Grade levels for this file">
                <div className="flex items-center justify-between p-4 border-b border-[var(--color-border)]">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--color-text-primary)]">Grade levels for this file</h3>
                    <p className="text-[11px] text-[var(--color-text-muted)]">{formTemplates.find(t => t.id === gradesFor.id)?.fileName}</p>
                  </div>
                  <button onClick={() => setGradesFor(null)} aria-label="Close" className="p-1.5 rounded-lg hover:bg-[var(--color-bg-subtle)] transition"><X className="w-4 h-4 text-[var(--color-text-muted)]" /></button>
                </div>
                <div className="p-4 space-y-4 max-h-[60vh] overflow-y-auto">
                  <label className="flex items-center gap-2 text-sm text-[var(--color-text-primary)] cursor-pointer">
                    <input type="checkbox" className="w-4 h-4 accent-[var(--color-action)]" checked={gradesFor.grades.length === 0}
                      onChange={() => setGradesFor(g => ({ ...g, grades: [] }))} />
                    <span className="font-medium">All grade levels</span>
                  </label>
                  {templateGradeGroups.map(group => {
                    const opts = group.options || []
                    const allOn = opts.length > 0 && opts.every(o => gradesFor.grades.includes(o))
                    return (
                      <fieldset key={group.label}>
                        <legend className="w-full flex items-center justify-between">
                          <span className="form-label mb-1">{group.label}</span>
                          <button type="button" className="text-[10px] font-medium text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
                            onClick={() => setGradesFor(g => ({ ...g, grades: allOn ? g.grades.filter(x => !opts.includes(x)) : [...new Set([...g.grades, ...opts])] }))}>
                            {allOn ? 'Clear' : 'Select all'}
                          </button>
                        </legend>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                          {opts.map(o => (
                            <label key={o} className="flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-subtle)] cursor-pointer">
                              <input type="checkbox" className="w-4 h-4 accent-[var(--color-action)]" checked={gradesFor.grades.includes(o)}
                                onChange={() => setGradesFor(g => ({ ...g, grades: g.grades.includes(o) ? g.grades.filter(x => x !== o) : [...g.grades, o] }))} />
                              {o}
                            </label>
                          ))}
                        </div>
                      </fieldset>
                    )
                  })}
                  <p className="text-[11px] text-[var(--color-text-muted)]">Teacher Forms uses this file only for the grade levels ticked here. With none ticked, it is used for every grade level that has no file of its own.</p>
                </div>
                <div className="flex justify-end gap-2 p-3 border-t border-[var(--color-border)]">
                  <button type="button" onClick={() => setGradesFor(null)} className="btn-cancel sm:flex-none">Cancel</button>
                  <button type="button" onClick={() => saveTemplateGrades(gradesFor.id, templateGradeGroups.flatMap(g => g.options || []).filter(o => gradesFor.grades.includes(o)))} className="btn-action sm:flex-none">Save</button>
                </div>
              </div></div></ModalPortal>
            )}

            {/* Add / edit custom form */}
            {formDraft && (
              <ModalPortal onClose={() => setFormDraft(null)}><div className="modal-backdrop"><div className="modal-panel" style={{ maxWidth: '30rem' }}>
                <div className="flex items-center justify-between p-4 border-b border-[var(--color-border)]">
                  <h3 className="text-sm font-bold text-[var(--color-text-primary)]">{formDraft.id ? 'Edit custom form' : 'Add custom form'}</h3>
                  <button onClick={() => setFormDraft(null)} aria-label="Close" className="p-1.5 rounded-lg hover:bg-[var(--color-bg-subtle)] transition"><X className="w-4 h-4 text-[var(--color-text-muted)]" /></button>
                </div>
                <div className="p-4 space-y-4">
                  <div>
                    <label className="form-label" htmlFor="cf-name">Form name</label>
                    <input id="cf-name" type="text" value={formDraft.label} onChange={e => setFormDraft(d => ({ ...d, label: e.target.value }))} placeholder="e.g. Learner Information Sheet" className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" />
                  </div>
                  <div>
                    <label className="form-label" htmlFor="cf-desc">Description</label>
                    <input id="cf-desc" type="text" value={formDraft.description} onChange={e => setFormDraft(d => ({ ...d, description: e.target.value }))} placeholder="e.g. One page per learner kept by the adviser" className="w-full px-3 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" />
                  </div>
                  <div>
                    <p className="form-label">Kind</p>
                    <GroupedSelect hideAll value={formDraft.kind} onChange={v => setFormDraft(d => ({ ...d, kind: v }))} options={CUSTOM_FORM_KINDS} />
                  </div>
                  {formDraft.kind === 'classList' && (
                    <div>
                      <p className="form-label">Learners on the sheet</p>
                      <GroupedSelect hideAll value={formDraft.listLayout} onChange={v => setFormDraft(d => ({ ...d, listLayout: v }))} options={LIST_LAYOUTS} />
                    </div>
                  )}
                  <div>
                    <p className="form-label">Replaces built-in form</p>
                    <GroupedSelect hideAll value={formDraft.replaces || ''} onChange={v => setFormDraft(d => ({ ...d, replaces: v }))}
                      options={REPLACEABLE_FORMS.filter(r => !r.value || !replacedBy(r.value, formDraft.id))} />
                    <p className="text-[11px] text-[var(--color-text-muted)] mt-1">
                      {formDraft.replaces
                        ? `Teacher Forms' ${formDraft.replaces.toUpperCase()} card exports this file for the grade levels it has a file for, and ALMIRENE's own ${formDraft.replaces.toUpperCase()} for the rest. This form gets no card of its own.`
                        : 'Shown as its own card in Teacher Forms, next to the built-in forms.'}
                    </p>
                  </div>
                  <label className="flex items-start gap-2.5 text-sm text-[var(--color-text-primary)] cursor-pointer">
                    <input type="checkbox" checked={formDraft.needsMonth} onChange={e => setFormDraft(d => ({ ...d, needsMonth: e.target.checked }))} className="w-4 h-4 mt-0.5 accent-[var(--color-action)]" />
                    <span>Exported per month<span className="block text-xs text-[var(--color-text-muted)]">Teacher Forms asks for a month, and the month's attendance can be placed on it.</span></span>
                  </label>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    For: <strong className="text-[var(--color-text-secondary)]">Basic Ed</strong> (shown in Teacher Forms).
                    {formDraft.id && ' Changing the kind or the learner lists means its fields must be mapped again.'}
                  </p>
                </div>
                <div className="flex justify-end gap-2 p-4 border-t border-[var(--color-border)]">
                  <button onClick={() => setFormDraft(null)} className="btn-cancel sm:flex-none">Cancel</button>
                  <button onClick={saveCustomFormType} className="btn-action sm:flex-none flex items-center gap-1.5">{formDraft.id ? <><Save className="w-4 h-4" /> Save</> : <><Plus className="w-4 h-4" /> Add Form</>}</button>
                </div>
              </div></div></ModalPortal>
            )}

            <ConfirmDialog
              open={!!removingForm}
              title="Remove this form?"
              message={removingForm ? `${TEMPLATE_TYPES.find(t => t.id === removingForm)?.label || 'This form'} and this campus's uploaded file and mapping for it are removed. Teachers can no longer export it.` : ''}
              confirmLabel="Remove"
              danger
              onConfirm={() => { const id = removingForm; setRemovingForm(null); if (id) removeCustomFormType(id) }}
              onCancel={() => setRemovingForm(null)}
            />
          </div>
        )}

        {/* Users Tab */}
        {activeTab === 'users' && (
          <SessionTimeoutSetting
            canEdit={user?.role === 'technical_admin'}
            onSave={(minutes) => {
              updateConfig('security', { sessionTimeoutMinutes: minutes })
              staySignedIn()   // the new time counts from now
              addToast(`Signs out after ${minutes} minutes without activity.`, 'success')
            }}
          />
        )}
        {activeTab === 'users' && (
          <UsersTab
            users={editUsers}
            setUsers={setEditUsers}
            campuses={editCampuses}
            onSave={(list) => saveSection('systemUsers', list ?? editUsers)}
            saved={savedSection === 'systemUsers'}
            currentUser={user}
            campusName={settingsCampusName}
            campusKey={settingsCampusKey}
          />
        )}

      </div>
      {activeTab === 'workflow' && <WorkflowConfigTab key={`${settingsCampusKey}-${resetKey}`} campusKey={settingsCampusKey} campusName={settingsCampusName} onDirtyChange={(d) => reportDirty('workflow', d)} />}
      {activeTab === 'rolePermissions' && <RolePermissionsTab key={resetKey} onDirtyChange={(d) => reportDirty('rolePermissions', d)} />}
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      {/* Unsaved changes: leaving throws them away */}
      <ConfirmDialog
        open={!!leaveAsk}
        danger
        title="Leave without saving?"
        message={leaveAsk ? `Your changes in ${UNSAVED_TAB_LABELS[leaveAsk.tab] || tabs.find(t => t.id === leaveAsk.tab)?.label || 'this tab'} are not saved yet. If you leave now, they will be lost.` : ''}
        confirmLabel="Leave without saving"
        cancelLabel="Stay"
        onConfirm={() => { const go = leaveAsk?.go; setLeaveAsk(null); go?.() }}
        onCancel={() => setLeaveAsk(null)}
      />
      {/* Duplicate a grading framework: asks for the copy's name */}
      <PromptDialog
        open={dupFramework.open}
        title="Duplicate Framework"
        message="Name the copy. It starts with the same weights; edit them below, then Save."
        label="Framework name"
        initialValue={`${dupSource?.label || ''} (Copy)`}
        placeholder={dupFramework.kind === 'college' ? 'e.g. "CHED Zero-Based Grading, s.2027"' : 'e.g. "DepEd Zero-Based Grading, s.2027"'}
        confirmLabel="Duplicate"
        validate={name => {
          const list = dupFramework.kind === 'college' ? editCollegeFrameworks : editFrameworks
          return list.some(f => (f.label || '').trim().toLowerCase() === name.toLowerCase())
            ? 'A framework with that name already exists.' : ''
        }}
        onConfirm={duplicateFramework}
        onCancel={() => setDupFramework({ open: false, kind: null })}
      />

      <ConfirmDialog
        open={!!confirmDialog}
        title={confirmDialog?.title}
        message={confirmDialog?.message}
        danger={confirmDialog?.danger}
        confirmLabel={confirmDialog?.confirmLabel || 'Confirm'}
        onConfirm={() => { confirmDialog?.onConfirm?.(); setConfirmDialog(null) }}
        onCancel={() => setConfirmDialog(null)}
      />
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────
// SIGN-OUT AFTER INACTIVITY — school-wide (almirene_app_config.security), Technical Admin
// ─────────────────────────────────────────────────────────────────────────────
function SessionTimeoutSetting({ canEdit, onSave }) {
  const [minutes, setMinutes] = useState(() => getSessionTimeoutMinutes())
  return (
    <div className="card p-5 mb-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex-1 min-w-0">
          <label htmlFor="session-timeout" className="text-sm font-semibold text-[var(--color-text-primary)]">Sign out after inactivity</label>
          <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
            Everyone is signed out after this long without a click, key press or scroll. A "Still there?" warning shows one minute before.
          </p>
        </div>
        <div className="sm:w-44">
          <GroupedSelect id="session-timeout" hideAll value={String(minutes)} disabled={!canEdit}
            onChange={v => { const n = Number(v); setMinutes(n); onSave(n) }}
            options={SESSION_TIMEOUT_CHOICES.map(n => ({ value: String(n), label: `${n} minutes` }))} />
        </div>
      </div>
      {!canEdit && <p className="text-[11px] text-[var(--color-text-muted)] mt-2">Only the Technical Admin can change this.</p>}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// USERS TAB — full user management for technical_admin
// Add / Edit / Deactivate system users
// ─────────────────────────────────────────────────────────────────────

// Roles that require a campus assignment
const CAMPUS_SCOPED_ROLES = [
  'registrar_basic', 'registrar_college', 'accounting',
  'principal_basic', 'program_head', 'teacher',
  'librarian', 'guidance',
]

const ASSIGNABLE_ROLES = [
  { value: 'technical_admin',   label: 'Super Admin'              },
  { value: 'system_admin',      label: 'System Admin'             },
  { value: 'teacher',           label: 'Teacher'                  },
  { value: 'registrar_basic',   label: 'Basic Ed Registrar'       },
  { value: 'registrar_college', label: 'College Registrar'        },
  { value: 'accounting',        label: 'Accounting Officer'       },
  { value: 'principal_basic',   label: 'Basic Ed Principal'       },
  { value: 'program_head',      label: 'Program Head (College)'   },
  { value: 'librarian',         label: 'Librarian'                },
  { value: 'guidance',          label: 'Guidance Counselor'       },
]

// Hash password using Web Crypto API (same as AuthContext)
async function hashPassword(password) {
  const encoder = new TextEncoder()
  const data = encoder.encode(password)
  const hashBuffer = await crypto.subtle.digest('SHA-256', data)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
}

const EMPTY_FORM = {
  name: '', email: '', role: 'registrar_basic',
  campus: '', campusKey: '', password: '', confirmPassword: '',
  customPermissions: false, // whether to use custom permissions
  permissions: { pages: [], tabs: [] },
  clearanceDuties: [],      // extra clearance departments this account also signs
  moduleDuties: [],         // extra modules this account also uses (e.g. 'guidance')
}

function UsersTab({ users, setUsers, campuses, onSave, saved, currentUser, campusName, campusKey }) {
  const [showModal, setShowModal] = useState(false)
  const [editingUser, setEditingUser] = useState(null) // null = adding new
  const [form, setForm] = useState(EMPTY_FORM)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState('all')
  const [showDeactivateId, setShowDeactivateId] = useState(null)
  const { toasts, addToast, removeToast } = useToast()

  // Clearance duties come from the clearance requirements the Technical Admin configured
  // (Settings → Workflow Config → Student Clearance), so they refresh when that list is saved.
  const [, setDutyTick] = useState(0)
  useEffect(() => {
    const refresh = () => setDutyTick(t => t + 1)
    window.addEventListener('almirene_clearance_config_updated', refresh)
    return () => window.removeEventListener('almirene_clearance_config_updated', refresh)
  }, [])

  // System admin can only see/manage users from their own campus
  const isSystemAdmin = currentUser?.role === 'system_admin'
  const myCampus = currentUser?.campus

  // Campus-only: while a campus is being configured, this tab lists and creates that campus's
  // accounts. Accounts that belong to no campus (owner, Technical Admin) are on their own
  // "School-wide" view, and only a Technical Admin can see or change those.
  const campusLocked = !!campusName && campusName !== 'all'
  const canSeeSchoolWide = currentUser?.role === 'technical_admin'
  const [staffScope, setStaffScope] = useState('campus') // 'campus' | 'schoolwide'
  const isSchoolWide = (u) => !u.campus || u.campus === 'all'

  // System admin can't create super admins, other system admins, or owners
  // Roles the school added itself (Settings → Role Permissions) are listed after the built-in ones
  const customRoles = getCustomRoles()
  const roleDefs = getAllRoleDefinitions()
  const allAssignable = [
    ...ASSIGNABLE_ROLES,
    ...customRoles.map(r => ({ value: r.id, label: r.label })),
  ]
  const assignableRoles = isSystemAdmin
    ? allAssignable.filter(r => !['technical_admin', 'system_admin', 'admin'].includes(r.value))
    : allAssignable

  const needsCampus = CAMPUS_SCOPED_ROLES.includes(form.role)
    || customRoles.some(r => r.id === form.role && r.campusScoped !== false)

  // Clearance departments this role already signs on its own (extra duties add to these)
  // Each campus has its own clearance setup, so the duties on offer are the ones at the account's campus
  // (every campus's, until a campus is chosen)
  const dutyOptions    = getClearanceDutyOptions(form.campusKey || undefined)
  const allDutyOptions = getClearanceDutyOptions()
  const ownClearanceDepts = getClearanceDepartments({ role: form.role, id: editingUser?.id, campusKey: form.campusKey })
  const canHaveClearanceDuties = !['technical_admin', 'system_admin', 'admin'].includes(form.role) && dutyOptions.length > 0
  const dutyIds = dutyOptions.map(d => d.id)
  // Duties saved earlier for a requirement that has since been removed
  const staleDuties = (form.clearanceDuties || []).filter(id => !dutyIds.includes(id))
  const roleAccessLabels = dutyOptions.filter(d => CLEARANCE_DUTY_ROLE_ACCESS[d.id]).map(d => d.label)

  // Module duties (e.g. the Guidance module) are separate from clearance duties and do not
  // depend on any clearance requirement. A role that already is the module's own role
  // (the Guidance role for the Guidance module) has it from its role.
  const canHaveModuleDuties = !['technical_admin', 'system_admin', 'admin'].includes(form.role)
  const moduleDutyIds = MODULE_DUTY_OPTIONS.map(o => o.id)

  const activeCampusOptions = (campuses || [])
    .filter(c => c.isActive !== false)
    .filter(c => !isSystemAdmin || c.name === myCampus) // system admin only sees their campus
    .filter(c => !campusLocked || c.name === campusName) // campus-only: accounts made here belong here
    .map(c => ({ value: c.name, label: c.name, key: c.key }))

  // ── Filtering ─────────────────────────────────────────────────
  // Base list: campus-filtered for system admin, all for super admin
  const campusUsers = users.filter(u => {
    if (isSystemAdmin) {
      if (u.role === 'technical_admin' || u.role === 'admin') return false
      if (u.campus && u.campus !== 'all' && u.campus !== myCampus) return false
    }
    if (campusLocked) {
      if (staffScope === 'schoolwide') return canSeeSchoolWide && isSchoolWide(u)
      return u.campus === campusName
    }
    return true
  })

  const filtered = campusUsers.filter(u => {
    const matchSearch = !searchQuery ||
      u.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.email.toLowerCase().includes(searchQuery.toLowerCase())
    const matchRole = roleFilter === 'all' || u.role === roleFilter
    return matchSearch && matchRole
  })

  // ── Open Add modal ─────────────────────────────────────────────
  const handleAdd = () => {
    setEditingUser(null)
    // System admin: auto-set campus to their own
    const defaultForm = isSystemAdmin
      ? { ...EMPTY_FORM, campus: myCampus, campusKey: currentUser?.campusKey || '' }
      : campusLocked
        ? { ...EMPTY_FORM, campus: campusName, campusKey: campusKey || '' }
        : EMPTY_FORM
    setForm(defaultForm)
    setErrors({})
    setShowModal(true)
  }

  // ── Open Edit modal ────────────────────────────────────────────
  const handleEdit = (u) => {
    setEditingUser(u)
    const hasCustom = !!u.permissions
    setForm({
      name: u.name, email: u.email, role: u.role,
      campus: u.campus || '', campusKey: u.campusKey || '',
      password: '', confirmPassword: '',
      customPermissions: hasCustom,
      permissions: hasCustom ? { ...u.permissions } : { ...(DEFAULT_PERMISSIONS[u.role] || { pages: ['dashboard'], tabs: [] }) },
      clearanceDuties: Array.isArray(u.clearanceDuties) ? [...u.clearanceDuties] : [],
      moduleDuties: Array.isArray(u.moduleDuties) ? [...u.moduleDuties] : [],
    })
    setErrors({})
    setShowModal(true)
  }

  // ── Validation ─────────────────────────────────────────────────
  const validate = () => {
    const errs = {}
    if (!form.name.trim())  errs.name  = 'Name is required'
    if (!form.email.trim()) errs.email = 'Email is required'
    else if (!/^[^@]+@[^@]+\.[^@]+$/.test(form.email))
      errs.email = 'Enter a valid email address'
    else {
      const duplicate = users.find(u =>
        u.email.toLowerCase() === form.email.toLowerCase() &&
        u.id !== editingUser?.id
      )
      if (duplicate) errs.email = 'This email is already in use'
    }
    if (!form.role) errs.role = 'Select a role'
    if (needsCampus && !form.campus)
      errs.campus = 'This role requires a campus assignment'
    if (!editingUser) {
      // Adding — password required
      if (!form.password) errs.password = 'Password is required'
      else if (form.password.length < 6) errs.password = 'Minimum 6 characters'
      if (form.password !== form.confirmPassword)
        errs.confirmPassword = 'Passwords do not match'
    } else if (form.password) {
      // Editing — password optional but must match if provided
      if (form.password.length < 6) errs.password = 'Minimum 6 characters'
      if (form.password !== form.confirmPassword)
        errs.confirmPassword = 'Passwords do not match'
    }
    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  // ── Save user ──────────────────────────────────────────────────
  const handleSave = async () => {
    if (!validate()) return
    setSaving(true)
    try {
      const campusObj = activeCampusOptions.find(c => c.value === form.campus)
      const campusKey = campusObj?.key || ''

      // Build permissions — only store if customized, otherwise use defaults
      const permissionsObj = form.customPermissions ? form.permissions : undefined

      // Extra clearance duties — never store what the role already signs
      const dutiesToSave = (form.clearanceDuties || []).filter(id => dutyIds.includes(id) && !ownClearanceDepts.includes(id))

      // Extra modules — never store what the role already has, nor on roles that cannot hold them
      const modulesToSave = canHaveModuleDuties
        ? (form.moduleDuties || []).filter(id => moduleDutyIds.includes(id) && form.role !== id)
        : []

      let nextUsers = users

      if (editingUser) {
        // Edit existing
        const updates = {
          name: form.name.trim(),
          email: form.email.trim().toLowerCase(),
          role: form.role,
          campus: needsCampus ? form.campus : 'all',
          campusKey: needsCampus ? campusKey : '',
        }
        if (form.password) {
          updates.passwordHash = await hashPassword(form.password)
        }
        // Set or clear custom permissions
        if (form.customPermissions) {
          updates.permissions = form.permissions
        } else {
          updates.permissions = undefined
        }
        updates.clearanceDuties = dutiesToSave
        updates.moduleDuties = modulesToSave
        nextUsers = users.map(u => {
          if (u.id !== editingUser.id) return u
          const updated = { ...u, ...updates }
          if (!form.customPermissions) delete updated.permissions
          if (!dutiesToSave.length) delete updated.clearanceDuties
          if (!modulesToSave.length) delete updated.moduleDuties
          return updated
        })
      } else {
        // Add new
        const passwordHash = await hashPassword(form.password)
        const newId = Math.max(...users.map(u => u.id), 0) + 1
        const newUser = {
          id: newId,
          name: form.name.trim(),
          email: form.email.trim().toLowerCase(),
          passwordHash,
          role: form.role,
          campus: needsCampus ? form.campus : 'all',
          campusKey: needsCampus ? campusKey : '',
          status: 'active',
          lastLogin: null,
        }
        if (form.customPermissions) newUser.permissions = form.permissions
        if (dutiesToSave.length) newUser.clearanceDuties = dutiesToSave
        if (modulesToSave.length) newUser.moduleDuties = modulesToSave
        nextUsers = [...users, newUser]
      }

      // Save the NEW list. (Reading `users` after setUsers would still be the old list.)
      setUsers(nextUsers)
      onSave(nextUsers)
      setShowModal(false)
    } catch (err) {
      console.error('Save user error:', err)
    } finally {
      setSaving(false)
    }
  }

  // ── Toggle active/inactive ─────────────────────────────────────
  const handleToggleStatus = (userId) => {
    const nextUsers = users.map(u =>
      u.id === userId
        ? { ...u, status: u.status === 'active' ? 'inactive' : 'active' }
        : u
    )
    setUsers(nextUsers)
    onSave(nextUsers)
    setShowDeactivateId(null)
  }

  // ── Role badge ─────────────────────────────────────────────────
  const RoleBadge = ({ role, duties, modules }) => {
    const def = getAllRoleDefinitions()[role]
    const extra = (Array.isArray(duties) ? duties : [])
      .map(id => allDutyOptions.find(d => d.id === id)?.label)
      .filter(Boolean)
    const extraModules = (Array.isArray(modules) ? modules : [])
      .map(id => MODULE_DUTY_OPTIONS.find(o => o.id === id)?.label)
      .filter(Boolean)
    return (
      <span className="inline-flex flex-wrap items-center gap-1">
        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
          def?.color || 'bg-[var(--color-bg-subtle)] text-[var(--color-text-secondary)]'
        }`}>
          {def?.label || role}
        </span>
        {extra.map(label => (
          <span key={label}
            title={`Also signs ${label} on student clearances`}
            className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border border-[var(--color-border)] text-[var(--color-text-secondary)]">
            + {label}
          </span>
        ))}
        {extraModules.map(label => (
          <span key={`module-${label}`}
            title={`Also uses the ${label}`}
            className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border border-[var(--color-border)] text-[var(--color-text-secondary)]">
            + {label}
          </span>
        ))}
      </span>
    )
  }

  const fmtDate = (d) => {
    if (!d) return '—'
    try { return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) }
    catch { return '—' }
  }

  const [userTabView, setUserTabView] = useState('staff')  // 'staff' | 'students'

  // Students & parents — from submissions
  const studentPortalUsers = (() => {
    try {
      const subs = getWebsiteSubmissions()
      return subs.filter(s => ['officially_enrolled','temporarily_enrolled','approved'].includes(s.status))
        .map(s => ({
          id:          s.id,
          studentId:   s.studentId || s.id,
          name:        `${s.student?.firstName || s.firstName || ''} ${s.student?.lastName || s.lastName || ''}`.trim(),
          email:       s.student?.email || s.email || '—',
          gradeLevel:  s.enrollment?.gradeLevel || s.gradeLevel || '—',
          campus:      s.enrollment?.campus || s.campusName || '—',
          department:  s.enrollment?.department || 'basicEd',
          status:      s.status,
          hasPortalAccess: true,
        }))
    } catch { return [] }
  })()

  const filteredStudents = studentPortalUsers.filter(s => {
    if (!searchQuery) return true
    return s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
           s.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
           (s.studentId || '').toLowerCase().includes(searchQuery.toLowerCase())
  })

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-[var(--color-bg-card)] rounded-2xl shadow-sm border border-[var(--color-border)] p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg font-bold text-[var(--color-text-primary)]">User Management</h2>
            <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
              {userTabView === 'staff'
                ? `${campusUsers.filter(u => u.status === 'active').length} active · ${campusUsers.filter(u => u.status !== 'active').length} inactive staff`
                : `${studentPortalUsers.length} enrolled student${studentPortalUsers.length !== 1 ? 's' : ''} with portal access`}
            </p>
          </div>
          {userTabView === 'staff' && (
            <button
              onClick={handleAdd}
              className="self-start sm:self-auto flex items-center gap-2 px-4 py-2.5 bg-[var(--color-action)] text-[var(--color-action-contrast)] rounded-xl hover:bg-[var(--color-action-hover)] transition text-sm font-semibold shadow-sm"
            >
              <Plus className="w-4 h-4" /> Add Staff
            </button>
          )}
        </div>

        {/* Sub-tabs */}
        <div className="flex gap-1 p-1 rounded-xl bg-[var(--color-bg-subtle)] mb-4 w-fit">
          {[
            { id: 'staff',    label: 'Staff & Admins',     count: campusUsers.length },
            { id: 'students', label: 'Students & Parents',  count: studentPortalUsers.length },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setUserTabView(tab.id)}
              className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg transition-colors ${
                userTabView === tab.id
                  ? 'bg-[var(--color-secondary)] text-[var(--color-secondary-contrast)] shadow-sm'
                  : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]'
              }`}
            >
              {tab.label}
              <span className={`text-xs px-1.5 py-0.5 rounded-full font-bold ${
                userTabView === tab.id
                  ? 'bg-contrast-soft text-[var(--color-secondary-contrast)]'
                  : 'bg-[var(--color-bg-card)] text-[var(--color-text-muted)]'
              }`}>{tab.count}</span>
            </button>
          ))}
        </div>

        {/* Campus accounts or school-wide accounts */}
        {userTabView === 'staff' && campusLocked && canSeeSchoolWide && (
          <div className="flex gap-1 p-1 rounded-xl bg-[var(--color-bg-subtle)] mb-4 w-fit max-w-full overflow-x-auto">
            {[
              { id: 'campus',     label: campusName },
              { id: 'schoolwide', label: 'School-wide accounts' },
            ].map(o => (
              <button
                key={o.id}
                onClick={() => setStaffScope(o.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors ${
                  staffScope === o.id
                    ? 'bg-[var(--color-secondary)] text-[var(--color-secondary-contrast)] shadow-sm'
                    : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]'
                }`}
              >{o.label}</button>
            ))}
          </div>
        )}

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <svg className="search-icon" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
            <input
              type="text"
              placeholder={userTabView === 'staff' ? 'Search name or email…' : 'Search name, email, or student ID…'}
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2.5 text-sm border border-[var(--color-border)] rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] focus:ring-2 focus:ring-primary outline-none transition"
            />
          </div>
          {userTabView === 'staff' && (
            <GroupedSelect
              value={roleFilter}
              onChange={setRoleFilter}
              allLabel="All Roles"
              options={assignableRoles}
              className="sm:w-52"
            />
          )}
        </div>
      </div>

      {/* ── STUDENTS & PARENTS VIEW ─────────────────────────────── */}
      {userTabView === 'students' && (
        <div className="bg-[var(--color-bg-card)] rounded-2xl shadow-sm border border-[var(--color-border)] overflow-hidden">
          {filteredStudents.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <Users className="w-10 h-10 mx-auto mb-3 text-[var(--color-text-muted)]" />
              <p className="font-semibold text-[var(--color-text-primary)] mb-1">No students found</p>
              <p className="text-sm text-[var(--color-text-muted)]">
                Students appear here once they are officially enrolled through the Enrollments module.
              </p>
            </div>
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[var(--color-border)] bg-[var(--color-bg-subtle)]">
                      <th className="text-left px-4 py-3 text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wide">Student</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wide">Student ID</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wide">Grade / Year Level</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wide">Campus</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wide">Portal Access</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border)]">
                    {filteredStudents.map(s => (
                      <tr key={s.id} className="hover:bg-[var(--color-bg-subtle)] transition-colors">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[var(--color-text-primary)]">{s.name || '—'}</p>
                          <p className="text-xs text-[var(--color-text-muted)]">{s.email}</p>
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-mono text-xs text-[var(--color-primary-readable)] font-semibold">{s.studentId}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span className="text-[var(--color-text-secondary)]">{s.gradeLevel}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span className="text-[var(--color-text-secondary)]">{s.campus}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[var(--color-success-light)] text-[var(--color-success-text)]">
                            <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-success)]" />
                            Active
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {/* Mobile list */}
              <ul className="md:hidden divide-y divide-[var(--color-border)]">
                {filteredStudents.map(s => (
                  <li key={s.id} className="px-4 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-[var(--color-text-primary)] truncate">{s.name}</p>
                        <p className="text-xs text-[var(--color-text-muted)] truncate">{s.email}</p>
                        <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                          <span className="font-mono text-xs text-[var(--color-primary-readable)] font-semibold">{s.studentId}</span>
                          <span className="text-xs text-[var(--color-text-muted)]">{s.gradeLevel}</span>
                          <span className="text-xs text-[var(--color-text-muted)]">{s.campus}</span>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-[var(--color-success-light)] text-[var(--color-success-text)] flex-shrink-0">
                        Active
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="px-4 py-3 border-t border-[var(--color-border)] bg-[var(--color-bg-subtle)]">
                <p className="text-xs text-[var(--color-text-muted)]">
                  Showing {filteredStudents.length} of {studentPortalUsers.length} enrolled students.
                  Portal password is the last 4 digits of their Student ID, or <code className="font-mono">student1234</code>.
                </p>
              </div>
            </>
          )}
        </div>
      )}

      {/* ── STAFF VIEW ──────────────────────────────────────────── */}
      {userTabView === 'staff' && (<>

      {/* User table */}
      <div className="bg-[var(--color-bg-card)] rounded-2xl shadow-sm border border-[var(--color-border)] overflow-hidden">
        {/* Mobile list */}
        <ul className="md:hidden divide-y divide-[var(--color-border)]">
          {filtered.map(u => (
            <li key={u.id} className="px-4 py-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <p className={`text-sm font-semibold truncate ${u.status !== 'active' ? 'text-[var(--color-text-muted)]' : 'text-[var(--color-text-primary)]'}`}>
                      {u.name}
                    </p>
                    {u.status !== 'active' && (
                      <span className="text-xs px-1.5 py-0.5 bg-[var(--color-bg-subtle)] text-[var(--color-text-muted)] rounded-full flex-shrink-0">Inactive</span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--color-text-muted)] truncate mb-1.5">{u.email}</p>
                  <div className="flex items-center gap-2 flex-wrap">
                    <RoleBadge role={u.role} duties={u.clearanceDuties} modules={u.moduleDuties} />
                    {u.campus && u.campus !== 'all' && (
                      <span className="text-xs text-[var(--color-text-muted)]">{u.campus.replace(' Campus','').replace(' City','')}</span>
                    )}
                  </div>
                </div>
                <div className="flex gap-2 flex-shrink-0">
                  <button onClick={() => handleEdit(u)} className="p-2 text-[var(--color-text-muted)] hover:text-[var(--color-primary-readable)] rounded-lg hover:bg-[var(--color-bg-subtle)] transition">
                    <Edit className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </li>
          ))}
          {filtered.length === 0 && (
            <li className="px-4 py-10 text-center text-sm text-[var(--color-text-muted)]">No users match your search.</li>
          )}
        </ul>

        {/* Desktop table */}
        <div className="hidden md:block min-w-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-subtle-soft">
                <tr>
                  {['Name','Email','Role','Campus','Status','Last Login','Actions'].map(h => (
                    <th key={h} className="th">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {filtered.map(u => (
                  <tr key={u.id} className={`row-hover transition-colors ${u.status !== 'active' ? 'opacity-50' : ''}`}>
                    <td className="px-4 py-3 font-medium text-[var(--color-text-primary)] whitespace-nowrap">{u.name}</td>
                    <td className="px-4 py-3 text-[var(--color-text-muted)] whitespace-nowrap">{u.email}</td>
                    <td className="px-4 py-3 whitespace-nowrap"><RoleBadge role={u.role} duties={u.clearanceDuties} modules={u.moduleDuties} /></td>
                    <td className="px-4 py-3 text-[var(--color-text-muted)] whitespace-nowrap">
                      {u.campus && u.campus !== 'all' ? u.campus : <span className="text-[var(--color-text-muted)] opacity-50">All campuses</span>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                        u.status === 'active'
                          ? 'bg-[var(--color-success-light)] text-[var(--color-success-text)]'
                          : 'bg-[var(--color-bg-subtle)] text-[var(--color-text-secondary)]'
                      }`}>
                        {u.status === 'active' ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[var(--color-text-muted)] whitespace-nowrap text-xs">{fmtDate(u.lastLogin)}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <button onClick={() => handleEdit(u)} className="inline-flex items-center gap-1 text-sm text-[var(--color-primary-readable)] hover:text-[var(--color-primary-hover)] font-medium transition">
                        <Edit className="w-3.5 h-3.5" /> Edit
                      </button>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr><td colSpan={7} className="px-4 py-10 text-center text-sm text-[var(--color-text-muted)]">No users match your search.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="px-4 py-3 border-t border-[var(--color-border)] text-xs text-[var(--color-text-muted)]">
          Showing {filtered.length} of {campusUsers.length} users · Changes take effect on next login
        </div>
      </div>

      </>)} {/* end staff view */}

      {/* ── Add / Edit Modal ─────────────────────────────────────── */}
      {showModal && (
        <ModalPortal>
        <div className="modal-backdrop">
          <div className="bg-[var(--color-bg-card)] rounded-t-2xl sm:rounded-2xl w-full sm:max-w-lg max-h-[92vh] flex flex-col shadow-[var(--shadow-modal)]">
            {/* Modal header */}
            <div className="modal-header">
              <div>
                <h3 className="text-base font-bold text-[var(--color-text-primary)]">
                  {editingUser ? 'Edit User' : 'Add New User'}
                </h3>
                <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
                  {editingUser ? `Editing ${editingUser.name}` : 'Create a new system account'}
                </p>
              </div>
              <button aria-label="Close" onClick={() => setShowModal(false)} className="icon-btn-ghost">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal body */}
            <div className="overflow-y-auto flex-1 p-5 space-y-4">
              {/* Name */}
              <div>
                <label className="form-label">
                  Full Name <span className="text-[var(--color-error-text)]">*</span>
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. Maria Santos"
                  className={`w-full px-3 py-2.5 text-sm border rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none transition
                    ${errors.name ? 'border-[var(--color-error)]' : 'border-[var(--color-border)] focus:border-[var(--color-primary-readable)] focus:ring-2 focus:ring-primary/20'}`}
                />
                {errors.name && <p className="text-xs text-[var(--color-error-text)] mt-1">{errors.name}</p>}
              </div>

              {/* Email */}
              <div>
                <label className="form-label">
                  Email Address <span className="text-[var(--color-error-text)]">*</span>
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                  placeholder="e.g. registrar@school.edu.ph"
                  className={`w-full px-3 py-2.5 text-sm border rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none transition
                    ${errors.email ? 'border-[var(--color-error)]' : 'border-[var(--color-border)] focus:border-[var(--color-primary-readable)] focus:ring-2 focus:ring-primary/20'}`}
                />
                {errors.email && <p className="text-xs text-[var(--color-error-text)] mt-1">{errors.email}</p>}
              </div>

              {/* Role */}
              <div>
                <label className="form-label">
                  Role <span className="text-[var(--color-error-text)]">*</span>
                </label>
                <GroupedSelect
                  value={form.role}
                  onChange={v => {
                    const customRole = customRoles.find(r => r.id === v)
                    const defaults = DEFAULT_PERMISSIONS[v]
                      || (customRole ? { pages: [...new Set(['dashboard', ...(customRole.pages || [])])], tabs: customRole.tabs || [] } : { pages: ['dashboard'], tabs: [] })
                    setForm(f => ({
                      ...f, role: v, campus: '', campusKey: '',
                      permissions: form.customPermissions ? { ...defaults } : f.permissions,
                    }))
                  }}
                  allLabel="Select role…"
                  options={assignableRoles}
                />
                {errors.role && <p className="text-xs text-[var(--color-error-text)] mt-1">{errors.role}</p>}
                {form.role && roleDefs[form.role] && (
                  <p className="text-xs text-[var(--color-text-muted)] mt-1.5">
                    {roleDefs[form.role].description}
                  </p>
                )}
              </div>

              {/* Campus — only for campus-scoped roles */}
              {needsCampus && (
                <div>
                  <label className="form-label">
                    Campus <span className="text-[var(--color-error-text)]">*</span>
                  </label>
                  <GroupedSelect
                    value={form.campus}
                    onChange={v => {
                      const obj = activeCampusOptions.find(c => c.value === v)
                      setForm(f => ({ ...f, campus: v, campusKey: obj?.key || '' }))
                    }}
                    allLabel="Select campus…"
                    options={activeCampusOptions}
                  />
                  {errors.campus && <p className="text-xs text-[var(--color-error-text)] mt-1">{errors.campus}</p>}
                </div>
              )}

              {/* Clearance sign-off duties — lets a small school give one person several hats */}
              {canHaveClearanceDuties && (
                <div>
                  <label className="form-label">
                    Clearance sign-off duties <span className="text-[var(--color-text-muted)] font-normal">(optional)</span>
                  </label>
                  <p className="text-xs text-[var(--color-text-muted)] mb-2">
                    One person, one account. Tick an item if this person also signs it on top of their role, for example a teacher who is also the guidance in-charge.
                    {roleAccessLabels.length > 0 && ` ${roleAccessLabels.join(' and ')} ${roleAccessLabels.length === 1 ? 'also gives' : 'also give'} them that role's pages; the others add the Clearance page only.`}
                    {' '}The list follows the clearance requirements set in Workflow Config. Teacher-based items follow Subject Load, so they are not listed here.
                    {ownClearanceDepts.length > 0 && ' Items their role already signs are marked.'}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {dutyOptions.map(d => {
                      const own = ownClearanceDepts.includes(d.id)
                      const checked = own || (form.clearanceDuties || []).includes(d.id)
                      const onlyScope = d.scopes.length < CLEARANCE_DEPARTMENT_SCOPES.length
                        ? CLEARANCE_DEPARTMENT_SCOPES.find(sc => sc.id === d.scopes[0])?.label
                        : null
                      return (
                        <label key={d.id}
                          className={`flex items-start gap-2.5 px-3 py-2.5 rounded-xl border text-sm transition-colors
                            ${own ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}
                            ${checked ? 'border-[var(--color-primary-readable)] bg-[var(--color-bg-subtle)]' : 'border-[var(--color-border)]'}`}>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={own}
                            onChange={e => setForm(f => ({
                              ...f,
                              clearanceDuties: e.target.checked
                                ? [...new Set([...(f.clearanceDuties || []), d.id])]
                                : (f.clearanceDuties || []).filter(x => x !== d.id),
                            }))}
                            className="w-4 h-4 mt-0.5 shrink-0 rounded border-[var(--color-border)] text-[var(--color-primary-readable)] focus:ring-primary" />
                          <span className="text-[var(--color-text-primary)]">
                            {d.label}
                            {onlyScope && <span className="block text-[10px] text-[var(--color-text-muted)]">{onlyScope} only</span>}
                          </span>
                          {own && <span className="ml-auto text-[10px] text-[var(--color-text-muted)]">from role</span>}
                        </label>
                      )
                    })}
                    {staleDuties.map(id => (
                      <label key={id}
                        className="flex items-start gap-2.5 px-3 py-2.5 rounded-xl border border-dashed border-[var(--color-border)] text-sm cursor-pointer">
                        <input
                          type="checkbox"
                          checked
                          onChange={() => setForm(f => ({ ...f, clearanceDuties: (f.clearanceDuties || []).filter(x => x !== id) }))}
                          className="w-4 h-4 mt-0.5 shrink-0 rounded border-[var(--color-border)] text-[var(--color-primary-readable)] focus:ring-primary" />
                        <span className="text-[var(--color-text-muted)]">
                          {id}
                          <span className="block text-[10px]">No longer a requirement. Untick to remove.</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Extra modules — a small school can give one person a whole module on top of their role */}
              {canHaveModuleDuties && MODULE_DUTY_OPTIONS.length > 0 && (
                <div>
                  <label className="form-label">
                    Extra modules <span className="text-[var(--color-text-muted)] font-normal">(optional)</span>
                  </label>
                  <p className="text-xs text-[var(--color-text-muted)] mb-2">
                    One person, one account. Tick a module to give this person its page on top of their role, for example a teacher who is also the guidance in-charge.
                    This is separate from the clearance sign-off above, so a school can use the module without signing Guidance on clearances.
                    {['principal_basic', 'program_head'].includes(form.role) && ' This role can already read the Guidance records of its level; ticking lets this person add and edit them for both levels.'}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {MODULE_DUTY_OPTIONS.map(o => {
                      const own = form.role === o.id
                      const checked = own || (form.moduleDuties || []).includes(o.id)
                      return (
                        <label key={o.id}
                          className={`flex items-start gap-2.5 px-3 py-2.5 rounded-xl border text-sm transition-colors
                            ${own ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}
                            ${checked ? 'border-[var(--color-primary-readable)] bg-[var(--color-bg-subtle)]' : 'border-[var(--color-border)]'}`}>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={own}
                            onChange={e => setForm(f => ({
                              ...f,
                              moduleDuties: e.target.checked
                                ? [...new Set([...(f.moduleDuties || []), o.id])]
                                : (f.moduleDuties || []).filter(x => x !== o.id),
                            }))}
                            className="w-4 h-4 mt-0.5 shrink-0 rounded border-[var(--color-border)] text-[var(--color-primary-readable)] focus:ring-primary" />
                          <span className="text-[var(--color-text-primary)]">
                            {o.label}
                            <span className="block text-[10px] text-[var(--color-text-muted)]">{o.description}</span>
                          </span>
                          {own && <span className="ml-auto text-[10px] text-[var(--color-text-muted)]">from role</span>}
                        </label>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Password */}
              <div>
                <label className="form-label">
                  {editingUser ? 'New Password' : 'Password'} {!editingUser && <span className="text-[var(--color-error-text)]">*</span>}
                  {editingUser && <span className="text-[var(--color-text-muted)] font-normal"> (leave blank to keep current)</span>}
                </label>
                <input
                  type="password"
                  value={form.password}
                  onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                  placeholder="Minimum 6 characters"
                  className={`w-full px-3 py-2.5 text-sm border rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none transition
                    ${errors.password ? 'border-[var(--color-error)]' : 'border-[var(--color-border)] focus:border-[var(--color-primary-readable)] focus:ring-2 focus:ring-primary/20'}`}
                />
                {errors.password && <p className="text-xs text-[var(--color-error-text)] mt-1">{errors.password}</p>}
              </div>

              {/* Confirm Password */}
              {(form.password || !editingUser) && (
                <div>
                  <label className="form-label">
                    Confirm Password {!editingUser && <span className="text-[var(--color-error-text)]">*</span>}
                  </label>
                  <input
                    type="password"
                    value={form.confirmPassword}
                    onChange={e => setForm(f => ({ ...f, confirmPassword: e.target.value }))}
                    placeholder="Re-enter password"
                    className={`w-full px-3 py-2.5 text-sm border rounded-xl bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none transition
                      ${errors.confirmPassword ? 'border-[var(--color-error)]' : 'border-[var(--color-border)] focus:border-[var(--color-primary-readable)] focus:ring-2 focus:ring-primary/20'}`}
                  />
                  {errors.confirmPassword && <p className="text-xs text-[var(--color-error-text)] mt-1">{errors.confirmPassword}</p>}
                </div>
              )}

              {/* ── Permissions Section ── */}
              {form.role && form.role !== 'admin' && (
                <div className="border-t border-[var(--color-border)] pt-4 mt-1">

                  {/* Deactivate / Reactivate — only when editing existing user */}
                  {editingUser && (
                    <div className={`mb-4 p-3 rounded-xl border ${editingUser.status === 'active' ? 'border-[var(--color-warning-border)] bg-[var(--color-warning-light)]' : 'border-[var(--color-success-border)] bg-[var(--color-success-light)]'}`}>
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-sm font-medium text-[var(--color-text-primary)]">Account Status</p>
                          <p className="text-xs text-[var(--color-text-muted)]">
                            {editingUser.status === 'active' ? 'This account is currently active' : 'This account is deactivated'}
                          </p>
                        </div>
                        <button
                          onClick={() => { setShowModal(false); setShowDeactivateId(editingUser.id) }}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition ${
                            editingUser.status === 'active'
                              ? 'bg-[var(--color-warning-light)] text-[var(--color-warning-text)] hover:bg-[var(--color-warning-border)]'
                              : 'bg-[var(--color-success-light)] text-[var(--color-success-text)] hover:bg-[var(--color-success-border)]'
                          }`}
                        >
                          {editingUser.status === 'active' ? 'Deactivate Account' : 'Reactivate Account'}
                        </button>
                      </div>
                    </div>
                  )}

                  <label className="flex items-center gap-3 cursor-pointer mb-3">
                    <input type="checkbox" checked={form.customPermissions}
                      onChange={e => {
                        const custom = e.target.checked
                        const defaults = DEFAULT_PERMISSIONS[form.role] || { pages: ['dashboard'], tabs: [] }
                        setForm(f => ({
                          ...f,
                          customPermissions: custom,
                          permissions: custom ? { pages: [...defaults.pages], tabs: [...defaults.tabs] } : { pages: [], tabs: [] },
                        }))
                      }}
                      className="w-4 h-4 rounded border-[var(--color-border)] text-[var(--color-primary-readable)] focus:ring-primary" />
                    <div>
                      <span className="text-sm font-medium text-[var(--color-text-primary)]">Custom Permissions</span>
                      <p className="text-[10px] text-[var(--color-text-muted)]">Override default access for this user</p>
                    </div>
                  </label>

                  {form.customPermissions && (
                    <div className="space-y-4 pl-1">
                      {/* Page access */}
                      <div>
                        <p className="text-xs font-semibold text-[var(--color-text-secondary)] mb-2 uppercase tracking-wider">Page Access</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {ALL_PAGES.filter(p => p.id !== 'dashboard').map(page => (
                            <label key={page.id} className="flex items-center gap-2 cursor-pointer py-1.5 px-2 rounded-lg hover:bg-[var(--color-bg-subtle)] transition">
                              <input type="checkbox"
                                checked={form.permissions.pages.includes(page.id)}
                                onChange={e => {
                                  setForm(f => ({
                                    ...f,
                                    permissions: {
                                      ...f.permissions,
                                      pages: e.target.checked
                                        ? [...f.permissions.pages, page.id]
                                        : f.permissions.pages.filter(p => p !== page.id),
                                    }
                                  }))
                                }}
                                className="w-3.5 h-3.5 rounded border-[var(--color-border)] text-[var(--color-primary-readable)] focus:ring-primary" />
                              <span className="text-xs text-[var(--color-text-primary)]">{page.label}</span>
                            </label>
                          ))}
                        </div>
                      </div>

                      {/* Tab access — only show if Settings page is enabled */}
                      {form.permissions.pages.includes('settings') && (
                        <div>
                          <p className="text-xs font-semibold text-[var(--color-text-secondary)] mb-2 uppercase tracking-wider">Settings Tabs</p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {ALL_SETTINGS_TABS.map(tab => (
                              <label key={tab.id} className="flex items-center gap-2 cursor-pointer py-1.5 px-2 rounded-lg hover:bg-[var(--color-bg-subtle)] transition">
                                <input type="checkbox"
                                  checked={form.permissions.tabs.includes(tab.id)}
                                  onChange={e => {
                                    setForm(f => ({
                                      ...f,
                                      permissions: {
                                        ...f.permissions,
                                        tabs: e.target.checked
                                          ? [...f.permissions.tabs, tab.id]
                                          : f.permissions.tabs.filter(t => t !== tab.id),
                                      }
                                    }))
                                  }}
                                  className="w-3.5 h-3.5 rounded border-[var(--color-border)] text-[var(--color-primary-readable)] focus:ring-primary" />
                                <span className="text-xs text-[var(--color-text-primary)]">{tab.label}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Modal footer */}
            <div className="modal-footer">
              <button
                onClick={() => setShowModal(false)}
                className="btn-cancel"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 text-sm bg-[var(--color-action)] text-[var(--color-action-contrast)] rounded-xl hover:bg-[var(--color-action-hover)] transition font-semibold shadow-sm disabled:opacity-60"
              >
                {saving
                  ? <><svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg> Saving…</>
                  : <><Check className="w-4 h-4" /> {editingUser ? 'Save Changes' : 'Create User'}</>
                }
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* ── Deactivate / Reactivate Confirm ──────────────────────── */}
      {showDeactivateId && (() => {
        const target = users.find(u => u.id === showDeactivateId)
        const isActive = target?.status === 'active'
        return (
          <ModalPortal>
          <div className="modal-backdrop-center">
            <div className="bg-[var(--color-bg-card)] rounded-2xl w-full max-w-sm p-6 shadow-[var(--shadow-modal)]">
              <h3 className="text-base font-bold text-[var(--color-text-primary)] mb-2">
                {isActive ? 'Deactivate User?' : 'Reactivate User?'}
              </h3>
              <p className="text-sm text-[var(--color-text-muted)] mb-5">
                {isActive
                  ? `${target?.name} will no longer be able to log in. You can reactivate them at any time.`
                  : `${target?.name} will be able to log in again.`
                }
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => setShowDeactivateId(null)}
                  className="btn-cancel"
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleToggleStatus(showDeactivateId)}
                  className={`flex-1 py-2.5 text-sm text-[var(--color-success-contrast)] rounded-xl transition font-semibold ${
                    isActive ? 'bg-[var(--color-warning-solid)] hover:bg-[var(--color-warning-solid-hover)]' : 'bg-[var(--color-success-solid)] hover:bg-[var(--color-success-solid-hover)]'
                  }`}
                >
                  {isActive ? 'Yes, Deactivate' : 'Yes, Reactivate'}
                </button>
              </div>
            </div>
          </div>
          </ModalPortal>
        )
      })()}


      <ToastContainer toasts={toasts} removeToast={removeToast} />
    </div>
  )
}