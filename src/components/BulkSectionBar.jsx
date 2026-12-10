/**
 * BulkSectionBar.jsx — "N selected · Move to section [▼] · Move" for the learners ticked on the Students list.
 *
 * Same rules as Section Assign (utils/sectionAssign.js planMove, utils/sectionCapacity.js):
 *   - free seats are filled first; going over the limit asks "Move anyway?" (Tech Admin, Registrars)
 *     or is blocked (everyone else);
 *   - one class at a time (campus + level + school year), because section names belong to a level.
 * The last move can be undone from the bar.
 *
 * The page owns the data and passes the same getOptions / getCapacity / getCounts / onApply it gives
 * SectionAssignModal. This file only shows the rules.
 */
import { useState, useEffect, useRef } from 'react'
import { X, Undo2, ArrowRightLeft } from 'lucide-react'
import { ConfirmDialog } from './UIComponents'
import GroupedSelect from './GroupedSelect'
import { planMove } from '../utils/sectionAssign'
import { sectionStatuses, OVERRIDE_ROLES } from '../utils/sectionCapacity'

const NO_SECTION = '__none__'
const classOf = (s) => `${s.academic.campus}||${s.academic.gradeLevel}||${s.academic.schoolYear}`
const flat = (s) => ({ id: s.id, lastName: s.personal.lastName, firstName: s.personal.firstName, section: s.academic.section || '' })
const plural = (n, word = 'learner') => `${n} ${word}${n === 1 ? '' : 's'}`

export default function BulkSectionBar({ selected, role, getOptions, getCapacity, getCounts, onApply, onClear, addToast }) {
  const [target, setTarget] = useState('all')        // 'all' = nothing chosen yet
  const [confirm, setConfirm] = useState(null)       // { p, section } while "Move anyway?" is open
  const [last, setLast] = useState(null)             // { text, prev } for Undo
  const barRef = useRef(null)

  const list = selected || []
  const oneClass = list.length > 0 && new Set(list.map(classOf)).size === 1
  const sample = oneClass ? list[0] : null
  const names = sample ? getOptions(sample) : []
  const capacity = sample ? getCapacity(sample) : 0
  const counts = sample ? getCounts(sample) : {}
  const canOverride = OVERRIDE_ROLES.includes(role)
  const statuses = sectionStatuses(names, counts, capacity, '')

  // A new class picked → the old target may not exist in it
  const classKey = sample ? classOf(sample) : ''
  useEffect(() => { setTarget('all') }, [classKey])

  const run = (p, section) => {
    if (p.moves.length === 0) {
      addToast?.(p.blocked.length ? `${section} is full. Nothing was moved.` : 'Nothing to move. They are already there.', p.blocked.length ? 'error' : 'info')
      return
    }
    const where = section || 'no section'
    const prev = onApply(p.moves)
    setLast({ text: `${plural(p.moves.length)} moved to ${where}`, prev })
    addToast?.(
      p.blocked.length
        ? `${p.moves.length} moved to ${where}. ${p.blocked.length} not moved because ${section} is full.`
        : `${plural(p.moves.length)} ${section ? `moved to ${section}` : 'set to no section'}`,
      p.blocked.length ? 'warning' : 'success')
    setTarget('all')
    onClear()
  }

  const move = () => {
    if (!oneClass || target === 'all') return
    const section = target === NO_SECTION ? '' : target
    const p = planMove({ students: list.map(flat), section, counts, capacity, role })
    if (p.needsConfirm) return setConfirm({ p, section })
    run(p, section)
  }

  const undo = () => {
    if (!last) return
    onApply(last.prev)
    addToast?.('Last move undone', 'success')
    setLast(null)
  }

  // While the bar shows, lift toasts above it (UIComponents ToastContainer reads --toast-lift)
  const showing = list.length > 0 || !!last
  useEffect(() => {
    const root = document.documentElement
    const el = barRef.current
    if (!showing || !el) { root.style.removeProperty('--toast-lift'); return }
    const set = () => root.style.setProperty('--toast-lift', `${el.offsetHeight + 12}px`)
    set()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(set) : null
    ro?.observe(el)
    return () => { ro?.disconnect(); root.style.removeProperty('--toast-lift') }
  }, [showing])

  if (!showing) return null

  const options = [
    ...statuses.map(x => ({
      value: x.name,
      label: `${x.name} · ${x.count}/${x.capacity}${x.full ? ' · Full' : ''}`,
      disabled: x.full && !canOverride,
    })),
    { value: NO_SECTION, label: 'No section' },
  ]

  return (
    <>
      <div ref={barRef} role="region" aria-label="Move selected learners"
        className="sticky bottom-3 z-20 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] shadow-[var(--shadow-modal)] px-3 py-3 sm:px-4 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
        {list.length > 0 ? (
          <>
            <div className="flex items-center justify-between gap-2 sm:justify-start">
              <span className="text-sm font-semibold text-[var(--color-text-primary)]" aria-live="polite">{list.length} selected</span>
              <button onClick={onClear} className="icon-btn-ghost" aria-label="Clear selection" title="Clear selection"><X className="w-4 h-4" /></button>
            </div>
            {oneClass ? (
              <>
                <div className="flex-1 min-w-0 sm:max-w-xs">
                  <GroupedSelect value={target} onChange={setTarget} allLabel="Move to section…" options={options} />
                </div>
                <button onClick={move} disabled={target === 'all'}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg transition bg-[var(--color-action)] text-[var(--color-action-contrast)] hover:bg-[var(--color-action-hover)] disabled:opacity-40 disabled:cursor-not-allowed">
                  <ArrowRightLeft className="w-4 h-4" /> Move
                </button>
              </>
            ) : (
              <p className="flex-1 text-xs text-[var(--color-text-muted)]">
                Sections belong to one grade level. Tick learners of one level, campus and school year to move them together.
              </p>
            )}
          </>
        ) : null}
        {last && (
          <div className={`flex items-center gap-2 text-xs text-[var(--color-text-secondary)] ${list.length > 0 ? 'sm:ml-auto sm:pl-3 sm:border-l sm:border-[var(--color-border)]' : 'flex-1 justify-between'}`}>
            <span>{last.text}</span>
            <span className="flex items-center gap-1">
              <button onClick={undo} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] text-[var(--color-text-primary)] hover:bg-[var(--color-bg-subtle)] font-semibold">
                <Undo2 className="w-3.5 h-3.5" /> Undo
              </button>
              {list.length === 0 && (
                <button onClick={() => setLast(null)} className="icon-btn-ghost" aria-label="Dismiss" title="Dismiss"><X className="w-4 h-4" /></button>
              )}
            </span>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={!!confirm}
        title="Move anyway?"
        message={confirm ? `${confirm.section} has ${Math.max(0, capacity - (counts[confirm.section] || 0))} free seat(s). Moving ${plural(confirm.p.moves.length)} puts it ${confirm.p.overBy} over the limit of ${capacity}.` : ''}
        confirmLabel="Move anyway"
        onConfirm={() => { const c = confirm; setConfirm(null); if (c) run(c.p, c.section) }}
        onCancel={() => setConfirm(null)}
      />
    </>
  )
}
