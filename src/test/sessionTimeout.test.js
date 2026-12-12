import { describe, it, expect, beforeEach } from 'vitest'
import { getSessionTimeoutMinutes, returnPathFor, SESSION_TIMEOUT_CHOICES, DEFAULT_SESSION_TIMEOUT_MINUTES } from '../context/AuthContext'

describe('sign-out after inactivity (Settings → Users)', () => {
  beforeEach(() => localStorage.clear())
  it('15 minutes unless the Technical Admin picks another choice', () => {
    expect(DEFAULT_SESSION_TIMEOUT_MINUTES).toBe(15)
    expect(SESSION_TIMEOUT_CHOICES).toEqual([5, 10, 15, 20, 30, 60])
    expect(getSessionTimeoutMinutes()).toBe(15)
    localStorage.setItem('almirene_app_config', JSON.stringify({ security: { sessionTimeoutMinutes: 30 } }))
    expect(getSessionTimeoutMinutes()).toBe(30)
  })
  it('a value that is not one of the choices falls back to 15', () => {
    for (const bad of [0, 1, 7, -5, 'abc', 9999]) {
      localStorage.setItem('almirene_app_config', JSON.stringify({ security: { sessionTimeoutMinutes: bad } }))
      expect(getSessionTimeoutMinutes()).toBe(15)
    }
    localStorage.setItem('almirene_app_config', '{broken')
    expect(getSessionTimeoutMinutes()).toBe(15)
  })
})

describe('after signing in again', () => {
  it('the same account goes back to the page it was on', () => {
    expect(returnPathFor({ path: '/payments?tab=records', userId: 'u1' }, 'u1')).toBe('/payments?tab=records')
  })
  it('another account, nothing saved, or an unsafe path goes to the dashboard', () => {
    expect(returnPathFor({ path: '/payments', userId: 'u1' }, 'u2')).toBe('/dashboard')
    expect(returnPathFor(null, 'u1')).toBe('/dashboard')
    expect(returnPathFor({ path: '//evil.example', userId: 'u1' }, 'u1')).toBe('/dashboard')
    expect(returnPathFor({ path: 'https://evil.example', userId: 'u1' }, 'u1')).toBe('/dashboard')
    expect(returnPathFor({ path: '/login', userId: 'u1' }, 'u1')).toBe('/dashboard')
  })
})
