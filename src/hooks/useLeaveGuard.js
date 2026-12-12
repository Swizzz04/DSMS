/**
 * useLeaveGuard — ask before unsaved work is thrown away.
 * ─────────────────────────────────────────────────────────────────
 * While isDirty(reason) is true:
 *   • in-app links (sidebar, header) ask first instead of navigating,
 *   • closing or refreshing the browser tab shows the browser's own "Leave site?" prompt,
 *   • confirmLeave() calls from outside the page (the header campus switch) ask first.
 * ask(go, reason) shows the page's own ConfirmDialog and calls go() if the user agrees.
 * (The app uses BrowserRouter, where React Router's useBlocker is not available, so in-app
 * links are caught here instead.)
 *
 *   useLeaveGuard((reason) => changed, (go) => setLeave({ go }))
 * ─────────────────────────────────────────────────────────────────
 */
import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { setLeaveGuard } from '../utils/unsavedWork'

export default function useLeaveGuard(isDirty, ask) {
  const navigate = useNavigate()
  const latest = useRef({ isDirty, ask })
  latest.current = { isDirty, ask }

  useEffect(() => {
    const dirty = (reason) => !!latest.current.isDirty(reason)
    const off = setLeaveGuard((go, reason) => { if (dirty(reason)) latest.current.ask(go, reason); else go() })

    const onClick = (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = e.target.closest?.('a[href]')
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return
      const url = new URL(a.href, window.location.href)
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return
      if (!dirty('page')) return
      e.preventDefault(); e.stopPropagation()
      latest.current.ask(() => navigate(`${url.pathname}${url.search}${url.hash}`), 'page')
    }
    const onBeforeUnload = (e) => { if (dirty('page')) { e.preventDefault(); e.returnValue = '' } }
    document.addEventListener('click', onClick, true)
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      off()
      document.removeEventListener('click', onClick, true)
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [navigate])
}
