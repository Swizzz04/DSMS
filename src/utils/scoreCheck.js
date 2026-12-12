/**
 * Score checks for the e-Class Record grid (pure).
 * ─────────────────────────────────────────────────────────────────
 * A number input's max is only a hint, so a typed 55 on a 5-point quiz, or a minus sign,
 * used to slip through and change the component percentage. These checks mark such a
 * cell red and keep Submit disabled until it is fixed.
 */

/**
 * What is wrong with one score, or null when it is fine. '' (not entered yet) is fine.
 *   'Numbers only' · 'Not below 0' · 'Max 20'
 */
export function scoreProblem(value, maxScore) {
  if (value === '' || value === null || value === undefined) return null
  const s = String(value).trim()
  if (s === '') return null
  if (/^-/.test(s)) return 'Not below 0'
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(s)) return 'Numbers only'
  const n = Number(s)
  if (Number(maxScore) > 0 && n > Number(maxScore)) return `Max ${maxScore}`
  return null
}

/**
 * How a typed cell is stored: a clean number as a number ('18' → 18, '7.5' → 7.5), anything
 * else as typed ('7.', '-', 'abc'), so a half-typed decimal is not cut and a wrong entry
 * stays visible in red. Totals read it with Number(v) || 0.
 */
export function storedScore(typed) {
  if (typed === '') return ''
  const n = Number(typed)
  return typed.trim() !== '' && Number.isFinite(n) && String(n) === typed.trim() ? n : typed
}

/**
 * Every out-of-range score in the grid: [{ studentIdx, column, item, problem }].
 * `activities[column][item].maxScore` is the highest possible score.
 */
export function gridScoreProblems(rows, columns, activities) {
  const out = []
  rows.forEach((row, studentIdx) => {
    for (const c of columns) {
      ;(row.scores?.[c.key] || []).forEach((v, item) => {
        const problem = scoreProblem(v, activities?.[c.key]?.[item]?.maxScore)
        if (problem) out.push({ studentIdx, column: c.key, item, problem })
      })
    }
  })
  return out
}
