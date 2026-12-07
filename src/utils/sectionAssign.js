/**
 * sectionAssign.js — plans for putting many students into sections at once.
 * Pure functions (no React, no localStorage). Seat counts come from utils/sectionCapacity.js.
 *
 * A student here is { id, lastName, firstName, section }.
 *   planAutoAssign  places students who have no section: even split, A-Z by last name.
 *   planMove        moves chosen students into one section, respecting the seat limit and the role.
 */
import { OVERRIDE_ROLES } from './sectionCapacity'

const norm = (v) => String(v ?? '').trim().toLowerCase()

/** A-Z by last name, then first name, then id (stable, so a re-run gives the same result). */
export function sortStudents(list) {
  return [...(list || [])].sort((a, b) =>
    norm(a.lastName).localeCompare(norm(b.lastName)) ||
    norm(a.firstName).localeCompare(norm(b.firstName)) ||
    String(a.id).localeCompare(String(b.id)))
}

/**
 * Even split of the students who have no section.
 *  - Uses only as many sections as the seat limit needs (10 students, 2 seats → 5 sections, in name order).
 *  - Sections that already have students are topped up so sizes end up as even as possible;
 *    nobody already placed is moved.
 *  - Students are cut into A-Z blocks: the first block goes to the first section, and so on.
 *  - A section never goes over `capacity`; students who do not fit are returned in `unplaced`.
 * @returns {{ assignments: {id, section}[], perSection: {name, existing, added, total}[], unplaced: string[] }}
 */
export function planAutoAssign({ students, sectionNames, counts, capacity }) {
  const names = [...new Set((sectionNames || []).filter(Boolean))]
  const waiting = sortStudents((students || []).filter(s => !s.section))
  if (waiting.length === 0) return { assignments: [], perSection: [], unplaced: [] }
  if (names.length === 0 || !(capacity >= 1)) {
    return { assignments: [], perSection: [], unplaced: waiting.map(s => s.id) }
  }

  const existing = names.map(n => counts?.[n] || 0)
  const total = existing.reduce((a, b) => a + b, 0) + waiting.length
  let lastUsed = -1
  existing.forEach((c, i) => { if (c > 0) lastUsed = i })
  const used = Math.min(names.length, Math.max(1, Math.ceil(total / capacity), lastUsed + 1))

  const added = new Array(used).fill(0)
  let left = waiting.length
  while (left > 0) {
    let pick = -1
    for (let i = 0; i < used; i++) {
      if (existing[i] + added[i] >= capacity) continue
      if (pick === -1 || existing[i] + added[i] < existing[pick] + added[pick]) pick = i
    }
    if (pick === -1) break
    added[pick]++; left--
  }

  const assignments = []
  let at = 0
  for (let i = 0; i < used; i++) {
    for (let k = 0; k < added[i]; k++) assignments.push({ id: waiting[at++].id, section: names[i] })
  }
  return {
    assignments,
    perSection: names.slice(0, used).map((name, i) => ({ name, existing: existing[i], added: added[i], total: existing[i] + added[i] })),
    unplaced: waiting.slice(at).map(s => s.id),
  }
}

/**
 * Move chosen students into `section` (or clear their section when `section` is '').
 *  - Students already in that section are skipped.
 *  - Registrars may only fill the seats that are left; the rest are `blocked`.
 *  - Admin / Technical Admin may go over the limit: the students beyond the free seats are
 *    flagged `override: true` and `needsConfirm` is set so the page can ask "Move anyway?".
 * @returns {{ moves: {id, section, override}[], blocked: string[], skipped: number, needsConfirm: boolean, overBy: number }}
 */
export function planMove({ students, section, counts, capacity, role }) {
  const list = sortStudents(students)
  if (!section) {
    const moves = list.filter(s => s.section).map(s => ({ id: s.id, section: '', override: false }))
    return { moves, blocked: [], skipped: list.length - moves.length, needsConfirm: false, overBy: 0 }
  }
  const mover = list.filter(s => s.section !== section)
  const skipped = list.length - mover.length
  const free = Math.max(0, capacity - (counts?.[section] || 0))
  const canOverride = OVERRIDE_ROLES.includes(role)
  const fit = mover.slice(0, free)
  const extra = mover.slice(free)
  const moves = fit.map(s => ({ id: s.id, section, override: false }))
  if (canOverride) {
    extra.forEach(s => moves.push({ id: s.id, section, override: true }))
    return { moves, blocked: [], skipped, needsConfirm: extra.length > 0, overBy: extra.length }
  }
  return { moves, blocked: extra.map(s => s.id), skipped, needsConfirm: false, overBy: 0 }
}
