/**
 * GradeLevelsTab — Settings → Grade Levels (campus-only)
 *
 * Each campus keeps its own list of Basic Education levels, grouped (Pre-Elementary,
 * Elementary, ...). A campus that has not changed anything uses the school-wide list; the first
 * save makes a copy for that campus only. College programs (courses) are added and removed here
 * for the campus; a new program gets empty fee rows in Fee Structure. College year levels are shown
 * (each program has its own year levels).
 *
 * A level that has enrolled students at this campus cannot be renamed or removed.
 * No native selects, no window.confirm, colors from CSS variables only.
 */

import { useMemo, useState, useEffect } from 'react'
import { Plus, X, ChevronDown, Lock, RotateCcw, Save, Info, Trash2, Check } from 'lucide-react'
import { ConfirmDialog } from '../UIComponents'
import SortableList from '../SortableList'
import { normalizeCapacity, DEFAULT_SECTION_CAPACITY, MIN_SECTION_CAPACITY, MAX_SECTION_CAPACITY } from '../../config/appConfig'
import { toSectionRecords, countBySection, overCapacity } from '../../utils/sectionCapacity'

const MAX_NAME = 40

const clone = (groups) => (groups || []).map(g => ({ label: g.label, options: [...(g.options || [])] }))
const sameLists = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Accordion panel: slides open / shut (height via grid rows, ~0.2 s; none with reduced motion).
 * A closed panel is `inert`, so nothing inside it can be tabbed to or clicked.
 */
