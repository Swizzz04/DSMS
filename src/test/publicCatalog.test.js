import { describe, it, expect, beforeEach } from 'vitest'
import { buildPublicCatalog, publishPublicCatalog, getPublicCatalog, PUBLIC_CATALOG_KEY } from '../utils/publicCatalogBridge'

const campuses = [
  { key: 'Carcar', name: 'Carcar City Campus', address: 'Valladolid, Carcar', contactNumber: '032-111', email: 'carcar@school.edu.ph', isActive: true, hasBasicEd: true, hasCollege: true,
    college: { programs: ['BS Nursing', 'BS Tourism'] } },
  { key: 'Bohol', name: 'Bohol Campus', isActive: true, hasBasicEd: true, hasCollege: false, college: { programs: ['BS X'] } },
  { key: 'Old', name: 'Closed Campus', isActive: false, hasBasicEd: true },
]
const groups = {
  Carcar: [{ label: 'Elementary', options: ['Grade 1', 'Grade 2'] }, { label: 'Empty', options: [] }],
  Bohol:  [{ label: 'Pre-Elementary', options: ['Nursery'] }],
}
const years = { 'Carcar|BS Nursing': ['1st Year', '2nd Year'], 'Carcar|BS Tourism': [] }
const build = () => buildPublicCatalog({
  campuses, groupsFor: k => groups[k] || [], programYearsFor: (k, p) => years[`${k}|${p}`] || [],
  schoolYearFor: k => (k === 'Bohol' ? '2025-2026' : '2026-2027'), schoolYear: '2026-2027',
})

describe('buildPublicCatalog', () => {
  it('active campuses only, in order, with name and address', () => {
    const c = build()
    expect(c.campuses.map(x => x.name)).toEqual(['Carcar City Campus', 'Bohol Campus'])
    expect(c.campuses[0].address).toBe('Valladolid, Carcar')
    expect(c.campuses[1].address).toBe('')
  })
  it('each campus has its own levels; empty groups are left out', () => {
    const c = build()
    expect(c.campuses[0].basicEd).toEqual([{ label: 'Elementary', levels: ['Grade 1', 'Grade 2'] }])
    expect(c.campuses[1].basicEd).toEqual([{ label: 'Pre-Elementary', levels: ['Nursery'] }])
  })
  it('college levels use the names Enrollments uses; no college means no programs', () => {
    const c = build()
    expect(c.campuses[0].programs).toEqual([{ name: 'BS Nursing', levels: ['BS Nursing - 1st Year', 'BS Nursing - 2nd Year'] }])
    expect(c.campuses[1].programs).toEqual([])
  })
  it('public contact details and school year per campus; empty when not set', () => {
    const c = build()
    expect(c.schoolYear).toBe('2026-2027')
    expect(c.campuses[0]).toMatchObject({ phone: '032-111', email: 'carcar@school.edu.ph', schoolYear: '2026-2027' })
    expect(c.campuses[1]).toMatchObject({ phone: '', email: '', schoolYear: '2025-2026' })
  })
  it('no personal data: only these fields', () => {
    expect(Object.keys(build().campuses[0]).sort()).toEqual(['address', 'basicEd', 'email', 'key', 'name', 'phone', 'programs', 'schoolYear'])
  })
  it('school year is optional', () => {
    const c = buildPublicCatalog({ campuses, groupsFor: () => [], programYearsFor: () => [] })
    expect(c.schoolYear).toBe('')
    expect(c.campuses[0].schoolYear).toBe('')
  })
})

describe('publish / read', () => {
  beforeEach(() => localStorage.clear())
  it('writes once, then only when something changed', () => {
    expect(publishPublicCatalog(build())).toBe(true)
    expect(publishPublicCatalog(build())).toBe(false)
    expect(getPublicCatalog().campuses).toHaveLength(2)
    expect(JSON.parse(localStorage.getItem(PUBLIC_CATALOG_KEY)).version).toBe(1)
  })
  it('missing or broken catalog reads as null', () => {
    expect(getPublicCatalog()).toBeNull()
    localStorage.setItem(PUBLIC_CATALOG_KEY, '{oops')
    expect(getPublicCatalog()).toBeNull()
  })
})
