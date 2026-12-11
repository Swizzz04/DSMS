import { describe, it, expect } from 'vitest'
import ExcelJS from 'exceljs'
import {
  templateFileProblem, colToNumber, parseAddress, fillTemplateWorkbook, safeSheetName,
  numberToCol, addressOf, sheetPreview, mappingProblems,
} from '../utils/sfTemplateFill'
import { DEFAULT_SF_MAPPINGS, SF_MAPPING_FIELDS, SF_TEMPLATE_FILLABLE } from '../config/sfTemplateMappings'

// A small template built in the test: header box, a boys list (rows 5–7) with a closing border on
// row 7 and a merged name box B:C, a total row, a girls list (rows 9–10), and a styled footer.
async function makeTemplate() {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Form')
  ws.getCell('A1').value = 'School Form'
  ws.getCell('A1').font = { bold: true, size: 14 }
  ws.mergeCells('B2:D2')                                   // school name box
  ws.getCell('A2').value = 'School'
  const thin = { style: 'thin' }
  for (let r = 5; r <= 10; r++) {
    if (r === 8) continue
    ws.mergeCells(`B${r}:C${r}`)
    for (const c of ['A', 'B', 'D']) ws.getCell(`${c}${r}`).border = { top: thin, left: thin, right: thin, bottom: r === 7 ? { style: 'thick' } : thin }
  }
  ws.getCell('B5').value = 'SAMPLE NAME'                   // sample data a template may carry
  ws.getCell('A8').value = 'TOTAL MALE'
  ws.getCell('A12').value = 'Prepared by'
  ws.getCell('A12').font = { italic: true }
  ws.columns = [{ width: 6 }, { width: 20 }, { width: 10 }, { width: 8 }]
  const buffer = await wb.xlsx.writeBuffer()
  return 'data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,' + Buffer.from(buffer).toString('base64')
}

const MAPPING = {
  cells: { schoolName: 'B2' },
  lists: [
    { key: 'male', startRow: 5, endRow: 7, columns: { no: 'A', name: 'B', absent: 'D' } },
    { key: 'female', startRow: 9, endRow: 10, columns: { no: 'A', name: 'B', absent: 'D' } },
  ],
}
const learners = (n, prefix) => Array.from({ length: n }, (_, i) => ({ no: i + 1, name: `${prefix} ${i + 1}`, absent: i }))

// Written then read back, as Excel would open it
async function roundTrip(wb) {
  const out = new ExcelJS.Workbook()
  await out.xlsx.load(await wb.xlsx.writeBuffer())
  return out
}

describe('template files', () => {
  it('accepts .xlsx and explains .xls', () => {
    expect(templateFileProblem({ name: 'SF2.xlsx' })).toBeNull()
    expect(templateFileProblem({ name: 'Forms.XLS' })).toMatch(/Save As/)
    expect(templateFileProblem({ name: 'form.pdf' })).toMatch(/\.xlsx/)
  })

  it('reads cell addresses', () => {
    expect(colToNumber('A')).toBe(1)
    expect(colToNumber('AC')).toBe(29)
    expect(parseAddress('ac13')).toEqual({ col: 29, row: 13 })
    expect(parseAddress('13A')).toBeNull()
  })
})

