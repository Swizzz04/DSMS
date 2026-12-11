// customForms.js — ALMIRENE DX
// Forms a school adds itself in Settings → Form Templates ("Add Form"). Each one is filled from the
// same values as the DepEd School Forms (config/formFieldLibrary.js), on the school's own Excel file,
// placed with Map fields. Pure rules only: storage is in utils/teacherFormsBridge.js.
//
// Saved shape (almirene_custom_form_types):
//   { id, label, description, isDefault: false, campusKey?, campus?,
//     kind: 'classList' | 'perLearner',   // one sheet for the section, or one sheet copy per learner
//     listLayout: 'all' | 'bySex',        // classList only: one list, or boys and girls in separate lists
//     needsMonth: boolean,                // Teacher Forms asks for a month (attendance-style forms)
//     replaces: '' | 'sf1' | 'sf2' | …,   // a built-in Teacher Forms export this form takes over
//     department: 'basicEd' }             // Teacher Forms is DepEd (Basic Ed) only for now
// A form that replaces a built-in export has no card of its own in Teacher Forms: the built-in card
// exports the school's file for the grades it has one for, and ALMIRENE's own sheet for the rest.
// Forms saved before these settings existed read as a one-list class form with no month.

export const CUSTOM_FORM_KINDS = [
  { value: 'classList',  label: 'Class list — one sheet for the whole section' },
  { value: 'perLearner', label: 'One per learner — a copy of the sheet for each learner' },
]

export const LIST_LAYOUTS = [
  { value: 'all',   label: 'All learners in one list' },
  { value: 'bySex', label: 'Boys and girls in separate lists' },
]

/** The built-in Teacher Forms exports a school's own form can take over. */
export const REPLACEABLE_FORMS = [
  { value: '',     label: 'None: a separate form' },
  { value: 'sf1',  label: 'SF1 · School Register' },
  { value: 'sf2',  label: 'SF2 · Daily Attendance' },
  { value: 'sf5',  label: 'SF5 · Promotion and Proficiency' },
  { value: 'sf8',  label: 'SF8 · Health and Nutrition' },
  { value: 'sf9',  label: 'SF9 · Report Card' },
  { value: 'sf10', label: 'SF10 · Permanent Record' },
]
const REPLACEABLE = new Set(REPLACEABLE_FORMS.map(r => r.value).filter(Boolean))

/** Ids a custom form may not take (they name the built-in forms and their old template rows). */
export const RESERVED_FORM_IDS = new Set([...REPLACEABLE, 'e-class-record'])

const KINDS = new Set(CUSTOM_FORM_KINDS.map(k => k.value))
const LAYOUTS = new Set(LIST_LAYOUTS.map(l => l.value))

/** A custom form with every setting filled in (older saves get the defaults). */
export function normaliseCustomForm(form) {
  const f = form || {}
  return {
    ...f,
    kind:       KINDS.has(f.kind) ? f.kind : 'classList',
    listLayout: LAYOUTS.has(f.listLayout) ? f.listLayout : 'all',
    needsMonth: !!f.needsMonth,
    replaces:   REPLACEABLE.has(f.replaces) ? f.replaces : '',
    department: 'basicEd',
  }
}

/** Short wording of a custom form's settings, for its card in Settings. */
export function describeCustomForm(form) {
  const f = normaliseCustomForm(form)
  const kind = f.kind === 'perLearner' ? 'One per learner' : (f.listLayout === 'bySex' ? 'Class list (boys and girls)' : 'Class list')
  const replaces = f.replaces ? `Replaces ${f.replaces.toUpperCase()}` : null
  return [kind, f.needsMonth ? 'per month' : null, 'Basic Ed', replaces].filter(Boolean).join(' · ')
}

/**
 * What the Map fields editor asks for on a custom form:
 *   perLearner → values on one sheet (copied per learner), no lists, and a grades table (SF9)
 *   classList  → one list of all learners, or a Boys and a Girls list
 *   classList exported per month → also "Daily columns" (a mark per school day, like SF2)
 */
export function customMappingFields(form) {
  const f = normaliseCustomForm(form)
  if (f.kind === 'perLearner') return { lists: [], perLearner: true, grid: true }
  const lists = f.listLayout === 'bySex'
    ? [{ key: 'male', label: 'Boys' }, { key: 'female', label: 'Girls' }]
    : [{ key: 'all', label: 'Learners' }]
  return f.needsMonth ? { lists, days: true } : { lists }
}

/**
 * A saved mapping still matches the form's current settings? (The kind or list layout can be changed
 * after mapping; then the form must be mapped again before Teacher Forms offers it.)
 */
export function mappingMatchesForm(mapping, form) {
  if (!mapping) return false
  const want = customMappingFields(form)
  if (want.perLearner) return !!mapping.perLearner
  if (mapping.perLearner) return false
  const keys = (mapping.lists || []).map(l => l.key).sort().join(',')
  return keys === want.lists.map(l => l.key).sort().join(',')
}

/**
 * The custom forms a campus uses: its own, plus ones saved with no campus (shared by every campus).
 * `campus` may be the campus key or its name. Basic Ed only for now.
 */
export function customFormsForCampus(list, campus) {
  return (list || [])
    .filter(f => !f.isDefault)
    .filter(f => !f.campusKey || (campus && (f.campusKey === campus || f.campus === campus)))
    .map(normaliseCustomForm)
    .filter(f => f.department === 'basicEd')
}
