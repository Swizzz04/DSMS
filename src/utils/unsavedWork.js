/**
 * unsavedWork.js — a small shared list of work that is on screen but not saved yet.
 * ─────────────────────────────────────────────────────────────────
 * Pages that already know when they have unsaved changes (Settings tabs, Attendance daily marks)
 * report them here, so the "Still there?" sign-out warning can name what would be lost instead of
 * warning everyone, every time. Nothing is stored: the list lives in memory and empties on reload,
 * and each page removes its entries when it saves, discards or closes.
 *
 *   markUnsaved('attendance:sec-1', 'Attendance for Grade 4 – Rizal, Dec 12')
 *   clearUnsaved('attendance:sec-1')
 *   clearUnsavedStartingWith('settings:')
 *   listUnsaved()   // → ['Attendance for Grade 4 – Rizal, Dec 12']
 * ─────────────────────────────────────────────────────────────────
 */

const entries = new Map()   // key → label

export function markUnsaved(key, label) {
  if (!key) return
  entries.set(key, label || key)
}

export function clearUnsaved(key) {
  entries.delete(key)
}

export function clearUnsavedStartingWith(prefix) {
  for (const key of [...entries.keys()]) if (key.startsWith(prefix)) entries.delete(key)
}

/** Labels of everything unsaved right now, in the order it was first reported. */
export function listUnsaved() {
  return [...new Set(entries.values())]
}

// ── Asking before leaving ──────────────────────────────────────────
// The page with unsaved work registers a guard (hooks/useLeaveGuard.js). Anything that would
// throw that work away from outside the page, such as the campus switch in the header, calls
// confirmLeave(go, reason) instead of going straight ahead: the guard asks "Leave without saving?"
// and calls go() only if the user agrees. With no guard, go() runs at once.
//   reason: 'page' (leaving the page) or 'campus' (switching campus; a page may let it through
//   when its unsaved work doesn't depend on the campus)

const guards = []

/** Registers a guard `(go, reason) => void`; returns the function that removes it. */
export function setLeaveGuard(guard) {
  guards.push(guard)
  return () => { const i = guards.lastIndexOf(guard); if (i >= 0) guards.splice(i, 1) }
}

export function confirmLeave(go, reason = 'page') {
  const guard = guards[guards.length - 1]
  if (guard) guard(go, reason)
  else go()
}
