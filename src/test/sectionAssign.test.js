import { describe, it, expect } from 'vitest'
import { sortStudents, planAutoAssign, planMove } from '../utils/sectionAssign'

const stu = (id, lastName, firstName = 'X', section = '') => ({ id, lastName, firstName, section })
const NAMES = ['Emerald', 'Sapphire', 'Jade', 'Tanzanite', 'Opalite']
const ten = ['Garcia', 'Aquino', 'Castillo', 'Uy', 'Reyes', 'Navarro', 'Torres', 'Salazar', 'Ouano', 'Villanueva']
  .map((n, i) => stu(`s${i}`, n))
const secOf = (plan, id) => plan.assignments.find(a => a.id === id)?.section

describe('sortStudents', () => {
  it('A-Z by last name, then first name, ignoring case', () => {
    const s = sortStudents([stu(1, 'uy'), stu(2, 'Aquino', 'Zed'), stu(3, 'Aquino', 'Amy')])
    expect(s.map(x => x.id)).toEqual([3, 2, 1])
  })
  it('does not change the input list', () => {
    const input = [stu(1, 'B'), stu(2, 'A')]; sortStudents(input)
    expect(input.map(x => x.id)).toEqual([1, 2])
  })
})

describe('planAutoAssign: even split, A-Z blocks', () => {
  it('10 students, 2 seats, 5 names → 2 per section in A-Z blocks', () => {
    const p = planAutoAssign({ students: ten, sectionNames: NAMES, counts: {}, capacity: 2 })
    expect(p.perSection.map(x => x.added)).toEqual([2, 2, 2, 2, 2])
    expect(p.unplaced).toEqual([])
    // Aquino, Castillo → Emerald ; Garcia, Navarro → Sapphire ; Ouano, Reyes → Jade ...
    expect(secOf(p, 's1')).toBe('Emerald'); expect(secOf(p, 's2')).toBe('Emerald')
    expect(secOf(p, 's0')).toBe('Sapphire'); expect(secOf(p, 's5')).toBe('Sapphire')
    expect(secOf(p, 's9')).toBe('Opalite')
  })
  it('uses only as many sections as the seats need (10 students, 40 seats → 1 section)', () => {
    const p = planAutoAssign({ students: ten, sectionNames: NAMES, counts: {}, capacity: 40 })
    expect(p.perSection).toHaveLength(1)
    expect(p.perSection[0]).toMatchObject({ name: 'Emerald', added: 10, total: 10 })
  })
  it('splits unevenly sizes as evenly as possible (7 students, 3 seats → 3/2/2)', () => {
    const p = planAutoAssign({ students: ten.slice(0, 7), sectionNames: NAMES, counts: {}, capacity: 3 })
    expect(p.perSection.map(x => x.added)).toEqual([3, 2, 2])
  })
  it('tops up sections that already have students and never moves them', () => {
    const students = [...ten.slice(0, 4), stu('p1', 'Old', 'A', 'Emerald'), stu('p2', 'Old', 'B', 'Emerald')]
    const p = planAutoAssign({ students, sectionNames: NAMES, counts: { Emerald: 2 }, capacity: 3 })
    // 6 students in total, 3 seats → 2 sections; Emerald has 2 already, so it takes 1 and Sapphire takes 3
    expect(p.perSection.map(x => [x.name, x.existing, x.added, x.total])).toEqual([['Emerald', 2, 1, 3], ['Sapphire', 0, 3, 3]])
    expect(p.assignments.every(a => !['p1', 'p2'].includes(a.id))).toBe(true)
  })
  it('only places students who have no section', () => {
    const p = planAutoAssign({ students: [stu('a', 'A', 'x', 'Jade'), stu('b', 'B')], sectionNames: NAMES, counts: { Jade: 1 }, capacity: 5 })
    expect(p.assignments.map(a => a.id)).toEqual(['b'])
  })
  it('never goes over the seat limit; the rest are unplaced', () => {
    const p = planAutoAssign({ students: ten, sectionNames: ['A', 'B'], counts: {}, capacity: 3 })
    expect(p.assignments).toHaveLength(6)
    expect(p.unplaced).toHaveLength(4)
    expect(p.perSection.every(x => x.total <= 3)).toBe(true)
  })
  it('a section already over its limit takes nobody new', () => {
    const p = planAutoAssign({ students: [stu('n', 'New')], sectionNames: ['A', 'B'], counts: { A: 5 }, capacity: 3 })
    expect(secOf(p, 'n')).toBe('B')
  })
  it('no section names → everyone is unplaced', () => {
    const p = planAutoAssign({ students: ten, sectionNames: [], counts: {}, capacity: 2 })
    expect(p.assignments).toEqual([]); expect(p.unplaced).toHaveLength(10)
  })
  it('nothing to do when everybody has a section', () => {
    expect(planAutoAssign({ students: [stu('a', 'A', 'x', 'Jade')], sectionNames: NAMES, counts: {}, capacity: 2 }))
      .toEqual({ assignments: [], perSection: [], unplaced: [] })
  })
  it('gives the same answer every time', () => {
    const a = planAutoAssign({ students: ten, sectionNames: NAMES, counts: {}, capacity: 2 })
    const b = planAutoAssign({ students: [...ten].reverse(), sectionNames: NAMES, counts: {}, capacity: 2 })
    expect(b.assignments).toEqual(a.assignments)
  })
})

describe('planMove', () => {
  const group = [stu(1, 'A'), stu(2, 'B'), stu(3, 'C'), stu(4, 'D', 'x', 'Jade')]
  it('admin (overview only): moves only into free seats, blocks the rest', () => {
    const r = planMove({ students: group.slice(0, 3), section: 'Emerald', counts: { Emerald: 1 }, capacity: 2, role: 'admin' })
    expect(r.moves.map(m => m.id)).toEqual([1])
    expect(r.blocked).toEqual([2, 3]); expect(r.needsConfirm).toBe(false)
    expect(r.moves.every(m => m.override === false)).toBe(true)
  })
  it('registrar: goes over the limit after a confirm; only the extra students are flagged', () => {
    const r = planMove({ students: group.slice(0, 3), section: 'Emerald', counts: { Emerald: 1 }, capacity: 2, role: 'registrar_basic' })
    expect(r.moves.map(m => [m.id, m.override])).toEqual([[1, false], [2, true], [3, true]])
    expect(r.needsConfirm).toBe(true); expect(r.overBy).toBe(2); expect(r.blocked).toEqual([])
  })
  it('no confirm when everyone fits', () => {
    const r = planMove({ students: group.slice(0, 2), section: 'Emerald', counts: {}, capacity: 5, role: 'technical_admin' })
    expect(r.needsConfirm).toBe(false); expect(r.moves).toHaveLength(2)
  })
  it('students already in the target section are skipped', () => {
    const r = planMove({ students: [group[3]], section: 'Jade', counts: { Jade: 1 }, capacity: 1, role: 'registrar_basic' })
    expect(r.moves).toEqual([]); expect(r.skipped).toBe(1); expect(r.blocked).toEqual([])
  })
  it('clearing sections is always allowed and only touches students who have one', () => {
    const r = planMove({ students: group, section: '', counts: {}, capacity: 1, role: 'registrar_basic' })
    expect(r.moves).toEqual([{ id: 4, section: '', override: false }]); expect(r.skipped).toBe(3)
  })
})
