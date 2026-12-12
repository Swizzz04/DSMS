/**
 * TeacherToday — the teacher's dashboard list for today: each class, and whether today's
 * attendance is marked yet, with a button straight to it.
 * ─────────────────────────────────────────────────────────────────
 * Basic Ed attendance is kept per section (all subjects share it), so a section shows once with
 * its subjects listed; college attendance is per subject, so each subject is its own row.
 * "Mark attendance" opens Attendance on that class (location state openClass).
 * ─────────────────────────────────────────────────────────────────
 */
import { useNavigate } from 'react-router-dom'
import { Calendar, CheckCircle2, Clock, ChevronRight } from 'lucide-react'
import { getTeacherClasses } from '../../utils/subjectLoadBridge'
import { isAttendanceRecorded, getTodayString } from '../../utils/attendanceBridge'

/** Today's rows: one per Basic Ed section, one per college subject (pure; exported for tests). */
export function todayRows(classes, isRecorded, today) {
  const rows = []
  const bySection = {}
  classes.forEach(c => {
    if (c.department === 'college') {
      rows.push({ key: `${c.sectionId}_${c.subjectId}`, title: `${c.gradeLevel} – ${c.section}`, subjects: [c.subjectName],
        open: c, done: isRecorded(c.sectionId, today, c.subjectId) })
      return
    }
    if (!bySection[c.sectionId]) {
      bySection[c.sectionId] = { key: c.sectionId, title: `${c.gradeLevel} – ${c.section}`, subjects: [],
        open: c, done: isRecorded(c.sectionId, today, null) }
      rows.push(bySection[c.sectionId])
    }
    bySection[c.sectionId].subjects.push(c.subjectName)
  })
  // Not marked first, then by name
  return rows.sort((a, b) => (a.done - b.done) || a.title.localeCompare(b.title, undefined, { numeric: true }))
}

export default function TeacherToday({ campusKey, schoolYear, user }) {
  const navigate = useNavigate()
  const today = getTodayString()
  const rows = todayRows(getTeacherClasses({ campusKey, schoolYear, user }), isAttendanceRecorded, today)
  const left = rows.filter(r => !r.done).length
  const dateLabel = new Date(`${today}T00:00:00`).toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric' })

  return (
    <section className="card p-5" aria-labelledby="teacher-today-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
        <h2 id="teacher-today-title" className="text-sm font-bold text-[var(--color-text-primary)]">Today · {dateLabel}</h2>
        {rows.length > 0 && (
          <p className="text-xs text-[var(--color-text-muted)]">
            {left === 0 ? 'Attendance is marked for every class' : `Attendance not marked yet for ${left} class${left === 1 ? '' : 'es'}`}
          </p>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-[var(--color-text-muted)]">
          You have no classes assigned this school year yet. Your principal or program head assigns them in Subject Load.
        </p>
      ) : (
        <ul className="divide-y divide-[var(--color-border)] -mx-2">
          {rows.map(r => (
            <li key={r.key}>
              <button type="button"
                onClick={() => navigate('/attendance', { state: { openClass: { sectionId: r.open.sectionId, subjectId: r.open.subjectId } } })}
                className="w-full min-h-[44px] flex items-center gap-3 px-2 py-2.5 rounded-lg text-left hover:bg-[var(--color-bg-subtle)] transition">
                <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-primary/10 flex-shrink-0">
                  <Calendar className="w-4 h-4 text-[var(--color-primary-readable)]" aria-hidden="true" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-[var(--color-text-primary)] truncate">{r.title}</p>
                  <p className="text-xs text-[var(--color-text-muted)] truncate">{r.subjects.join(', ')}</p>
                </div>
                {r.done ? (
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-semibold bg-[var(--color-success-light)] text-[var(--color-success-text)]">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Marked
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-semibold bg-[var(--color-warning-light)] text-[var(--color-warning-text)]">
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" /> Not marked yet
                  </span>
                )}
                <span className="sr-only">{r.done ? 'View attendance' : 'Mark attendance'}</span>
                <ChevronRight className="w-4 h-4 text-[var(--color-text-muted)] flex-shrink-0" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
