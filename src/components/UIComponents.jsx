/**
 * UIComponents.jsx — ALMIRENE DX Admin Portal
 * ─────────────────────────────────────────────────────────────────
 * Rev. 4 UI Cleanup:
 *  - All hardcoded bg-white/bg-gray-800 → var(--color-bg-card)
 *  - All border-gray-* / dark:border-gray-* → var(--color-border)
 *  - All text-gray-* / dark:text-gray-* → var(--color-text-*)
 *  - All bg-gray-50/100/700 → var(--color-bg-subtle) / var(--color-bg-muted)
 *  - shadow-2xl → var(--shadow-modal) on ConfirmDialog
 *  - backdrop-blur-sm removed from ConfirmDialog backdrop
 *  - SkeletonStatCard uses .stat-card token pattern
 *  - SkeletonTable uses token borders
 *  - PageSkeleton uses token backgrounds
 *  - Toasts use semantic token borders (--color-success-border etc.)
 *  - ConfirmDialog uses token-driven colors throughout
 *  - No gradients, no shadow-2xl, no hover:scale, no backdrop-blur
 * ─────────────────────────────────────────────────────────────────
 */
import { useState, useEffect, useCallback, useRef, useLayoutEffect, useId } from 'react'
import { createPortal } from 'react-dom'
import {
  FileText, Users, DollarSign, BarChart3, Search,
  AlertCircle, CheckCircle, XCircle, Info, X, Inbox
} from 'lucide-react'

// ─────────────────────────────────────────────────────
// MODAL PORTAL — renders children directly into document.body,
// escaping any scroll/overflow/stacking-context trap in the layout.
// Use this as the outermost wrapper for every modal backdrop.
// ─────────────────────────────────────────────────────────────────
//
// Exit animation: pages unmount a modal the instant it closes, so there is
// nothing left to animate. When the portal unmounts it therefore leaves a
// non-interactive copy of the modal in <body> that fades/slides out
// (.modal-ghost-exit in index.css) and removes itself. Every modal that uses
// ModalPortal gets this with no change to the page. Skipped for users who
// prefer reduced motion.
// ─────────────────────────────────────────────────────────────────
const MODAL_EXIT_MS = 180

// ── Keyboard: Esc closes the top-most modal, Enter confirms it, Tab stays inside ──
// Open modals register in a stack; one window listener serves the top one.
//  - Focus: on open, focus moves into the modal (a field with autoFocus or
//    [data-autofocus]; on a danger dialog its Cancel button; else the first field;
//    else the dialog itself). On close it returns to the button that opened it.
//  - Tab / Shift+Tab cycle inside the top modal. A dropdown or calendar opened from
//    it ([data-popover-portal], rendered at the end of <body>) handles its own keys.
//  - Screen readers: the dialog gets role="dialog", aria-modal and a name from its
//    first heading, when the page's markup doesn't already give them.
//  - Esc: runs the modal's onClose, or clicks its header X ([aria-label="Close"]),
//    or a Cancel / Close / Back / Done button.
//  - Enter: only from a plain text field (or when nothing is focused), and only if
//    nothing else already handled the key. Clicks the modal's primary button
//    ([data-modal-primary], else the last .btn-primary) when it is enabled.
//    Buttons, links, textareas, dropdowns and forms keep their own Enter behaviour.
//    A danger dialog ([data-modal-danger]: Delete, Reject …) is never confirmed by
//    Enter unless its confirm button itself has focus.
const modalStack = []
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]'

/** Visible, enabled controls inside an element, in Tab order. */
export function focusablesIn(el) {
  if (!el) return []
  return [...el.querySelectorAll(FOCUSABLE)].filter(n =>
    !n.closest('[inert], [aria-hidden="true"]') && (n.offsetParent !== null || n.getClientRects().length > 0))
}

/** The modal's dialog box: an element the page marked, else .modal-panel, else its outer box. */
function dialogOf(host) {
  return host.querySelector('[role="dialog"], [role="alertdialog"]') || host.querySelector('.modal-panel') || host.firstElementChild
}

