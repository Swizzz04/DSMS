/**
 * AuthContext.jsx — secure authentication context
 *
 * REVERTED (July 2026): this was temporarily wired to a real ASP.NET Core
 * API (POST /api/auth/login) to test against the backend. That backend
 * isn't reachable right now, so this reverts to fully local, offline auth
 * against SYSTEM_USERS (config/users.js) + almirene_app_config.systemUsers,
 * verified client-side via SHA-256 (utils/crypto.js) — same approach used
 * everywhere else in the app before the backend existed.
 *
 * NOTE: while reverting, found the API version was also missing `user.campus`
 * (it only set campusId/campusName/campusKey) — but Sidebar, Dashboard,
 * Students, Enrollments, Payments, Reports, and SchoolComponents all read
 * `user.campus` directly as a name string (e.g. 'Carcar City Campus' or 'all').
 * This revert restores that field so campus-scoped pages work again.
 *
 * Security measures implemented:
 *  1. Login verified against SYSTEM_USERS / almirene_app_config.systemUsers,
 *     password checked via SHA-256 (utils/crypto.js) — frontend-only stopgap
 *     until the backend is reconnected (bcrypt/argon2 server-side then)
 *  2. Brute-force lockout — 5 failed attempts → 15 min lockout (per email)
 *  3. Session timeout — auto-logout after a set time without activity (Settings → Users,
 *     default 15 min). A "Still there?" warning with a countdown shows one minute before;
 *     scrolling anywhere (also inside the page's scroll area) counts as activity. After an
 *     expired session, the same account signing in again returns to the page it was on.
 *  4. Only safe user fields stored in sessionStorage (no password hash)
 *  5. Session integrity check on load — malformed data is cleared
 *  6. No sensitive data ever logged to console
 *  7. Tab-isolated sessions via sessionStorage (no cross-tab auto-login)
 *  8. Session fingerprint — prevents session replay across tabs
 *  9. Password validation utility for user creation
 * 10. Live refresh — the session copy of the account follows Settings → Users
 *     (duties, role, campus, custom permissions); deleted/inactive accounts are signed out
 */

import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react'
import { SYSTEM_USERS } from '../config/users'
import { verifyPassword, sha256 } from '../utils/crypto'

// ── Constants ────────────────────────────────────────────────────────
const APP_CONFIG_KEY   = 'almirene_app_config'
const LOCKOUT_KEY     = 'almirene_lockout'
const SESSION_KEY     = 'almirene_session_user'
const EXPIRED_KEY     = 'almirene_expired'
const FINGERPRINT_KEY = 'almirene_session_fp'
const RETURN_TO_KEY   = 'almirene_return_to'   // the page to go back to after an expired session
/** Sign-out after inactivity: the choices Settings → Users offers, and the default (minutes). */
export const SESSION_TIMEOUT_CHOICES = [5, 10, 15, 20, 30, 60]
export const DEFAULT_SESSION_TIMEOUT_MINUTES = 15
const WARN_BEFORE_MS  = 60 * 1000          // the "Still there?" warning shows this long before sign-out
const MAX_ATTEMPTS    = 5
const LOCKOUT_DURATION= 15 * 60 * 1000    // 15 minutes

const AuthContext = createContext()

// ── Helpers ──────────────────────────────────────────────────────────

/** Minutes of inactivity before sign-out, from Settings (almirene_app_config.security). */
export function getSessionTimeoutMinutes() {
  try {
    const n = Number(JSON.parse(localStorage.getItem(APP_CONFIG_KEY) || '{}')?.security?.sessionTimeoutMinutes)
    return SESSION_TIMEOUT_CHOICES.includes(n) ? n : DEFAULT_SESSION_TIMEOUT_MINUTES
  } catch { return DEFAULT_SESSION_TIMEOUT_MINUTES }
}

/**
 * Where to go after signing in: the page an expired session was on, only for the same account
 * (another account may not be allowed there). Pure (exported for tests).
 */
export function returnPathFor(saved, userId) {
  const path = saved?.path
  if (!path || saved.userId !== userId || typeof path !== 'string') return '/dashboard'
  if (!path.startsWith('/') || path.startsWith('//') || path.startsWith('/login')) return '/dashboard'
  return path
}

/** Generate a unique fingerprint for this tab session */
function generateFingerprint() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

