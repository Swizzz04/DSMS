import { describe, it, expect } from 'vitest'
import { orderBySex, sexGroupRows } from '../utils/studentOrder'

const s = (name, gender) => ({ id: name, name, gender })

describe('orderBySex', () => {
  it('males A–Z first, then females A–Z', () => {
    const list = [s('Reyes, Ana', 'Female'), s('Cruz, Ben', 'Male'), s('Abad, Carla', 'Female'), s('Santos, Dan', 'Male')]
    expect(orderBySex(list).map(x => x.name)).toEqual(['Cruz, Ben', 'Santos, Dan', 'Abad, Carla', 'Reyes, Ana'])
  })
  it('reads Male / M / male / F the same way', () => {
    const list = [s('B, x', 'f'), s('A, y', 'M'), s('C, z', 'male'), s('A, w', 'FEMALE')]
    expect(orderBySex(list).map(x => x.name)).toEqual(['A, y', 'C, z', 'A, w', 'B, x'])
  })
  it('a record with no gender goes last and is never dropped', () => {
    const list = [s('Zed, A', ''), s('Cruz, B', 'Male'), s('Abad, C', undefined), s('Reyes, D', 'Female')]
    const out = orderBySex(list)
    expect(out.map(x => x.name)).toEqual(['Cruz, B', 'Reyes, D', 'Abad, C', 'Zed, A'])
    expect(out).toHaveLength(4)
  })
  it('custom getters (export rows use the same helper)', () => {
    const rows = [{ n: 'B', g: 'F' }, { n: 'A', g: 'M' }]
    expect(orderBySex(rows, r => r.g, r => r.n).map(r => r.n)).toEqual(['A', 'B'])
  })
  it('empty / missing list', () => {
    expect(orderBySex([])).toEqual([])
    expect(orderBySex(undefined)).toEqual([])
  })
  it('does not change the list it is given', () => {
    const list = [s('B, x', 'Female'), s('A, y', 'Male')]
    orderBySex(list)
    expect(list.map(x => x.name)).toEqual(['B, x', 'A, y'])
  })
})

describe('sexGroupRows', () => {
  it('headers on the first of each group, numbering restarts for FEMALE', () => {
    const ordered = orderBySex([s('Cruz, B', 'Male'), s('Santos, D', 'Male'), s('Abad, C', 'Female')])
    expect(sexGroupRows(ordered)).toEqual([
      { sex: 'M', header: 'MALE · 2',   count: 2, number: 1 },
      { sex: 'M', header: null,         count: 2, number: 2 },
      { sex: 'F', header: 'FEMALE · 1', count: 1, number: 1 },
    ])
  })
  it('only girls: one FEMALE header', () => {
    const rows = sexGroupRows([s('Abad, C', 'Female'), s('Reyes, D', 'Female')])
    expect(rows.map(r => r.header)).toEqual(['FEMALE · 2', null])
  })
  it('no gender: no header, own numbering', () => {
    const rows = sexGroupRows(orderBySex([s('Cruz, B', 'Male'), s('Zed, A', '')]))
    expect(rows[1]).toEqual({ sex: '', header: null, count: 1, number: 1 })
  })
})