describe('filling a template', () => {
  it('fills cells and lists, and clears sample data', async () => {
    const tpl = await makeTemplate()
    const { workbook, rowsAdded } = await fillTemplateWorkbook(tpl, MAPPING, {
      cells: { schoolName: 'Test Academy' },
      lists: { male: learners(2, 'BOY'), female: learners(1, 'GIRL') },
    }, ExcelJS)
    const ws = (await roundTrip(workbook)).getWorksheet('Form')
    expect(rowsAdded).toBe(0)
    expect(ws.getCell('B2').value).toBe('Test Academy')
    expect(ws.getCell('B5').value).toBe('BOY 1')           // the sample name is replaced
    expect(ws.getCell('B6').value).toBe('BOY 2')
    expect(ws.getCell('B7').value).toBeNull()              // unused rows are emptied
    expect(ws.getCell('B9').value).toBe('GIRL 1')
    expect(ws.getCell('A1').font.bold).toBe(true)         // formatting kept
    expect(ws.getColumn(2).width).toBe(20)
  })

  it('adds rows when a list overflows, keeping borders and merged boxes, and moves the rest down', async () => {
    const tpl = await makeTemplate()
    const { workbook, rowsAdded } = await fillTemplateWorkbook(tpl, MAPPING, {
      cells: {}, lists: { male: learners(6, 'BOY'), female: learners(2, 'GIRL') },
    }, ExcelJS)
    const ws = (await roundTrip(workbook)).getWorksheet('Form')
    expect(rowsAdded).toBe(3)                               // 6 boys in 3 rows
    for (let i = 0; i < 6; i++) expect(ws.getCell(`B${5 + i}`).value).toBe(`BOY ${i + 1}`)
    expect(ws.getCell('A11').value).toBe('TOTAL MALE')       // was row 8
    expect(ws.getCell('B12').value).toBe('GIRL 1')           // girls' list moved from row 9
    expect(ws.getCell('A15').value).toBe('Prepared by')      // footer moved from row 12
    expect(ws.getCell('A15').font.italic).toBe(true)
    // the new rows are styled like a middle row; the list's last row keeps its thick closing border
    expect(ws.getCell('A7').border.bottom.style).toBe('thin')
    expect(ws.getCell('A10').border.bottom.style).toBe('thick')
    const merges = ws.model.merges                          // as saved (ExcelJS's own list goes stale after an insert)
    for (let r = 5; r <= 10; r++) expect(merges).toContain(`B${r}:C${r}`)
  })

  it('makes one sheet per learner and leaves the other sheets out', async () => {
    const wb = new ExcelJS.Workbook()
    wb.addWorksheet('INPUT DATA').getCell('A1').value = 'teacher input'
    const card = wb.addWorksheet('Card')
    card.getCell('A1').value = 'REPORT CARD'
    card.getCell('A1').font = { bold: true }
    card.mergeCells('B3:D3')
    card.getCell('B3').value = { formula: "VLOOKUP(C1,'INPUT DATA'!A1:B9,2,0)", result: 'sample' }
    card.getCell('B5').value = { formula: "'INPUT DATA'!A1", result: 'x' }
    const tpl = 'data:x;base64,' + Buffer.from(await wb.xlsx.writeBuffer()).toString('base64')
    const mapping = { perLearner: true, sheet: 'Card', cells: { name: 'B3' }, grid: { rows: { Filipino: 7, English: 8 }, columns: { t1: 'B', t2: 'C', final: 'D' } } }
    const data = [
      { sheetName: 'DELA CRUZ, Juan', cells: { name: 'DELA CRUZ, Juan' }, grid: { filipino: { t1: 85, t2: 88, final: 87 } } },
      { sheetName: 'SANTOS, Maria', cells: { name: 'SANTOS, Maria' }, grid: { English: { t1: 90, t2: 92, final: 91 } } },
    ]
    const { workbook } = await fillTemplateWorkbook(tpl, mapping, data, ExcelJS)
    const out = await roundTrip(workbook)
    expect(out.worksheets.map(w => w.name)).toEqual(['DELA CRUZ, Juan', 'SANTOS, Maria'])
    const a = out.worksheets[0], b = out.worksheets[1]
    expect(a.getCell('A1').font.bold).toBe(true)
    expect(a.getCell('B3').value).toBe('DELA CRUZ, Juan')
    expect(a.model.merges).toContain('B3:D3')
    expect(a.getCell('B5').value).toBeNull()               // template formula removed, not left broken
    expect(a.getCell('B7').value).toBe(85)                 // learning areas match ignoring case
    expect(a.getCell('D7').value).toBe(87)
    expect(a.getCell('B8').value).toBeNull()
    expect(b.getCell('D8').value).toBe(91)
  })

  it('makes valid, unique sheet names', () => {
    const wb = new ExcelJS.Workbook()
    wb.addWorksheet('REYES, Ana')
    expect(safeSheetName(wb, 'REYES, Ana')).toBe('REYES, Ana 2')
    expect(safeSheetName(wb, 'A/B:C*D?')).toBe('A B C D')
    expect(safeSheetName(wb, 'X'.repeat(40))).toHaveLength(31)
  })
})

