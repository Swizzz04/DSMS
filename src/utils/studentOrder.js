// Student order for the Basic Ed e-Class Record and its Excel export (DepEd layout):
// MALE first, then FEMALE, each A–Z by name ("Last, First Middle", so by last name).
// Pure functions: no React, no storage.
//
// Gender is required on enrollment, so every enrolled student is Male or Female. A record with no
// gender saved (an old or hand-made one) is listed after the two groups, with no label, so no
// student ever disappears from a grade sheet.

import { normaliseSex } from './teacherFormsBridge'

export const SEX_GROUPS = [
  { key: 'M', label: 'MALE' },
  { key: 'F', label: 'FEMALE' },
]

const byName = (getName) => (a, b) => String(getName(a) || '').localeCompare(String(getName(b) || ''))

/**
 * Males A–Z, then females A–Z, then anyone with no gender saved (A–Z).
 * @param {Array}    list
 * @param {Function} getSex   item -> 'Male' | 'Female' | 'M' | 'F' | ... (default: item.gender)
 * @param {Function} getName  item -> name (default: item.name)
 */
export function orderBySex(list, getSex = s => s.gender, getName = s => s.name) {
  const sort = byName(getName)
  const male   = []
  const female = []
  const other  = []
  for (const s of list || []) {
    const sex = normaliseSex(getSex(s))
    if (sex === 'M') male.push(s)
    else if (sex === 'F') female.push(s)
    else other.push(s)
  }
  return [...male.sort(sort), ...female.sort(sort), ...other.sort(sort)]
}

/**
 * For a list already in orderBySex order: where each group starts and each row's number in its
 * group (numbering restarts at 1 for FEMALE).
 * @returns {{ sex: 'M'|'F'|'', header: string|null, count: number, number: number }[]}
 *   one entry per item: `header` is the group label on the group's first item ('MALE · 18'),
 *   null elsewhere and for items with no gender; `number` is the 1-based number in the group.
 */
export function sexGroupRows(ordered, getSex = s => s.gender) {
  const sexes = (ordered || []).map(s => normaliseSex(getSex(s)))
  const counts = { M: 0, F: 0, '': 0 }
  sexes.forEach(x => { counts[x] += 1 })
  const seen = { M: 0, F: 0, '': 0 }
  return sexes.map(sex => {
    seen[sex] += 1
    const group = SEX_GROUPS.find(g => g.key === sex)
    return {
      sex,
      header: group && seen[sex] === 1 ? `${group.label} · ${counts[sex]}` : null,
      count: counts[sex],
      number: seen[sex],
    }
  })
}
