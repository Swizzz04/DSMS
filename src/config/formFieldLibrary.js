// formFieldLibrary.js — ALMIRENE DX
// Every value a School Form template can be filled with, listed once. The Map fields editor
// (Settings → Form Templates) offers these for any form, built-in or custom, so a new column on a
// DepEd form, or a new form, is placed by the Tech Admin instead of coded.
//
//   scope 'header'  — one value for the whole form (school, class)   → mapped to a cell
//   scope 'learner' — one value per learner                          → mapped to a list column
//
// Same shape as DOCUMENT_FORMAT_FIELDS in appConfig.js ({ group, key, label, sample }), so the two
// can become one library later. The values come from buildFormContext() in teacherFormsBridge.js;
// a key added here must be supplied there (a test checks that every key gets a value).
// Keys are stored in saved mappings: rename one only with a migration.

export const FORM_FIELD_LIBRARY = [
  // School (Settings → School Info)
  { scope: 'header',  group: 'School',     key: 'schoolName',   label: 'School name',            sample: 'Sample School' },
  { scope: 'header',  group: 'School',     key: 'schoolId',     label: 'School ID',              sample: '123456' },
  { scope: 'header',  group: 'School',     key: 'region',       label: 'Region',                 sample: 'VII' },
  { scope: 'header',  group: 'School',     key: 'division',     label: 'Division',               sample: 'Sample Division' },
  { scope: 'header',  group: 'School',     key: 'district',     label: 'District',               sample: 'Sample District' },
  { scope: 'header',  group: 'School',     key: 'campusName',   label: 'Campus',                 sample: 'Main Campus' },
  // Class (the section being exported)
  { scope: 'header',  group: 'Class',      key: 'schoolYear',   label: 'School year',            sample: '2026-2027' },
  { scope: 'header',  group: 'Class',      key: 'gradeLevel',   label: 'Grade level',            sample: 'Grade 4' },
  { scope: 'header',  group: 'Class',      key: 'section',      label: 'Section',                sample: 'Rizal' },
  { scope: 'header',  group: 'Class',      key: 'month',        label: 'Month (forms exported per month)', sample: 'June' },
  { scope: 'header',  group: 'Class',      key: 'learnerCount', label: 'Number of learners',     sample: '10' },
  { scope: 'header',  group: 'Class',      key: 'maleCount',    label: 'Number of boys',         sample: '5' },
  { scope: 'header',  group: 'Class',      key: 'femaleCount',  label: 'Number of girls',        sample: '5' },
  { scope: 'header',  group: 'Class',      key: 'dateToday',    label: 'Date exported',          sample: '06/15/2026' },
  { scope: 'header',  group: 'Attendance', key: 'schoolDays',   label: 'Days of classes (month: days attendance was taken)', sample: '21' },
  // Learner
  { scope: 'learner', group: 'Learner',    key: 'rowNo',        label: 'No. (1, 2, 3 … in the list)', sample: '1' },
  { scope: 'learner', group: 'Learner',    key: 'lrn',          label: 'LRN',                    sample: '100000000001' },
  { scope: 'learner', group: 'Learner',    key: 'studentId',    label: 'Student ID',             sample: '2026-1001' },
  { scope: 'learner', group: 'Learner',    key: 'name',         label: "Learner's name (LAST, First M.)", sample: 'DELA CRUZ, Juan M.' },
  { scope: 'learner', group: 'Learner',    key: 'nameUpper',    label: "Learner's name (UPPERCASE)", sample: 'DELA CRUZ, JUAN M.' },
  { scope: 'learner', group: 'Learner',    key: 'lastName',     label: 'Last name',              sample: 'DELA CRUZ' },
  { scope: 'learner', group: 'Learner',    key: 'firstName',    label: 'First name',             sample: 'Juan' },
  { scope: 'learner', group: 'Learner',    key: 'middleName',   label: 'Middle name',            sample: 'Mendoza' },
  { scope: 'learner', group: 'Learner',    key: 'sex',          label: 'Sex (M / F)',            sample: 'M' },
  { scope: 'learner', group: 'Learner',    key: 'birthdate',    label: 'Birthdate (MM/DD/YYYY)', sample: '08/15/2016' },
  { scope: 'learner', group: 'Learner',    key: 'age',          label: 'Age (as of the 1st Friday of June)', sample: '10' },
  { scope: 'learner', group: 'Learner',    key: 'religion',     label: 'Religion',               sample: 'Catholic' },
  { scope: 'learner', group: 'Learner',    key: 'address',      label: 'Address',                sample: 'Purok 1, Sample City' },
  { scope: 'learner', group: 'Learner',    key: 'contactNumber',label: 'Contact number',         sample: '09170000000' },
  { scope: 'learner', group: 'Learner',    key: 'fatherName',   label: "Father's name",          sample: 'Pedro Dela Cruz' },
  { scope: 'learner', group: 'Learner',    key: 'motherName',   label: "Mother's name",          sample: 'Maria Dela Cruz' },
  // Attendance (the month chosen on Teacher Forms)
  { scope: 'learner', group: 'Attendance', key: 'totalPresent', label: 'Days present (month, late counts as present)', sample: '20' },
  { scope: 'learner', group: 'Attendance', key: 'totalAbsent',  label: 'Days absent (month)',    sample: '1' },
  { scope: 'learner', group: 'Attendance', key: 'totalTardy',   label: 'Days tardy (month)',     sample: '0' },
  // Grades (posted grades, last grading period of the school year)
  { scope: 'learner', group: 'Grades',     key: 'gwa',          label: 'General average',        sample: '88' },
  { scope: 'learner', group: 'Grades',     key: 'action',       label: 'Action taken (PROMOTED / RETAINED)', sample: 'PROMOTED' },
  { scope: 'learner', group: 'Grades',     key: 'failedAreas',  label: 'Failed learning areas',  sample: '' },
]

const byKey = new Map(FORM_FIELD_LIBRARY.map(f => [f.key, f]))

/** One library entry by key, or null. */
export const formField = (key) => byKey.get(key) || null

/** The label to show for a key (the key itself if the library no longer has it). */
export const formFieldLabel = (key) => byKey.get(key)?.label || key

/** Entries of one scope, in library order. */
export const formFieldsOf = (scope) => FORM_FIELD_LIBRARY.filter(f => f.scope === scope)

/** GroupedSelect groups for one scope, leaving out keys already placed. */
export function formFieldGroups(scope, exclude = []) {
  const skip = new Set(exclude)
  const groups = []
  for (const f of formFieldsOf(scope)) {
    if (skip.has(f.key)) continue
    let g = groups.find(x => x.label === f.group)
    if (!g) groups.push(g = { label: f.group, options: [] })
    g.options.push({ value: f.key, label: f.label })
  }
  return groups
}