describe('ready-made mappings', () => {
  it('SF2 and SF5 have boys and girls lists that do not overlap', () => {
    for (const id of ['sf2', 'sf5']) {
      const [male, female] = DEFAULT_SF_MAPPINGS[id].lists
      expect(male.key).toBe('male')
      expect(female.key).toBe('female')
      expect(male.endRow).toBeLessThan(female.startRow)
      for (const a of Object.values(DEFAULT_SF_MAPPINGS[id].cells)) expect(parseAddress(a), `${id} ${a}`).not.toBeNull()
    }
  })
})

describe('Map fields editor helpers', () => {
  it('turns column numbers into letters and back', () => {
    for (const [n, l] of [[1, 'A'], [26, 'Z'], [27, 'AA'], [29, 'AC'], [52, 'AZ'], [703, 'AAA']]) {
      expect(numberToCol(n)).toBe(l)
      expect(colToNumber(l)).toBe(n)
    }
    expect(addressOf(13, 29)).toBe('AC13')
  })

  it('shows a sheet as a grid, with merged boxes spanning and covered cells left out', async () => {
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('S')
    ws.getCell('A1').value = 'Title'
    ws.getCell('A1').font = { bold: true }
    ws.mergeCells('A1:C1')
    ws.getCell('B2').value = 42
    ws.getColumn(2).width = 20
    const p = sheetPreview(ws)
    expect(p.maxRow).toBe(2)
    expect(p.maxCol).toBe(3)
    const first = p.rows[0].cells
    expect(first).toHaveLength(1)                         // B1 and C1 are inside the A1:C1 box
    expect(first[0]).toMatchObject({ c: 1, text: 'Title', colSpan: 3, bold: true })
    expect(p.rows[1].cells.find(c => c.c === 2).text).toBe('42')
    expect(p.colWidths[1]).toBe(20)
  })

  it('explains what stops a mapping from being saved', () => {
    const fields = SF_MAPPING_FIELDS.sf2
    expect(mappingProblems(DEFAULT_SF_MAPPINGS.sf2, fields)).toEqual([])
    expect(mappingProblems(DEFAULT_SF_MAPPINGS.sf5, SF_MAPPING_FIELDS.sf5)).toEqual([])
    const bad = { lists: [
      { key: 'male', startRow: 20, endRow: 10, columns: { name: 'B' } },
      { key: 'female', startRow: 5, endRow: 15, columns: {} },
    ] }
    const p = mappingProblems(bad, fields).join(' ')
    expect(p).toMatch(/Boys: the last row is above the first row/)
    expect(p).toMatch(/Girls: place at least one column/)
    expect(mappingProblems({ lists: [{ key: 'male', startRow: null, endRow: 9, columns: { name: 'B' } }] }, fields).join()).toMatch(/set the first and last row/)
    const overlap = { lists: [
      { key: 'male', startRow: 10, endRow: 20, columns: { name: 'B' } },
      { key: 'female', startRow: 18, endRow: 30, columns: { name: 'B' } },
    ] }
    expect(mappingProblems(overlap, fields).join()).toMatch(/Boys and Girls use the same rows/)
  })

  it('every fillable form lists its learner lists for the editor', () => {
    for (const id of SF_TEMPLATE_FILLABLE) {
      expect(SF_MAPPING_FIELDS[id]?.lists?.length, id).toBeGreaterThan(0)
      for (const l of SF_MAPPING_FIELDS[id].lists) expect(['all', 'male', 'female']).toContain(l.key)
    }
  })
})

// ── SF2 daily columns (2c-3b) ────────────────────────────────────────────────
import { weekdayLetter, dayColumns, daysLeftOut, dayMark, presentPerDay } from '../utils/sfTemplateFill'

