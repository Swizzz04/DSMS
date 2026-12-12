/**
 * SessionTimeoutWarning — "Still there?" one minute before the automatic sign-out.
 * ─────────────────────────────────────────────────────────────────
 * The inactivity timeout is set in Settings → Users (default 15 minutes). Without a warning,
 * a registrar reading a long enrollment or an accountant filling Record Payment lost the open
 * form without a word. This shows a countdown and a "Stay signed in" button; any click, key
 * press or scroll also counts as activity and closes it. Rendered once, by DashboardLayout.
 * It mentions unsaved work only when there is some (utils/unsavedWork.js), and names it.
 * e-Class Record scores need no mention: they are kept as a draft while they are typed.
 * ─────────────────────────────────────────────────────────────────
 */
import { useEffect, useState } from 'react'
import { Clock } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { ModalPortal } from './UIComponents'
import { listUnsaved } from '../utils/unsavedWork'

export default function SessionTimeoutWarning() {
  const { sessionWarningUntil, staySignedIn, logout } = useAuth()
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!sessionWarningUntil) return
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [sessionWarningUntil])

  if (!sessionWarningUntil) return null
  const seconds = Math.max(0, Math.ceil((sessionWarningUntil - now) / 1000))
  const unsaved = listUnsaved()

  return (
    <ModalPortal onClose={staySignedIn} onEnter={staySignedIn}>
      <div className="modal-backdrop">
        <div className="modal-panel" style={{ maxWidth: '24rem' }} role="alertdialog" aria-modal="true"
          aria-labelledby="session-warning-title" aria-describedby="session-warning-text">
          <div className="p-6 text-center">
            <div className="w-12 h-12 mx-auto mb-3 rounded-full flex items-center justify-center bg-[var(--color-warning-light)]">
              <Clock className="w-6 h-6 text-[var(--color-warning-text)]" aria-hidden="true" />
            </div>
            <h2 id="session-warning-title" className="text-lg font-bold text-[var(--color-text-primary)]">Still there?</h2>
            <div id="session-warning-text">
              <p className="mt-1 text-sm text-[var(--color-text-muted)]">
                For security, you'll be signed out in{' '}
                <strong className="text-[var(--color-text-primary)] tabular-nums">{seconds} second{seconds === 1 ? '' : 's'}</strong>.
              </p>
              {unsaved.length > 0 && (
                <div className="mt-3 text-left rounded-xl px-3 py-2.5 bg-[var(--color-warning-light)] border border-[var(--color-warning-border)] text-sm text-[var(--color-warning-text)]">
                  <p className="font-semibold">Not saved yet:</p>
                  <ul className="mt-1 list-disc pl-5 space-y-0.5">
                    {unsaved.map(label => <li key={label}>{label}</li>)}
                  </ul>
                  <p className="mt-1.5">Stay signed in to save {unsaved.length === 1 ? 'it' : 'them'}.</p>
                </div>
              )}
            </div>
            {/* Announce the countdown only now and then, not every second */}
            <p className="sr-only" aria-live="polite">{seconds % 15 === 0 || seconds <= 10 ? `${seconds} seconds left` : ''}</p>
          </div>
          <div className="modal-actions flex gap-3 px-6 pb-6">
            <button type="button" onClick={logout} className="btn-cancel flex-1">Sign out</button>
            <button type="button" onClick={staySignedIn} data-autofocus className="btn-action flex-1">Stay signed in</button>
          </div>
        </div>
      </div>
    </ModalPortal>
  )
}
