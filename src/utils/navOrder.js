/**
 * navOrder.js — the order of the sidebar: sections with their pages, Dashboard on top.
 * ─────────────────────────────────────────────────────────────────
 * priority (from NAV_PRIORITY_BY_ROLE) lists the pages a role opens most. Their sections come
 * first, in the order those pages are listed, and inside a section the listed pages lead in that
 * order. Everything else is A–Z: sections by name, pages by label. Pages with no section go last.
 * Pure: no storage, no React. Returns the flat list the sidebar draws, with
 * { type: 'divider', label } entries between sections.
 * ─────────────────────────────────────────────────────────────────
 */
const NONE = '__none__'
const az = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })

export function orderNav(items, sectionOf, priority = []) {
  if (!items.length) return []
  const [first, ...rest] = items                       // Dashboard stays on top
  const bySection = {}
  let current = null
  rest.forEach(item => {
    // An item with no section joins the section of the item before it
    const sec = sectionOf(item.id) || current
    current = sec
    const key = sec || NONE
    ;(bySection[key] = bySection[key] || []).push(item)
  })

  const rank = (id) => { const i = priority.indexOf(id); return i < 0 ? Infinity : i }
  const sectionRank = (key) => Math.min(...bySection[key].map(i => rank(i.id)))
  const sections = Object.keys(bySection).sort((a, b) => {
    if (a === NONE) return 1
    if (b === NONE) return -1
    return (sectionRank(a) - sectionRank(b)) || az(a, b)
  })

  const out = [first]
  sections.forEach(key => {
    if (key !== NONE) out.push({ type: 'divider', label: key })
    out.push(...[...bySection[key]].sort((a, b) => {
      const ra = rank(a.id), rb = rank(b.id)
      if (ra !== rb) return ra - rb
      return az(a.label, b.label)
    }))
  })
  return out
}
