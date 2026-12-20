/**
 * WebsiteColorsEditor.jsx — ALMIRENE DX
 * Settings → School Info → Website Colors. The public website's own 15 colours, separate from the
 * admin Primary/Secondary branding. Grouped colour pickers, a live preview of the website, warnings
 * for colour pairs that are too close to read, and a reset to the default monochrome palette.
 * Nothing is saved here: the parent saves `value` with the rest of School Info (Save Changes).
 *
 * The preview paints with the school's chosen colours (inline styles) — that is the data being
 * edited, not the admin theme. Everything around it uses the admin's CSS variables.
 */
import { useState } from 'react'
import { AlertTriangle, CheckCircle2, RotateCcw } from 'lucide-react'
import ColorPicker from '../ColorPicker'
import { ConfirmDialog } from '../UIComponents'
import {
  WEBSITE_THEME_GROUPS, sanitizeWebsiteTheme, isDefaultWebsiteTheme, getWebsiteContrastWarnings,
} from '../../utils/websiteTheme'

// Solid see-through mix of a chosen colour (borders and tints in the preview, as on the website)
const mix = (color, pct) => `color-mix(in srgb, ${color} ${pct}%, transparent)`

function WebsitePreview({ t, schoolName }) {
  return (
    <div className="rounded-xl overflow-hidden border border-[var(--color-border)] text-left select-none" aria-label="Website preview" style={{ background: t.pageBg }}>
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2" style={{ background: t.headerBg, color: t.headerText }}>
        <span className="text-[11px] font-bold truncate">{schoolName || 'School Name'}</span>
        <span className="hidden sm:flex items-center gap-2 text-[9px]" style={{ color: mix(t.headerText, 82) }}>
          <span>About</span><span>Programs</span><span>Contact</span>
          <span className="px-2 py-0.5 rounded-full font-semibold" style={{ background: t.headerText, color: t.headerBg }}>Enroll</span>
        </span>
      </div>
      {/* Hero */}
      <div className="px-3 py-5 text-center" style={{ background: t.heroBg, color: t.heroText }}>
        <span className="inline-block text-[8px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full mb-2"
          style={{ color: t.heroAccent, background: mix(t.heroAccent, 16), border: `1px solid ${mix(t.heroAccent, 38)}` }}>Enrollment open</span>
        <p className="text-sm font-bold leading-tight" style={{ color: t.heroText }}>Welcome to {schoolName || 'our school'}</p>
        <p className="text-[9px] mt-1" style={{ color: mix(t.heroText, 72) }}>A great place to learn and grow.</p>
        <div className="flex justify-center gap-1.5 mt-2.5">
          <span className="text-[9px] font-semibold px-2.5 py-1 rounded-full" style={{ background: t.heroText, color: t.heroBg }}>Apply now</span>
          <span className="text-[9px] font-semibold px-2.5 py-1 rounded-full" style={{ color: t.heroText, border: `1px solid ${mix(t.heroText, 35)}` }}>Learn more</span>
        </div>
        <p className="text-sm font-bold mt-2.5" style={{ color: t.heroAccent }}>3 <span className="text-[8px] font-normal uppercase tracking-wider" style={{ color: mix(t.heroText, 62) }}>Campuses</span></p>
      </div>
      {/* Page section with a card and a button */}
      <div className="px-3 py-3" style={{ background: t.pageBg }}>
        <p className="text-xs font-bold" style={{ color: t.heading }}>About Us</p>
        <p className="text-[9px] mb-2" style={{ color: t.muted }}>Muted text, like section subtitles</p>
        <div className="rounded-lg p-2" style={{ background: t.cardBg, border: `1px solid ${mix(t.text, 12)}` }}>
          <p className="text-[10px] font-semibold" style={{ color: t.heading }}>Our Mission</p>
          <p className="text-[9px] leading-snug" style={{ color: t.text }}>Body text on a card reads like this.</p>
          <span className="inline-block mt-1.5 text-[9px] font-semibold px-2.5 py-1 rounded-md" style={{ background: t.btnBg, color: t.btnText }}>Submit</span>
        </div>
      </div>
      {/* Alternate section */}
      <div className="px-3 py-3" style={{ background: t.altBg }}>
        <p className="text-xs font-bold" style={{ color: t.heading }}>Our Campuses</p>
        <p className="text-[9px]" style={{ color: t.text }}>Body text on the alternate background.</p>
        <p className="text-[9px]" style={{ color: t.muted }}>Muted text on the alternate background.</p>
      </div>
      {/* Footer */}
      <div className="px-3 py-2.5" style={{ background: t.footerBg, color: t.footerText }}>
        <p className="text-[10px] font-semibold" style={{ color: t.footerText }}>{schoolName || 'School Name'}</p>
        <p className="text-[8px]" style={{ color: mix(t.footerText, 60) }}>© All rights reserved.</p>
      </div>
    </div>
  )
}

