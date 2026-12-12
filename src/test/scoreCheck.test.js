import { describe, it, expect } from 'vitest'
import { scoreProblem, storedScore, gridScoreProblems } from '../utils/scoreCheck'

describe('scoreProblem', () => {
  it('blank and in-range scores are fine', () => {
    expect(['', null, undefined, 0, 5, '5', 4.5, '4.5', '5.'].map(v => scoreProblem(v, 5))).toEqual([null, null, null, null, null, null, null, null, null])
  })
  it('above the highest possible score, below zero, or not a number', () => {
    expect(scoreProblem(55, 5)).toBe('Max 5')
    expect(scoreProblem('5.5', 5)).toBe('Max 5')
    expect(scoreProblem('-1', 5)).toBe('Not below 0')
    expect(scoreProblem('-', 5)).toBe('Not below 0')
    expect(scoreProblem('abc', 5)).toBe('Numbers only')
    expect(scoreProblem('1.2.3', 5)).toBe('Numbers only')
  })
  it('with no highest possible score set, only the number itself is checked', () => {
    expect(scoreProblem(999, 0)).toBeNull()
    expect(scoreProblem(999, undefined)).toBeNull()
  })
})

describe('storedScore', () => {
  it('clean numbers become numbers; anything else stays as typed', () => {
    expect(storedScore('18')).toBe(18)
    expect(storedScore('7.5')).toBe(7.5)
    expect(storedScore('7.')).toBe('7.')       // half-typed decimal is kept
    expect(storedScore('-')).toBe('-')
    expect(storedScore('')).toBe('')
    expect(storedScore('05')).toBe('05')       // shown as typed; still checked and summed as 5
  })
})

describe('gridScoreProblems', () => {
  const columns = [{ key: 'ww' }, { key: 'pt' }]
  const activities = { ww: [{ maxScore: 10 }, { maxScore: 20 }], pt: [{ maxScore: 50 }] }
  it('lists every red cell with where it is', () => {
    const rows = [
      { scores: { ww: [10, 25], pt: [40] } },
      { scores: { ww: ['', ''], pt: ['-'] } },
      { scores: { ww: [8, 20], pt: [50] } },
    ]
    expect(gridScoreProblems(rows, columns, activities)).toEqual([
      { studentIdx: 0, column: 'ww', item: 1, problem: 'Max 20' },
      { studentIdx: 1, column: 'pt', item: 0, problem: 'Not below 0' },
    ])
  })
})
