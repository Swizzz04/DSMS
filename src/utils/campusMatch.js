/**
 * campusMatch.js — exact campus matching.
 * ─────────────────────────────────────────────────────────────────
 * Records name a campus by its name ("Carcar City Campus") or its key ("Carcar"). Matching part of
 * a name (.includes) lets one campus pick up another's records ("Carcar" inside "Carcar City
 * Campus", or two campuses sharing a word), so names and keys are compared whole.
 *
 *   const mine = campusIdsFor([user.campus, user.campusKey], activeCampuses)
 *   mine.has(record.campus)
 * ─────────────────────────────────────────────────────────────────
 */

/** Every name and key that means the same campus as the given ones (a Set of strings). */
export function campusIdsFor(refs, campuses = []) {
  const ids = new Set((Array.isArray(refs) ? refs : [refs]).filter(Boolean))
  ;(campuses || []).forEach(c => {
    if (ids.has(c?.name) || ids.has(c?.key)) {
      if (c.name) ids.add(c.name)
      if (c.key) ids.add(c.key)
    }
  })
  return ids
}
