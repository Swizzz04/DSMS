import { GRADING_PERIODS, transmute, getTransmutationTable, getEntryColumns } from '../engines/gradingEngine'
import { orderBySex, sexGroupRows } from './studentOrder'

let XLSX = null
async function getXLSX() {
  if (!XLSX) { const m = await import('xlsx'); XLSX = m.default || m }
  return XLSX
}

/**
 * Export the e-Class Record to Excel — one sheet per grading period plus a
 * summary and the transmutation table.
 *
 * Generic across however many components the active grading framework
 * defines (previously hardcoded to exactly Written Works/Performance
 * Tasks/Quarterly Assessment, with Quarterly Assessment oddly special-cased
 * as a single score rather than summed like the other two — inconsistent
 * with how the entry screen itself computes it). Every component is now
 * treated uniformly: its activities are summed the same way, whatever it's
 * called and however many components the framework has.
 *
 * Columns are the framework's entry columns for the subject area (getEntryColumns), the same ones
 * the e-Class Record screen shows: a plain component is one column group, a component with parts
 * (DO 015, s.2026 Examinations) gets one column group per part (ST1 / ST2 / TE), each weighted by
 * its share of the Initial Grade.
 *
 * @param {object} params.framework — the grading framework these scores were
 *   entered against (components, subjectGroups, transmutationTable,
 *   useTransmutation). Weights come from framework.subjectGroups, so a
 *   school's actual configured weights show up in the export.
 */
