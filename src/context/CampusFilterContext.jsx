import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { useAuth } from './AuthContext'

// The campus picked in the header Campus menu (Technical Admin / School Owner).
// Kept for this browser tab only (sessionStorage), so moving between pages or refreshing (F5)
// does not lose it. It belongs to the account that picked it: logging out, or another account
// signing in on this tab, starts again at All Campuses.
const KEY = 'almirene_campus_filter'

function readSaved(userId) {
  if (!userId) return 'all'
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null')
    return saved && saved.userId === userId && saved.campus ? saved.campus : 'all'
  } catch { return 'all' }
}

const CampusFilterContext = createContext(null)

export function CampusFilterProvider({ children }) {
  const { user } = useAuth()
  const userId = user?.id || ''
  const [state, setState] = useState(() => ({ userId, campus: readSaved(userId) }))

  // Another account signed in (or signed out): use that account's own pick
  if (state.userId !== userId) setState({ userId, campus: readSaved(userId) })

  const campusFilter = state.userId === userId ? state.campus : readSaved(userId)
  const setCampusFilter = useCallback((value) => {
    setState(s => ({ ...s, campus: typeof value === 'function' ? value(s.campus) : value }))
  }, [])

  useEffect(() => {
    try {
      if (userId) sessionStorage.setItem(KEY, JSON.stringify({ userId, campus: campusFilter }))
      else sessionStorage.removeItem(KEY)
    } catch { /* storage unavailable: the pick still works for this visit */ }
  }, [userId, campusFilter])

  return (
    <CampusFilterContext.Provider value={{ campusFilter, setCampusFilter }}>
      {children}
    </CampusFilterContext.Provider>
  )
}

export function useCampusFilter() {
  const ctx = useContext(CampusFilterContext)
  if (!ctx) throw new Error('useCampusFilter must be used inside <CampusFilterProvider>')
  return ctx
}
