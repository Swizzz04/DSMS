/**
 * PaymentEntryFields — the part every Record Payment form shares.
 * ─────────────────────────────────────────────────────────────────
 * Amount (with the minimum shown before typing, quick amounts and the balance left
 * after this payment), payment method, OR number and notes, with the same checks and
 * messages everywhere (utils/paymentRules.js). Used by:
 *   - Enrollments → Fee Assessment (the first payment, the down payment)
 *   - Payments → Record Payment (later payments)
 * Each form keeps its own summary (bill and discounts, or balance and "Payment for").
 *
 * The parent keeps the values and runs paymentProblems() on save; this shows them and
 * the errors (labels and errors are tied to the fields for screen readers via <Field>).
 *
 * Props
 *   amount, onAmountChange        string typed by the cashier
 *   method, onMethodChange        'Cash' | 'Bank Transfer' (online payments come later)
 *   orNumber, onOrNumberChange
 *   notes, onNotesChange          optional
 *   errors                        { amount?, orNumber? }
 *   minimumDue                    the least this payment may be (0 = none)
 *   balance                       what is left to pay before this payment
 *   balanceLabel                  'balance' | 'grand total'
 *   amountNote                    an extra line under the amount (e.g. how the down payment is applied)
 *   notesPlaceholder
 * ─────────────────────────────────────────────────────────────────
 */
import { useId } from 'react'
import { Banknote, Landmark } from 'lucide-react'
import Field from '../Field'
import { php, parseAmount, quickAmounts, generateOrNumber } from '../../utils/paymentRules'

export const PAYMENT_METHODS = [
  { value: 'Cash',          icon: Banknote },
  { value: 'Bank Transfer', icon: Landmark },   // accounting checks the bank before confirming
]

const input = 'w-full py-2.5 text-base sm:text-sm rounded-xl border bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] outline-none transition focus:ring-2 focus:ring-primary'
const ok    = 'border-[var(--color-border)]'
const bad   = 'border-[var(--color-error)]'
const chip  = 'min-h-[2.25rem] text-xs px-3 py-1.5 rounded-lg border transition font-medium'

export default function PaymentEntryFields({
  amount, onAmountChange,
  method, onMethodChange,
  orNumber, onOrNumberChange,
  notes, onNotesChange,
  errors = {},
  minimumDue = 0,
  balance,
  balanceLabel = 'balance',
  amountNote,
  notesPlaceholder = 'e.g. Down payment, Monthly installment — March…',
}) {
  const methodLabelId = useId()
  const typed = parseAmount(amount)
  const left = Number.isFinite(typed) && typed > 0 && Number.isFinite(Number(balance)) ? Number(balance) - typed : null
  const hint = [
    minimumDue > 0 ? `Minimum ${php(minimumDue)}` : 'No minimum for this payment',
    Number.isFinite(Number(balance)) ? `${balanceLabel[0].toUpperCase()}${balanceLabel.slice(1)} ${php(balance)}` : null,
  ].filter(Boolean).join(' · ')

  return (
    <div className="space-y-4">
      {/* Amount */}
      <div>
        <Field label="Amount" required error={errors.amount} hint={hint}>
          <AmountInput value={amount} onChange={onAmountChange} invalid={!!errors.amount} />
        </Field>
        {amountNote && <p className="mt-1 text-xs text-[var(--color-text-muted)]">{amountNote}</p>}
        <div className="flex gap-2 mt-2 flex-wrap" aria-label="Quick amounts" role="group">
          {quickAmounts({ minimumDue, balance }).map(q => (
            <button key={`${q.kind}${q.amount}`} type="button" onClick={() => onAmountChange(String(q.amount))}
              className={`${chip} ${
                q.kind === 'min'  ? 'bg-[var(--color-warning-light)] text-[var(--color-warning-text)] border-[var(--color-warning-border)] hover:border-[var(--color-warning-text)]'
                : q.kind === 'full' ? 'bg-[var(--color-success-light)] text-[var(--color-success-text)] border-[var(--color-success-border)] hover:border-[var(--color-success-text)]'
                : 'bg-[var(--color-bg-subtle)] text-[var(--color-text-secondary)] border-[var(--color-border)] hover:border-[var(--color-border-strong)]'}`}>
              {q.kind === 'min' ? `Minimum ${php(q.amount)}` : q.kind === 'full' ? `Full ${balanceLabel} ${php(q.amount)}` : php(q.amount)}
            </button>
          ))}
        </div>
        {left !== null && (
          <p className="mt-2 flex justify-between text-xs" aria-live="polite">
            <span className="text-[var(--color-text-muted)]">Left to pay after this payment</span>
            <span className={`font-mono font-semibold ${left > 0.005 ? 'text-[var(--color-warning-text)]' : 'text-[var(--color-success-text)]'}`}>
              {left > 0.005 ? php(left) : left < -0.005 ? 'More than the ' + balanceLabel : 'Fully paid'}
            </span>
          </p>
        )}
      </div>

      {/* Method */}
      <div>
        <p id={methodLabelId} className="form-label">Payment method</p>
        <div role="radiogroup" aria-labelledby={methodLabelId} className="flex gap-2">
          {PAYMENT_METHODS.map(m => {
            const Icon = m.icon
            return (
              <button key={m.value} type="button" role="radio" aria-checked={method === m.value} onClick={() => onMethodChange(m.value)}
                className={`flex-1 min-h-[2.75rem] flex items-center justify-center gap-2 text-sm font-semibold rounded-xl border transition
                  ${method === m.value ? 'is-selected' : 'bg-[var(--color-bg-subtle)] text-[var(--color-text-secondary)] border-[var(--color-border)] hover:border-[var(--color-border-strong)]'}`}>
                <Icon className="w-4 h-4" aria-hidden="true" /> {m.value}
              </button>
            )
          })}
        </div>
        {method === 'Bank Transfer' && (
          <p className="mt-1 text-xs text-[var(--color-text-muted)]">Record it once accounting has seen the money in the bank.</p>
        )}
      </div>

      {/* OR number */}
      <div className="flex gap-2 items-end">
        <Field label="OR number" required error={errors.orNumber} className="flex-1 min-w-0">
          <input type="text" value={orNumber} onChange={e => onOrNumberChange(e.target.value)} autoComplete="off"
            className={`${input} px-3 font-mono ${errors.orNumber ? bad : ok}`} />
        </Field>
        <button type="button" onClick={() => onOrNumberChange(generateOrNumber('OR'))}
          className={`min-h-[2.75rem] px-3 text-xs font-medium whitespace-nowrap rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-subtle)] text-[var(--color-text-secondary)] hover:border-[var(--color-border-strong)] transition ${errors.orNumber ? 'mb-6' : ''}`}>
          Generate
        </button>
      </div>

      {/* Notes */}
      {onNotesChange && (
        <Field label="Notes (optional)">
          <input type="text" value={notes} onChange={e => onNotesChange(e.target.value)} placeholder={notesPlaceholder}
            className={`${input} px-3 ${ok}`} />
        </Field>
      )}
    </div>
  )
}

// The amount box: a text box with a ₱ sign (a number box changes its value when scrolled over)
function AmountInput({ value, onChange, invalid, ...aria }) {
  return (
    <div className="relative">
      <span aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)] font-semibold text-sm">₱</span>
      <input type="text" inputMode="decimal" autoComplete="off" value={value} onChange={e => onChange(e.target.value)}
        placeholder="0.00" {...aria}
        className={`${input} pl-7 pr-4 ${invalid ? bad : ok}`} />
    </div>
  )
}