/** Give the dialog its role and name when the page's markup didn't. */
function labelDialog(dialog) {
  if (!dialog) return
  if (!dialog.getAttribute('role')) dialog.setAttribute('role', 'dialog')
  if (!dialog.hasAttribute('aria-modal')) dialog.setAttribute('aria-modal', 'true')
  if (!dialog.hasAttribute('aria-labelledby') && !dialog.hasAttribute('aria-label')) {
    const heading = dialog.querySelector('h1, h2, h3, h4')
    if (heading) {
      if (!heading.id) heading.id = `modal-title-${Math.random().toString(36).slice(2, 9)}`
      dialog.setAttribute('aria-labelledby', heading.id)
    }
  }
}

/** Where focus goes when a modal opens (see the notes above). */
function initialFocusOf(host, dialog) {
  const marked = host.querySelector('[data-autofocus]:not(:disabled), [autofocus]:not(:disabled)')
  if (marked) return marked
  if (host.querySelector('[data-modal-danger]')) {
    const cancel = closeButtonOf(host)
    if (cancel) return cancel
  }
  // On a touch screen a focused field opens the on-screen keyboard over the modal, so there
  // the dialog itself takes focus (a screen reader still announces it)
  const touch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches
  const field = !touch && focusablesIn(host).find(n => /^(INPUT|SELECT|TEXTAREA)$/.test(n.tagName) || n.getAttribute('role') === 'combobox')
  if (field) return field
  if (dialog && !dialog.hasAttribute('tabindex')) dialog.setAttribute('tabindex', '-1')
  return dialog
}
const CLOSE_LABEL = /^(cancel|close|back|done|no|not now)$/i
const NON_ENTER_INPUT = /^(button|submit|reset|checkbox|radio|file|range|color|image)$/i

function closeButtonOf(host) {
  const marked = host.querySelector('[data-modal-cancel]:not(:disabled)')
  if (marked) return marked
  const x = host.querySelector('button[aria-label="Close"]:not(:disabled), button[aria-label="close"]:not(:disabled)')
  if (x) return x
  const byText = [...host.querySelectorAll('button:not(:disabled)')]
    .find(b => CLOSE_LABEL.test((b.textContent || '').trim()))
  if (byText) return byText
  // Header X with no label: the first icon-only button holding an X icon
  return [...host.querySelectorAll('button:not(:disabled)')]
    .find(b => !(b.textContent || '').trim() && b.querySelector('svg.lucide-x')) || null
}

function primaryButtonOf(host) {
  const marked = host.querySelector('[data-modal-primary]:not(:disabled)')
  if (marked) return marked
  const all = [...host.querySelectorAll('.btn-primary:not(:disabled)')]
  return all[all.length - 1] || null
}

function onModalKeyDown(e) {
  if (e.defaultPrevented || e.isComposing || !modalStack.length) return
  const top = modalStack[modalStack.length - 1]
  const host = top.hostRef.current
  if (!host || !host.isConnected) return

  if (e.key === 'Escape') {
    e.preventDefault()
    if (top.propsRef.current.onClose) top.propsRef.current.onClose()
    else closeButtonOf(host)?.click()
    return
  }

  if (e.key === 'Tab') {
    const active = document.activeElement
    if (active?.closest?.('[data-popover-portal]')) return     // an open dropdown / calendar handles Tab
    const list = focusablesIn(host)
    if (!list.length) { e.preventDefault(); return }
    const first = list[0], last = list[list.length - 1]
    if (!host.contains(active)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); return }
    if (e.shiftKey && (active === first || active === dialogOf(host))) { e.preventDefault(); last.focus() }
    else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus() }
    return
  }

  if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
    const t = e.target
    const tag = t?.tagName
    const inModal = host.contains(t)
    // Nothing focused counts as idle. (Focus left on the page behind the modal no longer
    // counts: focus moves into the modal when it opens, so a stray second Enter on the
    // button that opened it cannot confirm.)
    const idle = t === document.body || !t
    const textField = inModal && tag === 'INPUT' && !NON_ENTER_INPUT.test(t.type || 'text')
    if (!(textField || idle || (inModal && /^(dialog|alertdialog)$/.test(t.getAttribute?.('role') || '')))) return
    // A danger dialog is confirmed only by its own button (a focused button clicks itself)
    if (host.querySelector('[data-modal-danger]') && !top.propsRef.current.onEnter) return
    if (e.repeat) { e.preventDefault(); return }          // a held key must not confirm
    if (textField && t.closest('form')) return          // native form submit handles it
    if (textField && (t.getAttribute('role') === 'combobox' || t.getAttribute('aria-expanded') === 'true')) return
    const enter = top.propsRef.current.onEnter
    if (enter) { e.preventDefault(); enter(); return }
    const btn = primaryButtonOf(host)
    if (btn) { e.preventDefault(); btn.click() }
  }
}