describe('daily columns helpers', () => {
  it('weekday letters follow the DepEd SF2 (M T W TH F S)', () => {
    // June 2026: the 1st is a Monday
    expect(['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04', '2026-06-05', '2026-06-06'].map(weekdayLetter))
      .toEqual(['M', 'T', 'W', 'TH', 'F', 'S'])
    expect(weekdayLetter('nope')).toBe('')
  })
  it('marks: x for absent, L for late, nothing for present; the school can change them', () => {
    const d = { absentMark: 'x', lateMark: 'L' }
    expect(['absent', 'late', 'present', undefined].map(s => dayMark(d, s))).toEqual(['x', 'L', null, null])
    expect(dayMark({ absentMark: 'A', lateMark: 'T' }, 'late')).toBe('T')
    expect(dayMark({}, 'absent')).toBe('x')                 // a mapping saved without marks
    expect(dayMark({ absentMark: 'x', lateMark: 'L', excusedMark: 'E' }, 'excused')).toBeNull()   // an older mapping's excused mark is ignored
  })
  it('learners present per day: late counts as present; a day nobody was marked is blank', () => {
    const dates = ['2026-06-01', '2026-06-02', '2026-06-03']
    const rows = [
      { attendance: { '2026-06-01': 'present', '2026-06-02': 'absent' } },
      { attendance: { '2026-06-01': 'late', '2026-06-02': 'present' } },
      { attendance: {} },
    ]
    expect(presentPerDay(dates, rows)).toEqual([2, 1, ''])
    expect(presentPerDay(dates, [])).toEqual(['', '', ''])
  })
  it('a total row cannot sit inside a list', () => {
    const lists = [{ key: 'male', startRow: 5, endRow: 9, columns: { name: 'B' } }]
    const fields = { lists: [{ key: 'male', label: 'Boys' }] }
    expect(mappingProblems({ lists, days: { dateRow: 2, firstCol: 'C', lastCol: 'G', totalRows: { male: 7 } } }, fields).join(' '))
      .toMatch(/Boys total row is inside the Boys rows/)
    expect(mappingProblems({ lists, days: { dateRow: 2, firstCol: 'C', lastCol: 'G', totalRows: { male: 10, all: null } } }, fields)).toEqual([])
  })
  it('dates that do not fit the columns are counted, never squeezed in', () => {
    const map = { firstCol: 'D', lastCol: 'F', dateRow: 2 }
    const dates = ['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04']
    expect(dayColumns(map, dates).dates).toEqual(dates.slice(0, 3))
    expect(daysLeftOut(map, dates)).toBe(1)
    expect(daysLeftOut(map, dates.slice(0, 2))).toBe(0)
    expect(dayColumns(undefined, dates)).toBeNull()
    expect(dayColumns(map, undefined)).toBeNull()
  })
  it('a half-placed set of daily columns cannot be saved', () => {
    expect(mappingProblems({ lists: [], days: { firstCol: 'D', lastCol: 'AB' } }).join(' ')).toMatch(/row for the dates/)
    expect(mappingProblems({ lists: [], days: { dateRow: 11, firstCol: 'D' } }).join(' ')).toMatch(/first and last day column/)
    expect(mappingProblems({ lists: [], days: { dateRow: 11, firstCol: 'F', lastCol: 'D' } }).join(' ')).toMatch(/before the first/)
    expect(mappingProblems({ lists: [], days: { dateRow: 11, firstCol: 'D', lastCol: 'AB' } })).toEqual([])
  })
})

