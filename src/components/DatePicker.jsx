/**
 * DatePicker.jsx
 * ─────────────────────────────────────────────────────────────────
 * Custom themed date picker using CSS variables from index.css.
 * Colors follow whatever the super admin configures in System Branding.
 *
 * Key features:
 *   - Portal-rendered dropdown (works inside modals without clipping)
 *   - Infinite year navigation (prev/next decade buttons)
 *   - Responsive positioning (auto-flips if near bottom of viewport)
 *   - Click outside to close
 *   - Today shortcut button
 *
 * Usage:
 *   <DatePicker value="2026-06-01" onChange={setDate} />
 *   <DatePicker value={date} onChange={setDate} label="Start Date" />
 *   <DatePicker id="due" … />  with <label htmlFor="due"> elsewhere, or ariaLabel="Due date"
 *
 * Keyboard: Enter / Space / Down on the field open the calendar with focus on the chosen
 * day (or today). Arrows move a day / a week · Home / End: start / end of the week ·
 * PageUp / PageDown: a month (with Shift: a year) · Enter / Space choose · Esc closes ·
 * Tab moves between the calendar's buttons. Focus returns to the field on close.
 * Each day is read as a full date ("Saturday, 12 December 2026").
 * ─────────────────────────────────────────────────────────────────
 */

import { useState, useRef, useEffect, useLayoutEffect, useCallback, useId } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Calendar } from 'lucide-react'

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

