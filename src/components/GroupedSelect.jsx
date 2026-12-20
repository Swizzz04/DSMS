/**
 * GroupedSelect — the STANDARD dropdown for the entire ALMIRENE DX system.
 *
 * Two modes:
 *
 * 1. NORMAL MODE (default)
 *    Pass flat `options` or grouped `groups`. Used everywhere for status
 *    filters, payment methods, sort options, etc.
 *
 *    <GroupedSelect
 *      value={statusFilter}
 *      onChange={setStatusFilter}
 *      allLabel="All Status"
 *      options={[
 *        { value: 'pending', label: 'Pending' },
 *        { value: 'approved', label: 'Approved' },
 *      ]}
 *    />
 *
 * 2. GRADE LEVEL MODE  (gradeLevel prop)
 *    Builds campus-aware, role-aware grouped grade/program options
 *    internally from AppConfigContext — no manual option list needed.
 *    Drop-in replacement for the old GradeLevelSelect component.
 *
 *    <GroupedSelect
 *      gradeLevel
 *      value={gradeLevelFilter}
 *      onChange={setGradeLevelFilter}
 *      campusFilter={campusKey}
 *      userRole={user?.role}
 *    />
 *
 * Props (normal mode)
 * ───────────────────
 *   value        string          current value ('all' | option value)
 *   onChange     fn              called with new value string
 *   allLabel     string          label for the reset option  (default: 'All')
 *   hideAll      bool            hide the reset option (a choice is always required)
 *   placeholder  string          trigger text when value === 'all'
 *   options      {value,label}[] flat options (use this OR groups)
 *   groups       {label, options: {value,label}[]}[]  grouped options
 *   disabled     bool (whole control). An option may also carry `disabled: true` (shown greyed, not selectable).
 *   className    string          extra classes on wrapper div
 *   id           string          id of the trigger, so <label htmlFor={id}> names it (tapping the label opens it)
 *   ariaLabel    string          its name when there is no visible label
 *   ariaLabelledby string        id of an element that names it
 *
 * Keyboard (select-only combobox, WAI-ARIA pattern): focus stays on the trigger.
 *   Enter / Space / Alt+Down open · Up / Down move · Home / End · type letters to jump ·
 *   Enter / Space choose · Esc closes · Tab closes and moves on.
 *
 * Props (grade level mode — added on top of the above)
 * ─────────────────────────────────────────────────────
 *   gradeLevel   bool            enables grade level mode
 *   campusFilter string          campus key: 'all' | 'Carcar' | 'Talisay' | …
 *   userRole     string          'registrar_basic' / 'principal_basic' hide college,
 *                                'registrar_college' / 'program_head' hide basic ed
 */

import { useState, useRef, useEffect, useLayoutEffect, useId } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, X } from 'lucide-react'
import { useAppConfig } from '../context/AppConfigContext'

// ── Internal hook: builds grade-level groups from config ─────────────
// Always called (never conditionally) to satisfy React Rules of Hooks.
// Returns empty array when enabled=false.
function useGradeLevelGroups(campusFilter = 'all', userRole = 'admin', enabled = true) {
  const { activeCampuses, basicEdGroups, campusProgramsMap } = useAppConfig()

  if (!enabled) return []

  // Department-locked roles only ever see their own department's grade levels.
  const isBasicOnly   = userRole === 'registrar_basic' || userRole === 'principal_basic'
  const isCollegeOnly = userRole === 'registrar_college' || userRole === 'program_head'

  const groups = []

  if (!isCollegeOnly) {
    ;(basicEdGroups || []).forEach(g => groups.push(g))
  }

  if (!isBasicOnly) {
    if (campusFilter === 'all') {
      const allPrograms = [
        ...new Set(
          activeCampuses
            .filter(c => c.hasCollege && (campusProgramsMap?.[c.key]?.length ?? 0) > 0)
            .flatMap(c => campusProgramsMap[c.key])
        ),
      ]
      if (allPrograms.length > 0) {
        groups.push({ label: 'College (All Campuses)', options: allPrograms })
      }
    } else {
      const campus = activeCampuses.find(c => c.key === campusFilter)
      if (campus?.hasCollege) {
        const programs = campusProgramsMap?.[campusFilter] ?? []
        if (programs.length > 0) {
          groups.push({ label: `College — ${campus.name}`, options: programs })
        }
      }
    }
  }

  return groups
}