function ModalPortalInner({ children, onClose, onEnter }) {
  const hostRef   = useRef(null)
  const mountedAt = useRef(0)
  const propsRef  = useRef({ onClose, onEnter })
  propsRef.current = { onClose, onEnter }

  useEffect(() => {
    const entry = { hostRef, propsRef }
    modalStack.push(entry)
    if (modalStack.length === 1) window.addEventListener('keydown', onModalKeyDown)
    return () => {
      const i = modalStack.indexOf(entry)
      if (i >= 0) modalStack.splice(i, 1)
      if (!modalStack.length) window.removeEventListener('keydown', onModalKeyDown)
    }
  }, [])

  // Focus: into the modal on open, back to the button that opened it on close
  const openerRef = useRef(null)
  useLayoutEffect(() => {
    const host = hostRef.current
    openerRef.current = document.activeElement && document.activeElement !== document.body ? document.activeElement : null
    labelDialog(host && dialogOf(host))
    const raf = requestAnimationFrame(() => {
      if (!host?.isConnected || host.contains(document.activeElement)) return   // a field with autoFocus already has it
      try { initialFocusOf(host, dialogOf(host))?.focus({ preventScroll: true }) } catch { /* focus is best effort */ }
    })
    return () => {
      cancelAnimationFrame(raf)
      const opener = openerRef.current
      const active = document.activeElement
      // Only when focus was in this modal (or is lost), so closing never steals focus from elsewhere
      if (opener?.isConnected && (!active || active === document.body || host?.contains(active))) {
        setTimeout(() => { try { opener.focus({ preventScroll: true }) } catch { /* the opener may be gone */ } }, 0)
      }
    }
  }, [])

  useLayoutEffect(() => {
    mountedAt.current = performance.now()
    const host = hostRef.current
    return () => {
      try {
        if (!host || !host.firstElementChild) return
        // Ignore React StrictMode's simulated unmount and instant open/close flickers
        if (performance.now() - mountedAt.current < 120) return
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return

        const ghost = host.cloneNode(true)
        // cloneNode drops typed values — copy them so the fading copy looks identical
        const from = host.querySelectorAll('input, textarea')
        const to   = ghost.querySelectorAll('input, textarea')
        from.forEach((el, i) => {
          const d = to[i]
          if (!d) return
          if (el.type === 'checkbox' || el.type === 'radio') d.checked = el.checked
          else d.value = el.value
        })
        ghost.classList.add('modal-ghost-exit')
        ghost.setAttribute('aria-hidden', 'true')
        ghost.inert = true
        document.body.appendChild(ghost)
        setTimeout(() => ghost.remove(), MODAL_EXIT_MS + 80)
      } catch { /* the exit animation is cosmetic — never block closing */ }
    }
  }, [])

  return createPortal(
    <div ref={hostRef} style={{ display: 'contents' }}>{children}</div>,
    document.body
  )
}

/**
 * @param {function} [onClose]  Esc handler. Omit it and Esc clicks the modal's X / Cancel button.
 * @param {function} [onEnter]  Enter handler. Omit it and Enter clicks the primary button.
 */
export function ModalPortal({ children, open = true, onClose, onEnter }) {
  if (!open) return null
  return <ModalPortalInner onClose={onClose} onEnter={onEnter}>{children}</ModalPortalInner>
}

// ─────────────────────────────────────────────────────
// PAGE WRAPPER  — wraps every page with enter animation
// ─────────────────────────────────────────────────────
export function PageWrapper({ children, className = '' }) {
  return (
    <div className={`page-enter ${className}`}>
      {children}
    </div>
  )
}