function Collapse({ open, id, children }) {
  return (
    <div id={id} inert={!open}
      className={`grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
      <div className="overflow-hidden min-h-0">{children}</div>
    </div>
  )
}

/** Accordion row trigger: name, badges, section count and a chevron that turns when open. */
function RowTrigger({ open, controls, onToggle, children, count }) {
  return (
    <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={controls}
      className="flex-1 min-w-0 flex items-center gap-2 text-left py-1 -my-1 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
      {children}
      <span className="ml-auto text-xs text-[var(--color-text-muted)] whitespace-nowrap">
        {count > 0 ? `${count} section${count === 1 ? '' : 's'}` : ''}
      </span>
      <ChevronDown className={`w-4 h-4 shrink-0 text-[var(--color-text-muted)] transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
    </button>
  )
}

const panelId = (key) => `sections-${String(key).replace(/[^A-Za-z0-9]+/g, '-')}`

/** How many students are enrolled per level at this campus (from the saved enrollments). */
function countEnrolled(campusName, campusKey) {
  const counts = {}
  try {
    const subs = JSON.parse(localStorage.getItem('almirene_submissions') || '[]')
    subs.forEach(s => {
      if (['rejected', 'declined', 'cancelled', 'withdrawn'].includes(s.status)) return
      const camp = s.enrollment?.campus || s.campusName || s.campus
      if (camp && camp !== campusName && camp !== campusKey) return
      const lvl = s.enrollment?.gradeLevel || s.gradeLevel
      if (lvl) counts[lvl] = (counts[lvl] || 0) + 1
    })
  } catch { /* no saved enrollments */ }
  return counts
}

/** Inline editor for the section names of one level. */
function SectionNames({ label, names, newName, setNewName, error, onAdd, onChange, onCopyAll, inputCls, btnPrimary, btnOutline, iconBtn,
  capacityText, capacityError, effectiveDefault, onCapacityChange, over }) {
  return (
    <div className="basis-full w-full mt-2 p-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-subtle)]">
      <p className="text-xs text-[var(--color-text-secondary)] mb-2">
        Sections of <strong className="text-[var(--color-text-primary)]">{label}</strong> are created from enrollment. The first section
        takes the first name below, the second takes the second, and so on. Extra sections are named {label}-A, {label}-B… Leave this empty to use that for all.
      </p>
      {/* Seats per section: enforced in Students (a full section cannot be chosen) */}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <label htmlFor={`cap-${label}`} className="text-xs font-semibold text-[var(--color-text-secondary)]">Seats per section</label>
        <input id={`cap-${label}`} type="number" inputMode="numeric" min={MIN_SECTION_CAPACITY} max={MAX_SECTION_CAPACITY}
          value={capacityText} onChange={e => onCapacityChange(e.target.value)} placeholder={String(effectiveDefault)}
          className={`${inputCls} !w-24`} aria-label={`Seats per section for ${label}`} />
        <span className="text-xs text-[var(--color-text-muted)]">Empty uses the campus default ({effectiveDefault}).</span>
      </div>
      {capacityError && <p role="alert" className="-mt-2 mb-2 text-sm font-medium" style={{ color: 'var(--color-error-text, var(--color-alert))' }}>{capacityError}</p>}
      {over.length > 0 && (
        <p className="mb-3 text-xs font-medium" style={{ color: 'var(--color-warning-text)' }}>
          Over the limit: {over.map(o => `${o.name} (${o.count} of ${o.capacity})`).join(', ')}. Nobody is removed, but no more students can be added to {over.length === 1 ? 'it' : 'them'} until the count drops or the limit is raised.
        </p>
      )}
      {names.length > 0 && (
        <SortableList
          items={names} getId={n => n} getLabel={n => n} onReorder={onChange} layout="wrap" small
          as="ol" className="flex flex-wrap gap-2 mb-2"
          itemClassName="inline-flex items-center gap-1 pl-1.5 pr-1 py-1 rounded-full bg-[var(--color-bg-card)] border border-[var(--color-border)] text-sm text-[var(--color-text-primary)]"
          renderItem={(n, i, { handle }) => (
            <>
              {handle}
              <span className="text-[10px] text-[var(--color-text-muted)]">{i + 1}.</span> {n}
              <button className={iconBtn} onClick={() => onChange(names.filter((_, k) => k !== i))} aria-label={`Remove section ${n}`}><X className="w-3.5 h-3.5" /></button>
            </>
          )}
        />
      )}
      <div className="flex gap-2">
        <input value={newName} maxLength={40} onChange={e => setNewName(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') onAdd() }}
          placeholder="Section name, e.g. St. Francis" className={inputCls} aria-label={`Add a section name for ${label}`} />
        <button onClick={onAdd} className={btnPrimary}><Plus className="w-3.5 h-3.5" /> Add</button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm font-medium" style={{ color: 'var(--color-error-text, var(--color-alert))' }}>{error}</p>}
      <div className="flex flex-wrap gap-2 mt-2">
        {onCopyAll && names.length > 0 && <button onClick={onCopyAll} className={btnOutline}>Use these names for the whole group</button>}
        {names.length > 0 && <button onClick={() => onChange([])} className={btnOutline}>Use automatic names</button>}
      </div>
    </div>
  )
}

export default function GradeLevelsTab({
  campusKey, campusName,
  effectiveGroups, schoolGroups, hasOwnList, schoolYearLevels,
  programs, getProgramYears, getSectionNames, onAddProgram, onRemoveProgram,
  getCapacity, defaultCapacity, schoolYear,
  onSave, onReset, addToast,
  onDirtyChange,                 // Settings asks "Leave without saving?" while there are unsaved edits
}) {
  const [draft, setDraft] = useState(() => clone(effectiveGroups))
  const [saved, setSaved] = useState(() => clone(effectiveGroups))
  // Year levels are per program. These hold only the programs edited here: { [program]: [years] }.
  const [draftYears, setDraftYears] = useState({})
  const [savedYears, setSavedYears] = useState({})
  const [newYear, setNewYear] = useState({})                // { [program]: text }
  const [renamingYear, setRenamingYear] = useState(null)   // { prog, i, text }
  const [yearError, setYearError] = useState({})           // { [program]: text }
  // Section names per level (Basic Ed level, or "<Program> - <Year>"): { [levelKey]: [names] }.
  // Only the levels edited here are held; the rest come from what the campus saved.
  const [draftSections, setDraftSections] = useState({})
  const [savedSections, setSavedSections] = useState({})
  const [openSections, setOpenSections] = useState(null)   // levelKey whose editor is open
  const [newSection, setNewSection] = useState('')
  const [sectionError, setSectionError] = useState('')
  // Seats per section: the typed text per level (kept as text while typing), and the campus default.
  const [draftCap, setDraftCap] = useState({})
  const [savedCap, setSavedCap] = useState(null)             // null until this tab saves; then the saved { level: n }
  const [draftDefault, setDraftDefault] = useState(null)     // typed text; null = untouched
  const [savedDefaultState, setSavedDefaultState] = useState(undefined)
  const savedCapOf = (key) => (savedCap ? savedCap[key] : getCapacity?.(key)) ?? null
  const savedDefault = savedDefaultState !== undefined ? savedDefaultState : (defaultCapacity ?? null)
  const capTextOf = (key) => (key in draftCap ? draftCap[key] : (savedCapOf(key) != null ? String(savedCapOf(key)) : ''))
  const defaultText = draftDefault !== null ? draftDefault : (savedDefault != null ? String(savedDefault) : '')
  const effectiveDefault = normalizeCapacity(defaultText) ?? DEFAULT_SECTION_CAPACITY
  const capacityFor = (key) => normalizeCapacity(capTextOf(key)) ?? effectiveDefault
  const capErrorOf = (key) => (capTextOf(key).trim() !== '' && normalizeCapacity(capTextOf(key)) === null)
    ? `Enter a whole number from ${MIN_SECTION_CAPACITY} to ${MAX_SECTION_CAPACITY}, or leave it empty to use the default.` : ''
  const sectionRecords = useMemo(() => {
    try { return toSectionRecords(JSON.parse(localStorage.getItem('almirene_submissions') || '[]')) } catch { return [] }
  }, [campusName])
  const sectionsOf = (key) => draftSections[key] || savedSections[key] || getSectionNames(key) || []
  const overOf = (key) => overCapacity(
    sectionsOf(key),
    countBySection(sectionRecords, { campus: campusName, level: key, schoolYear }),
    capacityFor(key)
  )
  const capacityProps = (key) => ({
    capacityText: capTextOf(key), capacityError: capErrorOf(key), effectiveDefault,
    onCapacityChange: (t) => setDraftCap(d => ({ ...d, [key]: t })), over: overOf(key),
  })
  const savedSectionsOf = (key) => savedSections[key] || getSectionNames(key) || []
  const yearsOf = (prog) => draftYears[prog] || savedYears[prog] || getProgramYears(prog)
  const savedYearsOf = (prog) => savedYears[prog] || getProgramYears(prog)
  const [newGroup, setNewGroup] = useState('')
  const [newLevel, setNewLevel] = useState({})      // { [groupIndex]: text }
  const [renaming, setRenaming] = useState(null)    // { g, i|null, text }
  const [showReset, setShowReset] = useState(false)
  const [error, setError] = useState('')
  const [justSaved, setJustSaved] = useState(false)   // "Saved ✓" on the button until the next edit
  const [newProgram, setNewProgram] = useState('')
  const [programError, setProgramError] = useState('')
  const [removeProgram, setRemoveProgram] = useState(null)

  const enrolled = useMemo(() => countEnrolled(campusName, campusKey), [campusName, campusKey])
  const dirty = !sameLists(draft, saved)
    || Object.keys(draftYears).some(p => !sameLists(draftYears[p], savedYearsOf(p)))
    || Object.keys(draftSections).some(k => !sameLists(draftSections[k], savedSectionsOf(k)))
    || Object.keys(draftCap).some(k => (normalizeCapacity(draftCap[k]) ?? null) !== (savedCapOf(k) ?? null))
    || (draftDefault !== null && (normalizeCapacity(draftDefault) ?? null) !== (savedDefault ?? null))
  // Any edit after a save turns "Saved" back into Save (and undoing it shows "No changes")
  useEffect(() => { if (dirty) setJustSaved(false) }, [dirty])
  useEffect(() => { onDirtyChange?.(dirty) }, [dirty]) // eslint-disable-line react-hooks/exhaustive-deps
  // Closing the tab drops its draft, so it is no longer unsaved
  useEffect(() => () => onDirtyChange?.(false), []) // eslint-disable-line react-hooks/exhaustive-deps
  const savedLevels = useMemo(() => new Set(saved.flatMap(g => g.options)), [saved])

  const lockedCount = (level) => (savedLevels.has(level) ? (enrolled[level] || 0) : 0)
  const groupLockedCount = (g) => g.options.reduce((n, o) => n + lockedCount(o), 0)

  const allNames = () => [...draft.map(g => g.label), ...draft.flatMap(g => g.options)].map(n => n.toLowerCase())

  const validName = (raw, ignore) => {
    const name = raw.trim().replace(/\s+/g, ' ')
    if (!name) return { error: 'Enter a name.' }
    if (name.length > MAX_NAME) return { error: `Keep it to ${MAX_NAME} characters or fewer.` }
    if (name.includes(' - ')) return { error: 'Do not use " - " in a level name (it is used for college levels).' }
    if (Object.values(draftYears).flat().some(y => name.toLowerCase().endsWith(String(y).toLowerCase())))
      return { error: 'A Basic Ed level cannot end like a college year level.' }
    const taken = allNames().filter(n => n !== (ignore || '').toLowerCase())
    if (taken.includes(name.toLowerCase())) return { error: `"${name}" is already used.` }
    return { name }
  }

  const fail = (msg) => { setError(msg); return false }

  // College programs ---------------------------------------------------------
  const programStudents = (prog) => Object.entries(enrolled)
    .filter(([lvl]) => lvl.startsWith(`${prog} - `)).reduce((n, [, c]) => n + c, 0)

  const addProgram = () => {
    const name = newProgram.trim().replace(/\s+/g, ' ')
    if (name.length < 2) return setProgramError('Enter the program name, e.g. BS Information Technology.')
    if (name.length > 60) return setProgramError('Keep it to 60 characters or fewer.')
    if (name.includes(' - ')) return setProgramError('Do not use " - " in a program name.')
    if (!/^[A-Za-z0-9][A-Za-z0-9 .,&()'/-]*$/.test(name)) return setProgramError('Use letters, numbers, spaces and . , & ( ) - only.')
    const err = onAddProgram?.(name)
    if (err) return setProgramError(err)
    setNewProgram(''); setProgramError('')
  }

  // College year levels (per program) -------------------------------------------
  // Students are enrolled under "<Program> - <Year level>", so a year is locked by those records.
  const yearStudents = (prog, year) => savedYearsOf(prog).includes(year) ? (enrolled[`${prog} - ${year}`] || 0) : 0

  const setYears = (prog, list) => setDraftYears(d => ({ ...d, [prog]: list }))
  const yearErr = (prog, msg) => { setYearError(e => ({ ...e, [prog]: msg })); return false }

  const validYear = (prog, raw, ignore) => {
    const name = raw.trim().replace(/\s+/g, ' ')
    if (!name) return { error: 'Enter a year level.' }
    if (name.length > 30) return { error: 'Keep it to 30 characters or fewer.' }
    if (name.includes(' - ')) return { error: 'Do not use " - " in a year level.' }
    if (yearsOf(prog).some(y => y.toLowerCase() === name.toLowerCase() && y.toLowerCase() !== (ignore || '').toLowerCase()))
      return { error: `"${name}" is already used.` }
    return { name }
  }

  const addYear = (prog) => {
    const v = validYear(prog, newYear[prog] || '')
    if (v.error) return yearErr(prog, v.error)
    setYears(prog, [...yearsOf(prog), v.name]); setNewYear(n => ({ ...n, [prog]: '' })); yearErr(prog, '')
  }
  // Section names ---------------------------------------------------------------
  const MAX_SECTION_NAME = 30
  const addSectionName = (key) => {
    const name = newSection.trim().replace(/\s+/g, ' ')
    const list = sectionsOf(key)
    if (!name) return setSectionError('Enter a section name.')
    if (name.length > MAX_SECTION_NAME) return setSectionError(`Keep it to ${MAX_SECTION_NAME} characters or fewer.`)
    if (list.some(x => x.toLowerCase() === name.toLowerCase())) return setSectionError(`"${name}" is already used.`)
    if (list.length >= 30) return setSectionError('That is enough sections for one level.')
    setDraftSections(d => ({ ...d, [key]: [...list, name] })); setNewSection(''); setSectionError('')
  }
  const setSectionList = (key, list) => setDraftSections(d => ({ ...d, [key]: list }))
  // Accordion: opening a level closes the one that was open
  const toggleSections = (key) => { setOpenSections(o => (o === key ? null : key)); setNewSection(''); setSectionError('') }
  // A renamed level keeps its section names
  const moveSectionKey = (from, to) => {
    if (from === to) return
    if (capTextOf(from) !== '') setDraftCap(d => ({ ...d, [to]: capTextOf(from), [from]: '' }))   // a renamed level keeps its seats
    const list = sectionsOf(from)
    if (!list.length) return
    setDraftSections(d => ({ ...d, [to]: list, [from]: [] }))
    setOpenSections(o => (o === from ? to : o))
  }

  const commitYearRename = () => {
    if (!renamingYear) return
    const { prog, i, text } = renamingYear
    const v = validYear(prog, text, yearsOf(prog)[i])
    if (v.error) return yearErr(prog, v.error)
    moveSectionKey(`${prog} - ${yearsOf(prog)[i]}`, `${prog} - ${v.name}`)
    setYears(prog, yearsOf(prog).map((y, k) => k === i ? v.name : y)); setRenamingYear(null); yearErr(prog, '')
  }
  const removeYear = (prog, i) => {
    const y = yearsOf(prog)[i]
    const n = yearStudents(prog, y)
    if (n) return yearErr(prog, `${y} has ${n} enrolled student${n !== 1 ? 's' : ''} and cannot be removed.`)
    if (yearsOf(prog).length === 1) return yearErr(prog, 'Keep at least one year level.')
    setYears(prog, yearsOf(prog).filter((_, k) => k !== i)); yearErr(prog, '')
  }

  // Going back to the school-wide list is blocked while students are in a level only this campus has
  const tryReset = () => {
    const schoolYears = new Set(schoolYearLevels || [])
    for (const prog of (programs || [])) {
      const stuckYear = savedYearsOf(prog).find(y => yearStudents(prog, y) > 0 && !schoolYears.has(y))
      if (stuckYear) return fail(`${prog} ${stuckYear} has enrolled students and is not in the school-wide list, so this campus cannot go back to it.`)
    }
    const schoolLevels = new Set((schoolGroups || []).flatMap(g => g.options))
    const stuck = [...savedLevels].find(l => (enrolled[l] || 0) > 0 && !schoolLevels.has(l))
    if (stuck) return fail(`${stuck} has enrolled students and is not in the school-wide list, so this campus cannot go back to it.`)
    setError(''); setShowReset(true)
  }

  const addGroup = () => {
    const v = validName(newGroup)
    if (v.error) return fail(v.error)
    setDraft(d => [...d, { label: v.name, options: [] }]); setNewGroup(''); setError('')
  }

  const addLevel = (gi) => {
    const v = validName(newLevel[gi] || '')
    if (v.error) return fail(v.error)
    setDraft(d => d.map((g, i) => i === gi ? { ...g, options: [...g.options, v.name] } : g))
    setNewLevel(n => ({ ...n, [gi]: '' })); setError('')
  }

  const startRename = (g, i) => setRenaming({ g, i, text: i === null ? draft[g].label : draft[g].options[i] })

  const commitRename = () => {
    if (!renaming) return
    const { g, i, text } = renaming
    const current = i === null ? draft[g].label : draft[g].options[i]
    const v = validName(text, current)
    if (v.error) return fail(v.error)
    if (i !== null) moveSectionKey(current, v.name)
    setDraft(d => d.map((grp, gi) => {
      if (gi !== g) return grp
      if (i === null) return { ...grp, label: v.name }
      return { ...grp, options: grp.options.map((o, oi) => oi === i ? v.name : o) }
    }))
    setRenaming(null); setError('')
  }

  const removeLevel = (gi, oi) => {
    const level = draft[gi].options[oi]
    if (lockedCount(level)) return fail(`${level} has ${lockedCount(level)} enrolled student${lockedCount(level) !== 1 ? 's' : ''} and cannot be removed.`)
    setDraft(d => d.map((g, i) => i === gi ? { ...g, options: g.options.filter((_, k) => k !== oi) } : g)); setError('')
  }

  const removeGroup = (gi) => {
    if (groupLockedCount(draft[gi])) return fail(`${draft[gi].label} has levels with enrolled students and cannot be removed.`)
    setDraft(d => d.filter((_, i) => i !== gi)); setError('')
  }

  const save = () => {
    const cleaned = draft.filter(g => g.options.length > 0)
    if (!cleaned.length) return fail('Keep at least one level.')
    // A saved level may not be dropped while students are enrolled in it (also covers a group rename)
    const missing = [...savedLevels].find(l => (enrolled[l] || 0) > 0 && !cleaned.some(g => g.options.includes(l)))
    if (missing) return fail(`${missing} has enrolled students and cannot be removed or renamed.`)
    for (const prog of Object.keys(draftYears)) {
      const missingYear = savedYearsOf(prog).find(y => yearStudents(prog, y) > 0 && !draftYears[prog].includes(y))
      if (missingYear) return fail(`${prog} ${missingYear} has enrolled students and cannot be removed or renamed.`)
    }
    const previous = Object.fromEntries(Object.keys(draftYears).map(p => [p, savedYearsOf(p)]))
    // Section names for the levels that exist now (a removed or renamed level's old key is dropped)
    const sections = {}
    const keep = (key) => { const list = sectionsOf(key); if (list.length) sections[key] = list }
    cleaned.forEach(g => g.options.forEach(keep))
    ;(programs || []).forEach(prog => yearsOf(prog).forEach(y => keep(`${prog} - ${y}`)))
    // Seats per section: every typed value must be valid; empty means "use the campus default"
    const badCap = Object.keys(draftCap).find(k => draftCap[k].trim() !== '' && normalizeCapacity(draftCap[k]) === null)
    if (badCap) return fail(`Seats per section for ${badCap} must be a whole number from ${MIN_SECTION_CAPACITY} to ${MAX_SECTION_CAPACITY}, or empty.`)
    if (defaultText.trim() !== '' && normalizeCapacity(defaultText) === null)
      return fail(`The default seats per section must be a whole number from ${MIN_SECTION_CAPACITY} to ${MAX_SECTION_CAPACITY}, or empty.`)
    const capacity = {}
    const keepCap = (key) => { const n = normalizeCapacity(capTextOf(key)); if (n != null) capacity[key] = n }
    cleaned.forEach(g => g.options.forEach(keepCap))
    ;(programs || []).forEach(prog => yearsOf(prog).forEach(y => keepCap(`${prog} - ${y}`)))
    const nextDefault = normalizeCapacity(defaultText)
    onSave(cleaned, draftYears, previous, sections, capacity, nextDefault)
    setDraft(clone(cleaned)); setSaved(clone(cleaned)); setSavedYears(y => ({ ...y, ...draftYears })); setDraftYears({})
    setSavedSections(sections); setDraftSections({}); setError('')
    setSavedCap(capacity); setDraftCap({}); setSavedDefaultState(nextDefault); setDraftDefault(null)
    setJustSaved(true)
    addToast?.(`Grade levels saved for ${campusName}.`, 'success')
  }

  const inputCls = 'w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition'
  const btnBase = 'inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-sm font-semibold rounded-lg whitespace-nowrap transition disabled:opacity-40 disabled:cursor-not-allowed'
  const btnPrimary = `${btnBase} bg-[var(--color-secondary)] text-[var(--color-secondary-contrast)] hover:opacity-90`
  const btnOutline = `${btnBase} border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-subtle)]`
  const iconBtn = 'p-1.5 rounded-lg text-[var(--color-text-muted)] hover:bg-[var(--color-bg-subtle)] hover:text-[var(--color-text-primary)] transition disabled:opacity-30 disabled:cursor-not-allowed'

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-[var(--color-bg-card)] rounded-2xl shadow-sm border border-[var(--color-border)] p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[var(--color-text-primary)]">Grade Levels</h2>
            <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
              Levels for {campusName} only · {hasOwnList ? 'this campus has its own list' : 'using the school-wide list until you save a change'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 sm:flex-shrink-0">
            {hasOwnList && (
              <button onClick={tryReset} className={btnOutline}>
                <RotateCcw className="w-3.5 h-3.5" /> School-wide list
              </button>
            )}
            <button onClick={() => { setDraft(clone(saved)); setDraftYears({}); setDraftSections({}); setDraftCap({}); setDraftDefault(null); setSectionError(''); setError(''); setYearError({}); setRenaming(null); setRenamingYear(null) }} disabled={!dirty} className={btnOutline}>
              Discard
            </button>
            {/* The label says why Save is off, so a grey button is never mistaken for "still saving" */}
            <button onClick={save} disabled={!dirty} className={btnPrimary} aria-live="polite">
              {dirty
                ? <><Save className="w-3.5 h-3.5" /> Save</>
                : justSaved
                  ? <><Check className="w-3.5 h-3.5" /> Saved</>
                  : 'No changes'}
            </button>
          </div>
        </div>

        <div className="mt-4 flex items-start gap-2 px-4 py-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-subtle)] text-xs text-[var(--color-text-secondary)]">
          <Info className="w-4 h-4 flex-shrink-0 mt-0.5 text-[var(--color-text-muted)]" />
          <p>
            Fees are set per level in Fee Structure: a new or renamed level starts at ₱0 there until you set it.
            Levels with enrolled students are locked. Changes apply to this campus only.
          </p>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label htmlFor="cap-default" className="text-sm font-semibold text-[var(--color-text-secondary)]">Default seats per section</label>
          <input id="cap-default" type="number" inputMode="numeric" min={MIN_SECTION_CAPACITY} max={MAX_SECTION_CAPACITY}
            value={defaultText} onChange={e => setDraftDefault(e.target.value)} placeholder={String(DEFAULT_SECTION_CAPACITY)}
            className={`${inputCls} !w-24`} aria-label="Default seats per section for this campus" />
          <span className="text-xs text-[var(--color-text-muted)]">
            Used by every level without its own number. Set one under a level's Sections button. A full section cannot be chosen in Students.
          </span>
        </div>

        {error && (
          <p role="alert" className="mt-3 text-sm font-medium" style={{ color: 'var(--color-error-text, var(--color-alert))' }}>{error}</p>
        )}
      </div>

      {/* Groups (drag the handle to reorder) */}
      <SortableList
        items={draft} getId={g => g.label} getLabel={g => g.label}
        onReorder={next => { setDraft(next); setRenaming(null) }}
        as="div" className="space-y-4" itemAs="div"
        itemClassName="bg-[var(--color-bg-card)] rounded-2xl shadow-sm border border-[var(--color-border)] p-5"
        renderItem={(group, gi, { handle: groupHandle }) => (
        <>
          <div className="flex items-center gap-2 mb-3">
            {renaming && renaming.g === gi && renaming.i === null ? (
              <>
                <input autoFocus value={renaming.text} maxLength={MAX_NAME + 10}
                  onChange={e => setRenaming({ ...renaming, text: e.target.value })}
                  onKeyDown={e => { if (e.key === 'Enter') commitRename(); if (e.key === 'Escape') setRenaming(null) }}
                  className={inputCls} aria-label="Group name" />
                <button onClick={commitRename} className={btnPrimary}>Done</button>
                <button onClick={() => setRenaming(null)} className={iconBtn} aria-label="Cancel rename"><X className="w-4 h-4" /></button>
              </>
            ) : (
              <>
                {groupHandle}
                <h3 className="flex-1 min-w-0 text-base font-bold text-[var(--color-text-primary)] truncate">{group.label}</h3>
                <span className="text-xs text-[var(--color-text-muted)] whitespace-nowrap">{group.options.length} level{group.options.length !== 1 ? 's' : ''}</span>
                <button className="px-2 py-1 text-xs font-medium rounded-lg text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-subtle)] transition"
                  onClick={() => startRename(gi, null)}>Rename</button>
                <button className={iconBtn} onClick={() => removeGroup(gi)} aria-label="Remove group" title={groupLockedCount(group) ? 'Has enrolled students' : 'Remove group'}>
                  {groupLockedCount(group) ? <Lock className="w-4 h-4" /> : <Trash2 className="w-4 h-4" />}
                </button>
              </>
            )}
          </div>

          {group.options.length === 0 ? (
            <ul className="border border-[var(--color-border)] rounded-xl overflow-hidden">
              <li className="px-3 py-3 text-xs text-[var(--color-text-muted)]">No levels yet. A group with no levels is dropped when you save.</li>
            </ul>
          ) : (
          <SortableList
            items={group.options} getId={l => l} getLabel={l => l}
            onReorder={next => { setDraft(d => d.map((g, i) => i === gi ? { ...g, options: next } : g)); setRenaming(null) }}
            className="divide-y divide-[var(--color-border)] border border-[var(--color-border)] rounded-xl"
            itemClassName="bg-[var(--color-bg-card)] first:rounded-t-xl last:rounded-b-xl"
            renderItem={(level, oi, { handle }) => {
              const n = lockedCount(level)
              const editing = renaming && renaming.g === gi && renaming.i === oi
              const open = openSections === level && !editing
              return (
                <>
                <div className="flex flex-wrap items-center gap-2 px-3 py-2">
                  {editing ? (
                    <>
                      <input autoFocus value={renaming.text} maxLength={MAX_NAME + 10}
                        onChange={e => setRenaming({ ...renaming, text: e.target.value })}
                        onKeyDown={e => { if (e.key === 'Enter') commitRename(); if (e.key === 'Escape') setRenaming(null) }}
                        className={inputCls} aria-label="Level name" />
                      <button onClick={commitRename} className={btnPrimary}>Done</button>
                      <button onClick={() => setRenaming(null)} className={iconBtn} aria-label="Cancel rename"><X className="w-4 h-4" /></button>
                    </>
                  ) : (
                    <>
                      {handle}
                      <RowTrigger open={open} controls={panelId(level)} onToggle={() => toggleSections(level)} count={sectionsOf(level).length}>
                        <span className="min-w-0 text-sm text-[var(--color-text-primary)] truncate">{level}</span>
                        {n > 0 && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border border-[var(--color-border)] text-[var(--color-text-muted)] whitespace-nowrap"
                            title="Enrolled students lock this level">
                            <Lock className="w-3 h-3" /> {n} enrolled
                          </span>
                        )}
                      </RowTrigger>
                      <button className="px-2 py-1 text-xs font-medium rounded-lg text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-subtle)] transition disabled:opacity-30 disabled:cursor-not-allowed"
                        disabled={n > 0} onClick={() => startRename(gi, oi)}>Rename</button>
                      <button className={iconBtn} disabled={n > 0} onClick={() => removeLevel(gi, oi)} aria-label={`Remove ${level}`}><Trash2 className="w-4 h-4" /></button>
                    </>
                  )}
                </div>
                <Collapse open={open} id={panelId(level)}>
                  <div className="px-3 pb-3">
                    <SectionNames label={level} names={sectionsOf(level)} newName={open ? newSection : ''} setNewName={setNewSection}
                      error={open ? sectionError : ''} onAdd={() => addSectionName(level)}
                      onChange={(list) => setSectionList(level, list)}
                      onCopyAll={() => setDraftSections(d => ({ ...d, ...Object.fromEntries(group.options.map(o => [o, sectionsOf(level)])) }))}
                      inputCls={inputCls} btnPrimary={btnPrimary} btnOutline={btnOutline} iconBtn={iconBtn}
                      {...capacityProps(level)} />
                  </div>
                </Collapse>
                </>
              )
            }}
          />
          )}

          <div className="flex gap-2 mt-3">
            <input value={newLevel[gi] || ''} maxLength={MAX_NAME + 10}
              onChange={e => setNewLevel(n => ({ ...n, [gi]: e.target.value }))}
              onKeyDown={e => { if (e.key === 'Enter') addLevel(gi) }}
              placeholder="New level, e.g. Grade 13" className={inputCls} aria-label={`Add a level to ${group.label}`} />
            <button onClick={() => addLevel(gi)} className={btnPrimary}><Plus className="w-3.5 h-3.5" /> Add</button>
          </div>
        </>
        )}
      />

      {/* Add group */}
      <div className="bg-[var(--color-bg-card)] rounded-2xl shadow-sm border border-[var(--color-border)] p-5">
        <p className="text-sm font-semibold text-[var(--color-text-primary)] mb-2">Add a group</p>
        <div className="flex gap-2">
          <input value={newGroup} maxLength={MAX_NAME + 10} onChange={e => setNewGroup(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') addGroup() }}
            placeholder="Group name, e.g. Day Care" className={inputCls} aria-label="New group name" />
          <button onClick={addGroup} className={btnPrimary}><Plus className="w-3.5 h-3.5" /> Add</button>
        </div>
      </div>

      {/* College programs + year levels */}
      <div className="bg-[var(--color-bg-card)] rounded-2xl shadow-sm border border-[var(--color-border)] p-5">
        <h3 className="text-base font-bold text-[var(--color-text-primary)]">College programs</h3>
        <p className="text-xs text-[var(--color-text-muted)] mt-0.5 mb-3">
          Programs {campusName} offers, each with its own year levels (one program can run 5 years while another runs 4). Adding a program turns on College here and creates empty fee rows for it in Fee Structure. Year level changes are saved with the Save button at the top.
        </p>

        {(programs || []).length === 0 ? (
          <p className="text-sm text-[var(--color-text-muted)] mb-3">No college programs yet.</p>
        ) : (
          <ul className="divide-y divide-[var(--color-border)] border border-[var(--color-border)] rounded-xl overflow-hidden mb-3">
            {programs.map(prog => {
              const n = programStudents(prog)
              const years = yearsOf(prog)
              return (
                <li key={prog} className="px-3 py-3 bg-[var(--color-bg-card)]">
                  <div className="flex items-center gap-2">
                    <span className="flex-1 min-w-0 text-sm font-semibold text-[var(--color-text-primary)] truncate">{prog}</span>
                    {n > 0 && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border border-[var(--color-border)] text-[var(--color-text-muted)] whitespace-nowrap"
                        title="Enrolled students lock this program">
                        <Lock className="w-3 h-3" /> {n} enrolled
                      </span>
                    )}
                    <button className={iconBtn} disabled={n > 0} onClick={() => setRemoveProgram(prog)} aria-label={`Remove ${prog}`}><Trash2 className="w-4 h-4" /></button>
                  </div>

                  {/* Year levels of this program only */}
                  <p className="text-[10px] font-semibold text-[var(--color-text-muted)] uppercase tracking-wider mt-3 mb-1.5">Year levels · {years.length}</p>
                  <SortableList
                    items={years} getId={y => y} getLabel={y => `${prog} ${y}`}
                    onReorder={next => { setYears(prog, next); setRenamingYear(null) }}
                    className="divide-y divide-[var(--color-border)] border border-[var(--color-border)] rounded-lg"
                    itemClassName="bg-[var(--color-bg-subtle)] first:rounded-t-lg last:rounded-b-lg"
                    renderItem={(year, i, { handle }) => {
                      const yn = yearStudents(prog, year)
                      const editing = renamingYear && renamingYear.prog === prog && renamingYear.i === i
                      const key = `${prog} - ${year}`
                      const open = openSections === key && !editing
                      return (
                        <>
                        <div className="flex flex-wrap items-center gap-2 px-3 py-1.5">
                          {editing ? (
                            <>
                              <input autoFocus value={renamingYear.text} maxLength={40}
                                onChange={e => setRenamingYear({ ...renamingYear, text: e.target.value })}
                                onKeyDown={e => { if (e.key === 'Enter') commitYearRename(); if (e.key === 'Escape') setRenamingYear(null) }}
                                className={inputCls} aria-label={`${prog} year level name`} />
                              <button onClick={commitYearRename} className={btnPrimary}>Done</button>
                              <button onClick={() => setRenamingYear(null)} className={iconBtn} aria-label="Cancel rename"><X className="w-4 h-4" /></button>
                            </>
                          ) : (
                            <>
                              {handle}
                              <RowTrigger open={open} controls={panelId(key)} onToggle={() => toggleSections(key)} count={sectionsOf(key).length}>
                                <span className="min-w-0 text-sm text-[var(--color-text-primary)] truncate">{year}</span>
                                {yn > 0 && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border border-[var(--color-border)] text-[var(--color-text-muted)] whitespace-nowrap">
                                    <Lock className="w-3 h-3" /> {yn} enrolled
                                  </span>
                                )}
                              </RowTrigger>
                              <button className="px-2 py-1 text-xs font-medium rounded-lg text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-card)] transition disabled:opacity-30 disabled:cursor-not-allowed"
                                disabled={yn > 0} onClick={() => setRenamingYear({ prog, i, text: year })}>Rename</button>
                              <button className={iconBtn} disabled={yn > 0} onClick={() => removeYear(prog, i)} aria-label={`Remove ${prog} ${year}`}><Trash2 className="w-4 h-4" /></button>
                            </>
                          )}
                        </div>
                        <Collapse open={open} id={panelId(key)}>
                          <div className="px-3 pb-3">
                            <SectionNames label={`${prog} ${year}`} names={sectionsOf(key)} newName={open ? newSection : ''} setNewName={setNewSection}
                              error={open ? sectionError : ''} onAdd={() => addSectionName(key)}
                              onChange={(list) => setSectionList(key, list)}
                              onCopyAll={() => setDraftSections(d => ({ ...d, ...Object.fromEntries(years.map(y => [`${prog} - ${y}`, sectionsOf(key)])) }))}
                              inputCls={inputCls} btnPrimary={btnPrimary} btnOutline={btnOutline} iconBtn={iconBtn}
                              {...capacityProps(key)} />
                          </div>
                        </Collapse>
                        </>
                      )
                    }}
                  />
                  <div className="flex gap-2 mt-2">
                    <input value={newYear[prog] || ''} maxLength={40}
                      onChange={e => { setNewYear(v => ({ ...v, [prog]: e.target.value })); yearErr(prog, '') }}
                      onKeyDown={e => { if (e.key === 'Enter') addYear(prog) }}
                      placeholder="New year level, e.g. 5th Year" className={inputCls} aria-label={`New year level for ${prog}`} />
                    <button onClick={() => addYear(prog)} className={btnPrimary}><Plus className="w-3.5 h-3.5" /> Add</button>
                  </div>
                  {yearError[prog] && <p role="alert" className="mt-2 text-sm font-medium" style={{ color: 'var(--color-error-text, var(--color-alert))' }}>{yearError[prog]}</p>}
                </li>
              )
            })}
          </ul>
        )}

        <div className="flex gap-2">
          <input value={newProgram} maxLength={70}
            onChange={e => { setNewProgram(e.target.value); setProgramError('') }}
            onKeyDown={e => { if (e.key === 'Enter') addProgram() }}
            placeholder="New program, e.g. BS Information Technology" className={inputCls} aria-label="New college program" />
          <button onClick={addProgram} className={btnPrimary}><Plus className="w-3.5 h-3.5" /> Add</button>
        </div>
        {programError && <p role="alert" className="mt-2 text-sm font-medium" style={{ color: 'var(--color-error-text, var(--color-alert))' }}>{programError}</p>}

      </div>

      <ConfirmDialog
        open={!!removeProgram}
        title={`Remove ${removeProgram || ''}?`}
        message={`${campusName} will stop offering this program. Its fee rows stay saved but are no longer used. This cannot be done while students are enrolled in it.`}
        confirmLabel="Remove program"
        danger
        onConfirm={() => {
          const prog = removeProgram; setRemoveProgram(null)
          if (programStudents(prog) > 0) return setProgramError(`${prog} has enrolled students and cannot be removed.`)
          const err = onRemoveProgram?.(prog)
          if (err) setProgramError(err)
        }}
        onCancel={() => setRemoveProgram(null)}
      />

      <ConfirmDialog
        open={showReset}
        title="Use the school-wide list?"
        message={`${campusName} will go back to the school-wide grade levels. Levels this campus added or renamed are no longer offered here.`}
        confirmLabel="Use school-wide list"
        danger
        onConfirm={() => { setShowReset(false); onReset() }}
        onCancel={() => setShowReset(false)}
      />
    </div>
  )
}
