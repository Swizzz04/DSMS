// sfTemplateFill.js — ALMIRENE DX
// Fills a school's own Excel template for a School Form (SF2, SF5, SF9 …) from a mapping, keeping the
// template's formatting: borders, fonts, shading, merged cells, column widths, page setup and pictures.
// (ExcelJS keeps those; the old SheetJS export dropped them. Drawn shapes such as arrows are not kept.)
//
// A mapping says where each value goes:
//   {
//     sheet: 'Sheet1',                                   // optional; the first visible sheet otherwise
//     keepOtherSheets: false,                            // optional; other sheets are left out unless true
//     cells: { schoolId: 'C6', schoolYear: 'I6', … },    // one value per cell (the top-left cell of a merged box)
//     lists: [                                           // learner lists, e.g. boys and girls on SF2/SF5
//       { key: 'male', startRow: 13, endRow: 33, columns: { name: 'B', totalAbsent: 'AC' } },
//     ],
//     grid:  { rows: { Filipino: 32, … }, columns: { t1: 'F', t2: 'G', t3: 'H', final: 'I' } },  // SF9 grades
//     days:  { dateRow: 11, weekdayRow: 12, firstCol: 'D', lastCol: 'AB',                       // SF2 daily columns
//              absentMark: 'x', lateMark: 'L',
//              totalRows: { male: 34, female: 60, all: 61 } },     // optional: learners present each day
//   }
// and the data has the same shape: { cells: {…}, lists: { male: [ {name, …} ] }, grid: { Filipino: { t1: 85 } },
//   days: ['2026-06-01', …] }. With `days`, each learner row's `attendance` ({ 'YYYY-MM-DD': status })
// puts a mark in that day's column; present is left blank, as on the DepEd form. A total row gets, under
// each day, how many learners of that list were present (late counts as present); a day nobody was
// marked on (a holiday) is left blank.
//
// When a list has more learners than the template's rows, rows are added inside the list, styled like
// its rows, so everyone fits and everything below moves down. One sheet can also be copied once per
// learner (SF9 report cards). Plain .js so it can be unit-tested; ExcelJS is passed in or loaded on demand.

/** The only template format this accepts. */
export const SF_TEMPLATE_EXTENSION = '.xlsx'

/** Why an uploaded file can't be used as a template, or null when it can. */
export function templateFileProblem(file) {
  const name = String(file?.name || '').toLowerCase()
  if (name.endsWith('.xls')) {
    return 'This is the old Excel format (.xls). Open it in Excel, choose File → Save As → Excel Workbook (.xlsx), then upload that file.'
  }
  if (!name.endsWith('.xlsx')) return 'Upload an Excel workbook (.xlsx).'
  return null
}

/** ExcelJS, loaded only when a form is exported (it is a large library). */
export async function loadExcelJS() {
  const m = await import('exceljs')
  return m.default || m
}

