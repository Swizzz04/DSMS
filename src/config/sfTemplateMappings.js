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
      curriculum: 'J5', schoolName: 'C7', gradeLevel: 'J7', section: 'M7',
    },
    lists: [
      { key: 'male',   label: 'Boys',  startRow: 13, endRow: 32, columns: SF5_LIST_COLUMNS },
      { key: 'female', label: 'Girls', startRow: 34, endRow: 59, columns: SF5_LIST_COLUMNS },
    ],
  },
}

/** The forms whose uploaded template ALMIRENE fills (others export a generated sheet). */
export const SF_TEMPLATE_FILLABLE = Object.keys(DEFAULT_SF_MAPPINGS)
