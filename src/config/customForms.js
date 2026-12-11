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
//     department: 'basicEd' }             // Teacher Forms is DepEd (Basic Ed) only for now
// Forms saved before these settings existed read as a one-list class form with no month.

export const CUSTOM_FORM_KINDS = [
  { value: 'classList',  label: 'Class list — one sheet for the whole section' },
  { value: 'perLearner', label: 'One per learner — a copy of the sheet for each learner' },
]

export const LIST_LAYOUTS = [
  { value: 'all',   label: 'All learners in one list' },
  { value: 'bySex', label: 'Boys and girls in separate lists' },
]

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
    department: 'basicEd',
  }
}

/** Short wording of a custom form's settings, for its card in Settings. */
export function describeCustomForm(form) {
  const f = normaliseCustomForm(form)
  const kind = f.kind === 'perLearner' ? 'One per learner' : (f.listLayout === 'bySex' ? 'Class list (boys and girls)' : 'Class list')
  return [kind, f.needsMonth ? 'per month' : null, 'Basic Ed'].filter(Boolean).join(' · ')
}

/**
 * What the Map fields editor asks for on a custom form:
 *   perLearner → values on one sheet (copied per learner), no lists
 *   classList  → one list of all learners, or a Boys and a Girls list
 *   classList exported per month → also "Daily columns" (a mark per school day, like SF2)
 */
export function customMappingFields(form) {
  const f = normaliseCustomForm(form)
  if (f.kind === 'perLearner') return { lists: [], perLearner: true }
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
