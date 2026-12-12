/**
 * listFilterParam.js — read a list filter from the page address, e.g. /enrollments?status=pending.
 * Dashboard cards link to a page with its filter already set; the page reads it once when it
 * opens. Only the values the page knows are accepted; anything else falls back.
 *
 *   useState(() => filterFromUrl(location.search, 'status', ['pending', 'approved'], 'all'))
 */
export function filterFromUrl(search, key, allowed, fallback) {
  try {
    const value = new URLSearchParams(search || '').get(key)
    return value && allowed.includes(value) ? value : fallback
  } catch {
    return fallback
  }
}
