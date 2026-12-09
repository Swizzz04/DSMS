// websiteTheme.js — ALMIRENE DX
// The public website's own colours (Settings → School Info → Website Colors). They are separate from
// the admin portal's Primary/Secondary branding: the school picks the website's colours from background
// to text. Saved as almirene_website_content.websiteTheme and applied on the website by
// website/site_theme.js, which maps the same keys onto the --site-* CSS variables in website/style.css.
// Keep WEBSITE_THEME_TOKENS, DEFAULT_WEBSITE_THEME and those two website files in step.
// Every colour is solid: the website uses no gradients.

import { contrastRatio } from './themeInitializer'

/** The 15 website colours, grouped the way the editor shows them. */
export const WEBSITE_THEME_GROUPS = [
  {
    id: 'header', label: 'Header', hint: 'The navigation bar at the top of every page',
    tokens: [
      { key: 'headerBg',   label: 'Background' },
      { key: 'headerText', label: 'Text and links' },
    ],
  },
  {
    id: 'hero', label: 'Hero banner', hint: 'The large banner on the home page; also the call-to-action box and the highlighted program card',
    tokens: [
      { key: 'heroBg',     label: 'Background' },
      { key: 'heroText',   label: 'Text' },
      { key: 'heroAccent', label: 'Accent (badge, numbers)' },
    ],
  },
  {
    id: 'page', label: 'Page', hint: 'Sections, cards and text across the website and the enrollment form',
    tokens: [
      { key: 'pageBg',  label: 'Background' },
      { key: 'altBg',   label: 'Alternate section background' },
      { key: 'cardBg',  label: 'Card background' },
      { key: 'heading', label: 'Headings' },
      { key: 'text',    label: 'Body text' },
      { key: 'muted',   label: 'Muted text' },
    ],
  },
  {
    id: 'buttons', label: 'Buttons', hint: 'Submit, Next, Send Message and other main buttons',
    tokens: [
      { key: 'btnBg',   label: 'Background' },
      { key: 'btnText', label: 'Text' },
    ],
  },
  {
    id: 'footer', label: 'Footer', hint: 'The bottom of every page',
    tokens: [
      { key: 'footerBg',   label: 'Background' },
      { key: 'footerText', label: 'Text and links' },
    ],
  },
]

/** All 15 keys, in editor order. */
export const WEBSITE_THEME_KEYS = WEBSITE_THEME_GROUPS.flatMap(g => g.tokens.map(t => t.key))

/** The default monochrome palette (also the defaults in website/style.css). */
export const DEFAULT_WEBSITE_THEME = Object.freeze({
  headerBg:   '#18181B',
  headerText: '#FAFAFA',
  heroBg:     '#27272A',
  heroText:   '#FAFAFA',
  heroAccent: '#D4D4D8',
  pageBg:     '#FAFAFA',
  altBg:      '#F4F4F5',
  cardBg:     '#FFFFFF',
  heading:    '#18181B',
  text:       '#3F3F46',
  muted:      '#6B6B73',
  btnBg:      '#18181B',
  btnText:    '#FAFAFA',
  footerBg:   '#18181B',
  footerText: '#D4D4D8',
})

/** '#abc' or '#AABBCC' → '#AABBCC'; anything else → null. */
export function normalizeHex(value) {
  if (typeof value !== 'string') return null
  const v = value.trim()
  if (/^#[0-9a-fA-F]{6}$/.test(v)) return v.toUpperCase()
  if (/^#[0-9a-fA-F]{3}$/.test(v)) return ('#' + v.slice(1).split('').map(c => c + c).join('')).toUpperCase()
  return null
}

/** A complete, valid theme: every key present, bad or missing colours replaced by the default. */
export function sanitizeWebsiteTheme(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const out = {}
  for (const key of WEBSITE_THEME_KEYS) out[key] = normalizeHex(src[key]) || DEFAULT_WEBSITE_THEME[key]
  return out
}

/** True when every colour equals the default palette. */
export function isDefaultWebsiteTheme(theme) {
  const t = sanitizeWebsiteTheme(theme)
  return WEBSITE_THEME_KEYS.every(k => t[k] === DEFAULT_WEBSITE_THEME[k])
}

// Colour pairs that appear together on the website. min is the WCAG 2.x contrast needed:
// 4.5 for normal text, 3 for large headings, accents and button shapes.
export const WEBSITE_CONTRAST_CHECKS = [
  { fg: 'headerText', bg: 'headerBg', min: 4.5, where: 'Header text on the header background' },
  { fg: 'heroText',   bg: 'heroBg',   min: 4.5, where: 'Hero text on the hero background' },
  { fg: 'heroAccent', bg: 'heroBg',   min: 3,   where: 'Hero accent on the hero background' },
  { fg: 'heading',    bg: 'pageBg',   min: 3,   where: 'Headings on the page background' },
  { fg: 'heading',    bg: 'altBg',    min: 3,   where: 'Headings on the alternate section background' },
  { fg: 'heading',    bg: 'cardBg',   min: 3,   where: 'Headings on cards' },
  { fg: 'text',       bg: 'pageBg',   min: 4.5, where: 'Body text on the page background' },
  { fg: 'text',       bg: 'altBg',    min: 4.5, where: 'Body text on the alternate section background' },
  { fg: 'text',       bg: 'cardBg',   min: 4.5, where: 'Body text on cards' },
  { fg: 'muted',      bg: 'pageBg',   min: 4.5, where: 'Muted text on the page background' },
  { fg: 'muted',      bg: 'altBg',    min: 4.5, where: 'Muted text on the alternate section background' },
  { fg: 'muted',      bg: 'cardBg',   min: 4.5, where: 'Muted text on cards' },
  { fg: 'btnText',    bg: 'btnBg',    min: 4.5, where: 'Button text on the button background' },
  { fg: 'btnBg',      bg: 'cardBg',   min: 3,   where: 'Buttons against cards (the button shape must show)' },
  { fg: 'footerText', bg: 'footerBg', min: 4.5, where: 'Footer text on the footer background' },
]

/** Pairs that are too close to read: [{ fg, bg, min, where, ratio }], empty when all pass. */
export function getWebsiteContrastWarnings(theme) {
  const t = sanitizeWebsiteTheme(theme)
  return WEBSITE_CONTRAST_CHECKS
    .map(c => ({ ...c, ratio: contrastRatio(t[c.fg], t[c.bg]) }))
    .filter(c => c.ratio < c.min)
}