// ─────────────────────────────────────────────────────
// SKELETON PRIMITIVES
// ─────────────────────────────────────────────────────
export function SkeletonLine({ width = 'w-full', height = 'h-4', className = '' }) {
  return <div className={`skeleton ${width} ${height} ${className}`} />
}

export function SkeletonAvatar({ size = 'w-9 h-9' }) {
  return <div className={`skeleton ${size} rounded-full flex-shrink-0`} />
}

// Single stat card skeleton
export function SkeletonStatCard() {
  return (
    <div
      className="rounded-[var(--radius-xl)] p-5 border-l-4"
      style={{
        backgroundColor: 'var(--color-bg-card)',
        borderColor: 'var(--color-border)',
        borderLeftColor: 'var(--color-border-strong)',
        boxShadow: 'var(--shadow-sm)',
      }}
    >
      <SkeletonLine width="w-1/3" height="h-3" className="mb-3" />
      <SkeletonLine width="w-1/2" height="h-8" className="mb-3" />
      <SkeletonLine width="w-2/3" height="h-3" />
    </div>
  )
}

// 4-column stats row
export function SkeletonStatsRow() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6 stagger">
      {[...Array(4)].map((_, i) => (
        <div key={i} className="animate-fade-in">
          <SkeletonStatCard />
        </div>
      ))}
    </div>
  )
}

// Table row skeleton
export function SkeletonTableRow({ cols = 7 }) {
  return (
    <tr style={{ borderBottom: '1px solid var(--color-border)' }}>
      <td className="px-4 py-3"><SkeletonLine width="w-24" height="h-4" /></td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-3">
          <SkeletonAvatar />
          <div className="space-y-1.5 flex-1">
            <SkeletonLine width="w-28" height="h-3.5" />
            <SkeletonLine width="w-36" height="h-3" />
          </div>
        </div>
      </td>
      {[...Array(cols - 2)].map((_, i) => (
        <td key={i} className="px-4 py-3">
          <SkeletonLine width="w-20" height="h-4" />
        </td>
      ))}
    </tr>
  )
}

// Full table skeleton
export function SkeletonTable({ rows = 6, cols = 7 }) {
  return (
    <div className="card overflow-hidden animate-fade-in">
      <div
        className="px-5 py-4 border-b"
        style={{
          borderColor: 'var(--color-border)',
          backgroundColor: 'var(--color-bg-subtle)',
        }}
      >
        <SkeletonLine width="w-40" height="h-4" />
      </div>
      <table className="w-full">
        <thead>
          <tr style={{ borderBottom: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg-subtle)' }}>
            {[...Array(cols)].map((_, i) => (
              <th key={i} className="px-4 py-3 text-left">
                <SkeletonLine width="w-16" height="h-3" />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...Array(rows)].map((_, i) => (
            <SkeletonTableRow key={i} cols={cols} />
          ))}
        </tbody>
      </table>
    </div>
  )
}

// Full page skeleton (header + stats + filter bar + table)
export function PageSkeleton({ title = '' }) {
  return (
    <div className="animate-fade-in space-y-6">
      <div>
        {title
          ? <h1 className="text-display" style={{ color: 'var(--color-text-primary)' }}>{title}</h1>
          : <SkeletonLine width="w-48" height="h-8" className="mb-2" />
        }
        <SkeletonLine width="w-72" height="h-4" />
      </div>
      <SkeletonStatsRow />
      <div className="card p-4">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => <SkeletonLine key={i} height="h-10" />)}
        </div>
      </div>
      <SkeletonTable />
    </div>
  )
}


// Chart placeholder skeleton
export function SkeletonChart({ height = '300px' }) {
  return (
    <div className="card p-5 animate-fade-in">
      <SkeletonLine width="w-40" height="h-5" className="mb-4" />
      <div className="skeleton rounded-[var(--radius-lg)] w-full" style={{ height }} />
    </div>
  )
}

