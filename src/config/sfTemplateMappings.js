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

// What the Map fields editor (Settings → Form Templates) shows for each form: its learner lists.
// The values to place (header cells and list columns) come from the form field library
// (config/formFieldLibrary.js), so any of them can go on any form.
//   list keys: 'all' (every learner), 'male', 'female'  — see formLists() in teacherFormsBridge.js
export const SF_MAPPING_FIELDS = {
  sf2: { lists: [{ key: 'male', label: 'Boys' }, { key: 'female', label: 'Girls' }] },
  sf5: { lists: [{ key: 'male', label: 'Boys' }, { key: 'female', label: 'Girls' }] },
}

// Made-up learners for the editor's sample preview (never real learners)
const SAMPLE_BOYS  = [['ABAD', 'Carlo', 'M.'], ['BAUTISTA', 'Luis', 'R.'], ['CRUZ', 'Miguel', 'A.'], ['DIAZ', 'Paolo', 'S.'], ['ESPINO', 'Rafael', 'T.']]
const SAMPLE_GIRLS = [['AQUINO', 'Bea', 'L.'], ['CASTRO', 'Dana', 'P.'], ['FLORES', 'Ella', 'M.'], ['GARCIA', 'Ivy', 'R.'], ['LOPEZ', 'Mia', 'C.']]

/** Made-up data with every library value, shaped like a real export, for the sample preview. */
export function sampleDataFor(library) {
  const header  = library.filter(f => f.scope === 'header')
  const learner = library.filter(f => f.scope === 'learner')
  const cells = Object.fromEntries(header.map(f => [f.key, f.sample]))
  const row = ([last, first, mi], sex, i) => {
    const r = Object.fromEntries(learner.map(f => [f.key, f.sample]))
    const name = `${last}, ${first} ${mi}`
    return { ...r, rowNo: i + 1, name, nameUpper: name.toUpperCase(), lastName: last, firstName: first, sex,
             lrn: `10000000000${i}`, totalAbsent: i % 3, totalTardy: i % 2, gwa: 84 + i, age: 10 + (i % 2) }
  }
  const male = SAMPLE_BOYS.map((n, i) => row(n, 'M', i)), female = SAMPLE_GIRLS.map((n, i) => row(n, 'F', i))
  const all = [...male, ...female].sort((a, b) => a.name.localeCompare(b.name)).map((r, i) => ({ ...r, rowNo: i + 1 }))
  return { cells, lists: { male, female, all } }
}