function getDaysInMonth(year, month) {
  return new Date(year, month + 1, 0).getDate()
}
function getFirstDayOfMonth(year, month) {
  return new Date(year, month, 1).getDay()
}
function formatDate(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr + 'T00:00:00')
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}
function toYMD(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}
/** 'YYYY-MM-DD' moved by some days / months (months keep the day, clamped to the month's end). */
export function shiftDate(ymd, { days = 0, months = 0 } = {}) {
  const [y, m, d] = ymd.split('-').map(Number)
  if (months) {
    const target = new Date(y, m - 1 + months, 1)
    const day = Math.min(d, getDaysInMonth(target.getFullYear(), target.getMonth()))
    return toYMD(target.getFullYear(), target.getMonth(), day)
  }
  const t = new Date(y, m - 1, d + days)
  return toYMD(t.getFullYear(), t.getMonth(), t.getDate())
}
/** 'Saturday, 12 December 2026' — what a screen reader says for a day. */
export function fullDateLabel(ymd) {
  const [y, m, d] = ymd.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return `${DAY_NAMES[date.getDay()]}, ${d} ${MONTHS[m - 1]} ${y}`
}
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export default function DatePicker({
  value = '',
  onChange,
  placeholder = 'Select date',
  label,
  className = '',
  disabled = false,
  id,
  ariaLabel,
  ...rest                                         // aria-describedby / aria-invalid / aria-required (from <Field>)
}) {
  const ariaPass = Object.fromEntries(Object.entries(rest).filter(([k]) => k.startsWith('aria-')))
  const [open, setOpen] = useState(false)
  const [focusDate, setFocusDate] = useState('')     // the day keyboard focus is on, 'YYYY-MM-DD'
  const autoId = useId()
  const fieldId = id || `${autoId}-field`
  const buttonRef = useRef(null)
  const [viewYear, setViewYear] = useState(() => value ? new Date(value + 'T00:00:00').getFullYear() : new Date().getFullYear())
  const [viewMonth, setViewMonth] = useState(() => value ? new Date(value + 'T00:00:00').getMonth() : new Date().getMonth())
  const [showYearPicker, setShowYearPicker] = useState(false)
  const [yearPageStart, setYearPageStart] = useState(() => {
    const y = value ? new Date(value + 'T00:00:00').getFullYear() : new Date().getFullYear()
    return Math.floor(y / 20) * 20
  })
  const [dropPos, setDropPos] = useState({ top: 0, left: 0, width: 280 })

  const triggerRef = useRef(null)
  const panelRef = useRef(null)

  // Position the dropdown relative to trigger. Uses position: fixed with raw
  // getBoundingClientRect() values (already viewport-relative — no scrollY/
  // scrollX math needed, and adding it was actively wrong here: if this
  // picker opens inside a modal whose scroll-lock sets document.body's own
  // position, an absolute-positioned descendant re-anchors to body instead
  // of the document, double-counting the scroll offset and landing the
  // panel far from its trigger — same root cause GroupedSelect.jsx had.
  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return
    const rect = triggerRef.current.getBoundingClientRect()
    const panelHeight = 360
    const spaceBelow = window.innerHeight - rect.bottom
    const goUp = spaceBelow < panelHeight && rect.top > panelHeight

    setDropPos({
      // Flipping up anchors by `bottom` (distance from the trigger), not a
      // `top` computed from an assumed panel height — the year-picker view
      // and calendar-grid view aren't always exactly the same height.
      top:    goUp ? undefined : rect.bottom + 6,
      bottom: goUp ? window.innerHeight - rect.top + 4 : undefined,
      left:   Math.max(8, Math.min(rect.left, window.innerWidth - 288)),
      width:  280,
    })
  }, [])

  // Close on click outside
  useEffect(() => {
    if (!open) return
    updatePosition()
    const handleClick = (e) => {
      if (triggerRef.current?.contains(e.target)) return
      if (panelRef.current?.contains(e.target)) return
      setOpen(false)
      setShowYearPicker(false)
    }
    const handleScroll = () => updatePosition()
    // Esc closes just the calendar — capture phase, so the modal behind stays open
    const handleKey = (e) => {
      if (e.key !== 'Escape') return
      e.preventDefault(); e.stopPropagation()
      if (showYearPicker) setShowYearPicker(false)
      else { setOpen(false); buttonRef.current?.focus() }
    }
    document.addEventListener('mousedown', handleClick)
    document.addEventListener('keydown', handleKey, true)
    window.addEventListener('scroll', handleScroll, true)
    window.addEventListener('resize', updatePosition)
    return () => {
      document.removeEventListener('mousedown', handleClick)
      document.removeEventListener('keydown', handleKey, true)
      window.removeEventListener('scroll', handleScroll, true)
      window.removeEventListener('resize', updatePosition)
    }
  }, [open, updatePosition, showYearPicker])

  // Recompute right after opening, synchronously before paint — catches a
  // click that lands right after (or during) a scroll gesture, before the
  // scroll listener below has attached. See GroupedSelect.jsx for the same fix.
  useLayoutEffect(() => {
    if (!open) return
    updatePosition()
    const raf = requestAnimationFrame(updatePosition)
    return () => cancelAnimationFrame(raf)
  }, [open, updatePosition])

  // Sync view to value
  useEffect(() => {
    if (value) {
      const d = new Date(value + 'T00:00:00')
      setViewYear(d.getFullYear())
      setViewMonth(d.getMonth())
    }
  }, [value])

  const today = new Date()
  const todayStr = toYMD(today.getFullYear(), today.getMonth(), today.getDate())
  const daysInMonth = getDaysInMonth(viewYear, viewMonth)
  const firstDay = getFirstDayOfMonth(viewYear, viewMonth)

  const prevMonth = () => { if (viewMonth === 0) { setViewMonth(11); setViewYear(y => y - 1) } else setViewMonth(m => m - 1) }
  const nextMonth = () => { if (viewMonth === 11) { setViewMonth(0); setViewYear(y => y + 1) } else setViewMonth(m => m + 1) }

  const selectDate = (day) => {
    onChange?.(toYMD(viewYear, viewMonth, day))
    setOpen(false)
    setShowYearPicker(false)
    buttonRef.current?.focus()
  }

  // Open with focus on the chosen day (or today)
  const todayYMD = () => { const t = new Date(); return toYMD(t.getFullYear(), t.getMonth(), t.getDate()) }
  const openCalendar = () => {
    const start = value || todayYMD()
    const [y, m] = start.split('-').map(Number)
    setViewYear(y); setViewMonth(m - 1)
    setFocusDate(start)
    setShowYearPicker(false)
    setOpen(true)
    setTimeout(updatePosition, 0)
  }

  // Move keyboard focus to another day; the calendar follows to its month
  const moveFocus = (ymd) => {
    const [y, m] = ymd.split('-').map(Number)
    setViewYear(y); setViewMonth(m - 1)
    setFocusDate(ymd)
  }
  useEffect(() => {
    if (!open || showYearPicker || !focusDate) return
    const raf = requestAnimationFrame(() => panelRef.current?.querySelector(`[data-date="${focusDate}"]`)?.focus())
    return () => cancelAnimationFrame(raf)
  }, [open, showYearPicker, focusDate, viewYear, viewMonth])

  const onDayKeyDown = (e, ymd) => {
    const k = e.key
    const go = (next) => { e.preventDefault(); moveFocus(next) }
    if (k === 'ArrowLeft') go(shiftDate(ymd, { days: -1 }))
    else if (k === 'ArrowRight') go(shiftDate(ymd, { days: 1 }))
    else if (k === 'ArrowUp') go(shiftDate(ymd, { days: -7 }))
    else if (k === 'ArrowDown') go(shiftDate(ymd, { days: 7 }))
    else if (k === 'Home') { const [y, m, d] = ymd.split('-').map(Number); go(shiftDate(ymd, { days: -new Date(y, m - 1, d).getDay() })) }
    else if (k === 'End')  { const [y, m, d] = ymd.split('-').map(Number); go(shiftDate(ymd, { days: 6 - new Date(y, m - 1, d).getDay() })) }
    else if (k === 'PageUp')   go(shiftDate(ymd, { months: e.shiftKey ? -12 : -1 }))
    else if (k === 'PageDown') go(shiftDate(ymd, { months: e.shiftKey ? 12 : 1 }))
    else if (k === 'Enter' || k === ' ') { e.preventDefault(); e.stopPropagation(); selectDate(Number(ymd.slice(8, 10))) }
  }

  // Tab and Shift+Tab stay inside the calendar while it is open
  const onPanelKeyDown = (e) => {
    if (e.key !== 'Tab') return
    const items = [...(panelRef.current?.querySelectorAll('button:not(:disabled)') || [])].filter(b => b.tabIndex !== -1)
    if (!items.length) return
    const first = items[0], last = items[items.length - 1]
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
  }

  // Year range — 20 years per page with prev/next navigation
  const yearRange = Array.from({ length: 20 }, (_, i) => yearPageStart + i)

  // Calendar grid
  const cells = []
  for (let i = 0; i < firstDay; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(d)

  const panel = open && createPortal(
    <div
      ref={panelRef}
      data-popover-portal
      role="dialog"
      aria-modal="false"
      aria-label={`Choose a date${label ? `: ${label}` : ''}`}
      onKeyDown={onPanelKeyDown}
      className="fixed z-[9999] bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-2xl shadow-lg p-3 animate-fade-in"
      style={{ top: dropPos.top, bottom: dropPos.bottom, left: dropPos.left, width: dropPos.width, position: 'fixed' }}
    >
      {showYearPicker ? (
        <div>
          <div className="flex items-center justify-between mb-3">
            <button type="button" onClick={() => setYearPageStart(p => p - 20)} aria-label="Earlier years"
              className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-[var(--color-bg-subtle)] transition text-[var(--color-text-secondary)]">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-semibold text-[var(--color-text-primary)]">{yearPageStart} — {yearPageStart + 19}</span>
            <button type="button" onClick={() => setYearPageStart(p => p + 20)} aria-label="Later years"
              className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-[var(--color-bg-subtle)] transition text-[var(--color-text-secondary)]">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {yearRange.map(y => (
              <button key={y} type="button" aria-pressed={y === viewYear}
                onClick={() => { setViewYear(y); setShowYearPicker(false); setFocusDate(toYMD(y, viewMonth, 1)) }}
                className={`py-2 rounded-lg text-xs font-medium transition ${
                  y === viewYear ? 'is-selected'
                  : y === today.getFullYear() ? 'bg-primary/10 text-[var(--color-primary-readable)] font-bold'
                  : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-subtle)]'
                }`}
              >{y}</button>
            ))}
          </div>
          <div className="mt-2 pt-2 border-t border-[var(--color-border)] flex justify-center">
            <button type="button" onClick={() => setShowYearPicker(false)} className="text-[11px] font-medium text-[var(--color-primary-readable)] hover:underline">Back to Calendar</button>
          </div>
        </div>
      ) : (
        <>
          {/* Month/Year header */}
          <div className="flex items-center justify-between mb-2">
            <button type="button" onClick={prevMonth} aria-label="Previous month"
              className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-[var(--color-bg-subtle)] transition text-[var(--color-text-secondary)]">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button type="button" onClick={() => { setYearPageStart(Math.floor(viewYear / 20) * 20); setShowYearPicker(true) }}
              aria-label={`${MONTHS[viewMonth]} ${viewYear}, choose a year`} aria-live="polite"
              className="text-sm font-semibold text-[var(--color-text-primary)] hover:text-[var(--color-primary-readable)] transition px-2 py-1 rounded-lg hover:bg-primary/5">
              {MONTHS[viewMonth]} {viewYear}
            </button>
            <button type="button" onClick={nextMonth} aria-label="Next month"
              className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-[var(--color-bg-subtle)] transition text-[var(--color-text-secondary)]">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Day headers */}
          <div className="grid grid-cols-7 mb-1" aria-hidden="true">
            {DAYS.map(d => (
              <div key={d} className="text-center text-[10px] font-semibold text-[var(--color-text-muted)] uppercase tracking-wider py-1">{d}</div>
            ))}
          </div>

          {/* Day cells */}
          <div className="grid grid-cols-7 gap-0.5">
            {cells.map((day, idx) => {
              if (day === null) return <div key={`e-${idx}`} />
              const dateStr = toYMD(viewYear, viewMonth, day)
              const isSelected = dateStr === value
              const isToday = dateStr === todayStr
              // One day is in the Tab order (roving focus): the focused one, else the chosen one, else the 1st
              const ym = dateStr.slice(0, 7)
              const tabStop = (focusDate || '').startsWith(ym) ? dateStr === focusDate
                : (value || '').startsWith(ym) ? isSelected : day === 1
              return (
                <button key={day} type="button" onClick={() => selectDate(day)}
                  data-date={dateStr}
                  tabIndex={tabStop ? 0 : -1}
                  aria-label={fullDateLabel(dateStr)}
                  aria-pressed={isSelected}
                  aria-current={isToday ? 'date' : undefined}
                  onKeyDown={e => onDayKeyDown(e, dateStr)}
                  onFocus={() => { if (focusDate !== dateStr) setFocusDate(dateStr) }}
                  className={`w-full aspect-square flex items-center justify-center rounded-lg text-xs font-medium transition ${
                    isSelected ? 'is-selected shadow-sm'
                    : isToday ? 'bg-primary/10 text-[var(--color-primary-readable)] font-bold'
                    : 'text-[var(--color-text-primary)] hover:bg-[var(--color-bg-subtle)]'
                  }`}
                >{day}</button>
              )
            })}
          </div>

          {/* Today shortcut */}
          <div className="mt-2 pt-2 border-t border-[var(--color-border)] flex justify-center">
            <button type="button"
              onClick={() => {
                // Today's own date, whatever month is on screen (selectDate would use the month shown)
                onChange?.(todayYMD())
                setOpen(false); setShowYearPicker(false)
                buttonRef.current?.focus()
              }}
              className="text-[11px] font-medium text-[var(--color-primary-readable)] hover:underline">Today</button>
          </div>
        </>
      )}
    </div>,
    document.body
  )

  return (
    <div className={`relative ${className}`} ref={triggerRef}>
      {label && <label htmlFor={fieldId} className="form-label">{label}</label>}
      <button
        ref={buttonRef}
        id={fieldId}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel ? `${ariaLabel}${value ? `, ${formatDate(value)}` : ''}` : undefined}
        onClick={() => { if (!disabled) { if (open) setOpen(false); else openCalendar() } }}
        onKeyDown={e => { if (!disabled && !open && e.key === 'ArrowDown') { e.preventDefault(); openCalendar() } }}
        {...ariaPass}
        className={`w-full min-h-[2.5rem] flex items-center justify-between gap-2 px-3 py-2.5 text-sm border rounded-xl outline-none transition
          focus-visible:ring-2 focus-visible:ring-[color:var(--color-focus-ring)]
          ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:border-[var(--color-border-strong)]'}
          ${open ? 'border-[var(--color-border-focus)] ring-2 ring-[var(--color-secondary-muted)]' : 'border-[var(--color-border)]'}
          bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)]`}
      >
        <span className={value ? '' : 'text-[var(--color-text-muted)]'}>{value ? formatDate(value) : placeholder}</span>
        <Calendar aria-hidden="true" className="w-4 h-4 text-[var(--color-text-muted)] flex-shrink-0" />
      </button>
      {panel}
    </div>
  )
}