/** 'data:…;base64,AAAA' (or plain base64) → bytes */
export function base64ToBytes(data) {
  const b64 = String(data || '').split(',').pop()
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

// ── Cell addresses ───────────────────────────────────────────────────────────

/** 'A' → 1, 'AC' → 29 */
export function colToNumber(col) {
  let n = 0
  for (const ch of String(col).toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n
}

/** 'AC13' → { col: 29, row: 13 }; null if it isn't a cell address */
export function parseAddress(address) {
  const m = /^([A-Za-z]{1,3})(\d{1,7})$/.exec(String(address || '').trim())
  return m ? { col: colToNumber(m[1]), row: Number(m[2]) } : null
}

/** 1 → 'A', 29 → 'AC' */
export function numberToCol(n) {
  let s = ''
  for (let x = Number(n); x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s
  return s
}

/** (13, 29) → 'AC13' */
export function addressOf(row, col) {
  return `${numberToCol(col)}${row}`
}

/** The sheet the mapping names, or the first visible sheet. */
export function pickSheet(wb, name) {
  return (name && wb.getWorksheet(name)) || wb.worksheets.find(ws => ws.state !== 'hidden' && ws.state !== 'veryHidden') || wb.worksheets[0]
}

/** Write one value, keeping the cell's style. Writing into a merged box writes into its top-left cell. */
export function writeCell(ws, row, col, value) {
  if (value === undefined) return
  let cell = ws.getCell(row, col)
  if (cell.isMerged && cell.master && cell.master !== cell) cell = cell.master
  cell.value = value === null || value === '' ? null : value
}

/** Fill the single-value cells: { field: 'C6' } with { field: value }. */
export function fillCells(ws, cellMap = {}, values = {}) {
  for (const [field, address] of Object.entries(cellMap)) {
    const at = parseAddress(address)
    if (at && field in values) writeCell(ws, at.row, at.col, values[field])
  }
}

// ── Adding rows ──────────────────────────────────────────────────────────────

/**
 * Add `count` rows inside a list whose last row is `lastRow`. The new rows copy the row above the last
 * one (a middle row), so the list's last row keeps its closing border. Everything below moves down.
 * ExcelJS copies the cells and styles; the row's merged boxes (name B:C, remarks AE:AJ …) are re-made here.
 * `listCols` = [first, last] column of the list: text outside it is not copied, because other tables
 * can share the list's rows (SF5's summary table) and their labels must not repeat.
 */
export function insertRowsInList(ws, startRow, lastRow, count, listCols = null) {
  if (count <= 0) return 0
  const src = lastRow > startRow ? lastRow - 1 : lastRow
  const rowMerges = Object.values(ws._merges).map(m => m.model).filter(m => m.top === src && m.bottom === src)
  ws.duplicateRow(src, count, true)
  for (let i = 1; i <= count; i++) {
    for (const m of rowMerges) {
      const master = ws.getCell(src + i, m.left)
      // mark the box's other cells as merged into the first one; `true` keeps each cell's own borders
      for (let c = m.left + 1; c <= m.right; c++) ws.getCell(src + i, c).merge(master, true)
    }
    if (listCols) {
      ws.getRow(src + i).eachCell({ includeEmpty: false }, cell => {
        const col = Number(cell.col)
        if ((col < listCols[0] || col > listCols[1]) && !cell.isMerged) cell.value = null
      })
    }
  }
  return count
}

/** The first and last column a list uses on `row`, counting merged boxes (name B:E reaches E). */
function listColumnSpan(ws, row, colNumbers) {
  let lo = Math.min(...colNumbers), hi = Math.max(...colNumbers)
  for (const m of Object.values(ws._merges).map(x => x.model)) {
    if (m.top <= row && m.bottom >= row && colNumbers.includes(m.left)) hi = Math.max(hi, m.right)
  }
  return [lo, hi]
}

// ── Daily columns (SF2) ──────────────────────────────────────────────────────

/** The weekday letters the DepEd SF2 uses (Sunday is never a school day there). */
const WEEKDAY_LETTERS = ['SU', 'M', 'T', 'W', 'TH', 'F', 'S']

/** 'YYYY-MM-DD' → 'M', 'T', 'W', 'TH', 'F', 'S' ('' if not a date). Read as a calendar date, no time zone. */
export function weekdayLetter(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ''))
  return m ? WEEKDAY_LETTERS[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()] : ''
}

/**
 * The mapping's daily columns ready to fill, or null when the mapping has none or no dates were given:
 * { first, last, dates } with the column numbers and the dates that fit (extra dates are left out).
 */
export function dayColumns(daysMap, dates) {
  if (!daysMap?.firstCol || !daysMap?.lastCol || !Array.isArray(dates)) return null
  const first = colToNumber(daysMap.firstCol), last = colToNumber(daysMap.lastCol)
  if (!first || !last || last < first) return null
  return { ...daysMap, first, last, dates: dates.slice(0, last - first + 1) }
}

/** How many dates don't fit the mapping's daily columns (0 when they all fit, or there are none). */
export function daysLeftOut(daysMap, dates) {
  const d = dayColumns(daysMap, dates)
  return d ? dates.length - d.dates.length : 0
}

/** The mark for one day's status: absent and late get a mark; present stays blank. */
export function dayMark(daysMap, status) {
  const marks = {
    absent: daysMap?.absentMark ?? 'x',
    late:   daysMap?.lateMark   ?? 'L',
  }
  return marks[status] || null
}

/**
 * Learners present on each day of `days.dates` (late counts as present), for one list of learner rows.
 * A day on which none of them has a record is '' (no class, or attendance not taken).
 */
export function presentPerDay(dates, rows = []) {
  return dates.map(date => {
    const statuses = rows.map(r => r?.attendance?.[date]).filter(Boolean)
    return statuses.length ? statuses.filter(s => s === 'present' || s === 'late').length : ''
  })
}

/**
 * Write the TOTAL per day rows. `shiftOf(row)` gives how far rows added to the lists moved that row down.
 * `lists` = the learner rows by list key ('male', 'female', 'all').
 */
export function fillDayTotals(ws, days, lists, shiftOf = () => 0) {
  for (const [key, row] of Object.entries(days.totalRows || {})) {
    if (!row) continue
    const r = Number(row) + shiftOf(Number(row))
    const counts = presentPerDay(days.dates, lists?.[key] || [])
    for (let c = days.first; c <= days.last; c++) {
      const i = c - days.first
      writeCell(ws, r, c, i < counts.length && counts[i] !== '' ? counts[i] : null)
    }
  }
}

/** Day numbers and weekday letters over the daily columns; columns with no school day are emptied. */
export function fillDayHeader(ws, days) {
  for (let c = days.first; c <= days.last; c++) {
    const date = days.dates[c - days.first]
    if (days.dateRow)    writeCell(ws, Number(days.dateRow), c, date ? Number(date.slice(8, 10)) : null)
    if (days.weekdayRow) writeCell(ws, Number(days.weekdayRow), c, date ? weekdayLetter(date) : null)
  }
}

/**
 * Fill one learner list. Clears the list's own rows first (a template may hold sample names), adds rows
 * when there are more learners than rows, and returns how many rows were added. With `days`
 * (from dayColumns), each row also gets its marks in the daily columns.
 */
export function fillList(ws, list, rows = [], days = null) {
  const { startRow, endRow, columns = {} } = list
  if (!startRow || !endRow || endRow < startRow) return 0
  const capacity = endRow - startRow + 1
  const cols = Object.entries(columns).map(([field, col]) => [field, colToNumber(col)])
  const spanCols = [...cols.map(([, c]) => c), ...(days ? [days.first, days.last] : [])]
  const span = spanCols.length ? listColumnSpan(ws, startRow, spanCols) : null
  const added = insertRowsInList(ws, startRow, endRow, Math.max(0, rows.length - capacity), span)
  const last = endRow + added
  for (let r = startRow; r <= last; r++) {
    const item = rows[r - startRow]
    for (const [field, c] of cols) writeCell(ws, r, c, item ? (item[field] ?? null) : null)
    if (days) {
      for (let c = days.first; c <= days.last; c++) {
        const date = days.dates[c - days.first]
        writeCell(ws, r, c, item && date ? dayMark(days, item.attendance?.[date]) : null)
      }
    }
  }
  return added
}

/** Fill a grade grid: rows per learning area, columns per term (SF9). */
export function fillGrid(ws, grid, values = {}) {
  if (!grid?.rows || !grid?.columns) return
  const norm = (s) => String(s || '').trim().toLowerCase()
  const byName = Object.fromEntries(Object.entries(values).map(([k, v]) => [norm(k), v]))
  for (const [area, row] of Object.entries(grid.rows)) {
    if (!Number(row)) continue                       // a subject added but not placed yet
    const v = byName[norm(area)] || {}
    for (const [field, col] of Object.entries(grid.columns)) {
      const c = colToNumber(col)
      if (c) writeCell(ws, Number(row), c, v[field] ?? null)
    }
  }
}

/**
 * Fill one sheet from a mapping. Single cells first; then the lists from the bottom up, so rows added
 * to a list never move a list that is still to be filled (and filled cells move with their rows).
 */
export function fillSheet(ws, mapping, data) {
  fillCells(ws, mapping.cells, data.cells)
  fillGrid(ws, mapping.grid, data.grid)
  const days = dayColumns(mapping.days, data.days)
  if (days) fillDayHeader(ws, days)
  let added = 0
  const addedTo = []                                   // [{ endRow, count }] per list, as mapped
  const lists = [...(mapping.lists || [])].sort((a, b) => b.startRow - a.startRow)
  for (const list of lists) {
    const n = fillList(ws, list, data.lists?.[list.key] || [], days)
    addedTo.push({ endRow: list.endRow, count: n })
    added += n
  }
  // A total row moves down by the rows added to every list above it
  if (days) fillDayTotals(ws, days, data.lists, (row) => addedTo.filter(l => l.endRow < row).reduce((a, l) => a + l.count, 0))
  return added
}

// ── One sheet per learner (SF9) ──────────────────────────────────────────────

const FORMULA_KEYS = ['formula', 'sharedFormula', 'result', 'shareType', 'ref', 'value']

/**
 * A copy of `src` named `name`: same cells, styles, merged boxes, widths, page setup and pictures.
 * The template's formulas are emptied (they look learners up on sheets that are left out) and its
 * drop-down lists are removed; ALMIRENE writes the values itself.
 */
export function copySheet(ExcelJS, wb, src, name) {
  const base = src.model
  for (const row of base.rows) {
    for (const c of row.cells) {
      if (c.formula || c.sharedFormula || c.type === ExcelJS.ValueType.Formula) {
        for (const k of FORMULA_KEYS) delete c[k]
        c.type = ExcelJS.ValueType.Null
      }
    }
  }
  const ws = wb.addWorksheet(name)
  const m = structuredClone({ ...base, media: [] })
  // the model names merged boxes `merges` when read but `mergeCells` when set
  ws.model = { ...m, name: ws.name, id: ws.id, mergeCells: m.merges, dataValidations: {} }
  for (const im of src.getImages()) {
    const { tl, br, ext, editAs } = im.range
    ws.addImage(im.imageId, br ? { tl, br, editAs } : { tl, ext, editAs })
  }
  return ws
}

/** A sheet name Excel accepts: no []:*?/\, at most 31 characters, unique in the workbook. */
export function safeSheetName(wb, wanted) {
  const clean = String(wanted || 'Sheet').replace(/[[\]:*?/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Sheet'
  let name = clean, n = 2
  while (wb.getWorksheet(name)) name = `${clean.slice(0, 31 - String(n).length - 1)} ${n++}`
  return name
}

/**
 * One copy of the mapped sheet per learner, each filled with that learner's data; every other sheet
 * of the template is left out. `learners` = [{ sheetName, cells, grid, lists }].
 */
export function fillPerLearner(ExcelJS, wb, mapping, learners) {
  const src = pickSheet(wb, mapping.sheet)
  const keep = new Set()
  for (const learner of learners) {
    const ws = copySheet(ExcelJS, wb, src, safeSheetName(wb, learner.sheetName))
    fillSheet(ws, mapping, learner)
    keep.add(ws.id)
  }
  for (const ws of [...wb.worksheets]) if (!keep.has(ws.id)) wb.removeWorksheet(ws.id)
  return learners.length
}

// ── Leaving the other sheets out ─────────────────────────────────────────────

/** Does a formula or drop-down list read another sheet? ('INPUT DATA'!B5, Sheet2!A1:A9) */
const readsOtherSheet = (text) => /!/.test(String(text || ''))

/**
 * Keep only `ws` in the workbook. Its formulas that read other sheets are emptied (those sheets are
 * gone, and they would show the template's own sample data), the same as a per-learner copy; its own
 * formulas (a SUM of its cells) stay. Drop-down lists and names that point at other sheets go too,
 * so Excel opens the file without a repair warning.
 */
export function keepOnlySheet(wb, ws) {
  ws.eachRow({ includeEmpty: false }, row => row.eachCell({ includeEmpty: false }, cell => {
    const v = cell.value
    if (v && typeof v === 'object' && (v.formula || v.sharedFormula)) {
      let text = v.formula
      try { text = text || cell.formula } catch { /* a shared formula with no master */ }
      if (readsOtherSheet(text) || !text) cell.value = null
    }
  }))
  const dv = ws.dataValidations?.model
  if (dv) for (const [addr, rule] of Object.entries(dv)) if ((rule?.formulae || []).some(readsOtherSheet)) delete dv[addr]
  try {
    const names = wb.definedNames?.model || []
    wb.definedNames.model = names.filter(n => (n.ranges || []).every(r => String(r).startsWith(`'${ws.name}'!`) || String(r).startsWith(`${ws.name}!`)))
  } catch { /* no names */ }
  for (const other of [...wb.worksheets]) if (other.id !== ws.id) wb.removeWorksheet(other.id)
}

// ── Whole workbook ───────────────────────────────────────────────────────────

/**
 * Open the uploaded template and fill it. `data` is one sheet's data, or for a per-learner mapping
 * (`mapping.perLearner`) an array of learners. Returns { workbook, rowsAdded }.
 */
export async function fillTemplateWorkbook(templateData, mapping, data, ExcelJS) {
  const X = ExcelJS || await loadExcelJS()
  const wb = new X.Workbook()
  await wb.xlsx.load(base64ToBytes(templateData))
  if (mapping.perLearner) {
    fillPerLearner(X, wb, mapping, data)
    return { workbook: wb, rowsAdded: 0 }
  }
  const ws = pickSheet(wb, mapping.sheet)
  const rowsAdded = fillSheet(ws, mapping, data)
  if (!mapping.keepOtherSheets && wb.worksheets.length > 1) keepOnlySheet(wb, ws)
  return { workbook: wb, rowsAdded }
}

/** Save the filled workbook to the teacher's computer (browser only). */
export async function downloadWorkbook(wb, fileName) {
  const buffer = await wb.xlsx.writeBuffer()
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// ── For the Map fields editor ────────────────────────────────────────────────

/**
 * A plain picture of a sheet for showing it as a grid: each cell's text, its merged box (col/row span)
 * and a little styling. Cells covered by a merged box are left out. Limited to `maxRows` × `maxCols`.
 * Returns { rows: [{ r, cells: [{ c, text, colSpan, rowSpan, bold, align }] }], colWidths, maxRow, maxCol }.
 */
export function sheetPreview(ws, { maxRows = 220, maxCols = 60 } = {}) {
  const maxRow = Math.min(ws.rowCount || 0, maxRows)
  let maxCol = 0
  ws.eachRow({ includeEmpty: false }, row => { maxCol = Math.max(maxCol, row.cellCount || 0) })
  maxCol = Math.min(Math.max(maxCol, ws.columnCount || 0), maxCols)

  const covered = new Set(), spans = new Map()
  for (const m of Object.values(ws._merges || {}).map(x => x.model)) {
    spans.set(`${m.top}:${m.left}`, { rowSpan: m.bottom - m.top + 1, colSpan: m.right - m.left + 1 })
    for (let r = m.top; r <= m.bottom; r++) for (let c = m.left; c <= m.right; c++) if (r !== m.top || c !== m.left) covered.add(`${r}:${c}`)
  }
  const rows = []
  for (let r = 1; r <= maxRow; r++) {
    const cells = []
    for (let c = 1; c <= maxCol; c++) {
      if (covered.has(`${r}:${c}`)) continue
      const cell = ws.getCell(r, c)
      const span = spans.get(`${r}:${c}`) || { rowSpan: 1, colSpan: 1 }
      let text = ''
      try { text = cell.text ?? '' } catch { text = '' }
      cells.push({
        c, text: String(text).slice(0, 120),
        colSpan: Math.min(span.colSpan, maxCol - c + 1), rowSpan: Math.min(span.rowSpan, maxRow - r + 1),
        bold: !!cell.font?.bold, align: cell.alignment?.horizontal || '',
      })
    }
    rows.push({ r, cells })
  }
  const colWidths = Array.from({ length: maxCol }, (_, i) => ws.getColumn(i + 1).width || 9)
  return { rows, colWidths, maxRow, maxCol }
}

/**
 * Problems that stop a mapping from being saved, in plain words; empty when it is fine.
 * `fields` is the form's entry in SF_MAPPING_FIELDS (labels for the messages).
 */
export function mappingProblems(mapping, fields) {
  const out = []
  const labelOf = (key) => fields?.lists?.find(l => l.key === key)?.label || (key === 'all' ? 'Combined' : key)
  const lists = mapping?.lists || []
  // A per-learner form has no lists: it needs at least one value placed on the sheet
  if (mapping?.perLearner && !Object.values(mapping.cells || {}).some(Boolean)) out.push('Place at least one value on the sheet.')
  for (const l of lists) {
    if (!l.startRow || !l.endRow) out.push(`${labelOf(l.key)}: set the first and last row.`)
    else if (l.endRow < l.startRow) out.push(`${labelOf(l.key)}: the last row is above the first row.`)
    if (!l.columns || !Object.values(l.columns).some(Boolean)) out.push(`${labelOf(l.key)}: place at least one column.`)
  }
  const days = mapping?.days
  if (days) {
    if (!days.dateRow) out.push('Daily columns: set the row for the dates.')
    if (!days.firstCol || !days.lastCol) out.push('Daily columns: set the first and last day column.')
    else if (colToNumber(days.lastCol) < colToNumber(days.firstCol)) out.push('Daily columns: the last day column is before the first.')
    for (const [key, row] of Object.entries(days.totalRows || {})) {
      const inside = row && lists.find(l => l.startRow && l.endRow && row >= l.startRow && row <= l.endRow)
      if (inside) out.push(`${labelOf(key)} total row is inside the ${labelOf(inside.key)} rows.`)
    }
  }
  for (let i = 0; i < lists.length; i++) for (let j = i + 1; j < lists.length; j++) {
    const a = lists[i], b = lists[j]
    if (a.startRow && b.startRow && a.startRow <= b.endRow && b.startRow <= a.endRow) {
      out.push(`${labelOf(a.key)} and ${labelOf(b.key)} use the same rows.`)
    }
  }
  return out
}
