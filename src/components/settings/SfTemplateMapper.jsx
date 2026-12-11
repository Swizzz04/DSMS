/**
 * SfTemplateMapper.jsx — ALMIRENE DX
 * Settings → Form Templates → Map fields. Shows the school's uploaded School Form template as a grid
 * and lets the Tech Admin place values on it: add a field from the form field library
 * (config/formFieldLibrary.js), then click its cell. For the learner
 * lists (boys, girls) they click the first and last row and each column. A sample preview shows the
 * template filled with made-up learners before saving. Every place can also be typed (keyboard users).
 *
 * Saved as `mapping` on the template (see src/utils/sfTemplateFill.js for its shape); a new upload
 * starts again from the ready-made mapping for the DepEd layout.
 *
 * Forms with daily attendance columns (SF2: `days` in SF_MAPPING_FIELDS) also get "Daily columns":
 * the row for the dates, the row for the weekday letters, the first and last day column, the marks
 * for absent and late, and (optional) the TOTAL per day rows for each list and for all learners.
 *
 * One-per-learner forms (`grid` in fields) also get a "Grades table": the row of each subject (the
 * subjects of the file's grade levels, passed in `subjects`, plus any typed in) and the columns for
 * each period, the final grade and the remarks.
 *
 * Custom forms (config/customForms.js) pass `fields` themselves and have no ready-made mapping:
 *   - a class list form has one list (Learners) or two (Boys, Girls);
 *   - a "one per learner" form has no list: class and learner values go in cells on the one sheet,
 *     which is copied for every learner when exported.
 */
import { useEffect, useMemo, useState } from 'react'
import { X, MousePointerClick, Eye, Grid3x3, RotateCcw, Save, AlertTriangle, Loader2, Trash2 } from 'lucide-react'
import { ModalPortal, ConfirmDialog } from '../UIComponents'
import GroupedSelect from '../GroupedSelect'
import { DEFAULT_SF_MAPPINGS, SF_MAPPING_FIELDS, DEFAULT_DAY_MARKS, sampleDataFor, sampleGradesFor } from '../../config/sfTemplateMappings'
import { FORM_FIELD_LIBRARY, GRADE_COLUMNS, formFieldLabel, formFieldGroups } from '../../config/formFieldLibrary'
import {
  loadExcelJS, base64ToBytes, pickSheet, sheetPreview, fillTemplateWorkbook,
  addressOf, numberToCol, parseAddress, colToNumber, mappingProblems,
} from '../../utils/sfTemplateFill'

const clone = (x) => JSON.parse(JSON.stringify(x || {}))

// Working copy: every list the form has, all sharing one set of columns
function startMapping(formId, saved, fields) {
  const base = clone(saved || DEFAULT_SF_MAPPINGS[formId] || {})
  base.cells = base.cells || {}
  if (!fields.days) delete base.days
  if (fields.perLearner) { base.perLearner = true; base.lists = []; return base }
  delete base.perLearner
  const columns = base.lists?.[0]?.columns || {}
  base.lists = fields.lists.map(l => {
    const had = (base.lists || []).find(x => x.key === l.key) || {}
    return { key: l.key, label: l.label, startRow: had.startRow || null, endRow: had.endRow || null, columns: { ...columns } }
  })
  return base
}

// Px width of an Excel column (its width is in characters)
const colPx = (w) => Math.max(26, Math.round((w || 9) * 7))

