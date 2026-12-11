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
    expect(customMappingFields({ kind: 'perLearner' })).toEqual({ lists: [], perLearner: true, grid: true })
  })
  it('a class list exported per month also gets daily columns; a per-learner form never does', () => {
    expect(customMappingFields({ needsMonth: true })).toEqual({ lists: [{ key: 'all', label: 'Learners' }], days: true })
    expect(customMappingFields({ needsMonth: true, listLayout: 'bySex' }).days).toBe(true)
    expect(customMappingFields({ needsMonth: true, kind: 'perLearner' }).days).toBeUndefined()
    // daily columns don't change which lists a mapping needs
    const withDays = { cells: {}, lists: [{ key: 'all', startRow: 5, endRow: 9, columns: { name: 'B' } }], days: { dateRow: 3, firstCol: 'C', lastCol: 'G' } }
    expect(mappingMatchesForm(withDays, { needsMonth: true })).toBe(true)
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
      { sheetName: 'CRUZ, Ana', cells: { schoolName: 'S', section: '7-A', name: 'CRUZ, Ana', lrn: '1', rowNo: 1 }, grid: {} },
      { sheetName: 'DIAZ, Ben', cells: { schoolName: 'S', section: '7-A', name: 'DIAZ, Ben', lrn: '2', rowNo: 2 }, grid: {} },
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


describe('a custom monthly form fills its daily columns', () => {
  it('one list of learners, marks per day and a total row', async () => {
    const ExcelJS = (await import('exceljs')).default
    const wb = new ExcelJS.Workbook()
    wb.addWorksheet('Attendance').getCell('A1').value = 'My School Attendance'
    const fileData = 'data:x;base64,' + Buffer.from(await wb.xlsx.writeBuffer()).toString('base64')
    const mapping = {
      cells: {}, lists: [{ key: 'all', startRow: 4, endRow: 6, columns: { name: 'B' } }],
      days: { dateRow: 2, weekdayRow: 3, firstCol: 'C', lastCol: 'E', absentMark: 'x', lateMark: 'L', totalRows: { all: 7 } },
    }
    const all = [
      { name: 'Ana', attendance: { '2026-06-01': 'absent', '2026-06-02': 'present' } },
      { name: 'Ben', attendance: { '2026-06-01': 'present', '2026-06-02': 'late' } },
    ]
    const { workbook } = await fillTemplateWorkbook(fileData, mapping, { cells: {}, days: ['2026-06-01', '2026-06-02'], lists: { all } }, ExcelJS)
    const ws = workbook.getWorksheet('Attendance')
    const row = (r) => ['B', 'C', 'D', 'E'].map(c => ws.getCell(`${c}${r}`).value)
    expect(row(2)).toEqual([null, 1, 2, null])
    expect(row(3)).toEqual([null, 'M', 'T', null])
    expect(row(4)).toEqual(['Ana', 'x', null, null])
    expect(row(5)).toEqual(['Ben', null, 'L', null])
    expect(row(7)).toEqual([null, 1, 2, null])
  })
})

// ── Several files per form, each for some grade levels (2c-3c) ──
import { pickTemplate, templateGradeOverlaps, templateId, templateGrades, getFormTemplates } from '../utils/teacherFormsBridge'

describe('picking the file for a grade level', () => {
  const f = (id, extra) => ({ id, type: 'sf9', fileData: 'data:x;base64,AA', ...extra })
  const files = [
    f('kinder', { campusKey: 'Carcar', gradeLevels: ['Kindergarten'] }),
    f('g4to10', { campusKey: 'Carcar', gradeLevels: ['Grade 4', 'Grade 5', 'Grade 6', 'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10'] }),
    f('carcarAll', { campusKey: 'Carcar', gradeLevels: [] }),
    f('sharedShs', { gradeLevels: ['Grade 11', 'Grade 12'] }),
    f('sharedAll', {}),
  ]
  it('an exact grade match first; Grade 1 never matches Grade 10', () => {
    expect(pickTemplate(files, 'sf9', 'Carcar', 'Grade 10').id).toBe('g4to10')
    expect(pickTemplate(files, 'sf9', 'Carcar', 'Kindergarten').id).toBe('kinder')
    expect(pickTemplate(files, 'sf9', 'Carcar', 'Grade 1').id).toBe('carcarAll')
  })
  it("the campus's own files come before shared ones, even a shared exact match", () => {
    expect(pickTemplate(files, 'sf9', 'Carcar', 'Grade 11').id).toBe('carcarAll')
    const noAll = files.filter(x => x.id !== 'carcarAll')
    expect(pickTemplate(noAll, 'sf9', 'Carcar', 'Grade 11').id).toBe('sharedShs')
    expect(pickTemplate(noAll, 'sf9', 'Carcar', 'Grade 2').id).toBe('sharedAll')
  })
  it('another campus uses the shared files; no file fits → null', () => {
    expect(pickTemplate(files, 'sf9', 'Talisay', 'Grade 12').id).toBe('sharedShs')
    expect(pickTemplate(files.filter(x => x.campusKey), 'sf9', 'Talisay', 'Grade 5')).toBeNull()
    expect(pickTemplate([files[1]], 'sf9', 'Carcar', 'Grade 2')).toBeNull()
    expect(pickTemplate(files, 'sf5', 'Carcar', 'Grade 4')).toBeNull()
  })
  it('with no grade: a file for every grade, else the first file', () => {
    expect(pickTemplate(files, 'sf9', 'Carcar').id).toBe('carcarAll')
    expect(pickTemplate([files[1]], 'sf9', 'Carcar').id).toBe('g4to10')
  })
  it('overlaps: a grade on two files, or two files for every grade', () => {
    expect(templateGradeOverlaps([{ gradeLevels: ['Grade 4', 'Grade 5'] }, { gradeLevels: ['Grade 5'] }])).toEqual({ grades: ['Grade 5'], allTwice: false })
    expect(templateGradeOverlaps([{}, { gradeLevels: [] }]).allTwice).toBe(true)
    expect(templateGradeOverlaps([{ gradeLevels: ['Grade 1'] }, {}])).toEqual({ grades: [], allTwice: false })
  })
  it('older uploads (one file, no id, no grade levels) are for every grade and get a stable id', () => {
    const old = { type: 'my-form', campusKey: 'Carcar', uploadedAt: '2026-12-01T00:00:00.000Z', fileData: 'data:x;base64,AA' }
    expect(templateGrades(old)).toEqual([])
    expect(templateId(old)).toBe(templateId({ ...old }))
    localStorage.setItem('almirene_form_templates', JSON.stringify([old]))
    expect(getFormTemplates()[0].id).toBe(templateId(old))
    expect(pickTemplate(getFormTemplates(), 'my-form', 'Carcar', 'Grade 7')).toMatchObject({ type: 'my-form' })
  })
})

describe('a custom form only for some grade levels', () => {
  const form = { id: 'g10-ecr', label: 'G10 Sheet', kind: 'classList', listLayout: 'all' }
  beforeEach(() => {
    localStorage.setItem('almirene_form_templates', JSON.stringify([{
      id: 't1', type: 'g10-ecr', campusKey: 'Carcar', gradeLevels: ['Grade 10'], fileData: 'data:x;base64,AA',
      mapping: { cells: {}, lists: [{ key: 'all', startRow: 5, endRow: 9, columns: { name: 'B' } }] },
    }]))
  })
  it('is ready for Grade 10 and hidden (otherGrades) for Grade 1', () => {
    expect(customFormStatus(form, 'Carcar', 'Grade 10')).toBe('ready')
    expect(customFormStatus(form, 'Carcar', 'Grade 1')).toBe('otherGrades')
    expect(customFormStatus(form, 'Carcar')).toBe('ready')            // no grade chosen yet
    expect(customFormStatus(form, 'Talisay', 'Grade 10')).toBe('noFile')
  })
})


// ── No default cards: built-in exports, and a school's own form that replaces one ──
import { moveBuiltInTemplates, replacementFor, getCustomFormTypes, getCustomFormsForCampus } from '../utils/teacherFormsBridge'
import { REPLACEABLE_FORMS, RESERVED_FORM_IDS } from '../config/customForms'
import { DEFAULT_SF_MAPPINGS } from '../config/sfTemplateMappings'

describe('the replaces setting', () => {
  it('is kept when it names a built-in form, and dropped otherwise', () => {
    expect(normaliseCustomForm({ replaces: 'sf9' }).replaces).toBe('sf9')
    expect(normaliseCustomForm({ replaces: 'sf3' }).replaces).toBe('')
    expect(normaliseCustomForm({}).replaces).toBe('')
    expect(describeCustomForm({ kind: 'perLearner', replaces: 'sf9' })).toBe('One per learner · Basic Ed · Replaces SF9')
  })
  it('offers None and the six built-in exports; their ids are reserved', () => {
    expect(REPLACEABLE_FORMS.map(r => r.value)).toEqual(['', 'sf1', 'sf2', 'sf5', 'sf8', 'sf9', 'sf10'])
    expect(RESERVED_FORM_IDS.has('sf2')).toBe(true)
    expect(RESERVED_FORM_IDS.has('e-class-record')).toBe(true)
  })
})

describe('files uploaded under the old default cards move to custom forms', () => {
  const sf2 = { type: 'sf2', campusKey: 'Carcar', campus: 'Carcar City Campus', uploadedAt: '2026-12-10T01:00:00.000Z', fileName: 'SF2.xlsx', fileData: 'data:x;base64,AA' }
  const sf5 = { type: 'sf5', campusKey: 'Carcar', campus: 'Carcar City Campus', uploadedAt: '2026-12-10T02:00:00.000Z', fileName: 'SF5.xlsx', fileData: 'data:x;base64,AA',
                gradeLevels: ['Grade 7'], mapping: { cells: { schoolName: 'B2' }, lists: [{ key: 'male', startRow: 5, endRow: 9, columns: { name: 'B' } }, { key: 'female', startRow: 11, endRow: 15, columns: { name: 'B' } }] } }
  const mine = { id: 't9', type: 'my-form', fileData: 'data:x;base64,AA' }

  it('one form per old card and campus, replacing that built-in; files keep their grades and mapping', () => {
    const { templates, customForms, moved } = moveBuiltInTemplates([sf2, sf5, mine], [{ id: 'my-form', label: 'Mine' }])
    expect(moved).toBe(2)
    expect(customForms.map(f => [f.id, f.replaces, f.campusKey || ''])).toEqual([
      ['my-form', undefined, ''], ['school-form-2-sf2', 'sf2', 'Carcar'], ['school-form-5-sf5', 'sf5', 'Carcar'],
    ])
    expect(customForms[1]).toMatchObject({ label: 'School Form 2 (SF2)', kind: 'classList', listLayout: 'bySex', needsMonth: true })
    expect(templates[0]).toMatchObject({ type: 'school-form-2-sf2', fileName: 'SF2.xlsx', mapping: DEFAULT_SF_MAPPINGS.sf2 })   // ready-made
    expect(templates[1]).toMatchObject({ type: 'school-form-5-sf5', gradeLevels: ['Grade 7'], mapping: sf5.mapping })   // its own
    expect(templates[2]).toBe(mine)
  })

  it('the moved forms are ready, so the SF2 card keeps exporting the school\'s file', () => {
    const { templates, customForms } = moveBuiltInTemplates([sf2, sf5], [])
    for (const f of customForms) expect(mappingMatchesForm(templates.find(t => t.type === f.id).mapping, f)).toBe(true)
  })

  it('runs once, on first read, and never twice', () => {
    localStorage.setItem('almirene_form_templates', JSON.stringify([sf2]))
    localStorage.setItem('almirene_custom_form_types', JSON.stringify([]))
    expect(getCustomFormTypes().map(f => f.id)).toEqual(['school-form-2-sf2'])
    expect(getFormTemplates()[0].type).toBe('school-form-2-sf2')
    expect(getCustomFormTypes().length).toBe(1)
    expect(moveBuiltInTemplates(getFormTemplates(), getCustomFormTypes()).moved).toBe(0)
  })
})

describe('a form that replaces a built-in export', () => {
  const form = { id: 'our-sf9', label: 'Our SF9', kind: 'perLearner', replaces: 'sf9', campusKey: 'Carcar' }
  beforeEach(() => {
    localStorage.setItem('almirene_custom_form_types', JSON.stringify([form]))
    localStorage.setItem('almirene_form_templates', JSON.stringify([{
      id: 'f1', type: 'our-sf9', campusKey: 'Carcar', gradeLevels: ['Grade 7', 'Grade 8'], fileData: 'data:x;base64,AA',
      mapping: { perLearner: true, cells: { name: 'B2' }, lists: [] },
    }]))
  })
  it('takes over the SF9 card for the grades it has a file for; the built-in sheet for the rest', () => {
    expect(replacementFor('sf9', 'Carcar', 'Grade 7')?.id).toBe('our-sf9')
    expect(replacementFor('sf9', 'Carcar', 'Grade 9')).toBeNull()
    expect(replacementFor('sf2', 'Carcar', 'Grade 7')).toBeNull()
    expect(replacementFor('sf9', 'Talisay', 'Grade 7')).toBeNull()
  })
  it('is not used until its fields are mapped', () => {
    const t = JSON.parse(localStorage.getItem('almirene_form_templates'))
    localStorage.setItem('almirene_form_templates', JSON.stringify([{ ...t[0], mapping: undefined }]))
    expect(replacementFor('sf9', 'Carcar', 'Grade 7')).toBeNull()
  })
  it('keeps its replaces setting when read for Teacher Forms', () => {
    expect(getCustomFormsForCampus('Carcar')[0].replaces).toBe('sf9')
  })
})
