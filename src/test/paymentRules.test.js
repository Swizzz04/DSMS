import { describe, it, expect, beforeEach } from 'vitest'
import { minimumDue, parseAmount, paymentProblems, generateOrNumber, quickAmounts, php } from '../utils/paymentRules'
import { getMinimumPaymentRule, getMinimumPayment, MINIMUM_PAYMENT_RULES, DEFAULT_MINIMUM_PAYMENT_RULE } from '../config/appConfig'

describe('minimumDue: the school decides which payments the minimum applies to', () => {
  it('first payment only (default): the down payment has it, later payments do not', () => {
    expect(minimumDue({ minimum: 500, rule: 'first', isFirstPayment: true, balance: 20000 })).toBe(500)
    expect(minimumDue({ minimum: 500, rule: 'first', isFirstPayment: false, balance: 20000 })).toBe(0)
    expect(minimumDue({ minimum: 500, isFirstPayment: false, balance: 20000 })).toBe(0)   // default rule
  })
  it('every payment', () => {
    expect(minimumDue({ minimum: 1000, rule: 'every', isFirstPayment: false, balance: 20000 })).toBe(1000)
  })
  it('no minimum', () => {
    expect(minimumDue({ minimum: 1000, rule: 'none', isFirstPayment: true, balance: 20000 })).toBe(0)
  })
  it('never above what is left to pay, so a small last balance can be paid', () => {
    expect(minimumDue({ minimum: 1000, rule: 'every', isFirstPayment: false, balance: 350 })).toBe(350)
    expect(minimumDue({ minimum: 500, rule: 'first', isFirstPayment: true, balance: undefined })).toBe(500)
  })
})

describe('parseAmount', () => {
  it('reads what a cashier types', () => {
    expect(['1500', '1,500.50', ' 1500 ', '₱2,000', '.5', '0'].map(parseAmount)).toEqual([1500, 1500.5, 1500, 2000, 0.5, 0])
  })
  it('anything else is not an amount', () => {
    for (const v of ['', 'abc', '1.234', '-5', '1e3', '12..5', null]) expect(Number.isNaN(parseAmount(v))).toBe(true)
  })
})

describe('paymentProblems: one set of checks for both payment forms', () => {
  const base = { minimumDue: 500, balance: 12000, balanceLabel: 'balance', orNumber: 'OR-2612-1234' }
  it('a good payment has no problems', () => {
    expect(paymentProblems({ ...base, amount: '1500' })).toEqual({})
    expect(paymentProblems({ ...base, amount: '12000' })).toEqual({})
  })
  it('missing, below the minimum, above the balance', () => {
    expect(paymentProblems({ ...base, amount: '' }).amount).toMatch(/Enter an amount/)
    expect(paymentProblems({ ...base, amount: '499.99' }).amount).toBe('The minimum payment is ₱500.00')
    expect(paymentProblems({ ...base, amount: '12000.01' }).amount).toBe('It cannot be more than the balance (₱12,000.00)')
    expect(paymentProblems({ ...base, balanceLabel: 'grand total', amount: '99999' }).amount).toMatch(/grand total/)
  })
  it('no minimum: any positive amount up to the balance', () => {
    expect(paymentProblems({ ...base, minimumDue: 0, amount: '50' })).toEqual({})
  })
  it('OR number missing or already used', () => {
    expect(paymentProblems({ ...base, amount: '1500', orNumber: ' ' }).orNumber).toBe('Enter the OR number')
    expect(paymentProblems({ ...base, amount: '1500', orUsed: true }).orNumber).toBe('This OR number is already on another payment')
  })
})

describe('helpers', () => {
  it('OR numbers look like OR-YYMM-1234', () => {
    expect(generateOrNumber('OR', new Date(2026, 11, 12), () => 0.5)).toBe('OR-2612-5500')
  })
  it('quick amounts: the minimum, round amounts in between, the full balance', () => {
    expect(quickAmounts({ minimumDue: 500, balance: 3000 })).toEqual([
      { amount: 500, kind: 'min' }, { amount: 1000, kind: 'plain' }, { amount: 2000, kind: 'plain' }, { amount: 3000, kind: 'full' },
    ])
    expect(quickAmounts({ minimumDue: 0, balance: 800 })).toEqual([{ amount: 500, kind: 'plain' }, { amount: 800, kind: 'full' }])
    expect(quickAmounts({ minimumDue: 350, balance: 350 })).toEqual([{ amount: 350, kind: 'min' }])
  })
  it('php', () => { expect(php(1234.5)).toBe('₱1,234.50') })
})

describe('getMinimumPaymentRule (Settings → Receipt & Payment)', () => {
  beforeEach(() => localStorage.clear())
  it('first payment only unless the campus or school says otherwise', () => {
    expect(DEFAULT_MINIMUM_PAYMENT_RULE).toBe('first')
    expect(MINIMUM_PAYMENT_RULES.map(r => r.value)).toEqual(['first', 'every', 'none'])
    expect(getMinimumPaymentRule('Carcar City Campus')).toBe('first')
  })
  it('the campus value, then the school-wide value; a broken value is ignored', () => {
    localStorage.setItem('almirene_campus_cfg_all', JSON.stringify({ minimumPaymentRule: 'every' }))
    expect(getMinimumPaymentRule('Carcar City Campus')).toBe('every')
    localStorage.setItem('almirene_campus_cfg_Carcar', JSON.stringify({ minimumPaymentRule: 'none', minimumPayment: 800 }))
    expect(getMinimumPaymentRule('Carcar City Campus')).toBe('none')
    expect(getMinimumPayment('Carcar City Campus')).toBe(800)
    localStorage.setItem('almirene_campus_cfg_Carcar', JSON.stringify({ minimumPaymentRule: 'sometimes' }))
    expect(getMinimumPaymentRule('Carcar City Campus')).toBe('every')
  })
})