export default function WebsiteColorsEditor({ value, onChange, schoolName }) {
  const theme = sanitizeWebsiteTheme(value)
  const warnings = getWebsiteContrastWarnings(theme)
  const [confirmReset, setConfirmReset] = useState(false)

  const setColor = (key, hex) => onChange({ ...theme, [key]: hex })

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <p className="text-xs text-[var(--color-text-muted)]">
          The public website and enrollment page use these colours. They are separate from the System Colors above.
        </p>
        <button type="button" onClick={() => setConfirmReset(true)} disabled={isDefaultWebsiteTheme(theme)}
          className="self-start sm:self-auto shrink-0 text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] disabled:opacity-40 disabled:pointer-events-none flex items-center gap-1">
          <RotateCcw className="w-3.5 h-3.5" /> Reset to monochrome
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        {/* Pickers */}
        <div className="lg:col-span-3 space-y-4">
          {WEBSITE_THEME_GROUPS.map(group => (
            <fieldset key={group.id} className="rounded-xl border border-[var(--color-border)] p-3">
              <legend className="px-1 text-xs font-semibold text-[var(--color-text-primary)]">{group.label}</legend>
              <p className="text-[10px] text-[var(--color-text-muted)] mb-2.5">{group.hint}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {group.tokens.map(tok => (
                  <ColorPicker key={tok.key} label={tok.label} value={theme[tok.key]} onChange={hex => setColor(tok.key, hex)} />
                ))}
              </div>
            </fieldset>
          ))}
        </div>

        {/* Preview and readability */}
        <div className="lg:col-span-2 space-y-3 lg:sticky lg:top-20 self-start">
          <div>
            <p className="form-label mb-1.5">Live preview</p>
            <WebsitePreview t={theme} schoolName={schoolName} />
          </div>
          {warnings.length === 0 ? (
            <p className="text-[11px] flex items-center gap-1.5 text-[var(--color-success-text)]">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> All text is easy to read.
            </p>
          ) : (
            <div role="status" className="rounded-lg p-3 border text-[11px] space-y-1.5"
              style={{ background: 'var(--color-warning-light)', borderColor: 'var(--color-warning-border)', color: 'var(--color-warning-text, var(--color-warning))' }}>
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {warnings.length === 1 ? '1 colour pair is' : `${warnings.length} colour pairs are`} hard to read
              </p>
              <ul className="space-y-1 pl-5 list-disc">
                {warnings.map(w => (
                  <li key={`${w.fg}-${w.bg}`}>{w.where}: {w.ratio.toFixed(1)}:1 (needs {w.min}:1)</li>
                ))}
              </ul>
              <p>You can still save; visitors may struggle to read these parts.</p>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmReset}
        title="Reset website colours?"
        message="All 15 website colours go back to the default monochrome palette. Nothing is saved until you click Save Changes."
        confirmLabel="Reset"
        onConfirm={() => { onChange(sanitizeWebsiteTheme(null)); setConfirmReset(false) }}
        onCancel={() => setConfirmReset(false)}
      />
    </div>
  )
}
