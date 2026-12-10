/**
 * SectionAssignModal.jsx — assign or re-assign sections for many students at once.
 *
 * Two jobs, one class (campus + level + school year) at a time:
 *   Auto-assign  → preview an even split (A-Z by last name) of the students with no section, then apply.
 *   Move students → tick students, pick a section, move them. Admin cannot go over the seat limit;
 *                   Tech Admin and Registrars get "Move anyway?" first.
 * Seats per section can be changed here (Tech Admin and Registrars). It saves the same number as
 * Settings → Grade Levels, so raising it is how a bigger room is handled.
 * The last change can be undone while this window is open.
 *
 * All rules live in utils/sectionAssign.js and utils/sectionCapacity.js. This file only shows them.
 * The page owns the data: it passes getOptions / getCapacity / getCounts and saves through onApply.
 */
import { useMemo, useState, useEffect } from 'react'
import { Users, X, Wand2, ArrowRightLeft, Undo2, Search, AlertCircle } from 'lucide-react'
import { ModalPortal, ConfirmDialog } from './UIComponents'
import GroupedSelect from './GroupedSelect'
import { planAutoAssign, planMove, sortStudents } from '../utils/sectionAssign'
import { sectionStatuses, OVERRIDE_ROLES } from '../utils/sectionCapacity'
import { normalizeCapacity, MIN_SECTION_CAPACITY, MAX_SECTION_CAPACITY } from '../config/appConfig'

const keyOf = (s) => `${s.academic.campus}||${s.academic.gradeLevel}||${s.academic.schoolYear}`
const flat = (s) => ({ id: s.id, lastName: s.personal.lastName, firstName: s.personal.firstName, section: s.academic.section || '' })
const label = (s) => `${(s.lastName || '').toUpperCase()}, ${s.firstName || ''}`.trim()

const btnBase = 'inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg transition disabled:opacity-40 disabled:cursor-not-allowed'
const btnPrimary = `${btnBase} bg-[var(--color-action)] text-[var(--color-action-contrast)] hover:bg-[var(--color-action-hover)]`
const btnOutline = `${btnBase} border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-subtle)]`