// Dashboard-specific skeleton (stat cards + charts)
export function SkeletonDashboard() {
  return (
    <div className="space-y-6 animate-fade-in">
      {/* Page title */}
      <div>
        <SkeletonLine width="w-56" height="h-8" className="mb-2" />
        <SkeletonLine width="w-80" height="h-4" />
      </div>
      {/* Stat cards */}
      <SkeletonStatsRow />
      {/* Analytics header */}
      <div className="card p-4 flex items-center justify-between">
        <SkeletonLine width="w-40" height="h-6" />
        <div className="flex gap-2">
          <SkeletonLine width="w-20" height="h-9" />
          <SkeletonLine width="w-20" height="h-9" />
        </div>
      </div>
      {/* Analytics summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 stagger">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="skeleton rounded-[var(--radius-xl)] h-28 animate-fade-in" />
        ))}
      </div>
      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 stagger">
        {[...Array(4)].map((_, i) => (
          <SkeletonChart key={i} />
        ))}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────
// EMPTY STATES
// ─────────────────────────────────────────────────────
const EMPTY_CONFIG = {
  enrollments: {
    icon: FileText,
    title: 'No enrollments found',
    iconColor: 'var(--color-warning)',
    bgStyle: { backgroundColor: 'var(--color-warning-light)' },
  },
  students: {
    icon: Users,
    title: 'No students found',
    iconColor: 'var(--color-info)',
    bgStyle: { backgroundColor: 'var(--color-info-light)' },
  },
  payments: {
    icon: DollarSign,
    title: 'No payment records found',
    iconColor: 'var(--color-success)',
    bgStyle: { backgroundColor: 'var(--color-success-light)' },
  },
  reports: {
    icon: BarChart3,
    title: 'No data available',
    iconColor: 'var(--color-cat-purple-text)',
    bgStyle: { backgroundColor: 'var(--color-cat-purple-bg)' },
  },
  search: {
    icon: Search,
    title: 'No results match',
    iconColor: 'var(--color-text-muted)',
    bgStyle: { backgroundColor: 'var(--color-bg-muted)' },
  },
  default: {
    icon: Inbox,
    title: 'Nothing here yet',
    iconColor: 'var(--color-text-muted)',
    bgStyle: { backgroundColor: 'var(--color-bg-muted)' },
  },
}

export function EmptyState({ type = 'default', message, onClear, clearLabel = 'Clear filters' }) {
  const cfg = EMPTY_CONFIG[type] || EMPTY_CONFIG.default
  const Icon = cfg.icon
  return (
    <div className="flex flex-col items-center justify-center py-16 px-6 animate-fade-in">
      <div
        className="w-20 h-20 rounded-full flex items-center justify-center mb-5"
        style={cfg.bgStyle}
      >
        <Icon className="w-9 h-9" style={{ color: cfg.iconColor }} />
      </div>
      <h3
        className="text-base font-semibold mb-2 text-center"
        style={{ color: 'var(--color-text-secondary)' }}
      >
        {cfg.title}
      </h3>
      <p
        className="text-sm text-center max-w-xs leading-relaxed mb-5"
        style={{ color: 'var(--color-text-muted)' }}
      >
        {message || 'Try adjusting your search or filter criteria.'}
      </p>
      {onClear && (
        <button
          onClick={onClear}
          className="btn btn-primary"
        >
          {clearLabel}
        </button>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────
// TOAST SYSTEM
// ─────────────────────────────────────────────────────
const TOAST_CFG = {
  success: {
    icon: CheckCircle,
    iconColor: 'var(--color-success)',
    borderColor: 'var(--color-success-border)',
  },
  error: {
    icon: XCircle,
    iconColor: 'var(--color-error)',
    borderColor: 'var(--color-error-border)',
  },
  warning: {
    icon: AlertCircle,
    iconColor: 'var(--color-warning)',
    borderColor: 'var(--color-warning-border)',
  },
  info: {
    icon: Info,
    iconColor: 'var(--color-info)',
    borderColor: 'var(--color-info-border)',
  },
}

// How long a toast stays: errors longer, since they usually need reading (and acting on)
export const TOAST_MS = { error: 8000, default: 3800 }

function SingleToast({ id, type = 'success', message, onRemove }) {
  const [leaving, setLeaving] = useState(false)
  const [paused, setPaused] = useState(false)          // while hovered or focused
  const cfg = TOAST_CFG[type] || TOAST_CFG.info
  const Icon = cfg.icon
  const isError = type === 'error'

  const dismiss = useCallback(() => {
    setLeaving(true)
    setTimeout(() => onRemove(id), 280)
  }, [id, onRemove])

  // Counts down only while not paused; pausing keeps the time that was left
  const left = useRef(isError ? TOAST_MS.error : TOAST_MS.default)
  useEffect(() => {
    if (paused) return
    const startedAt = Date.now()
    const t = setTimeout(dismiss, left.current)
    return () => { clearTimeout(t); left.current = Math.max(800, left.current - (Date.now() - startedAt)) }
  }, [paused, dismiss])

  return (
    <div
      role={isError ? 'alert' : undefined}   // errors are read out at once; others by the polite region
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`flex items-start gap-3 px-4 py-3 rounded-[var(--radius-xl)] max-w-xs w-full
        ${leaving ? 'toast-out' : 'toast-in'}`}
      style={{
        backgroundColor: 'var(--color-bg-card)',
        border: `1px solid ${cfg.borderColor}`,
        boxShadow: 'var(--shadow-lg)',
      }}
    >
      <Icon className="w-5 h-5 flex-shrink-0 mt-0.5" style={{ color: cfg.iconColor }} aria-hidden="true" />
      <p className="text-sm font-medium flex-1 leading-snug" style={{ color: 'var(--color-text-primary)' }}>
        {message}
      </p>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss notification"
        className="flex-shrink-0 -m-1.5 p-1.5 rounded-md transition-colors focus-ring text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  )
}

export function ToastContainer({ toasts, onRemove, removeToast }) {
  const remove = onRemove || removeToast
  // Rendered on document.body so it is always pinned to the screen corner. Inside a page
  // (which animates with a transform) a fixed element is positioned against the page
  // instead, and the toast would sit over the table. Bottom-right of the screen.
  // --toast-lift: height of a bar pinned to the bottom of the page (e.g. the Students bulk bar), so a
  // toast sits above it instead of covering it. 0 when no such bar is showing.
  return createPortal(
    <div
      className="fixed bottom-[calc(5rem_+_var(--toast-lift,0px))] left-4 right-4 sm:left-auto lg:bottom-[calc(1.5rem_+_var(--toast-lift,0px))] lg:right-6 z-[10000] flex flex-col-reverse items-end gap-2 pointer-events-none"
      aria-live="polite"
      aria-label="Notifications"
    >
      {toasts.map(t => (
        <div key={t.id} className="pointer-events-auto w-full max-w-xs">
          <SingleToast {...t} onRemove={remove} />
        </div>
      ))}
    </div>,
    document.body
  )
}

export function useToast() {
  const [toasts, setToasts] = useState([])
  const addToast = useCallback((message, type = 'success') => {
    setToasts(prev => [...prev, { id: Date.now() + Math.random(), message, type }])
  }, [])
  const removeToast = useCallback((id) => {
    setToasts(prev => prev.filter(t => t.id !== id))
  }, [])
  return { toasts, addToast, removeToast }
}

// ─────────────────────────────────────────────────────
// CONFIRM DIALOG  — replaces window.confirm()
// ─────────────────────────────────────────────────────
export function ConfirmDialog({
  open, title, message,
  onConfirm, onCancel,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  loading = false,
}) {
  const titleId = useId(), messageId = useId()
  useEffect(() => {
    if (open) document.body.classList.add('modal-open')
    else document.body.classList.remove('modal-open')
    return () => document.body.classList.remove('modal-open')
  }, [open])

  if (!open) return null
  return (
    // A danger dialog (Delete, Reject …) is never confirmed by Enter: focus starts on
    // Cancel, and only the confirm button itself confirms it.
    <ModalPortal onClose={loading ? () => {} : onCancel} onEnter={danger ? undefined : (loading ? () => {} : onConfirm)}>
    <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4 animate-fade-in">
      {/* Backdrop — no backdrop-blur */}
      <div
        className="absolute inset-0"
        style={{ backgroundColor: 'var(--color-overlay)' }}
        onClick={onCancel}
        aria-hidden="true"
      />
      {/* Panel */}
      <div
        role={danger ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={messageId}
        {...(danger ? { 'data-modal-danger': true } : {})}
        className="relative rounded-[var(--radius-2xl)] p-6 w-full max-w-sm animate-scale-in"
        style={{
          backgroundColor: 'var(--color-bg-card)',
          border: '1px solid var(--color-border)',
          boxShadow: 'var(--shadow-modal)',
        }}
      >
        <div
          className="w-14 h-14 rounded-full flex items-center justify-center mb-4 mx-auto"
          style={{
            backgroundColor: danger ? 'var(--color-error-light)' : 'var(--color-warning-light)',
          }}
        >
          <AlertCircle
            className="w-7 h-7"
            style={{ color: danger ? 'var(--color-error)' : 'var(--color-warning)' }}
          />
        </div>
        <h3
          id={titleId}
          className="text-lg font-bold text-center mb-2"
          style={{ color: 'var(--color-text-primary)' }}
        >
          {title}
        </h3>
        <p
          id={messageId}
          className="text-sm text-center leading-relaxed mb-6"
          style={{ color: 'var(--color-text-muted)' }}
        >
          {message}
        </p>
        <div className="modal-actions flex gap-3">
          <button
            onClick={onCancel}
            disabled={loading}
            data-modal-cancel
            className="btn btn-ghost flex-1 py-2.5"
          >
            {cancelLabel}
          </button>
          <button
            onClick={onConfirm}
            data-modal-primary
            disabled={loading}
            className={`flex-1 px-4 py-2.5 rounded-[var(--radius-md)] text-sm font-semibold transition-colors flex items-center justify-center gap-2
              ${danger
                ? 'text-[var(--color-error-contrast)] bg-[var(--color-error)] hover:bg-[var(--color-error-hover)] disabled:opacity-50'
                : 'text-[var(--color-action-contrast)] bg-[var(--color-action)] hover:bg-[var(--color-action-hover)] disabled:opacity-50'
              }`}
          >
            {loading && (
              <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
            )}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  )
}

// ─────────────────────────────────────────────────────
// TYPE-TO-CONFIRM DIALOG
// For destructive actions on REAL operational/identity data (not a
// reproducible template like a workflow or grading framework) — e.g.
// resetting Fee Structure or School Info wipes a school's actual pricing
// or actual identity, not just a customization. Requires typing an exact
// phrase (matchText) before the action enables, same pattern as a
// delete-account flow. Resets its typed input whenever it opens or closes.
// ─────────────────────────────────────────────────────
export function TypeToConfirmDialog({
  open, title, message,
  matchText,               // the exact string the user must type
  matchLabel,              // how matchText is described, e.g. "school name"
  onConfirm, onCancel,
  confirmLabel = 'Confirm',
  loading = false,
}) {
  const [typed, setTyped] = useState('')
  const titleId = useId(), inputId = useId()

  useEffect(() => {
    if (open) document.body.classList.add('modal-open')
    else document.body.classList.remove('modal-open')
    return () => document.body.classList.remove('modal-open')
  }, [open])

  useEffect(() => {
    if (!open) setTyped('')
  }, [open])

  if (!open) return null

  const isMatch = typed.trim() === matchText

  return (
    <ModalPortal onClose={loading ? () => {} : onCancel} onEnter={() => { if (isMatch && !loading) onConfirm() }}>
    <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4 animate-fade-in">
      <div
        className="absolute inset-0"
        style={{ backgroundColor: 'var(--color-overlay)' }}
        onClick={onCancel}
        aria-hidden="true"
      />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative rounded-[var(--radius-2xl)] p-6 w-full max-w-sm animate-scale-in"
        style={{
          backgroundColor: 'var(--color-bg-card)',
          border: '1px solid var(--color-border)',
          boxShadow: 'var(--shadow-modal)',
        }}
      >
        <div
          className="w-14 h-14 rounded-full flex items-center justify-center mb-4 mx-auto"
          style={{ backgroundColor: 'var(--color-error-light)' }}
        >
          <AlertCircle className="w-7 h-7" style={{ color: 'var(--color-error)' }} />
        </div>
        <h3
          id={titleId}
          className="text-lg font-bold text-center mb-2"
          style={{ color: 'var(--color-text-primary)' }}
        >
          {title}
        </h3>
        <p
          className="text-sm text-center leading-relaxed mb-4"
          style={{ color: 'var(--color-text-muted)' }}
        >
          {message}
        </p>
        <label
          htmlFor={inputId}
          className="block text-xs font-semibold mb-1.5"
          style={{ color: 'var(--color-text-secondary)' }}
        >
          Type <span style={{ color: 'var(--color-text-primary)' }}>{matchText}</span> to confirm{matchLabel ? ` (${matchLabel})` : ''}
        </label>
        <input
          id={inputId}
          type="text"
          value={typed}
          onChange={e => setTyped(e.target.value)}
          disabled={loading}
          autoComplete="off"
          autoFocus
          className="w-full px-3 py-2.5 text-sm rounded-[var(--radius-md)] mb-5 outline-none focus:ring-2 focus:ring-primary"
          style={{
            background: 'var(--color-bg-subtle)',
            color: 'var(--color-text-primary)',
            border: '1.5px solid var(--color-border)',
          }}
        />
        <div className="modal-actions flex gap-3">
          <button
            onClick={onCancel}
            disabled={loading}
            className="btn btn-ghost flex-1 py-2.5"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            data-modal-primary
            disabled={loading || !isMatch}
            className="flex-1 px-4 py-2.5 rounded-[var(--radius-md)] text-sm font-semibold transition-colors flex items-center justify-center gap-2 text-[var(--color-error-contrast)] bg-[var(--color-error)] hover:bg-[var(--color-error-hover)] disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {loading && (
              <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
            )}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  )
}

