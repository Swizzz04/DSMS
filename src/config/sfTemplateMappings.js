// sfTemplateMappings.js — ALMIRENE DX
// Ready-made mappings for the School Form templates schools usually upload: where each value goes in
// the DepEd layouts (measured from the editable SF2/SF5 files published on teachpinas.com, SY 2026–2027).
// A school whose file is laid out differently changes the mapping in Settings (Map fields, step 2b).
// The template files themselves are not shipped with ALMIRENE; each school uploads its own copy.
// Shape: see src/utils/sfTemplateFill.js.

const SF2_LIST_COLUMNS = { name: 'B', totalAbsent: 'AC', totalTardy: 'AD' }
const SF5_LIST_COLUMNS = { lrn: 'A', name: 'B', gwa: 'F', action: 'G', failedAreas: 'I' }

export const DEFAULT_SF_MAPPINGS = {
  // School Form 2 (SF2) Daily Attendance Report of Learners
  sf2: {
    layout: 'DepEd SF2 — Daily Attendance Report of Learners',
    cells: { schoolId: 'C6', schoolYear: 'K6', month: 'X6', schoolName: 'C8', gradeLevel: 'X8', section: 'AC8' },
    lists: [
      { key: 'male',   label: 'Boys',  startRow: 13, endRow: 33, columns: SF2_LIST_COLUMNS },
      { key: 'female', label: 'Girls', startRow: 35, endRow: 59, columns: SF2_LIST_COLUMNS },
    ],
  },
  // School Form 5 (SF5) Report on Promotion and Learning Progress & Achievement
  sf5: {
    layout: 'DepEd SF5 — Report on Promotion and Learning Progress & Achievement',
    cells: {
      region: 'C3', division: 'E3', district: 'J3', schoolId: 'C5', schoolYear: 'G5',
      schoolName: 'C7', gradeLevel: 'J7', section: 'M7',
    },
    lists: [
      { key: 'male',   label: 'Boys',  startRow: 13, endRow: 32, columns: SF5_LIST_COLUMNS },
      { key: 'female', label: 'Girls', startRow: 34, endRow: 59, columns: SF5_LIST_COLUMNS },
    ],
  },
}

/** The forms whose uploaded template ALMIRENE fills (others export a generated sheet). */
export const SF_TEMPLATE_FILLABLE = Object.keys(DEFAULT_SF_MAPPINGS)

// What the Map fields editor (Settings → Form Templates) offers for each form: the single values,
// the learner lists, and the columns of each list. Only values the form's data actually has.
export const SF_MAPPING_FIELDS = {
  sf2: {
    cells: [
      { key: 'schoolId',   label: 'School ID' },
      { key: 'schoolYear', label: 'School Year' },
      { key: 'month',      label: 'Month' },
      { key: 'schoolName', label: 'Name of School' },
      { key: 'gradeLevel', label: 'Grade Level' },
      { key: 'section',    label: 'Section' },
    ],
    lists: [{ key: 'male', label: 'Boys' }, { key: 'female', label: 'Girls' }],
    columns: [
      { key: 'name',        label: "Learner's name" },
      { key: 'totalAbsent', label: 'Total absent' },
      { key: 'totalTardy',  label: 'Total tardy' },
    ],
  },
  sf5: {
    cells: [
      { key: 'region',     label: 'Region' },
      { key: 'division',   label: 'Division' },
      { key: 'district',   label: 'District' },
      { key: 'schoolId',   label: 'School ID' },
      { key: 'schoolYear', label: 'School Year' },
      { key: 'schoolName', label: 'School Name' },
      { key: 'gradeLevel', label: 'Grade Level' },
      { key: 'section',    label: 'Section' },
    ],
    lists: [{ key: 'male', label: 'Boys' }, { key: 'female', label: 'Girls' }],
    columns: [
      { key: 'lrn',         label: 'LRN' },
      { key: 'name',        label: "Learner's name" },
      { key: 'gwa',         label: 'General average' },
      { key: 'action',      label: 'Action taken' },
      { key: 'failedAreas', label: 'Failed learning areas' },
    ],
  },
}

// Sample values for the editor's preview (made-up names; never real learners)
const SAMPLE_CELLS = {
  schoolId: '123456', schoolYear: '2026-2027', month: 'June', schoolName: 'Sample School',
  gradeLevel: 'Grade 4', section: 'Rizal', region: 'VII', division: 'Sample Division', district: 'Sample District',
}
const SAMPLE_BOYS  = ['ABAD, Carlo M.', 'BAUTISTA, Luis R.', 'CRUZ, Miguel A.', 'DIAZ, Paolo S.', 'ESPINO, Rafael T.']
const SAMPLE_GIRLS = ['AQUINO, Bea L.', 'CASTRO, Dana P.', 'FLORES, Ella M.', 'GARCIA, Ivy R.', 'LOPEZ, Mia C.']
const sampleRow = (name, i) => ({
  name, lrn: `10000000000${i}`, totalAbsent: i % 3, totalTardy: i % 2,
  gwa: 85 + i, action: 'PROMOTED', failedAreas: '',
})

/** Made-up data shaped like the form's data, for the sample preview. */
export function sampleDataFor(formId) {
  const fields = SF_MAPPING_FIELDS[formId]
  if (!fields) return { cells: {}, lists: {} }
  const cells = Object.fromEntries(fields.cells.map(f => [f.key, SAMPLE_CELLS[f.key] ?? f.label]))
  const lists = {}
  for (const l of fields.lists) lists[l.key] = (l.key === 'female' ? SAMPLE_GIRLS : SAMPLE_BOYS).map(sampleRow)
  return { cells, lists }
}