export default function SectionAssignModal({ open, onClose, students, role, getOptions, getCapacity, getCounts, onApply, addToast, canEditSeats = false, onSaveSeats }) {
  const [classKey, setClassKey] = useState('')
  const [mode, setMode] = useState('auto')            // 'auto' | 'move'
  const [plan, setPlan] = useState(null)              // auto-assign preview
  const [selected, setSelected] = useState(() => new Set())
  const [search, setSearch] = useState('')
  const [target, setTarget] = useState('all')         // 'all' = nothing chosen yet
  const [last, setLast] = useState(null)              // { text, prev } for Undo
  const [confirmMove, setConfirmMove] = useState(null)

  const canOverride = OVERRIDE_ROLES.includes(role)

  // One entry per campus + level + school year that has students
  const classes = useMemo(() => {
    const map = new Map()
    ;(students || []).forEach(s => {
      const k = keyOf(s)
      if (!map.has(k)) map.set(k, { key: k, campus: s.academic.campus, level: s.academic.gradeLevel, schoolYear: s.academic.schoolYear, list: [] })
      map.get(k).list.push(s)
    })
    return [...map.values()].sort((a, b) =>
      a.campus.localeCompare(b.campus) || a.level.localeCompare(b.level, undefined, { numeric: true }))
  }, [students])

  // Pick a sensible class when the window opens: the first one that still has students without a section
  useEffect(() => {
    if (!open) return
    setClassKey(cur => {
      if (cur && classes.some(c => c.key === cur)) return cur
      return (classes.find(c => c.list.some(s => !s.academic.section)) || classes[0])?.key || ''
    })
  }, [open, classes])

  // Changing class clears everything that belonged to the old one
  useEffect(() => { setPlan(null); setSelected(new Set()); setSearch(''); setTarget('all') }, [classKey])
  useEffect(() => { if (!open) { setLast(null); setPlan(null); setSelected(new Set()); setConfirmMove(null) } }, [open])

  const cls = classes.find(c => c.key === classKey) || null
  const sample = cls?.list[0] || null
  const names = sample ? getOptions(sample) : []
  const capacity = sample ? getCapacity(sample) : 0
  const counts = sample ? getCounts(sample) : {}
  const flatList = useMemo(() => sortStudents((cls?.list || []).map(flat)), [cls])
  const unassigned = flatList.filter(s => !s.section)
  const byId = useMemo(() => new Map(flatList.map(s => [s.id, s])), [flatList])
  const oneCampus = new Set(classes.map(c => c.campus)).size <= 1

  const classOptions = useMemo(() => {
    const opt = (c) => ({
      value: c.key,
      label: `${c.level} · ${c.list.length} student${c.list.length === 1 ? '' : 's'}${c.list.some(s => !s.academic.section) ? ` · ${c.list.filter(s => !s.academic.section).length} no section` : ''}`,
    })
    if (oneCampus) return { options: classes.map(opt) }
    const groups = []
    classes.forEach(c => {
      let g = groups.find(x => x.label === c.campus)
      if (!g) { g = { label: c.campus, options: [] }; groups.push(g) }
      g.options.push(opt(c))
    })
    return { groups }
  }, [classes, oneCampus])

  const statuses = sectionStatuses(names, counts, capacity, '')

  // ── Seats per section (same setting as Settings → Grade Levels) ──
  const [seatsText, setSeatsText] = useState('')
  useEffect(() => { setSeatsText(capacity ? String(capacity) : '') }, [classKey, capacity])
  const seatsValue = normalizeCapacity(seatsText)
  const seatsError = seatsText.trim() !== '' && seatsValue === null
    ? `Enter a whole number from ${MIN_SECTION_CAPACITY} to ${MAX_SECTION_CAPACITY}.` : ''
  const seatsChanged = seatsValue !== null && seatsValue !== capacity
  const saveSeats = () => {
    if (!sample || !seatsChanged || !onSaveSeats) return
    if (onSaveSeats(sample, seatsValue)) {
      addToast?.(`${cls.level} at ${cls.campus}: ${seatsValue} seats per section`, 'success')
      setPlan(null)
    } else addToast?.('Could not save the seats', 'error')
  }

  const apply = (changes, text) => {
    const prev = onApply(changes)
    setLast({ text, prev })
    return prev
  }

  // ── Auto-assign ──
  const preview = () => {
    const p = planAutoAssign({ students: flatList, sectionNames: names, counts, capacity })
    setPlan(p)
  }
  const applyAuto = () => {
    if (!plan || plan.assignments.length === 0) return
    apply(plan.assignments.map(a => ({ id: a.id, section: a.section, override: false })),
      `${plan.assignments.length} student${plan.assignments.length === 1 ? '' : 's'} assigned`)
    addToast?.(`${plan.assignments.length} student${plan.assignments.length === 1 ? '' : 's'} assigned to sections`, 'success')
    setPlan(null)
  }

  // ── Move ──
  const shown = flatList.filter(s => !search.trim() || label(s).toLowerCase().includes(search.trim().toLowerCase()))
  const toggle = (id) => setSelected(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n })
  const chosen = flatList.filter(s => selected.has(s.id))

  const run = (p, section) => {
    if (p.moves.length === 0) {
      addToast?.(p.blocked.length ? `${section} is full. Nothing was moved.` : 'Nothing to move.', p.blocked.length ? 'error' : 'info')
      return
    }
    const where = section || 'no section'
    apply(p.moves, `${p.moves.length} student${p.moves.length === 1 ? '' : 's'} moved to ${where}`)
    addToast?.(
      p.blocked.length
        ? `${p.moves.length} moved to ${where}. ${p.blocked.length} not moved because ${section} is full.`
        : `${p.moves.length} student${p.moves.length === 1 ? '' : 's'} ${section ? `moved to ${section}` : 'set to no section'}`,
      p.blocked.length ? 'warning' : 'success')
    setSelected(new Set())
  }
  const startMove = (section) => {
    const p = planMove({ students: chosen, section, counts, capacity, role })
    if (p.needsConfirm) return setConfirmMove({ p, section })
    run(p, section)
  }

  const undo = () => {
    if (!last) return
    onApply(last.prev)
    addToast?.('Last change undone', 'success')
    setLast(null); setPlan(null)
  }

  if (!open) return null

  return (
    <ModalPortal onClose={onClose}>
      <div className="modal-backdrop">
        <div className="bg-[var(--color-bg-card)] rounded-t-2xl sm:rounded-2xl w-full sm:max-w-3xl max-h-[92vh] flex flex-col">
          {/* Header */}
          <div className="modal-header">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 bg-primary/10 rounded-xl flex items-center justify-center flex-shrink-0">
                <Users className="w-5 h-5 text-[var(--color-primary-readable)]" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-xl font-bold text-[var(--color-text-primary)]">Assign sections</h2>
                <p className="text-xs text-[var(--color-text-muted)]">Place many students at once, or move them between sections</p>
              </div>
            </div>
            <button onClick={onClose} className="p-2 rounded-lg text-[var(--color-text-muted)] hover:bg-[var(--color-bg-subtle)]" aria-label="Close"><X className="w-5 h-5" /></button>
          </div>

          <div className="overflow-y-auto flex-1 p-4 sm:p-5 space-y-4">
            {classes.length === 0 ? (
              <p className="text-sm text-[var(--color-text-muted)]">There are no enrolled students to assign yet.</p>
            ) : (
              <>
                {/* Class + seats */}
                <div>
                  <p className="text-xs font-semibold text-[var(--color-text-secondary)] mb-1">Grade level / program</p>
                  <GroupedSelect value={classKey} onChange={setClassKey} hideAll {...classOptions} />
                  {cls && (
                    <p className="text-xs text-[var(--color-text-muted)] mt-1.5">
                      {cls.campus} · {cls.schoolYear || 'No school year'} · {capacity} seats per section · {names.length} section{names.length === 1 ? '' : 's'} available
                    </p>
                  )}
                </div>

                {/* Seats per section — a bigger room is just a higher number */}
                {cls && canEditSeats && onSaveSeats && (
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label htmlFor="assign-seats" className="text-xs font-semibold text-[var(--color-text-secondary)]">Seats per section</label>
                      <input id="assign-seats" type="number" inputMode="numeric" min={MIN_SECTION_CAPACITY} max={MAX_SECTION_CAPACITY}
                        value={seatsText} onChange={e => setSeatsText(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') saveSeats() }}
                        aria-invalid={!!seatsError} aria-describedby="assign-seats-help"
                        className="w-24 px-3 py-2 text-sm border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary transition" />
                      <button onClick={saveSeats} disabled={!seatsChanged} className={`${btnOutline} !py-2`}>Save</button>
                    </div>
                    <p id="assign-seats-help" className="text-xs text-[var(--color-text-muted)] mt-1">
                      For every section of {cls.level} at {cls.campus}. Same setting as Settings → Grade Levels.
                    </p>
                    {seatsError && <p role="alert" className="text-xs font-medium mt-1" style={{ color: 'var(--color-error-text, var(--color-alert))' }}>{seatsError}</p>}
                  </div>
                )}

                {names.length === 0 && (
                  <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg border border-[var(--color-warning-border)] bg-[var(--color-warning-light)] text-xs text-[var(--color-warning-text)]">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    No sections are set up for this level yet. Add section names in Settings → Grade Levels.
                  </div>
                )}

                {/* Section overview */}
                {names.length > 0 && (
                  <ul className="flex flex-wrap gap-2" aria-label="Seats used per section">
                    {statuses.map(x => (
                      <li key={x.name} className={`px-2.5 py-1 rounded-full text-xs border ${x.over ? 'border-[var(--color-warning-border)] text-[var(--color-warning-text)] bg-[var(--color-warning-light)]' : 'border-[var(--color-border)] text-[var(--color-text-secondary)] bg-[var(--color-bg-subtle)]'}`}>
                        {x.name} · {x.count}/{x.capacity}{x.full ? ' · Full' : ''}
                      </li>
                    ))}
                  </ul>
                )}

                {/* Mode switch */}
                <div className="grid grid-cols-2 gap-2" role="group" aria-label="What do you want to do?">
                  {[['auto', 'Auto-assign', <Wand2 key="i" className="w-4 h-4" />], ['move', 'Move students', <ArrowRightLeft key="i" className="w-4 h-4" />]].map(([id, text, icon]) => (
                    <button key={id} onClick={() => setMode(id)} aria-pressed={mode === id}
                      className={`flex items-center justify-center gap-1.5 px-3 py-2.5 text-sm font-semibold rounded-lg border transition ${mode === id
                        ? 'bg-[var(--color-action)] text-[var(--color-action-contrast)] border-transparent'
                        : 'border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-subtle)]'}`}>
                      {icon} {text}
                    </button>
                  ))}
                </div>

                {/* ── Auto-assign ── */}
                {mode === 'auto' && (
                  <div className="space-y-3">
                    <p className="text-sm text-[var(--color-text-secondary)]">
                      {unassigned.length === 0
                        ? 'Every student in this level already has a section.'
                        : <><strong className="text-[var(--color-text-primary)]">{unassigned.length}</strong> student{unassigned.length === 1 ? ' has' : 's have'} no section. Auto-assign splits them evenly, A–Z by last name. Students who already have a section stay where they are. You see the result first; nothing is saved until you press Assign.</>}
                    </p>
                    {!plan && (
                      <button onClick={preview} disabled={unassigned.length === 0 || names.length === 0} className={btnPrimary}>
                        <Wand2 className="w-4 h-4" /> Preview
                      </button>
                    )}
                    {plan && (
                      <div className="space-y-3">
                        {plan.perSection.map(sec => {
                          const members = plan.assignments.filter(a => a.section === sec.name).map(a => byId.get(a.id))
                          if (members.length === 0) return null
                          return (
                            <div key={sec.name} className="rounded-xl border border-[var(--color-border)] overflow-hidden">
                              <div className="flex items-center justify-between px-3 py-2 bg-[var(--color-bg-subtle)] text-sm">
                                <span className="font-semibold text-[var(--color-text-primary)]">{sec.name}</span>
                                <span className="text-xs text-[var(--color-text-muted)]">+{sec.added} new · {sec.total}/{capacity}</span>
                              </div>
                              <p className="px-3 py-2 text-xs text-[var(--color-text-secondary)] leading-relaxed">
                                {members.map(label).join(' · ')}
                              </p>
                            </div>
                          )
                        })}
                        {plan.unplaced.length > 0 && (
                          <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg border border-[var(--color-warning-border)] bg-[var(--color-warning-light)] text-xs text-[var(--color-warning-text)]" role="alert">
                            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                            {plan.unplaced.length} student{plan.unplaced.length === 1 ? '' : 's'} cannot be placed: every section is full. Add section names or raise the seats in Settings → Grade Levels, then preview again.
                          </div>
                        )}
                        <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end sticky bottom-0 -mx-4 sm:-mx-5 px-4 sm:px-5 py-3 bg-[var(--color-bg-card)] border-t border-[var(--color-border)]">
                          <button onClick={() => setPlan(null)} className={btnOutline}>Discard preview</button>
                          <button onClick={applyAuto} disabled={plan.assignments.length === 0} className={btnPrimary}>
                            Assign {plan.assignments.length} student{plan.assignments.length === 1 ? '' : 's'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* ── Move students ── */}
                {mode === 'move' && (
                  <div className="space-y-3">
                    <div className="relative">
                      <Search className="search-icon" />
                      <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search a student…" aria-label="Search students"
                        className="w-full pl-9 pr-4 py-2.5 text-sm border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] focus:ring-2 focus:ring-primary outline-none transition" />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button onClick={() => setSelected(new Set(shown.map(s => s.id)))} className={`${btnOutline} !px-3 !py-1.5`}>Select all shown ({shown.length})</button>
                      <button onClick={() => setSelected(new Set(shown.filter(s => !s.section).map(s => s.id)))} className={`${btnOutline} !px-3 !py-1.5`}>Select no section</button>
                      <button onClick={() => setSelected(new Set())} disabled={selected.size === 0} className={`${btnOutline} !px-3 !py-1.5`}>Clear</button>
                    </div>
                    <ul className="max-h-64 overflow-y-auto rounded-xl border border-[var(--color-border)] divide-y divide-[var(--color-border)]">
                      {shown.length === 0 && <li className="px-3 py-3 text-sm text-[var(--color-text-muted)]">No students match.</li>}
                      {shown.map(s => (
                        <li key={s.id}>
                          <label className="flex items-center gap-3 px-3 py-2.5 cursor-pointer hover:bg-[var(--color-bg-subtle)]">
                            <input type="checkbox" checked={selected.has(s.id)} onChange={() => toggle(s.id)} className="w-4 h-4 accent-[var(--color-action)]" />
                            <span className="flex-1 min-w-0 text-sm text-[var(--color-text-primary)] truncate">{label(s)}</span>
                            <span className="text-xs text-[var(--color-text-muted)] flex-shrink-0">{s.section || 'No section'}</span>
                          </label>
                        </li>
                      ))}
                    </ul>
                    <div>
                      <p className="text-xs font-semibold text-[var(--color-text-secondary)] mb-1">Move {selected.size} selected student{selected.size === 1 ? '' : 's'} to</p>
                      <GroupedSelect value={target} onChange={setTarget} allLabel="Choose a section"
                        options={statuses.map(x => ({
                          value: x.name,
                          label: `${x.name} · ${x.count}/${x.capacity}${x.full ? ' · Full' : ''}`,
                          disabled: x.full && !canOverride,
                        }))} />
                      <p className="text-xs text-[var(--color-text-muted)] mt-1.5">
                        {canOverride
                          ? 'Going over the seat limit asks for confirmation first.'
                          : 'Only the free seats in a section can be filled. Ask a Registrar or the Tech Admin if more students must go in.'}
                      </p>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2 sm:justify-end sticky bottom-0 -mx-4 sm:-mx-5 px-4 sm:px-5 py-3 bg-[var(--color-bg-card)] border-t border-[var(--color-border)]">
                      <button onClick={() => startMove('')} disabled={selected.size === 0} className={btnOutline}>Set to no section</button>
                      <button onClick={() => startMove(target)} disabled={selected.size === 0 || target === 'all'} className={btnPrimary}>
                        Move {selected.size || ''} {target !== 'all' ? `to ${target}` : ''}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Footer: undo + close */}
          <div className="px-5 py-4 border-t border-[var(--color-border)] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 bg-[var(--color-bg-subtle)] flex-shrink-0">
            <button onClick={onClose} className="btn-cancel">Close</button>
            {last && (
              <div className="flex items-center justify-between gap-3 text-sm text-[var(--color-text-secondary)]">
                <span>{last.text}.</span>
                <button onClick={undo} className={`${btnOutline} !px-3 !py-1.5`}><Undo2 className="w-4 h-4" /> Undo</button>
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={!!confirmMove}
        title="Move anyway?"
        message={confirmMove ? `${confirmMove.section} has ${Math.max(0, capacity - (counts[confirmMove.section] || 0))} free seat${Math.max(0, capacity - (counts[confirmMove.section] || 0)) === 1 ? '' : 's'}. ${confirmMove.p.overBy} student${confirmMove.p.overBy === 1 ? '' : 's'} will go over the limit of ${capacity}.` : ''}
        confirmLabel="Move anyway"
        onConfirm={() => { const c = confirmMove; setConfirmMove(null); if (c) run(c.p, c.section) }}
        onCancel={() => setConfirmMove(null)}
      />
    </ModalPortal>
  )
}
