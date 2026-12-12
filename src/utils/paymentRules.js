/**
 * Payment rules shared by every Record Payment form (pure).
 * ─────────────────────────────────────────────────────────────────
 * Enrollments (the first, down payment) and Payments (later payments) used to check
 * amounts differently: only the first applied the minimum. Both now ask these.
 *
 * The minimum and which payments it applies to are per campus (Settings → Receipt &
 * Payment): 'first' (the enrollment down payment only), 'every' payment, or 'none'.
 * A minimum never goes above what is left to pay, so a small last balance can be paid.
 */

/** ₱1,234.50 */
export const php = (n) => `₱${(Number(n) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** The least this payment may be: 0 when no minimum applies to it. */
export function minimumDue({ minimum, rule = 'first', isFirstPayment = true, balance }) {
  if (rule === 'none' || (rule === 'first' && !isFirstPayment)) return 0
  const m = Math.max(0, Number(minimum) || 0)
  const left = Number(balance)
  return Number.isFinite(left) && left > 0 ? Math.min(m, left) : m
}

/** A typed amount as a number, or NaN ('1,500.50' → 1500.5; '' or 'abc' → NaN). */
export function parseAmount(typed) {
  const s = String(typed ?? '').replace(/[,\s₱]/g, '')
  return /^\d+(\.\d{1,2})?$|^\.\d{1,2}$/.test(s) ? Number(s) : NaN
}

/**
 * What is wrong with a payment: { amount?, orNumber? } (empty when it is fine).
 *   balanceLabel names the ceiling in the message: 'balance' or 'grand total'.
 *   orUsed: whether the OR number is already on another payment.
 */
export function paymentProblems({ amount, minimumDue: min = 0, balance, balanceLabel = 'balance', orNumber, orUsed = false }) {
  const out = {}
  const n = parseAmount(amount)
  if (!Number.isFinite(n) || n <= 0) out.amount = 'Enter an amount, like 1500 or 1500.50'
  else if (min > 0 && n < min - 0.005) out.amount = `The minimum payment is ${php(min)}`
  else if (Number.isFinite(Number(balance)) && n > Number(balance) + 0.005) out.amount = `It cannot be more than the ${balanceLabel} (${php(balance)})`
  if (!String(orNumber || '').trim()) out.orNumber = 'Enter the OR number'
  else if (orUsed) out.orNumber = 'This OR number is already on another payment'
  return out
}

/** A new OR number: OR-YYMM-1234. */
export function generateOrNumber(prefix = 'OR', now = new Date(), random = Math.random) {
  const yr  = now.getFullYear().toString().slice(-2)
  const mo  = String(now.getMonth() + 1).padStart(2, '0')
  const rnd = Math.floor(random() * 9000 + 1000)
  return `${prefix}-${yr}${mo}-${rnd}`
}

/**
 * The quick-amount buttons: the minimum (when there is one), round amounts between it and the
 * balance, and the full balance. [{ amount, kind: 'min' | 'plain' | 'full' }]
 */
export function quickAmounts({ minimumDue: min = 0, balance, steps = [500, 1000, 2000, 5000] }) {
  const out = []
  const left = Number(balance)
  if (min > 0) out.push({ amount: min, kind: 'min' })
  for (const v of steps) if (v > min && (!Number.isFinite(left) || v < left)) out.push({ amount: v, kind: 'plain' })
  if (Number.isFinite(left) && left > 0 && left !== min) out.push({ amount: Math.round(left * 100) / 100, kind: 'full' })
  return out
}