export async function exportEClassRecord(params) {
  const XLSX = await getXLSX()
  const {
    subjectName, section, gradeLevel, teacherName, schoolYear, schoolName,
    periodType, subjectArea, activitiesByPeriod, scoresByPeriod, students,
    framework,
  } = params

  const wb = XLSX.utils.book_new()
  const periods = GRADING_PERIODS[periodType] || GRADING_PERIODS.quarterly
  const columns = getEntryColumns(framework, subjectArea)
  const useTransmutation = framework.useTransmutation !== false
  // Same table the screen uses: the framework's own, else the school-wide one (Settings), else DO 8's.
  const transmutationTable = framework.transmutationTable || getTransmutationTable()
  const applyFinal = (initial) => useTransmutation
    ? transmute(initial, transmutationTable)
    : Math.round(Math.min(100, Math.max(0, initial)))
  // DepEd layout: MALE A–Z, then FEMALE A–Z, numbering restarts in each group (utils/studentOrder.js)
  const sorted = orderBySex(students)
  const sexRows = sexGroupRows(sorted)

  // Fill in a sensible default for any column this period's saved
  // activities config predates (e.g. a framework edited after this period's
  // activities were first set up).
  function normalizeActs(acts) {
    const out = { ...acts }
    columns.forEach(c => { if (!out[c.key] || out[c.key].length === 0) out[c.key] = [{ name: c.label, maxScore: 100 }] })
    return out
  }

  // Per-student, per-period stats for every column: sum, max, percentage
  // score, and weighted score — plus the Initial Grade (sum of weighted
  // scores) and whether the student has any score entered at all.
  function computeStudent(scoresForStudent, acts) {
    let initial = 0
    let hasAny = false
    const perComp = {}
    columns.forEach(c => {
      const arr = (scoresForStudent?.[c.key]) || []
      const max = acts[c.key].reduce((s, a) => s + (a.maxScore || 0), 0)
      const sum = arr.reduce((s, v) => s + (Number(v) || 0), 0)
      const pctRaw = max > 0 ? (sum / max) * 100 : 0
      const pct = Math.round(pctRaw * 100) / 100
      const weighted = Math.round(pctRaw * (c.weight || 0) * 100) / 100
      perComp[c.key] = { sum, max, pct, weighted }
      if (arr.some(v => v !== '' && v !== 0)) hasAny = true
      initial += pctRaw * (c.weight || 0)
    })
    return { perComp, initial: Math.round(initial * 100) / 100, hasAny }
  }

  periods.forEach((period, pIdx) => {
    const acts   = normalizeActs(activitiesByPeriod[period.id] || {})
    const scores = scoresByPeriod[period.id] || {}
    const colCounts = {}
    columns.forEach(c => { colCounts[c.key] = acts[c.key].length })

    const rows = []
    rows.push(['', subjectName])
    rows.push(['', section, '', '', schoolName || ''])
    rows.push([]); rows.push([])
    rows.push(['', '', '', '', section])
    rows.push(['', '', '', '', subjectName])
    rows.push(['', '', '', '', period.label])
    rows.push(['', '', '', '', teacherName])
    rows.push([])

    // Column-group row: which component (and part) each block of columns belongs to
    const g = [section, '', '', '']
    columns.forEach(c => {
      g.push(c.subKey ? `${c.componentLabel} · ${c.label}` : c.label)
      for (let i = 1; i < colCounts[c.key] + 3; i++) g.push('')
    })
    rows.push(g)

    // Header row: activity names per column, then TOTAL/PS/WS per column
    const h = ['', 'ID no.', 'STUDENT NAME', '']
    columns.forEach(c => {
      acts[c.key].forEach(a => h.push(a.name))
      h.push('TOTAL', 'PS', 'WS')
    })
    h.push('Initial Grade', (periodType === 'trimester' ? 'Trimester' : 'Quarterly') + ' Grade (' + period.label.split(' ')[0] + ')', 'Adjusted Grades', 'MARK')
    for (let p = pIdx - 1; p >= 0; p--) h.push(periods[p].label)
    rows.push(h)

    // Weight row — "if you scored 100% on this component, it's worth this
    // much of your final grade" — shown under each component's PS/WS columns
    const wr = new Array(h.length).fill('')
    let col = 4
    columns.forEach(c => {
      col += colCounts[c.key]
      wr[col + 1] = 100
      wr[col + 2] = Math.round((c.weight || 0) * 1000) / 10 + '%'
      col += 3
    })
    rows.push(wr)

    // Highest Possible Score row
    const hp = new Array(h.length).fill('')
    hp[2] = 'HIGHEST POSSIBLE SCORE'
    let col2 = 4
    columns.forEach(c => {
      acts[c.key].forEach((a, i) => { hp[col2 + i] = a.maxScore })
      hp[col2 + colCounts[c.key]] = acts[c.key].reduce((s, a) => s + (a.maxScore || 0), 0)
      col2 += colCounts[c.key] + 3
    })
    rows.push(hp); rows.push([])

    sorted.forEach((stu, idx) => {
      if (sexRows[idx].header) rows.push(['', '', sexRows[idx].header])
      const studentScores = scores[stu.id] || {}
      const { perComp, initial, hasAny } = computeStudent(studentScores, acts)
      const finalGrade = hasAny ? applyFinal(initial) : ''

      const r = [sexRows[idx].number, stu.id, stu.name, '']
      columns.forEach(c => {
        const arr = studentScores[c.key] || []
        for (let i = 0; i < colCounts[c.key]; i++) {
          const v = arr[i]
          r.push(v !== undefined && v !== '' ? Number(v) || 0 : '')
        }
        r.push(hasAny ? perComp[c.key].sum : '', hasAny ? perComp[c.key].pct : '', hasAny ? perComp[c.key].weighted : '')
      })
      r.push(hasAny ? initial : '', finalGrade, finalGrade, hasAny ? (finalGrade >= 75 ? 'PASSED' : 'FAILED') : '')

      // Recap of already-computed earlier periods (read-only reference columns)
      for (let p = pIdx - 1; p >= 0; p--) {
        const pastScores = (scoresByPeriod[periods[p].id] || {})[stu.id]
        const pastActs   = normalizeActs(activitiesByPeriod[periods[p].id] || acts)
        let pastGrade = ''
        if (pastScores) {
          const { initial: pastInitial } = computeStudent(pastScores, pastActs)
          pastGrade = applyFinal(pastInitial)
        }
        r.push(pastGrade)
      }
      rows.push(r)
    })

    rows.push([]); rows.push(['', '', 'Date Submitted:']); rows.push(['', '', 'Checked By:'])
    const ws = XLSX.utils.aoa_to_sheet(rows)
    const compColWidths = columns.flatMap(c => [...Array(colCounts[c.key]).fill({ wch: 6 }), { wch: 6 }, { wch: 5 }, { wch: 7 }])
    ws['!cols'] = [{ wch: 4 }, { wch: 14 }, { wch: 22 }, { wch: 10 }, ...compColWidths, { wch: 9 }, { wch: 14 }, { wch: 10 }, { wch: 10 }, ...periods.slice(0, pIdx).map(() => ({ wch: 10 }))]
    XLSX.utils.book_append_sheet(wb, ws, period.label)
  })

  // Summary
  const sr = [[], ['', '', '', schoolName || ''], ['', '', '', 'Grading Sheet'], [],
    ['Subject Teacher:', '', '', '', '', '', '', teacherName], ['Grade and Section:', '', '', '', '', '', '', section], ['Subject:', '', '', '', '', '', '', subjectName], []]
  const sh = ['', 'NAMES', '', '']; periods.forEach(p => sh.push(p.label.toUpperCase())); sh.push('FINAL GRADE', 'REMARKS'); sr.push(sh)
  sorted.forEach((stu, idx) => {
    if (sexRows[idx].header) sr.push(['', sexRows[idx].header])
    const r = [sexRows[idx].number, stu.name, '', ''], pg = []
    periods.forEach(period => {
      const studentScores = (scoresByPeriod[period.id] || {})[stu.id]
      const acts = normalizeActs(activitiesByPeriod[period.id] || {})
      if (!studentScores) { r.push(''); return }
      const { initial, hasAny } = computeStudent(studentScores, acts)
      const t = hasAny ? applyFinal(initial) : ''
      r.push(t); if (t !== '') pg.push(t)
    })
    const f = pg.length > 0 ? Math.round(pg.reduce((a, b) => a + b, 0) / pg.length) : ''
    r.push(f, f >= 75 ? 'PASSED' : f ? 'FAILED' : ''); sr.push(r)
  })
  const sw = XLSX.utils.aoa_to_sheet(sr)
  sw['!cols'] = [{ wch: 4 }, { wch: 15 }, { wch: 10 }, { wch: 10 }, ...periods.map(() => ({ wch: 14 })), { wch: 14 }, { wch: 10 }]
  XLSX.utils.book_append_sheet(wb, sw, 'SUMMARY OF GRADES')

  // Transmutation Table — the one actually in effect for this framework, not
  // always DO 8, s.2015's, and omitted entirely for zero-based grading
  // (useTransmutation: false), since there'd be nothing to show.
  if (useTransmutation) {
    const sortedTable = [...transmutationTable].sort((a, b) => a[0] - b[0])
    const td = [['Transmutation Table', '', ''], ...sortedTable.map(row => [row[0], row[1], row[2]])]
    const tw = XLSX.utils.aoa_to_sheet(td); tw['!cols'] = [{ wch: 9 }, { wch: 9 }, { wch: 9 }]
    XLSX.utils.book_append_sheet(wb, tw, 'Transmutation Table')
  }

  const filename = 'e-Class_Record_' + subjectName.replace(/[^a-zA-Z0-9]/g, '_') + '_' + section.replace(/[^a-zA-Z0-9]/g, '_') + '_' + schoolYear + '.xlsx'
  XLSX.writeFile(wb, filename)
  return filename
}