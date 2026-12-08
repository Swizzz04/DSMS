import { describe, it, expect } from 'vitest'
import { reorderByIds } from '../utils/reorder'

const items = ['Grade 1', 'Grade 2', 'Grade 3', 'Grade 4']
const ids = [...items]

describe('reorderByIds (drag to reorder)', () => {
  it('moves an item down', () => {
    expect(reorderByIds(items, ids, 'Grade 1', 'Grade 3')).toEqual(['Grade 2', 'Grade 3', 'Grade 1', 'Grade 4'])
  })
  it('moves an item up', () => {
    expect(reorderByIds(items, ids, 'Grade 4', 'Grade 2')).toEqual(['Grade 1', 'Grade 4', 'Grade 2', 'Grade 3'])
  })
  it('dropping on itself or outside the list changes nothing (same array back)', () => {
    expect(reorderByIds(items, ids, 'Grade 2', 'Grade 2')).toBe(items)
    expect(reorderByIds(items, ids, 'Grade 2', null)).toBe(items)
    expect(reorderByIds(items, ids, 'Nope', 'Grade 2')).toBe(items)
  })
  it('works with objects and separate ids', () => {
    const reqs = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
    expect(reorderByIds(reqs, ['a', 'b', 'c'], 'c', 'a').map(r => r.id)).toEqual(['c', 'a', 'b'])
  })
  it('does not change the list it is given', () => {
    const copy = [...items]
    reorderByIds(items, ids, 'Grade 1', 'Grade 4')
    expect(items).toEqual(copy)
  })
})
