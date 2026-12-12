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