// ─────────────────────────────────────────────────────
// LOADING BUTTON
// ─────────────────────────────────────────────────────
export function LoadingButton({ loading, children, className = '', ...props }) {
  return (
    <button
      {...props}
      disabled={loading || props.disabled}
      className={`flex items-center justify-center gap-2 transition-all duration-200
        disabled:opacity-60 disabled:cursor-not-allowed ${className}`}
    >
      {loading && (
        <svg className="animate-spin w-4 h-4 flex-shrink-0" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
        </svg>
      )}
      {children}
    </button>
  )
}

// ─────────────────────────────────────────────────────
// EXPORT BUTTON
// Standard green export-to-Excel button used across all pages.
//
// Props
// ─────
//   onClick    fn       export handler
//   label      string   button text  (default: 'Export')
//   size       string   'sm' | 'md'  (default: 'md')
//   className  string   extra classes
//
// Usage (filter bar, replaces inline button):
//   <ExportButton onClick={handleExport} />
//
// Usage (compact, inside tight grids):
//   <ExportButton onClick={handleExport} size="sm" label="Export Excel" />
// ─────────────────────────────────────────────────────
export function ExportButton({ onClick, label = 'Export', size = 'md', className = '', disabled = false }) {
  const sizecls = size === 'sm'
    ? 'px-3 py-2 text-xs gap-1.5'
    : 'px-4 py-2 text-sm gap-1.5'

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`flex items-center justify-center font-medium whitespace-nowrap
        rounded-[var(--radius-md)] transition-colors
        disabled:opacity-50 disabled:cursor-not-allowed
        ${sizecls} ${className}`}
      style={{
        backgroundColor: 'var(--color-action)',
        color: 'var(--color-action-contrast)',
      }}
      onMouseEnter={e => { if (!disabled) e.currentTarget.style.backgroundColor = 'var(--color-action-hover)' }}
      onMouseLeave={e => { if (!disabled) e.currentTarget.style.backgroundColor = 'var(--color-action)' }}
    >
      {/* Download icon — inline SVG so no lucide import needed in UIComponents */}
      <svg
        xmlns="http://www.w3.org/2000/svg"
        className={size === 'sm' ? 'w-3.5 h-3.5 flex-shrink-0' : 'w-4 h-4 flex-shrink-0'}
        viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      >
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
        <polyline points="7 10 12 15 17 10"/>
        <line x1="12" y1="15" x2="12" y2="3"/>
      </svg>
      {label}
    </button>
  )
}