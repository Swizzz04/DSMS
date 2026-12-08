import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  WEBSITE_THEME_GROUPS, WEBSITE_THEME_KEYS, DEFAULT_WEBSITE_THEME,
  normalizeHex, sanitizeWebsiteTheme, isDefaultWebsiteTheme, getWebsiteContrastWarnings,
} from '../utils/websiteTheme'

// key → CSS variable, the naming the website uses (headerBg → --site-header-bg)
const cssVar = (key) => '--site-' + key.replace(/[A-Z]/g, c => '-' + c.toLowerCase())

describe('website colours', () => {
  it('has the 15 approved colours, each once', () => {
    expect(WEBSITE_THEME_KEYS).toHaveLength(15)
    expect(new Set(WEBSITE_THEME_KEYS).size).toBe(15)
    expect(WEBSITE_THEME_GROUPS.map(g => g.id)).toEqual(['header', 'hero', 'page', 'buttons', 'footer'])
    expect(Object.keys(DEFAULT_WEBSITE_THEME).sort()).toEqual([...WEBSITE_THEME_KEYS].sort())
  })

  it('normalises hex colours and rejects anything else', () => {
    expect(normalizeHex('#abc')).toBe('#AABBCC')
    expect(normalizeHex(' #1a2b3c ')).toBe('#1A2B3C')
    expect(normalizeHex('red')).toBeNull()
    expect(normalizeHex('#12345')).toBeNull()
    expect(normalizeHex('linear-gradient(red, blue)')).toBeNull()
    expect(normalizeHex(undefined)).toBeNull()
  })

  it('fills missing or bad colours from the defaults and keeps good ones', () => {
    const t = sanitizeWebsiteTheme({ headerBg: '#123456', heroBg: 'not a colour', extra: '#FFFFFF' })
    expect(t.headerBg).toBe('#123456')
    expect(t.heroBg).toBe(DEFAULT_WEBSITE_THEME.heroBg)
    expect(t.extra).toBeUndefined()
    expect(Object.keys(t)).toEqual(WEBSITE_THEME_KEYS)
    expect(sanitizeWebsiteTheme(null)).toEqual({ ...DEFAULT_WEBSITE_THEME })
  })

  it('knows when the palette is still the default', () => {
    expect(isDefaultWebsiteTheme(undefined)).toBe(true)
    expect(isDefaultWebsiteTheme({ ...DEFAULT_WEBSITE_THEME })).toBe(true)
    expect(isDefaultWebsiteTheme({ ...DEFAULT_WEBSITE_THEME, pageBg: '#000000' })).toBe(false)
  })

  it('the default palette passes every contrast check', () => {
    expect(getWebsiteContrastWarnings(DEFAULT_WEBSITE_THEME)).toEqual([])
  })

  it('warns when text matches its background (white on cream)', () => {
    const w = getWebsiteContrastWarnings({ ...DEFAULT_WEBSITE_THEME, heroBg: '#FDF8F0', heroText: '#FFFFFF' })
    const pairs = w.map(x => `${x.fg}/${x.bg}`)
    expect(pairs).toContain('heroText/heroBg')
    expect(w.find(x => x.fg === 'heroText').ratio).toBeLessThan(1.2)
  })

  it('website/style.css has the same defaults, and no gradients', () => {
    const css = readFileSync(resolve(process.cwd(), 'website/style.css'), 'utf8')
    for (const key of WEBSITE_THEME_KEYS) {
      const m = css.match(new RegExp(`${cssVar(key)}:\\s*(#[0-9A-Fa-f]{6})`))
      expect(m, cssVar(key)).not.toBeNull()
      expect(m[1].toUpperCase(), cssVar(key)).toBe(DEFAULT_WEBSITE_THEME[key])
    }
    for (const file of ['website/style.css', 'website/enrollment-style.css']) {
      const text = readFileSync(resolve(process.cwd(), file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
      expect(text, file).not.toMatch(/gradient\(/)
    }
  })

  it('website/site_theme.js applies every colour to its CSS variable', () => {
    const js = readFileSync(resolve(process.cwd(), 'website/site_theme.js'), 'utf8')
    for (const key of WEBSITE_THEME_KEYS) {
      expect(js, key).toMatch(new RegExp(`${key}:\\s*'${cssVar(key)}'`))
    }
  })
})