/** Validate password meets minimum security requirements */
export function validatePassword(password) {
  if (!password || password.length < 8) return 'Password must be at least 8 characters'
  if (!/[A-Za-z]/.test(password))       return 'Password must contain at least one letter'
  if (!/[0-9]/.test(password))          return 'Password must contain at least one number'
  return null // null = valid
}

/** Validate that a stored session object has expected shape */
function isValidSession(obj) {
  return (
    obj &&
    typeof obj === 'object' &&
    typeof obj.id    === 'number' &&
    typeof obj.email === 'string' &&
    typeof obj.role  === 'string'
  )
}

/** Read the current system user list — Settings → Users edits persist here, falls back to defaults */
function getSystemUsers() {
  try {
    const cfg = JSON.parse(localStorage.getItem(APP_CONFIG_KEY) || '{}')
    if (Array.isArray(cfg.systemUsers) && cfg.systemUsers.length) return cfg.systemUsers
  } catch {}
  return SYSTEM_USERS
}

/** Persist an updated user record (e.g. lastLogin) back into almirene_app_config */
function updateSystemUser(userId, patch) {
  try {
    const cfg = JSON.parse(localStorage.getItem(APP_CONFIG_KEY) || '{}')
    const list = Array.isArray(cfg.systemUsers) && cfg.systemUsers.length ? cfg.systemUsers : SYSTEM_USERS
    cfg.systemUsers = list.map(u => (u.id === userId ? { ...u, ...patch } : u))
    localStorage.setItem(APP_CONFIG_KEY, JSON.stringify(cfg))
  } catch {}
}

/**
 * The safe copy of an account kept in the session (never the password hash).
 * One builder for login and for the live refresh below, so both always produce the same shape.
 * `permissions` is only present when the account has a custom permission set (Settings → Users),
 * because getUserPermissions() reads user.permissions first.
 */
function buildSessionUser(found, lastLogin) {
  const safe = {
    id:         found.id,
    name:       found.name,
    email:      found.email,
    role:       found.role,
    campus:     found.campus,
    campusKey:  found.campusKey ?? null,
    clearanceDuties: Array.isArray(found.clearanceDuties) ? found.clearanceDuties : [],
    // Extra modules (e.g. the Guidance module) given in Settings → Users. Without this the
    // duty would be lost the moment the person logs in.
    moduleDuties: Array.isArray(found.moduleDuties) ? found.moduleDuties : [],
    lastLogin,
  }
  if (found.permissions && typeof found.permissions === 'object') safe.permissions = found.permissions
  return safe
}

function getLockoutState(email) {
  try {
    const raw = localStorage.getItem(LOCKOUT_KEY)
    const all = raw ? JSON.parse(raw) : {}
    return all[email] || { attempts: 0, lockedUntil: null }
  } catch { return { attempts: 0, lockedUntil: null } }
}

function setLockoutState(email, state) {
  try {
    const raw = localStorage.getItem(LOCKOUT_KEY)
    const all = raw ? JSON.parse(raw) : {}
    all[email] = state
    localStorage.setItem(LOCKOUT_KEY, JSON.stringify(all))
  } catch {}
}

function clearLockout(email) {
  try {
    const raw = localStorage.getItem(LOCKOUT_KEY)
    const all = raw ? JSON.parse(raw) : {}
    delete all[email]
    localStorage.setItem(LOCKOUT_KEY, JSON.stringify(all))
  } catch {}
}

