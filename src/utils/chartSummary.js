/**
 * chartSummary.js — a short text version of a chart, for screen readers.
 * Canvas charts can't be read aloud, so the box around each chart gets role="img" and this text:
 *   chartSummary('Enrollment Status', data)
 *   → 'Enrollment Status. Approved: 12, Pending: 3.'
 *   → with several datasets: 'Revenue vs Outstanding. Collected: Carcar 50,000, Talisay 20,000. Outstanding: …'
 * Works on chart.js `data` ({ labels, datasets: [{ label, data }] }). Pure.
 */
const fmt = (v) => (typeof v === 'number' ? v.toLocaleString('en-PH', { maximumFractionDigits: 2 }) : String(v ?? '—'))

export function chartSummary(title, data) {
  const labels = data?.labels || []
  const sets = (data?.datasets || []).filter(d => Array.isArray(d?.data))
  if (!labels.length || !sets.length) return `${title}. No data.`
  if (sets.length === 1) {
    return `${title}. ${labels.map((l, i) => `${l}: ${fmt(sets[0].data[i])}`).join(', ')}.`
  }
  return `${title}. ${sets.map(d => `${d.label || 'Series'}: ${labels.map((l, i) => `${l} ${fmt(d.data[i])}`).join(', ')}`).join('. ')}.`
}
