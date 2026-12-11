// sfTemplateMappings.js — ALMIRENE DX
// Ready-made mappings for the School Form templates schools usually upload: where each value goes in
// the DepEd layouts (measured from the editable SF2/SF5 files published on teachpinas.com, SY 2026–2027).
// A school whose file is laid out differently changes the mapping in Settings (Map fields, step 2b).
// The template files themselves are not shipped with ALMIRENE; each school uploads its own copy.
// Shape: see src/utils/sfTemplateFill.js.

/** Marks in the daily columns: absent 'x', late 'L'. Present is left blank. */
export const DEFAULT_DAY_MARKS = { absentMark: 'x', lateMark: 'L' }

const SF2_LIST_COLUMNS ={ name: 'B', totalAbsent: 'AC', totalTardy: 'AD' }
const SF5_LIST_COLUMNS = { lrn: 'A', name: 'B', gwa: 'F', action: 'G', failedAreas: 'I' }

export const DEFAULT_SF_MAPPINGS = {
  // School Form 2 (SF2) Daily Attendance Report of Learners
  sf2: {
    layout: 'DepEd SF2 — Daily Attendance Report of Learners',
    cells: { schoolId: 'C6', schoolYear: 'K6', month: 'X6', schoolName: 'C8', gradeLevel: 'X8', section: 'AC8', schoolDays: 'AG63' },
    // 25 day columns D–AB: the date goes in row 11, the weekday letter in row 12. Learners present each
    // day go in the MALE (34), FEMALE (60) and Combined (61) TOTAL Per Day rows.
    days: { dateRow: 11, weekdayRow: 12, firstCol: 'D', lastCol: 'AB', ...DEFAULT_DAY_MARKS,
            totalRows: { male: 34, female: 60, all: 61 } },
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
//   days: true — the form has daily attendance columns (Map fields shows "Daily columns")
export const SF_MAPPING_FIELDS = {
  sf2: { lists: [{ key: 'male', label: 'Boys' }, { key: 'female', label: 'Girls' }], days: true },
  sf5: { lists: [{ key: 'male', label: 'Boys' }, { key: 'female', label: 'Girls' }] },
}

/**
 * Made-up grades for a grades table in the sample preview: one row per subject placed in the mapping.
 * Pure: the preview shows them on the first made-up learner's sheet.
 */
export function sampleGradesFor(subjects = []) {
  return Object.fromEntries(subjects.map((sub, i) => {
    const p = [84 + (i % 5), 85 + (i % 6), 86 + (i % 4), 87 + (i % 3)]
    const final = Math.round(p.reduce((a, b) => a + b, 0) / p.length)
    return [sub, { p1: p[0], p2: p[1], p3: p[2], p4: p[3], final, remarks: 'Passed' }]
  }))
}

// Made-up learners for the editor's sample preview (never real learners)
const SAMPLE_BOYS  = [['ABAD', 'Carlo', 'M.'], ['BAUTISTA', 'Luis', 'R.'], ['CRUZ', 'Miguel', 'A.'], ['DIAZ', 'Paolo', 'S.'], ['ESPINO', 'Rafael', 'T.']]
const SAMPLE_GIRLS = [['AQUINO', 'Bea', 'L.'], ['CASTRO', 'Dana', 'P.'], ['FLORES', 'Ella', 'M.'], ['GARCIA', 'Ivy', 'R.'], ['LOPEZ', 'Mia', 'C.']]

/** Made-up data with every library value, shaped like a real export, for the sample preview. */
export function sampleDataFor(library) {
  const header  = library.filter(f => f.scope === 'header')
  const learner = library.filter(f => f.scope === 'learner')
  const cells = Object.fromEntries(header.map(f => [f.key, f.sample]))
  // A made-up month for the daily columns: the weekdays of June 2026 and one Saturday class
  const days = []
  for (let d = 1; d <= 30; d++) {
    const dow = new Date(Date.UTC(2026, 5, d)).getUTCDay()
    if ((dow >= 1 && dow <= 5) || d === 13) days.push(`2026-06-${String(d).padStart(2, '0')}`)
  }
  const sampleAttendance = (i) => Object.fromEntries(days.map((date, k) => [date,
    (k + i) % 9 === 0 ? 'absent' : (k + 2 * i) % 13 === 0 ? 'late' : 'present']))
  const row = ([last, first, mi], sex, i) => {
    const r = Object.fromEntries(learner.map(f => [f.key, f.sample]))
    const name = `${last}, ${first} ${mi}`
    const attendance = sampleAttendance(sex === 'F' ? i + 5 : i)
    const count = (s) => Object.values(attendance).filter(v => v === s).length
    return { ...r, rowNo: i + 1, name, nameUpper: name.toUpperCase(), lastName: last, firstName: first, sex,
             lrn: `10000000000${i}`, attendance, totalAbsent: count('absent'), totalTardy: count('late'),
             totalPresent: count('present') + count('late'), gwa: 84 + i, age: 10 + (i % 2) }
  }
  const male = SAMPLE_BOYS.map((n, i) => row(n, 'M', i)), female = SAMPLE_GIRLS.map((n, i) => row(n, 'F', i))
  const all = [...male, ...female].sort((a, b) => a.name.localeCompare(b.name)).map((r, i) => ({ ...r, rowNo: i + 1 }))
  return { cells: { ...cells, schoolDays: days.length }, lists: { male, female, all }, days }
}