// ── Shared positioning logic ──────────────────────────────────────────
function useDropdownPosition(triggerRef, open) {
  const [dropPos, setDropPos] = useState({})

  const updatePos = () => {
    if (!triggerRef.current) return
    const rect       = triggerRef.current.getBoundingClientRect()
    const vw         = window.innerWidth
    const vh         = window.innerHeight
    const PAD        = 8
    const LIST_H     = 300  // max height of the scrolling option list
    const RESET_H    = 44   // the fixed "All" row above the list — part of the panel height too
    const DROPDOWN_H = LIST_H + RESET_H  // full panel height

    const mobile = vw < 640

    if (mobile) {
      const spaceBelow = vh - rect.bottom - PAD
      const spaceAbove = rect.top - PAD
      // Flip upward when the dropdown won't fully fit below AND more room is above
      const flipUp     = spaceBelow < DROPDOWN_H && spaceAbove > spaceBelow
      const maxH       = Math.min(LIST_H, (flipUp ? spaceAbove : Math.max(spaceBelow, 130)) - RESET_H)
      setDropPos({
        // flipUp anchors by `bottom` (distance up from the trigger), not a
        // calculated `top` — a `top` computed as "rect.top - maxH" assumes
        // the panel will actually BE maxH tall, but maxH is just a ceiling.
        // A short option list (e.g. 2-3 items) renders much shorter than
        // that, leaving a large empty gap between the panel and the
        // trigger it's supposedly anchored to. Anchoring by `bottom`
        // instead lets the panel grow upward to whatever height its real
        // content needs, always landing flush against the trigger.
        top:    flipUp ? undefined : rect.bottom + 4,
        bottom: flipUp ? vh - rect.top + 4 : undefined,
        left:   PAD,
        width:  vw - PAD * 2,
        maxH,
        mobile: true,
        flipUp,
      })
    } else {
      const w          = Math.max(Math.min(rect.width, vw - PAD * 2), Math.min(220, vw - PAD * 2))
      let   l          = rect.left
      if (l + w > vw - PAD) l = vw - w - PAD
      if (l < PAD) l = PAD

      const spaceBelow = vh - rect.bottom - PAD
      const spaceAbove = rect.top - PAD
      // Flip upward when the dropdown won't fully fit below AND more room is above
      const flipUp     = spaceBelow < DROPDOWN_H && spaceAbove > spaceBelow
      const maxH       = Math.min(LIST_H, (flipUp ? spaceAbove : Math.max(spaceBelow, 130)) - RESET_H)

      setDropPos({
        // Same bottom-anchoring rationale as the mobile branch above.
        top:    flipUp ? undefined : rect.bottom + 4,
        bottom: flipUp ? vh - rect.top + 4 : undefined,
        left:   l,
        width:  w,
        maxH,
        mobile: false,
        flipUp,
      })
    }
  }

  return { dropPos, updatePos }
}