function SheetGrid({ preview, onPick, marks, picking }) {
  if (!preview) return null
  const { rows, colWidths, maxCol } = preview
  return (
    <table className="border-collapse text-[10px] leading-tight select-none" style={{ tableLayout: 'fixed' }}>
      <colgroup>
        <col style={{ width: 34 }} />
        {colWidths.map((w, i) => <col key={i} style={{ width: colPx(w) }} />)}
      </colgroup>
      <thead>
        <tr>
          <th className="sticky top-0 left-0 z-20 bg-[var(--color-bg-muted)] border border-[var(--color-border)]" />
          {Array.from({ length: maxCol }, (_, i) => {
            const c = i + 1, col = marks.cols.get(c)
            return (
              <th key={c} title={col ? col.join(', ') : undefined}
                className={`sticky top-0 z-10 border border-[var(--color-border)] font-semibold px-0.5 py-0.5 ${col ? 'bg-[var(--color-action)] text-[var(--color-action-contrast)]' : 'bg-[var(--color-bg-muted)] text-[var(--color-text-muted)]'}`}>
                {numberToCol(c)}
              </th>
            )
          })}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ r, cells }) => {
          const list = marks.rowList(r)
          return (
            <tr key={r}>
              <th className={`sticky left-0 z-10 border border-[var(--color-border)] font-medium text-right pr-1 ${list ? list.headClass : 'bg-[var(--color-bg-muted)] text-[var(--color-text-muted)]'}`}
                title={list ? `${list.label} rows` : undefined}>{r}</th>
              {cells.map(cell => {
                const key = `${r}:${cell.c}`
                const labels = marks.cells.get(key)
                return (
                  <td key={key} colSpan={cell.colSpan} rowSpan={cell.rowSpan}
                    onClick={() => onPick(r, cell.c)}
                    title={labels ? labels.join(', ') : (cell.text || addressOf(r, cell.c))}
                    className={`border border-[var(--color-border)] px-1 py-0.5 overflow-hidden whitespace-nowrap text-ellipsis align-middle
                      ${picking ? 'cursor-crosshair hover:outline hover:outline-2 hover:outline-[var(--color-action)]' : ''}
                      ${labels ? 'bg-[var(--color-action)] text-[var(--color-action-contrast)] font-semibold' : list ? list.cellClass : 'bg-[var(--color-bg-card)] text-[var(--color-text-primary)]'}
                      ${cell.bold && !labels ? 'font-bold' : ''}`}
                    style={{ textAlign: cell.align === 'center' || cell.align === 'right' ? cell.align : 'left', maxWidth: 0 }}>
                    {labels ? labels.join(' · ') : cell.text}
                  </td>
                )
              })}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

// One placeable value: its label, where it is (typed or picked), a button to pick it on the grid,
// and (for library fields) a button to take it off the form
function PlaceRow({ label, value, onType, active, onPick, onClear, onRemove, kind = 'cell' }) {
  const [draft, setDraft] = useState(value ?? '')
  useEffect(() => { setDraft(value ?? '') }, [value])
  const commit = () => {
    const v = String(draft).trim().toUpperCase()
    if (!v) { onClear(); return }
    const ok = kind === 'row' ? /^\d{1,5}$/.test(v) : kind === 'col' ? /^[A-Z]{1,3}$/.test(v) : !!parseAddress(v)
    if (ok) onType(kind === 'row' ? Number(v) : v)
    else setDraft(value ?? '')
  }
  return (
    <div className={`flex items-center gap-2 px-2 py-1.5 rounded-lg ${active ? 'bg-[var(--color-bg-muted)] ring-2 ring-[var(--color-action)]' : ''}`}>
      <span className="flex-1 min-w-0 text-xs text-[var(--color-text-secondary)] truncate">{label}</span>
      <input value={draft} onChange={e => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
        aria-label={`${label} — ${kind === 'row' ? 'row number' : kind === 'col' ? 'column letter' : 'cell'}`}
        placeholder="—" className="w-14 px-1.5 py-1 text-xs text-center font-mono rounded-md border border-[var(--color-border)] bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary" />
      <button type="button" onClick={onPick} aria-pressed={active}
        title={`Pick ${label} on the sheet`} aria-label={`Pick ${label} on the sheet`}
        className={`p-1.5 rounded-md transition ${active ? 'bg-[var(--color-action)] text-[var(--color-action-contrast)]' : 'text-[var(--color-text-muted)] hover:bg-[var(--color-bg-subtle)]'}`}>
        <MousePointerClick className="w-3.5 h-3.5" />
      </button>
      {onRemove && (
        <button type="button" onClick={onRemove} title={`Take ${label} off this form`} aria-label={`Take ${label} off this form`}
          className="p-1.5 rounded-md text-[var(--color-text-muted)] hover:text-[var(--color-error-text)] hover:bg-[var(--color-error-light)] transition">
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  )
}

// Library order, so placed fields keep a stable, familiar order
const LIBRARY_ORDER = new Map(FORM_FIELD_LIBRARY.map((f, i) => [f.key, i]))
const inLibraryOrder = (keys) => [...keys].sort((a, b) => (LIBRARY_ORDER.get(a) ?? 999) - (LIBRARY_ORDER.get(b) ?? 999))

// "Add a field" picker for one scope; choosing a field adds it and starts picking its place
function AddField({ scope, placed, onAdd, label }) {
  const groups = formFieldGroups(scope, placed)
  if (!groups.length) return null
  return (
    <div className="px-2 pt-1">
      <GroupedSelect hideAll value="all" placeholder={label} groups={groups} onChange={key => key && key !== 'all' && onAdd(key)} />
    </div>
  )
}

// A short mark typed for one status in the daily columns ('' = no mark)
function MarkInput({ label, value, onChange }) {
  return (
    <label className="flex items-center gap-2 px-2 py-1">
      <span className="flex-1 min-w-0 text-xs text-[var(--color-text-secondary)] truncate">{label}</span>
      <input value={value ?? ''} maxLength={3} onChange={e => onChange(e.target.value.trim())}
        aria-label={`Mark for ${label.toLowerCase()}`} placeholder="none"
        className="w-14 px-1.5 py-1 text-xs text-center font-mono rounded-md border border-[var(--color-border)] bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary" />
    </label>
  )
}

// A subject typed in by hand (one not in Subject Load, or before Subject Load is set up)
function AddSubject({ existing, onAdd }) {
  const [name, setName] = useState('')
  const add = () => {
    const sub = name.trim()
    if (!sub || existing.some(e => e.toLowerCase() === sub.toLowerCase())) return
    onAdd(sub); setName('')
  }
  return (
    <div className="flex items-center gap-1.5 px-2 py-1">
      <input value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add() }}
        placeholder="Add a subject…" aria-label="Add a subject"
        className="flex-1 min-w-0 px-2 py-1 text-xs rounded-md border border-[var(--color-border)] bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-primary" />
      <button type="button" onClick={add} className="px-2 py-1 text-xs font-medium rounded-md text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-subtle)] transition">Add</button>
    </div>
  )
}

const DAY_TARGETS = {
  dateRow:    { kind: 'row', label: 'Row for the dates' },
  weekdayRow: { kind: 'row', label: 'Row for the weekday letters' },
  firstCol:   { kind: 'col', label: 'First day column' },
  lastCol:    { kind: 'col', label: 'Last day column' },
}

const LIST_STYLE = [
  { headClass: 'bg-[var(--color-info-light)] text-[var(--color-info-text)]', cellClass: 'bg-[var(--color-info-light)] text-[var(--color-text-primary)]' },
  { headClass: 'bg-[var(--color-success-light)] text-[var(--color-success-text)]', cellClass: 'bg-[var(--color-success-light)] text-[var(--color-text-primary)]' },
]

export default function SfTemplateMapper({ open, formId, formLabel, template, onSave, onClose, fields: fieldsProp, subjects = [] }) {
  const fields = fieldsProp || SF_MAPPING_FIELDS[formId]
  const hasReadyMade = !!DEFAULT_SF_MAPPINGS[formId]
  const perLearner = !!fields?.perLearner
  // A saved mapping made for other settings (the form's kind changed since) is not reused
  const savedFits = (m) => !m || (!!m.perLearner === perLearner)
  // Keyed on the fields' content: a parent may pass a new but equal object on every render
  const fieldsKey = JSON.stringify(fields || null)
  const initial = useMemo(() => (fields ? startMapping(formId, savedFits(template?.mapping) ? template?.mapping : null, fields) : null), [formId, template, fieldsKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const [mapping, setMapping] = useState(initial)
  const [workbook, setWorkbook] = useState(null)
  const [ExcelJS, setExcelJS] = useState(null)
  const [error, setError] = useState('')
  const [target, setTarget] = useState(null)          // { type: 'cell'|'start'|'end'|'col', key }
  const [view, setView] = useState('map')              // 'map' | 'sample'
  const [samplePreview, setSamplePreview] = useState(null)
  const [confirm, setConfirm] = useState(null)         // 'reset' | 'discard'

  useEffect(() => { setMapping(initial); setTarget(null); setView('map') }, [initial])

  // Open the uploaded file once (ExcelJS loads only now)
  useEffect(() => {
    if (!open || !template?.fileData) return
    let alive = true
    setError(''); setWorkbook(null)
    ;(async () => {
      try {
        const X = await loadExcelJS()
        const wb = new X.Workbook()
        await wb.xlsx.load(base64ToBytes(template.fileData))
        if (alive) { setExcelJS(() => X); setWorkbook(wb) }
      } catch {
        if (alive) setError('This file could not be opened. Upload it again as an Excel workbook (.xlsx).')
      }
    })()
    return () => { alive = false }
  }, [open, template])

  const sheets = useMemo(() => (workbook?.worksheets || []).filter(w => w.state !== 'hidden' && w.state !== 'veryHidden').map(w => w.name), [workbook])
  const sheet = workbook ? pickSheet(workbook, mapping?.sheet) : null
  const preview = useMemo(() => (sheet ? sheetPreview(sheet) : null), [sheet])

  // The sample preview: the template filled with made-up learners, using the mapping as it stands
  useEffect(() => {
    if (view !== 'sample' || !template?.fileData || !ExcelJS || !mapping) return
    let alive = true
    setSamplePreview(null)
    const sample = sampleDataFor(FORM_FIELD_LIBRARY)
    // One per learner: the first made-up learner's copy is shown
    const grid = sampleGradesFor(Object.keys(mapping.grid?.rows || {}))
    const data = mapping.perLearner
      ? sample.lists.all.slice(0, 2).map(l => ({ sheetName: l.name, cells: { ...sample.cells, ...l }, grid }))
      : sample
    fillTemplateWorkbook(template.fileData, mapping, data, ExcelJS)
      .then(({ workbook: filled }) => { if (alive) setSamplePreview(sheetPreview(mapping.perLearner ? filled.worksheets[0] : pickSheet(filled, mapping.sheet))) })
      .catch(() => { if (alive) setError('The sample could not be filled with this mapping.') })
    return () => { alive = false }
  }, [view, template, ExcelJS, mapping])

  if (!open || !fields || !mapping) return null

  const columns = mapping.lists[0]?.columns || {}
  const problems = mappingProblems(mapping, fields)
  const changed = JSON.stringify(mapping) !== JSON.stringify(initial)

  // What the grid highlights
  const marks = (() => {
    const cells = new Map(), cols = new Map()
    for (const [key, address] of Object.entries(mapping.cells)) {
      const at = parseAddress(address)
      if (at) cells.set(`${at.row}:${at.col}`, [...(cells.get(`${at.row}:${at.col}`) || []), formFieldLabel(key)])
    }
    for (const [key, letter] of Object.entries(columns)) {
      const c = letter ? colToNumber(letter) : 0
      if (c) cols.set(c, [...(cols.get(c) || []), formFieldLabel(key)])
    }
    // Daily columns: every day column is marked, and the date and weekday cells above them
    const d = mapping.days
    const dFirst = d?.firstCol ? colToNumber(d.firstCol) : 0, dLast = d?.lastCol ? colToNumber(d.lastCol) : 0
    if (dFirst && dLast && dLast >= dFirst) {
      for (let c = dFirst; c <= dLast; c++) {
        cols.set(c, [...(cols.get(c) || []), 'Day'])
        if (d.dateRow)    cells.set(`${d.dateRow}:${c}`, ['Date'])
        if (d.weekdayRow) cells.set(`${d.weekdayRow}:${c}`, ['Day'])
        for (const row of Object.values(d.totalRows || {})) if (row) cells.set(`${row}:${c}`, ['Total'])
      }
    }
    // Grades table: each subject's cell in each placed column
    const g = mapping.grid
    if (g) {
      for (const [sub, row] of Object.entries(g.rows || {})) {
        if (!row) continue
        for (const col of GRADE_COLUMNS) {
          const c = g.columns?.[col.key] ? colToNumber(g.columns[col.key]) : 0
          if (c) cells.set(`${row}:${c}`, [`${sub} · ${col.key === 'final' ? 'Final' : col.key === 'remarks' ? 'Remarks' : col.key.toUpperCase()}`])
        }
      }
    }
    const ranges = mapping.lists.map((l, i) => ({ ...l, ...LIST_STYLE[i % LIST_STYLE.length] }))
    const rowList = (r) => ranges.find(l => l.startRow && l.endRow && r >= l.startRow && r <= l.endRow) || null
    return { cells, cols, rowList }
  })()

  const set = (fn) => setMapping(prev => { const next = clone(prev); fn(next); return next })
  // '' keeps a field on the form while its place is still to be picked; removing takes it off
  const setCell   = (key, v) => set(m => { m.cells[key] = v || '' })
  const removeCell = (key) => set(m => { delete m.cells[key] })
  const setRow    = (listKey, which, v) => set(m => { const l = m.lists.find(x => x.key === listKey); l[which] = v || null })
  const setColumn = (key, v) => set(m => { for (const l of m.lists) l.columns[key] = v || '' })
  const removeColumn = (key) => set(m => { for (const l of m.lists) delete l.columns[key] })
  const setDay    = (key, v) => set(m => { m.days = { ...(m.days || {}), [key]: v || (key.endsWith('Row') ? null : '') } })
  const addDays   = () => set(m => { m.days = { dateRow: null, weekdayRow: null, firstCol: '', lastCol: '', ...DEFAULT_DAY_MARKS } })
  const removeDays = () => set(m => { delete m.days })
  // Grades table: rows keyed by subject, columns by GRADE_COLUMNS key; an empty table is dropped
  const setGrid = (fn) => set(m => {
    m.grid = { rows: { ...(m.grid?.rows || {}) }, columns: { ...(m.grid?.columns || {}) } }
    fn(m.grid)
    for (const [k, v] of Object.entries(m.grid.rows)) if (v === undefined) delete m.grid.rows[k]
    for (const [k, v] of Object.entries(m.grid.columns)) if (!v) delete m.grid.columns[k]
    if (!Object.keys(m.grid.rows).length && !Object.keys(m.grid.columns).length) delete m.grid
  })
  const setGridRow = (sub, v) => setGrid(g => { g.rows[sub] = v || null })
  const removeGridRow = (sub) => setGrid(g => { g.rows[sub] = undefined })
  const setGridCol = (key, v) => setGrid(g => { g.columns[key] = v || '' })
  const gridSubjects = [...subjects, ...Object.keys(mapping.grid?.rows || {}).filter(s => !subjects.includes(s))]
  const setDayTotal = (key, v) => set(m => { m.days.totalRows = { ...(m.days.totalRows || {}), [key]: v || null } })
  // The lists' total rows, plus one for all learners when the form splits boys and girls
  const totalKeys = [...fields.lists.map(l => ({ key: l.key, label: l.label })), ...(fields.lists.length > 1 ? [{ key: 'all', label: 'Combined' }] : [])]

  const pick = (r, c) => {
    if (!target) return
    if (target.type === 'cell')  setCell(target.key, addressOf(r, c))
    if (target.type === 'start') setRow(target.key, 'startRow', r)
    if (target.type === 'end')   setRow(target.key, 'endRow', r)
    if (target.type === 'col')   setColumn(target.key, numberToCol(c))
    if (target.type === 'day')   setDay(target.key, DAY_TARGETS[target.key].kind === 'row' ? r : numberToCol(c))
    if (target.type === 'dayTotal') setDayTotal(target.key, r)
    if (target.type === 'gridRow') setGridRow(target.key, r)
    if (target.type === 'gridCol') setGridCol(target.key, numberToCol(c))
    setTarget(null)
  }
  const isActive = (type, key) => target?.type === type && target?.key === key
  const toggle = (type, key) => { setView('map'); setTarget(isActive(type, key) ? null : { type, key }) }

  const targetLabel = (() => {
    if (!target) return ''
    if (target.type === 'cell') return `the cell for ${formFieldLabel(target.key)}`
    if (target.type === 'col')  return `any cell in the ${formFieldLabel(target.key)} column`
    if (target.type === 'day')  return `any cell in the ${DAY_TARGETS[target.key].label.toLowerCase()}`
    if (target.type === 'gridRow') return `any cell in the ${target.key} row`
    if (target.type === 'gridCol') return `any cell in the ${GRADE_COLUMNS.find(c => c.key === target.key)?.label.toLowerCase()} column`
    if (target.type === 'dayTotal') return `any cell in the ${target.key === 'all' ? 'combined' : (fields.lists.find(l => l.key === target.key)?.label || '').toLowerCase()} total row`
    const list = fields.lists.find(l => l.key === target.key)?.label
    return `the ${target.type === 'start' ? 'first' : 'last'} ${list} row`
  })()

  const close = () => (changed ? setConfirm('discard') : onClose())
  // Fields added but never placed are dropped on save
  const placedOnly = (obj) => Object.fromEntries(Object.entries(obj || {}).filter(([, v]) => v))
  const save = () => {
    if (problems.length) return
    onSave({ ...mapping, cells: placedOnly(mapping.cells), lists: mapping.lists.map(({ label, ...l }) => ({ ...l, columns: placedOnly(l.columns) })) })
  }

  return (
    <ModalPortal onClose={close}>
      <div className="modal-backdrop">
        <div className="modal-panel flex flex-col" role="dialog" aria-modal="true" aria-label={`Map fields — ${formLabel}`}
          style={{ maxWidth: '82rem', width: '100%', height: 'min(92vh, 900px)' }}>
          {/* Header */}
          <div className="flex items-start justify-between gap-3 p-4 border-b border-[var(--color-border)]">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[var(--color-text-primary)]">Map fields — {formLabel}</h3>
              <p className="text-xs text-[var(--color-text-muted)] truncate">{template?.fileName} · choose a field, then click where it goes on the sheet</p>
            </div>
            <button type="button" onClick={close} aria-label="Close" className="p-1.5 rounded-lg hover:bg-[var(--color-bg-subtle)] transition"><X className="w-4 h-4 text-[var(--color-text-muted)]" /></button>
          </div>

          <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
            {/* Fields */}
            <div className="lg:w-80 shrink-0 border-b lg:border-b-0 lg:border-r border-[var(--color-border)] overflow-y-auto p-3 space-y-4 max-h-[38vh] lg:max-h-none">
              {sheets.length > 1 && (
                <div>
                  <p className="form-label mb-1">Sheet to fill</p>
                  <GroupedSelect hideAll value={sheet?.name} onChange={v => set(m => { m.sheet = v })} options={sheets.map(n => ({ value: n, label: n }))} />
                  {!perLearner && (
                    <label className="mt-2 flex items-start gap-2 px-1 text-xs text-[var(--color-text-secondary)] cursor-pointer">
                      <input type="checkbox" className="mt-0.5 w-4 h-4 accent-[var(--color-action)]" checked={!!mapping.keepOtherSheets}
                        onChange={e => set(m => { if (e.target.checked) m.keepOtherSheets = true; else delete m.keepOtherSheets })} />
                      <span>Keep the other sheets in the exported file</span>
                    </label>
                  )}
                  <p className="mt-1 px-1 text-[10px] text-[var(--color-text-muted)] leading-snug">
                    {perLearner || !mapping.keepOtherSheets
                      ? 'Only this sheet is exported. Values it pulled from the other sheets are left empty: place a field over any you want filled.'
                      : 'The whole workbook is exported; only this sheet is filled.'}
                  </p>
                </div>
              )}
              <section>
                <p className="form-label mb-1">{perLearner ? "Values on each learner's sheet" : 'Header values'}</p>
                {inLibraryOrder(Object.keys(mapping.cells)).map(key => (
                  <PlaceRow key={key} label={formFieldLabel(key)} value={mapping.cells[key]} active={isActive('cell', key)}
                    onPick={() => toggle('cell', key)} onType={v => setCell(key, v)} onClear={() => setCell(key, '')} onRemove={() => removeCell(key)} />
                ))}
                <AddField scope="header" placed={Object.keys(mapping.cells)} label={perLearner ? 'Add a school or class value…' : 'Add a header value…'}
                  onAdd={key => { setCell(key, ''); setView('map'); setTarget({ type: 'cell', key }) }} />
                {perLearner && (
                  <AddField scope="learner" placed={Object.keys(mapping.cells)} label="Add a learner value…"
                    onAdd={key => { setCell(key, ''); setView('map'); setTarget({ type: 'cell', key }) }} />
                )}
              </section>
              {mapping.lists.map((l, i) => (
                <section key={l.key}>
                  <p className="form-label mb-1 flex items-center gap-1.5">
                    <span className={`inline-block w-2.5 h-2.5 rounded-sm ${LIST_STYLE[i % LIST_STYLE.length].headClass}`} /> {l.label} rows
                  </p>
                  <PlaceRow kind="row" label="First row" value={l.startRow} active={isActive('start', l.key)}
                    onPick={() => toggle('start', l.key)} onType={v => setRow(l.key, 'startRow', v)} onClear={() => setRow(l.key, 'startRow', null)} />
                  <PlaceRow kind="row" label="Last row" value={l.endRow} active={isActive('end', l.key)}
                    onPick={() => toggle('end', l.key)} onType={v => setRow(l.key, 'endRow', v)} onClear={() => setRow(l.key, 'endRow', null)} />
                </section>
              ))}
              {!perLearner && <section>
                <p className="form-label mb-1">Columns ({fields.lists.map(l => l.label).join(' and ')})</p>
                {inLibraryOrder(Object.keys(columns)).map(key => (
                  <PlaceRow key={key} kind="col" label={formFieldLabel(key)} value={columns[key]} active={isActive('col', key)}
                    onPick={() => toggle('col', key)} onType={v => setColumn(key, v)} onClear={() => setColumn(key, '')} onRemove={() => removeColumn(key)} />
                ))}
                <AddField scope="learner" placed={Object.keys(columns)} label="Add a column…"
                  onAdd={key => { setColumn(key, ''); setView('map'); setTarget({ type: 'col', key }) }} />
              </section>}
              {fields.grid && perLearner && <section>
                <p className="form-label mb-1">Grades table</p>
                <p className="px-2 mb-1 text-[10px] text-[var(--color-text-muted)] leading-snug">
                  Click the row of each subject, then the column of each period. Subjects come from Subject Load for this file's grade levels.
                </p>
                {gridSubjects.length === 0 && (
                  <p className="px-2 text-[11px] text-[var(--color-text-muted)]">No subjects in Subject Load for these grade levels yet. Type a subject's name below.</p>
                )}
                {gridSubjects.map(sub => (
                  <PlaceRow key={sub} kind="row" label={sub} value={mapping.grid?.rows?.[sub]}
                    active={isActive('gridRow', sub)} onPick={() => toggle('gridRow', sub)}
                    onType={v => setGridRow(sub, v)} onClear={() => setGridRow(sub, null)}
                    onRemove={subjects.includes(sub) ? undefined : () => removeGridRow(sub)} />
                ))}
                <AddSubject existing={gridSubjects} onAdd={sub => { setGridRow(sub, null); setView('map'); setTarget({ type: 'gridRow', key: sub }) }} />
                <p className="form-label mt-2 mb-1">Columns</p>
                {GRADE_COLUMNS.map(c => (
                  <PlaceRow key={c.key} kind="col" label={c.label} value={mapping.grid?.columns?.[c.key]}
                    active={isActive('gridCol', c.key)} onPick={() => toggle('gridCol', c.key)}
                    onType={v => setGridCol(c.key, v)} onClear={() => setGridCol(c.key, '')} />
                ))}
              </section>}
              {fields.days && !perLearner && <section>
                <p className="form-label mb-1">Daily columns</p>
                {mapping.days ? (<>
                  {Object.entries(DAY_TARGETS).map(([key, t]) => (
                    <PlaceRow key={key} kind={t.kind} label={t.label} value={mapping.days[key]} active={isActive('day', key)}
                      onPick={() => toggle('day', key)} onType={v => setDay(key, v)} onClear={() => setDay(key, '')} />
                  ))}
                  <MarkInput label="Absent" value={mapping.days.absentMark} onChange={v => setDay('absentMark', v)} />
                  <MarkInput label="Late" value={mapping.days.lateMark} onChange={v => setDay('lateMark', v)} />
                  <p className="form-label mt-2 mb-1">Learners present per day (optional)</p>
                  {totalKeys.map(t => (
                    <PlaceRow key={t.key} kind="row" label={`${t.label} total row`} value={mapping.days.totalRows?.[t.key]}
                      active={isActive('dayTotal', t.key)} onPick={() => toggle('dayTotal', t.key)}
                      onType={v => setDayTotal(t.key, v)} onClear={() => setDayTotal(t.key, null)} />
                  ))}
                  <p className="px-2 text-[10px] text-[var(--color-text-muted)] leading-snug">
                    Monday to Friday of the month, plus any Saturday attendance was taken. Present is left blank; a
                    total row counts the learners present each day (late counts as present).
                  </p>
                  <button type="button" onClick={removeDays}
                    className="mt-1 px-2 py-1 text-xs rounded-md text-[var(--color-text-muted)] hover:text-[var(--color-error-text)] hover:bg-[var(--color-error-light)] transition flex items-center gap-1.5">
                    <Trash2 className="w-3.5 h-3.5" /> Don't fill daily columns
                  </button>
                </>) : (
                  <button type="button" onClick={() => { addDays(); setView('map'); setTarget({ type: 'day', key: 'dateRow' }) }}
                    className="px-2 py-1.5 text-xs font-medium rounded-md text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-subtle)] transition">
                    + Fill daily columns
                  </button>
                )}
              </section>}
              <p className="text-[10px] text-[var(--color-text-muted)] leading-snug">
                {perLearner
                  ? "When exported, this sheet is copied once for every learner in the section and each copy is named after the learner. Values left out are not filled."
                  : 'When a class has more learners than the rows here, rows are added inside the list, styled like it. Values left out are not filled.'}
              </p>
            </div>

            {/* Sheet */}
            <div className="flex-1 min-w-0 min-h-0 flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[var(--color-border)]">
                <div className="flex rounded-lg border border-[var(--color-border)] overflow-hidden text-xs font-medium" role="tablist">
                  <button type="button" role="tab" aria-selected={view === 'map'} onClick={() => setView('map')}
                    className={`px-3 py-1.5 flex items-center gap-1.5 ${view === 'map' ? 'bg-[var(--color-action)] text-[var(--color-action-contrast)]' : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-subtle)]'}`}>
                    <Grid3x3 className="w-3.5 h-3.5" /> Map
                  </button>
                  <button type="button" role="tab" aria-selected={view === 'sample'} onClick={() => { setTarget(null); setView('sample') }}
                    className={`px-3 py-1.5 flex items-center gap-1.5 ${view === 'sample' ? 'bg-[var(--color-action)] text-[var(--color-action-contrast)]' : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-subtle)]'}`}>
                    <Eye className="w-3.5 h-3.5" /> Sample preview
                  </button>
                </div>
                <p className="text-xs text-[var(--color-text-muted)]" role="status">
                  {view === 'sample' ? 'Made-up learners, filled with this mapping.' : target ? <>Click <strong className="text-[var(--color-text-primary)]">{targetLabel}</strong>.</> : 'Choose a field on the left to place it.'}
                </p>
              </div>
              <div className="flex-1 min-h-0 overflow-auto bg-[var(--color-bg-subtle)]">
                {error ? (
                  <p className="m-4 text-sm text-[var(--color-error-text)] flex items-center gap-2"><AlertTriangle className="w-4 h-4" /> {error}</p>
                ) : !workbook || (view === 'sample' && !samplePreview) ? (
                  <p className="m-4 text-sm text-[var(--color-text-muted)] flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Opening the template…</p>
                ) : view === 'sample' ? (
                  <SheetGrid preview={samplePreview} onPick={() => {}} marks={{ cells: new Map(), cols: new Map(), rowList: () => null }} />
                ) : (
                  <SheetGrid preview={preview} onPick={pick} marks={marks} picking={!!target} />
                )}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 p-3 border-t border-[var(--color-border)]">
            <div className="flex-1 min-w-0">
              {problems.length > 0 && (
                <p className="text-xs text-[var(--color-error-text)] flex items-start gap-1.5" role="alert">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" /> {problems.join(' ')}
                </p>
              )}
            </div>
            {hasReadyMade && (
              <button type="button" onClick={() => setConfirm('reset')} className="px-3 py-2 text-xs font-medium rounded-lg text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-subtle)] flex items-center gap-1.5">
                <RotateCcw className="w-3.5 h-3.5" /> Use ready-made mapping
              </button>
            )}
            <button type="button" onClick={close} className="btn-cancel sm:flex-none">Cancel</button>
            <button type="button" onClick={save} disabled={problems.length > 0} className="btn-action sm:flex-none flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:pointer-events-none">
              <Save className="w-4 h-4" /> Save mapping
            </button>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirm === 'reset'}
        title="Use the ready-made mapping?"
        message={`Every field goes back to where it sits on the DepEd ${formLabel} layout. Nothing is saved until you click Save mapping.`}
        confirmLabel="Use ready-made"
        onConfirm={() => { setMapping(startMapping(formId, null, fields)); setConfirm(null) }}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'discard'}
        title="Discard your changes?"
        message="The fields you placed since opening this are not saved."
        confirmLabel="Discard"
        onConfirm={() => { setConfirm(null); onClose() }}
        onCancel={() => setConfirm(null)}
      />
    </ModalPortal>
  )
}