describe('filling the daily columns', () => {
  // Header rows 2 (dates) and 3 (weekdays) over columns C–G; boys rows 5–6, girls rows 8–9.
  // The template carries old marks and Mon–Fri letters that must be replaced.
  async function makeSf2() {
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('SF2')
    ;['M', 'T', 'W', 'TH', 'F'].forEach((l, i) => { ws.getCell(3, 3 + i).value = l })
    ws.getCell('G5').value = 'x'
    ws.getCell('A7').value = 'MALE TOTAL'
    const buffer = await wb.xlsx.writeBuffer()
    return 'data:x;base64,' + Buffer.from(buffer).toString('base64')
  }
  const mapping = {
    cells: { schoolDays: 'B11' },
    days: { dateRow: 2, weekdayRow: 3, firstCol: 'C', lastCol: 'G', absentMark: 'x', lateMark: 'L',
            totalRows: { male: 7, female: 10, all: 11 } },
    lists: [
      { key: 'male', startRow: 5, endRow: 6, columns: { name: 'B' } },
      { key: 'female', startRow: 8, endRow: 9, columns: { name: 'B' } },
    ],
  }
  // Wed 3 June to Sat 6 June 2026 (a Saturday make-up class): 4 school days in 5 columns
  const days = ['2026-06-03', '2026-06-04', '2026-06-05', '2026-06-06']
  const data = {
    cells: { schoolDays: 4 },
    days,
    lists: {
      male: [
        { name: 'Ben', attendance: { '2026-06-03': 'absent', '2026-06-04': 'present', '2026-06-06': 'late' } },
        { name: 'Carl', attendance: {} },
        { name: 'Dan', attendance: { '2026-06-05': 'absent' } },     // a 3rd boy: a row is added
      ],
      female: [{ name: 'Ana', attendance: { '2026-06-03': 'present', '2026-06-04': 'late', '2026-06-05': 'present', '2026-06-06': 'absent' } }],
    },
  }
  data.lists.all = [...data.lists.male, ...data.lists.female]

  it('writes day numbers and weekday letters, and empties the unused column', async () => {
    const { workbook } = await fillTemplateWorkbook(await makeSf2(), mapping, data, ExcelJS)
    const ws = workbook.getWorksheet('SF2')
    expect(['C2', 'D2', 'E2', 'F2', 'G2'].map(a => ws.getCell(a).value)).toEqual([3, 4, 5, 6, null])
    expect(['C3', 'D3', 'E3', 'F3', 'G3'].map(a => ws.getCell(a).value)).toEqual(['W', 'TH', 'F', 'S', null])
  })

  it('marks each learner under the right day, blanks the rest, and adds rows that keep the marks', async () => {
    const { workbook } = await fillTemplateWorkbook(await makeSf2(), mapping, data, ExcelJS)
    const ws = workbook.getWorksheet('SF2')
    const row = (r) => ['B', 'C', 'D', 'E', 'F', 'G'].map(c => ws.getCell(`${c}${r}`).value)
    expect(row(5)).toEqual(['Ben', 'x', null, null, 'L', null])       // the template's old 'x' in G5 is gone
    expect(row(6)).toEqual(['Carl', null, null, null, null, null])
    expect(row(7)).toEqual(['Dan', null, null, 'x', null, null])      // added row
    expect(ws.getCell('A8').value).toBe('MALE TOTAL')                 // moved down one row
    expect(row(9)).toEqual(['Ana', null, 'L', null, 'x', null])
    expect(ws.getCell('B12').value).toBe(4)                           // days of classes moved with its row
  })

  it('fills the TOTAL per day rows where they moved to: learners present each day', async () => {
    const { workbook } = await fillTemplateWorkbook(await makeSf2(), mapping, data, ExcelJS)
    const ws = workbook.getWorksheet('SF2')
    const totals = (r) => ['C', 'D', 'E', 'F', 'G'].map(c => ws.getCell(`${c}${r}`).value)
    // boys: Ben absent 3rd, present 4th, late 6th; Dan absent 5th; Carl has no records
    expect(totals(8)).toEqual([0, 1, 0, 1, null])                     // male total, moved from row 7 to 8
    expect(totals(11)).toEqual([1, 1, 1, 0, null])                    // female total, moved from 10 to 11
    expect(totals(12)).toEqual([1, 2, 1, 1, null])                    // combined, moved from 11 to 12
  })

  it('a mapping without daily columns fills as before', async () => {
    const { days: _drop, ...noDays } = mapping
    const { workbook } = await fillTemplateWorkbook(await makeSf2(), noDays, data, ExcelJS)
    const ws = workbook.getWorksheet('SF2')
    expect(ws.getCell('C3').value).toBe('M')
    expect(ws.getCell('C5').value).toBeNull()
  })

  it('the ready-made SF2 mapping has daily columns D–AB with dates on row 11', () => {
    expect(DEFAULT_SF_MAPPINGS.sf2.days).toMatchObject({ dateRow: 11, weekdayRow: 12, firstCol: 'D', lastCol: 'AB', absentMark: 'x', lateMark: 'L' })
    expect(SF_MAPPING_FIELDS.sf2.days).toBe(true)
    expect(SF_MAPPING_FIELDS.sf5.days).toBeFalsy()
  })
})

// ── Only the filled sheet is exported (2c-3c) ──
import { keepOnlySheet } from '../utils/sfTemplateFill'

