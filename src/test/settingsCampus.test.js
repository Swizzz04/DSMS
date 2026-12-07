import { describe, it, expect } from 'vitest'
import {
  picksCampusInHeader, resolveSettingsCampus, canEditFees, canResetFees,
} from '../utils/settingsCampus'

const campuses = [
  { key: 'Carcar',  name: 'Carcar City Campus' },
  { key: 'Talisay', name: 'Talisay City Campus' },
]
const owner      = { role: 'admin' }
const techAdmin  = { role: 'technical_admin' }
const accounting = { role: 'accounting', campus: 'Carcar City Campus', campusKey: 'Carcar' }

describe('picksCampusInHeader', () => {
  it('Technical Admin and School Owner pick a campus in the header', () => {
    expect(picksCampusInHeader(techAdmin)).toBe(true)
    expect(picksCampusInHeader(owner)).toBe(true)
  })
  it('campus staff do not', () => {
    expect(picksCampusInHeader(accounting)).toBe(false)
    expect(picksCampusInHeader({ role: 'registrar_basic', campusKey: 'Carcar' })).toBe(false)
    expect(picksCampusInHeader(null)).toBe(false)
  })
})

describe('resolveSettingsCampus', () => {
  it('owner with no campus picked must pick one first', () => {
    expect(resolveSettingsCampus(owner, 'all', campuses)).toEqual({ key: '', name: '', needsPick: true })
  })
  it('owner follows the header campus', () => {
    expect(resolveSettingsCampus(owner, 'Talisay', campuses)).toEqual({ key: 'Talisay', name: 'Talisay City Campus', needsPick: false })
  })
  it('Technical Admin follows the header campus', () => {
    expect(resolveSettingsCampus(techAdmin, 'Carcar', campuses)).toEqual({ key: 'Carcar', name: 'Carcar City Campus', needsPick: false })
  })
  it('a header value that is not an active campus counts as no pick', () => {
    expect(resolveSettingsCampus(techAdmin, 'Gone', campuses).needsPick).toBe(true)
    expect(resolveSettingsCampus(owner, 'Carcar', []).needsPick).toBe(true)
    expect(resolveSettingsCampus(owner, 'Carcar', undefined).needsPick).toBe(true)
  })
  it('campus staff always get their own campus, whatever the header says', () => {
    expect(resolveSettingsCampus(accounting, 'Talisay', campuses)).toEqual({ key: 'Carcar', name: 'Carcar City Campus', needsPick: false })
  })
  it('an account with no campus and no header menu gets an empty campus, not a pick gate', () => {
    expect(resolveSettingsCampus({ role: 'custom_x' }, 'Carcar', campuses)).toEqual({ key: '', name: '', needsPick: false })
  })
  it('no user', () => {
    expect(resolveSettingsCampus(null, 'Carcar', campuses)).toEqual({ key: '', name: '', needsPick: false })
  })
})

describe('Fee Structure rights', () => {
  it('owner is view-only', () => {
    expect(canEditFees(owner)).toBe(false)
    expect(canResetFees(owner)).toBe(false)
  })
  it('Technical Admin can edit and reset', () => {
    expect(canEditFees(techAdmin)).toBe(true)
    expect(canResetFees(techAdmin)).toBe(true)
  })
  it('Accounting can edit but not reset', () => {
    expect(canEditFees(accounting)).toBe(true)
    expect(canResetFees(accounting)).toBe(false)
  })
  it('no user can do nothing', () => {
    expect(canEditFees(null)).toBe(false)
    expect(canResetFees(null)).toBe(false)
  })
})
