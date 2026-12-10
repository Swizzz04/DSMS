import { describe, it, expect, beforeEach } from 'vitest'
import ExcelJS from 'exceljs'
import {
  normaliseCustomForm, describeCustomForm, customMappingFields, mappingMatchesForm, customFormsForCampus,
} from '../config/customForms'
import { mappingProblems, fillTemplateWorkbook } from '../utils/sfTemplateFill'
import { perLearnerSheets, customFormStatus, getCustomFormsForCampus, buildFormContext } from '../utils/teacherFormsBridge'
import { FORM_FIELD_LIBRARY } from '../config/formFieldLibrary'

describe('custom form settings', () => {
  it('older saves read as a one-list class form with no month, Basic Ed', () => {
    expect(normaliseCustomForm({ id: 'x', label: 'X' })).toMatchObject({ kind: 'classList', listLayout: 'all', needsMonth: false, department: 'basicEd' })
    expect(normaliseCustomForm({ kind: 'nonsense', listLayout: 'nope' })).toMatchObject({ kind: 'classList', listLayout: 'all' })
  })
  it('wording on the Settings card', () => {
    expect(describeCustomForm({})).toBe('Class list · Basic Ed')
    expect(describeCustomForm({ listLayout: 'bySex', needsMonth: true })).toBe('Class list (boys and girls) · per month · Basic Ed')
    expect(describeCustomForm({ kind: 'perLearner' })).toBe('One per learner · Basic Ed')
  })
  it('what Map fields asks for', () => {
    expect(customMappingFields({})).toEqual({ lists: [{ key: 'all', label: 'Learners' }] })
    expect(customMappingFields({ listLayout: 'bySex' }).lists.map(l => l.key)).toEqual(['male', 'female'])
    expect(customMappingFields({ kind: 'perLearner' })).toEqual({ lists: [], perLearner: true })
  })
  it('a mapping saved for other settings no longer counts', () => {
    const one = { cells: {}, lists: [{ key: 'all', startRow: 5, endRow: 9, columns: { name: 'B' } }] }
    expect(mappingMatchesForm(one, {})).toBe(true)
    expect(mappingMatchesForm(one, { listLayout: 'bySex' })).toBe(false)
    expect(mappingMatchesForm(one, { kind: 'perLearner' })).toBe(false)
    expect(mappingMatchesForm({ perLearner: true, cells: { name: 'B3' }, lists: [] }, { kind: 'perLearner' })).toBe(true)
    expect(mappingMatchesForm(null, {})).toBe(false)
  })
  it('a campus sees its own forms and shared ones, never another campus\'s', () => {
    const list = [
      { id: 'a', label: 'Own', campusKey: 'Carcar', campus: 'Carcar City Campus' },
      { id: 'b', label: 'Shared' },
      { id: 'c', label: 'Other', campusKey: 'Talisay', campus: 'Talisay City Campus' },
      { id: 'sf1', label: 'SF1', isDefault: true },
    ]
    expect(customFormsForCampus(list, 'Carcar').map(f => f.id)).toEqual(['a', 'b'])
    expect(customFormsForCampus(list, 'Carcar City Campus').map(f => f.id)).toEqual(['a', 'b'])
  })
})

describe('per-learner mapping', () => {
  it('needs at least one placed value', () => {
    expect(mappingProblems({ perLearner: true, cells: {}, lists: [] }, { lists: [] })).toEqual(['Place at least one value on the sheet.'])
    expect(mappingProblems({ perLearner: true, cells: { name: '' }, lists: [] }, { lists: [] })).toHaveLength(1)
    expect(mappingProblems({ perLearner: true, cells: { name: 'B3' }, lists: [] }, { lists: [] })).toEqual([])
  })
  it('one sheet per learner, with the class values and a number', () => {
    const sheets = perLearnerSheets({ cells: { schoolName: 'S', section: '7-A' }, learners: [{ name: 'CRUZ, Ana', lrn: '1' }, { name: 'DIAZ, Ben', lrn: '2' }] })
    expect(sheets).toEqual([
      { sheetName: 'CRUZ, Ana', cells: { schoolName: 'S', section: '7-A', name: 'CRUZ, Ana', lrn: '1', rowNo: 1 } },
      { sheetName: 'DIAZ, Ben', cells: { schoolName: 'S', section: '7-A', name: 'DIAZ, Ben', lrn: '2', rowNo: 2 } },
    ])
  })
  it('fills a real workbook: one named copy per learner, each with its own values', async () => {
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('Card'); ws.getCell('A1').value = 'Name:'; ws.getCell('A2').value = 'Section:'
    wb.addWorksheet('Notes')
    const data = 'data:x;base64,' + Buffer.from(await wb.xlsx.writeBuffer()).toString('base64')
    const mapping = { perLearner: true, sheet: 'Card', cells: { name: 'B1', section: 'B2' }, lists: [] }
    const sheets = perLearnerSheets({ cells: { section: '7-A' }, learners: [{ name: 'CRUZ, Ana' }, { name: 'DIAZ, Ben' }] })
    const { workbook } = await fillTemplateWorkbook(data, mapping, sheets, ExcelJS)
    expect(workbook.worksheets.map(w => w.name)).toEqual(['CRUZ, Ana', 'DIAZ, Ben'])
    expect(workbook.getWorksheet('DIAZ, Ben').getCell('B1').value).toBe('DIAZ, Ben')
    expect(workbook.getWorksheet('CRUZ, Ana').getCell('B2').value).toBe('7-A')
    expect(workbook.getWorksheet('CRUZ, Ana').getCell('A1').value).toBe('Name:')
  })
  it('every library value is available on a per-learner sheet', () => {
    localStorage.clear()
    const ctx = buildFormContext('Carcar', 'Grade 7', '7-A', '2026-2027')
    const [sheet] = perLearnerSheets({ ...ctx, learners: [{ ...Object.fromEntries(FORM_FIELD_LIBRARY.filter(f => f.scope === 'learner').map(f => [f.key, f.sample])) }] })
    for (const f of FORM_FIELD_LIBRARY) expect(sheet.cells, f.key).toHaveProperty(f.key)
  })
})

describe('customFormStatus (bridge)', () => {
  const FORM = { id: 'learner-sheet', label: 'Learner sheet', kind: 'perLearner', campusKey: 'Carcar' }
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('almirene_custom_form_types', JSON.stringify([FORM]))
  })
  it('no file → noFile; file without a fitting mapping → notMapped; mapped → ready', () => {
    expect(customFormStatus(FORM, 'Carcar')).toBe('noFile')
    const tmpl = { type: FORM.id, campusKey: 'Carcar', fileData: 'data:x;base64,AAAA' }
    localStorage.setItem('almirene_form_templates', JSON.stringify([tmpl]))
    expect(customFormStatus(FORM, 'Carcar')).toBe('notMapped')
    localStorage.setItem('almirene_form_templates', JSON.stringify([{ ...tmpl, mapping: { cells: {}, lists: [{ key: 'all' }] } }]))
    expect(customFormStatus(FORM, 'Carcar')).toBe('notMapped')
    localStorage.setItem('almirene_form_templates', JSON.stringify([{ ...tmpl, mapping: { perLearner: true, cells: { name: 'B1' }, lists: [] } }]))
    expect(customFormStatus(FORM, 'Carcar')).toBe('ready')
  })
  it('lists the campus forms from storage', () => {
    expect(getCustomFormsForCampus('Carcar').map(f => f.id)).toEqual(['learner-sheet'])
    expect(getCustomFormsForCampus('Talisay')).toEqual([])
  })
})
