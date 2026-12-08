// Pure reorder helper for SortableList (drag to reorder). No React, so it runs in the Node tests.

/** New order after dropping the item `activeId` onto `overId`. Same array back when nothing moves. */
export function reorderByIds(items, ids, activeId, overId) {
  if (!overId || activeId === overId) return items
  const from = ids.indexOf(activeId)
  const to   = ids.indexOf(overId)
  if (from < 0 || to < 0) return items
  const next = [...items]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  return next
}