// ── Main component ────────────────────────────────────────────────────
export default function GroupedSelect({
  // common
  value      = 'all',
  onChange,
  allLabel   = 'All',
  hideAll    = false,
  placeholder,
  disabled   = false,
  className  = '',
  // normal mode
  options,
  groups: groupsProp = [],
  // grade level mode
  gradeLevel   = false,
  campusFilter = 'all',
  userRole     = 'admin',
  // naming (accessibility)
  id,
  ariaLabel,
  ariaLabelledby,
  ...rest                                         // aria-describedby / aria-invalid / aria-required (from <Field>)
}) {
  const ariaPass = Object.fromEntries(Object.entries(rest).filter(([k]) => k.startsWith('aria-')))
  const [open, setOpen]     = useState(false)
  const [active, setActive] = useState(-1)       // index in `flat` of the highlighted option
  // The highlight is drawn only while the keyboard moves it. With the mouse, options look as they
  // always did (a soft grey on hover); the highlight just follows the mouse quietly.
  const [byKeyboard, setByKeyboard] = useState(false)
  const activeCls = (i) => (byKeyboard && active === i
    ? 'bg-[var(--color-bg-subtle)] ring-1 ring-inset ring-[color:var(--color-focus-ring)]' : '')
  const triggerRef          = useRef(null)
  const panelRef            = useRef(null)
  const typed               = useRef({ text: '', at: 0 })
  const autoId              = useId()
  const listId              = `${autoId}-list`
  const { dropPos, updatePos } = useDropdownPosition(triggerRef, open)

  // Grade level mode: build groups from config hook
  // Normal mode: use props
  // Always call the hook unconditionally (Rules of Hooks)
  // Pass enabled=false when not in grade level mode so it returns [] immediately
  const gradeLevelGroups = useGradeLevelGroups(campusFilter, userRole, gradeLevel)

  // Resolve final groups
  // Grade level groups contain raw strings as options; normal groups contain {value, label} objects
  const resolvedGroups = gradeLevel
    ? gradeLevelGroups
    : options
      ? [{ label: '__flat__', options }]
      : groupsProp

  // "All" reset label
  const allText = gradeLevel ? 'All Grades' : (placeholder || allLabel)

  // Find display label for current value
  const selectedLabel = (() => {
    if (value === 'all') return allText
    if (gradeLevel) {
      // options are raw strings
      for (const g of resolvedGroups) {
        if (g.options?.includes(value)) return value
      }
      return value
    }
    // normal mode: options are {value, label} objects
    for (const g of resolvedGroups) {
      const opt = g.options?.find(o => o.value === value)
      if (opt) return opt.label
    }
    return value
  })()

  // Every choosable row in order (the "All" row first), for the keyboard
  const flat = []
  if (!hideAll) flat.push({ value: 'all', label: allText, disabled: false })
  for (const g of resolvedGroups) for (const opt of g.options || []) {
    flat.push(gradeLevel
      ? { value: opt, label: opt, disabled: false }
      : { value: opt.value, label: opt.label, disabled: opt.disabled === true })
  }
  const optionId = (i) => `${autoId}-opt-${i}`
  const indexOf = (val) => flat.findIndex(o => o.value === val)
  const step = (from, dir) => {
    for (let i = from + dir; i >= 0 && i < flat.length; i += dir) if (!flat[i].disabled) return i
    return from
  }
  const firstEnabled = () => step(-1, 1)
  const lastEnabled  = () => step(flat.length, -1)

  // Keep the highlighted option in view
  useEffect(() => {
    if (!open || active < 0) return
    document.getElementById(optionId(active))?.scrollIntoView?.({ block: 'nearest' })
  }, [open, active]) // eslint-disable-line react-hooks/exhaustive-deps

  // Close on outside click, reposition on scroll/resize
  useEffect(() => {
    if (!open) return
    const handleClick = (e) => {
      if (
        panelRef.current   && !panelRef.current.contains(e.target) &&
        triggerRef.current && !triggerRef.current.contains(e.target)
      ) setOpen(false)
    }
    const handleScroll = () => {
      if (!triggerRef.current) return
      const rect = triggerRef.current.getBoundingClientRect()
      if (rect.bottom < 0 || rect.top > window.innerHeight) {
        setOpen(false)
      } else {
        updatePos()
      }
    }
    // Esc closes just this dropdown — capture phase, so the modal behind stays open
    const handleKey = (e) => {
      if (e.key !== 'Escape') return
      e.preventDefault(); e.stopPropagation()
      setOpen(false)
      triggerRef.current?.focus?.()
    }
    document.addEventListener('mousedown', handleClick)
    document.addEventListener('keydown', handleKey, true)
    window.addEventListener('scroll', handleScroll, true)
    window.addEventListener('resize', updatePos)
    return () => {
      document.removeEventListener('mousedown', handleClick)
      document.removeEventListener('keydown', handleKey, true)
      window.removeEventListener('scroll', handleScroll, true)
      window.removeEventListener('resize', updatePos)
    }
  }, [open])

  // Recompute right after opening, synchronously before paint. The click
  // handler's updatePos() call is usually enough, but if the open happens
  // right after (or during) a scroll gesture — e.g. trackpad/touch momentum
  // scrolling still settling when the click registers — the scroll listener
  // above isn't attached yet at that instant, so a click-time rect can be
  // stale. This catches that: useLayoutEffect fires after the DOM commits
  // open=true but before the browser paints, and the rAF follow-up catches
  // any position that only settles a frame later (still-finishing momentum
  // scroll). Was the cause of the dropdown opening far from its trigger
  // after scrolling then immediately clicking.
  useLayoutEffect(() => {
    if (!open) return
    updatePos()
    const raf = requestAnimationFrame(updatePos)
    return () => cancelAnimationFrame(raf)
  }, [open])

  const openDropdown = (at, viaKeyboard = false) => {
    updatePos()
    setByKeyboard(viaKeyboard)
    const current = indexOf(value)
    setActive(at ?? (current >= 0 && !flat[current].disabled ? current : firstEnabled()))
    setOpen(true)
  }
  const select = (val) => { onChange?.(val); setOpen(false) }

  // Type-ahead: letters typed within half a second jump to the next option starting with them
  const typeAhead = (ch) => {
    const now = Date.now()
    typed.current = { text: (now - typed.current.at < 500 ? typed.current.text : '') + ch.toLowerCase(), at: now }
    const t = typed.current.text, n = flat.length
    if (!n) return -1
    // One letter moves on from the current option; more letters keep refining from it
    const from = (open ? active : indexOf(value)) + (t.length > 1 ? 0 : 1)
    for (let k = 0; k < n; k++) {
      const i = (((from + k) % n) + n) % n
      if (!flat[i].disabled && String(flat[i].label).toLowerCase().startsWith(t)) return i
    }
    return -1
  }

  const onTriggerKeyDown = (e) => {
    if (disabled) return
    const k = e.key
    if (!open) {
      if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'Enter' || k === ' ' || k === 'Home' || k === 'End') {
        e.preventDefault()
        openDropdown(k === 'Home' ? firstEnabled() : k === 'End' ? lastEnabled() : undefined, true)
      } else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && /\S/.test(k)) {
        const i = typeAhead(k)
        if (i >= 0) openDropdown(i, true)
      }
      return
    }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End', 'PageDown', 'PageUp'].includes(k) || (k.length === 1 && /\S/.test(k))) setByKeyboard(true)
    if (k === 'ArrowDown')      { e.preventDefault(); setActive(i => step(i, 1)) }
    else if (k === 'ArrowUp')   { e.preventDefault(); if (e.altKey) { if (active >= 0) select(flat[active].value) } else setActive(i => step(i, -1)) }
    else if (k === 'Home')      { e.preventDefault(); setActive(firstEnabled()) }
    else if (k === 'End')       { e.preventDefault(); setActive(lastEnabled()) }
    else if (k === 'PageDown')  { e.preventDefault(); setActive(i => { let j = i; for (let n = 0; n < 10; n++) j = step(j, 1); return j }) }
    else if (k === 'PageUp')    { e.preventDefault(); setActive(i => { let j = i; for (let n = 0; n < 10; n++) j = step(j, -1); return j }) }
    else if (k === 'Enter' || k === ' ') {
      e.preventDefault(); e.stopPropagation()          // Enter chooses here; it must not confirm a modal behind
      if (active >= 0 && !flat[active].disabled) select(flat[active].value)
    }
    else if (k === 'Tab') setOpen(false)
    else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && /\S/.test(k)) {
      const i = typeAhead(k)
      if (i >= 0) setActive(i)
    }
  }

  return (
    <div className={`relative ${className}`}>
      {/* ── Trigger button ── */}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledby}
        onClick={() => open ? setOpen(false) : openDropdown()}
        onKeyDown={onTriggerKeyDown}
        {...ariaPass}
        className={`w-full min-h-[2.5rem] flex items-center justify-between px-3 py-2 border
          rounded-lg bg-[var(--color-bg-subtle)] text-sm outline-none transition-colors
          ${disabled
            ? 'border-[var(--color-border)] opacity-50 cursor-not-allowed text-[var(--color-text-muted)]'
            : 'border-[var(--color-border)] text-[var(--color-text-primary)] hover:border-[var(--color-border-strong)] focus-visible:ring-2 focus-visible:ring-[color:var(--color-focus-ring)]'
          }`}
      >
        <span className={`truncate ${value === 'all' ? 'text-[var(--color-text-muted)]' : 'font-medium'}`}>
          {selectedLabel}
        </span>
        <div className="flex items-center gap-1 ml-2 flex-shrink-0">
          {value !== 'all' && !hideAll && (
            <X
              aria-hidden="true"
              className="w-3.5 h-3.5 text-[var(--color-text-muted)] hover:text-[var(--color-primary-readable)] transition-colors"
              onClick={(e) => { e.stopPropagation(); select('all') }}
            />
          )}
          <ChevronDown aria-hidden="true" className={`w-4 h-4 text-[var(--color-text-muted)] transition-transform ${open ? 'rotate-180' : ''}`} />
        </div>
      </button>

      {/* ── Dropdown panel via portal ── */}
      {open && createPortal(
        <div
          ref={panelRef}
          data-popover-portal
          style={{
            position: 'fixed',
            top:      dropPos.top,
            bottom:   dropPos.bottom,
            left:     dropPos.left,
            width:    dropPos.width,
            minWidth: dropPos.mobile ? undefined : 220,
          }}
          className={`z-[9999] bg-[var(--color-bg-card)] border border-[var(--color-border)]
            shadow-[var(--shadow-modal)] overflow-hidden
            ${dropPos.flipUp ? 'rounded-t-xl rounded-b-lg' : 'rounded-xl'}`}
        >
          <div id={listId} role="listbox" aria-label={ariaLabel} aria-labelledby={ariaLabelledby || (ariaLabel ? undefined : id)}>
          {/* Reset / "All" option */}
          {!hideAll && (
            <div
              id={optionId(0)}
              role="option"
              aria-selected={value === 'all'}
              onMouseDown={e => e.preventDefault()}
              onClick={() => select('all')}
              onMouseEnter={() => { setByKeyboard(false); setActive(0) }}
              className={`w-full text-left px-4 py-2.5 text-sm transition-colors cursor-pointer
                ${value === 'all'
                  ? 'bg-primary/10 text-[var(--color-primary-readable)] font-semibold'
                  : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-subtle)]'
                } ${activeCls(0)}`}
            >
              {allText}
            </div>
          )}

          {/* Grouped options */}
          <div className="overflow-y-auto" style={{ maxHeight: dropPos.maxH || 300 }}>
            {resolvedGroups.map((group, gi) => (
              <div key={group.label} role={group.label !== '__flat__' ? 'group' : undefined}
                aria-labelledby={group.label !== '__flat__' ? `${autoId}-g-${gi}` : undefined}>
                {/* Group header — hidden for flat (unnamed) groups */}
                {group.label !== '__flat__' && (
                  <div id={`${autoId}-g-${gi}`} role="presentation" className="px-4 py-1.5 text-xs font-bold uppercase tracking-wider
                    text-[var(--color-text-muted)] bg-subtle-soft sticky top-0">
                    {group.label}
                  </div>
                )}
                {/* Options */}
                {(group.options || []).map((opt) => {
                  // Grade level mode: opt is a raw string
                  // Normal mode: opt is { value, label }
                  const optValue = gradeLevel ? opt : opt.value
                  const optLabel = gradeLevel ? opt : opt.label
                  const optDisabled = !gradeLevel && opt.disabled === true
                  const i = indexOf(optValue)
                  return (
                    <div
                      key={optValue}
                      id={optionId(i)}
                      role="option"
                      aria-selected={value === optValue}
                      aria-disabled={optDisabled || undefined}
                      onMouseDown={e => e.preventDefault()}
                      onClick={() => { if (!optDisabled) select(optValue) }}
                      onMouseEnter={() => { setByKeyboard(false); if (!optDisabled) setActive(i) }}
                      className={`w-full text-left px-4 py-2.5 text-sm transition-colors
                        ${optDisabled
                          ? 'text-[var(--color-text-muted)] opacity-60 cursor-not-allowed'
                          : value === optValue
                            ? 'bg-primary/10 text-[var(--color-primary-readable)] font-semibold cursor-pointer'
                            : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-subtle)] cursor-pointer'
                        } ${activeCls(i)}`}
                    >
                      {optLabel}
                    </div>
                  )
                })}
              </div>
            ))}

            {resolvedGroups.length === 0 && (
              <p className="px-4 py-4 text-sm text-[var(--color-text-muted)] text-center">
                {gradeLevel ? 'No grades available' : 'No options available'}
              </p>
            )}
          </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}