describe('leaving the other sheets out', () => {
  async function makeBook() {
    const wb = new ExcelJS.Workbook()
    const input = wb.addWorksheet('INPUT DATA')
    input.getCell('A1').value = 'SAMPLE LEARNER'
    const card = wb.addWorksheet('Report Card')
    card.getCell('B2').value = { formula: "'INPUT DATA'!A1", result: 'SAMPLE LEARNER' }
    card.getCell('C3').value = 5
    card.getCell('C4').value = 6
    card.getCell('C5').value = { formula: 'SUM(C3:C4)', result: 11 }
    card.dataValidations.add('B2', { type: 'list', allowBlank: true, formulae: ["'INPUT DATA'!$A$1:$A$9"] })
    card.dataValidations.add('D2', { type: 'list', allowBlank: true, formulae: ['"M,F"'] })
    const buffer = await wb.xlsx.writeBuffer()
    return 'data:x;base64,' + Buffer.from(buffer).toString('base64')
  }
  const mapping = { sheet: 'Report Card', cells: { schoolName: 'A1' }, lists: [] }

  it('keeps only the mapped sheet; formulas that read other sheets are emptied, its own stay', async () => {
    const { workbook } = await fillTemplateWorkbook(await makeBook(), mapping, { cells: { schoolName: 'Test School' } }, ExcelJS)
    expect(workbook.worksheets.map(w => w.name)).toEqual(['Report Card'])
    const ws = workbook.getWorksheet('Report Card')
    expect(ws.getCell('A1').value).toBe('Test School')
    expect(ws.getCell('B2').value).toBeNull()
    expect(ws.getCell('C5').value).toMatchObject({ formula: 'SUM(C3:C4)' })
    expect(Object.keys(ws.dataValidations.model)).toEqual(['D2'])     // the list from INPUT DATA is gone
    // and it still saves
    const again = new ExcelJS.Workbook()
    await again.xlsx.load(await workbook.xlsx.writeBuffer())
    expect(again.worksheets.length).toBe(1)
  })

  it('keeps the whole workbook when the mapping says so', async () => {
    const { workbook } = await fillTemplateWorkbook(await makeBook(), { ...mapping, keepOtherSheets: true }, { cells: { schoolName: 'X' } }, ExcelJS)
    expect(workbook.worksheets.map(w => w.name)).toEqual(['INPUT DATA', 'Report Card'])
    expect(workbook.getWorksheet('Report Card').getCell('B2').value).toMatchObject({ formula: "'INPUT DATA'!A1" })
  })

  it('keepOnlySheet works on its own', async () => {
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(Buffer.from((await makeBook()).split(',')[1], 'base64'))
    keepOnlySheet(wb, wb.getWorksheet('Report Card'))
    expect(wb.worksheets.length).toBe(1)
  })
})

// ── Grades table on a one-per-learner form (2c-3d) ──
describe('a report card with a grades table, one copy per learner', () => {
  it('fills each learner\'s grades in the subject rows; an unplaced subject is skipped', async () => {
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('SF9')
    ws.getCell('A5').value = 'Filipino'; ws.getCell('A6').value = 'Mathematics'
    const fileData = 'data:x;base64,' + Buffer.from(await wb.xlsx.writeBuffer()).toString('base64')
    const mapping = {
      perLearner: true, sheet: 'SF9', lists: [], cells: { name: 'B2', present_jun: 'B10' },
      grid: { rows: { Filipino: 5, mathematics: 6, Science: null }, columns: { p1: 'B', p2: 'C', final: 'F', remarks: 'G' } },
    }
    const learners = [
      { sheetName: 'CRUZ, Ana', cells: { name: 'CRUZ, Ana', present_jun: 19 }, grid: { Filipino: { p1: 90, p2: 88, final: 89, remarks: 'Passed' }, Mathematics: { p1: 74, final: 74, remarks: 'Failed' } } },
      { sheetName: 'DIAZ, Ben', cells: { name: 'DIAZ, Ben', present_jun: '' }, grid: {} },
    ]
    const { workbook } = await fillTemplateWorkbook(fileData, mapping, learners, ExcelJS)
    const ana = workbook.getWorksheet('CRUZ, Ana'), ben = workbook.getWorksheet('DIAZ, Ben')
    const row = (w, r) => ['A', 'B', 'C', 'F', 'G'].map(c => w.getCell(`${c}${r}`).value)
    expect(row(ana, 5)).toEqual(['Filipino', 90, 88, 89, 'Passed'])
    expect(row(ana, 6)).toEqual(['Mathematics', 74, null, 74, 'Failed'])   // subject names match regardless of case
    expect(ana.getCell('B10').value).toBe(19)
    expect(row(ben, 5)).toEqual(['Filipino', null, null, null, null])
  })
})