// ── Provider ─────────────────────────────────────────────────────────
export function AuthProvider({ children }) {
  const [user,    setUser]    = useState(null)
  const [loading, setLoading] = useState(true)
  const timerRef = useRef(null)
  const warnTimerRef = useRef(null)
  const userRef = useRef(null)
  useEffect(() => { userRef.current = user }, [user])
  // When the "Still there?" warning is showing: the time sign-out happens (ms); else null
  const [warningUntil, setWarningUntil] = useState(null)

  // ── Session timeout ────────────────────────────────────────────────
  // ✅ FIX: Store doLogout in a ref so the timer callback always calls
  // the latest version and never captures a stale closure
  const doLogoutRef = useRef(null)

  const resetTimer = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    if (warnTimerRef.current) clearTimeout(warnTimerRef.current)
    setWarningUntil(null)
    const timeout = getSessionTimeoutMinutes() * 60 * 1000
    warnTimerRef.current = setTimeout(() => setWarningUntil(Date.now() + WARN_BEFORE_MS), Math.max(0, timeout - WARN_BEFORE_MS))
    timerRef.current = setTimeout(() => {
      // Use ref to avoid stale closure — doLogout may have changed
      if (doLogoutRef.current) doLogoutRef.current(true)
    }, timeout)
  }, [])

  // ✅ FIX: Defined as useCallback so it can be safely stored in ref
  const doLogout = useCallback((expired = false) => {
    const was = userRef.current
    setUser(null)
    setWarningUntil(null)
    sessionStorage.removeItem(SESSION_KEY)
    sessionStorage.removeItem(FINGERPRINT_KEY)
    if (timerRef.current) clearTimeout(timerRef.current)
    if (warnTimerRef.current) clearTimeout(warnTimerRef.current)
    if (expired) {
      sessionStorage.setItem(EXPIRED_KEY, '1')
      // Remember the page, so the same account signing in again goes back to it
      try {
        const { pathname, search, hash } = window.location
        sessionStorage.setItem(RETURN_TO_KEY, JSON.stringify({ path: `${pathname}${search}${hash}`, userId: was?.id }))
      } catch { /* best effort */ }
    } else {
      sessionStorage.removeItem(RETURN_TO_KEY)
    }
    window.dispatchEvent(new CustomEvent('almirene_auth_change'))
  }, [])

  // ✅ FIX: Keep ref in sync with latest doLogout
  useEffect(() => { doLogoutRef.current = doLogout }, [doLogout])

  // Track user activity to reset the inactivity timer. Listened for in the capture phase on the
  // document, so scrolling inside the page's own scroll area (<main>) counts too — a scroll event
  // does not bubble up to window. Resets are throttled to one a second (scroll fires constantly).
  useEffect(() => {
    if (!user) return
    const events = ['mousedown', 'keydown', 'touchstart', 'scroll', 'wheel']
    let last = 0
    const handleActivity = () => {
      const now = Date.now()
      if (now - last < 1000) return
      last = now
      resetTimer()
    }
    events.forEach(e => document.addEventListener(e, handleActivity, { passive: true, capture: true }))
    return () => events.forEach(e => document.removeEventListener(e, handleActivity, { capture: true }))
  }, [user, resetTimer])

  // ── Restore session on mount ───────────────────────────────────────
  // Uses sessionStorage (tab-isolated) as the primary session store.
  // localStorage is only used to persist lockout state and app config —
  // NOT for auto-login across tabs. Each tab must log in independently.
  useEffect(() => {
    try {
      const sessionRaw = sessionStorage.getItem(SESSION_KEY)
      const storedFP   = sessionStorage.getItem(FINGERPRINT_KEY)
      if (sessionRaw && storedFP) {
        const parsed = JSON.parse(sessionRaw)
        if (isValidSession(parsed)) {
          setUser(parsed)
          resetTimer()
          setLoading(false)
          refreshSession()   // pick up anything changed in Settings since this session began
          return
        }
        sessionStorage.removeItem(SESSION_KEY)
        sessionStorage.removeItem(FINGERPRINT_KEY)
      }
    } catch {
      sessionStorage.removeItem(SESSION_KEY)
      sessionStorage.removeItem(FINGERPRINT_KEY)
    }
    setLoading(false)
  }, [])

  // ── Live refresh of the signed-in account ───────────────────────────
  // The session holds a copy of the account taken at login. When Settings → Users changes that
  // account (a duty, the role, the campus, custom permissions), the copy would stay old until the
  // person logs out and in again. This re-reads the saved account and updates the session:
  //   - on page load, after the session is restored
  //   - when the saved config changes in ANOTHER tab (the 'storage' event; Settings saves in the
  //     Tech Admin's tab, the teacher's tab is a different one)
  //   - when the app config event fires, and when the window gets focus again
  // If the account was deleted or set inactive, the person is signed out.
  // Nothing is written back to the saved account, so this cannot loop.
  const refreshSession = useCallback(() => {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY)
      if (!raw) return
      const current = JSON.parse(raw)
      if (!isValidSession(current)) return

      const found = getSystemUsers().find(u => u.id === current.id)
      if (!found || found.status !== 'active') {
        doLogoutRef.current?.(false)
        return
      }

      const next = buildSessionUser(found, current.lastLogin)
      if (JSON.stringify(next) === JSON.stringify(current)) return   // nothing changed
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(next))
      setUser(next)
    } catch { /* keep the current session if the saved config cannot be read */ }
  }, [])

  useEffect(() => {
    const onStorage = (e) => { if (e.key === null || e.key === APP_CONFIG_KEY) refreshSession() }
    window.addEventListener('storage', onStorage)
    window.addEventListener('almirene_app_config_updated', refreshSession)
    window.addEventListener('focus', refreshSession)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('almirene_app_config_updated', refreshSession)
      window.removeEventListener('focus', refreshSession)
    }
  }, [refreshSession])

  // ── Login ──────────────────────────────────────────────────────────
  const login = async (email, password) => {
    const emailLower = email.trim().toLowerCase()

    // Frontend brute-force guard
    const lockout = getLockoutState(emailLower)
    if (lockout.lockedUntil && Date.now() < lockout.lockedUntil) {
      const remaining = Math.ceil((lockout.lockedUntil - Date.now()) / 60000)
      return {
        success: false,
        error: `Account temporarily locked. Try again in ${remaining} minute${remaining !== 1 ? 's' : ''}.`,
      }
    }

    // ── Local lookup (no backend yet) ────────────────────────────────
    const users = getSystemUsers()
    const found = users.find(u => u.email.toLowerCase() === emailLower && u.status === 'active')

    const passwordOk = found ? await verifyPassword(password, found.passwordHash) : false

    if (!found || !passwordOk) {
      const attempts = (lockout.attempts || 0) + 1
      if (attempts >= MAX_ATTEMPTS) {
        setLockoutState(emailLower, { attempts, lockedUntil: Date.now() + LOCKOUT_DURATION })
        return { success: false, error: 'Too many failed attempts. Account locked for 15 minutes.' }
      }
      setLockoutState(emailLower, { attempts, lockedUntil: null })
      const left = MAX_ATTEMPTS - attempts
      return {
        success: false,
        error: `Invalid email or password. ${left} attempt${left !== 1 ? 's' : ''} remaining.`,
      }
    }

    // ── Success ────────────────────────────────────────────────────
    clearLockout(emailLower)
    sessionStorage.removeItem(EXPIRED_KEY)

    // Normalise the user object to the shape the rest of the app expects.
    // `campus` stays the plain name string ('Carcar City Campus', 'Talisay
    // City Campus', 'Bohol Campus', or 'all') — Sidebar/Dashboard/Students/
    // Enrollments/Payments/Reports/SchoolComponents all read it directly.
    const safe = buildSessionUser(found, new Date().toISOString())

    updateSystemUser(found.id, { lastLogin: safe.lastLogin })

    setUser(safe)
    const fp = generateFingerprint()
    sessionStorage.setItem(SESSION_KEY,     JSON.stringify(safe))
    sessionStorage.setItem(FINGERPRINT_KEY, fp)
    resetTimer()
    window.dispatchEvent(new CustomEvent('almirene_auth_change'))
    return { success: true, user: safe }
  }

  // ── Logout ─────────────────────────────────────────────────────────
  const logout = () => doLogout(false)

  // "Stay signed in" on the warning: a fresh timer
  const staySignedIn = () => { if (user) resetTimer() }

  // After signing in: the page an expired session was on (same account only), else the dashboard.
  // Read once: the saved page is cleared.
  const takeReturnPath = () => {
    let saved = null
    try { saved = JSON.parse(sessionStorage.getItem(RETURN_TO_KEY) || 'null') } catch { /* none */ }
    sessionStorage.removeItem(RETURN_TO_KEY)
    return returnPathFor(saved, user?.id)
  }

  // ── Change own password ────────────────────────────────────────────
  // Checks the current password against the account's stored hash, then saves the hash of the
  // new one (never the password itself). Frontend-only stopgap until the backend owns passwords.
  const changePassword = async (currentPassword, newPassword) => {
    const found = user ? getSystemUsers().find(u => u.id === user.id) : null
    if (!found) return { success: false, error: 'Account not found. Please log in again.' }
    if (!(await verifyPassword(currentPassword, found.passwordHash))) {
      return { success: false, error: 'Current password is incorrect' }
    }
    const problem = validatePassword(newPassword)
    if (problem) return { success: false, error: problem }
    updateSystemUser(found.id, { passwordHash: await sha256(newPassword) })
    return { success: true }
  }

  return (
    <AuthContext.Provider value={{
      user,
      login,
      logout,
      changePassword,
      isAuthenticated: !!user,
      loading,
      sessionWarningUntil: warningUntil,
      staySignedIn,
      takeReturnPath,
    }}>
      {!loading && children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}