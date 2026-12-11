/**
 * Field — a form field's label, hint and error, tied to the control for screen readers.
 * ─────────────────────────────────────────────────────────────────
 * Wraps one control (input, textarea, GroupedSelect, DatePicker …) and gives it:
 *   - an id, so the <label> names it and tapping the label focuses it (phones)
 *   - aria-invalid and aria-describedby when there is an error, so the error is read out
 *   - aria-required when required
 * The control keeps any id it already has.
 *
 *   <Field label="Amount" error={errors.amount} hint="Minimum ₱1,000" required>
 *     <input className="input" value={amount} onChange={…} inputMode="decimal" />
 *   </Field>
 *
 *   <Field label="Payment method">
 *     <GroupedSelect hideAll value={method} onChange={setMethod} options={…} />
 *   </Field>
 *
 * After a failed submit, focusFirstInvalid(formElement) moves focus to the first field
 * with an error.
 * ─────────────────────────────────────────────────────────────────
 */
import { useId, cloneElement, isValidElement } from 'react'

export default function Field({ label, hint, error, required = false, className = '', children }) {
  const auto = useId()
  const child = isValidElement(children) ? children : null
  const id = child?.props.id || `${auto}-field`
  const hintId = hint && !error ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [child?.props['aria-describedby'], hintId, errorId].filter(Boolean).join(' ') || undefined

  const control = child
    ? cloneElement(child, {
        id,
        'aria-describedby': describedBy,
        ...(error ? { 'aria-invalid': true } : {}),
        ...(required ? { 'aria-required': true } : {}),
      })
    : children

  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className="form-label">
          {label}
          {required && <span aria-hidden="true" className="text-[var(--color-error-text)]"> *</span>}
        </label>
      )}
      {control}
      {hint && !error && <p id={hintId} className="mt-1 text-xs text-[var(--color-text-muted)]">{hint}</p>}
      {error && <p id={errorId} role="alert" className="mt-1 text-xs font-medium text-[var(--color-error-text)]">{error}</p>}
    </div>
  )
}

/** Move focus to the first field marked invalid inside `container` (after a failed submit). */
export function focusFirstInvalid(container) {
  const el = container?.querySelector?.('[aria-invalid="true"]')
  if (el) { el.focus(); el.scrollIntoView?.({ block: 'center' }) }
  return !!el
}
