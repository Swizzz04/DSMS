import { describe, it, expect, beforeEach } from 'vitest'
import { pickSectionForNewLearner, sectionNameAt, sectionPrefixFor } from '../utils/sectionAssign'
import { placeApprovedLearner } from '../utils/enrollmentBridge'

const pick = (o) => pickSectionForNewLearner({ capacity: 2, prefix: 'Grade 7', names: [], counts: {}, ...o })

describe('sectionPrefixFor / sectionNameAt', () => {
  it('Basic Ed uses the grade, College the short program and year (same as Subject Load)', () => {
    expect(sectionPrefixFor('Grade 7')).toBe('Grade 7')
    expect(sectionPrefixFor('BS Nursing - 1st Year', true)).toBe('Nursing 1st')
  })
  it('a Settings name first, then <prefix>-<letter> by position', () => {
    expect(sectionNameAt(0, ['Emerald'], 'Grade 7')).toBe('Emerald')
    expect(sectionNameAt(1, ['Emerald'], 'Grade 7')).toBe('Grade 7-B')
  })
})

describe('pickSectionForNewLearner', () => {
  it('the first learner of a level goes to the first section, nothing "opened"', () => {
    expect(pick({})).toEqual({ section: 'Grade 7-A', opened: false })
    expect(pick({ names: ['Emerald', 'Jade'] })).toEqual({ section: 'Emerald', opened: false })
  })
  it('fills the first section with a free seat, in Settings order', () => {
    expect(pick({ names: ['Emerald', 'Jade'], counts: { Emerald: 1 } }).section).toBe('Emerald')
    expect(pick({ names: ['Emerald', 'Jade'], counts: { Emerald: 2, Jade: 1 } })).toEqual({ section: 'Jade', opened: false })
  })
  it('a seat freed in an earlier section is used before later ones', () => {
    expect(pick({ names: ['Emerald', 'Jade'], counts: { Emerald: 1, Jade: 2 } }).section).toBe('Emerald')
  })
  it('opens the next named section when the earlier ones are full', () => {
    expect(pick({ names: ['Emerald', 'Jade'], counts: { Emerald: 2 } })).toEqual({ section: 'Jade', opened: true })
  })
  it('after the Settings names run out, opens <prefix>-<next letter>', () => {
    expect(pick({ names: ['Emerald', 'Jade'], counts: { Emerald: 2, Jade: 2 } })).toEqual({ section: 'Grade 7-C', opened: true })
    expect(pick({ counts: { 'Grade 7-A': 2, 'Grade 7-B': 2 } })).toEqual({ section: 'Grade 7-C', opened: true })
  })
  it('uses another section that has room (e.g. renamed) before opening a new one', () => {
    expect(pick({ counts: { 'Grade 7-A': 2, Diamond: 1 } })).toEqual({ section: 'Diamond', opened: false })
  })
  it('a section over the limit is skipped, never filled further', () => {
    expect(pick({ counts: { 'Grade 7-A': 5 } }).section).toBe('Grade 7-B')
  })
})

describe('placeApprovedLearner (bridge)', () => {
  const KEY = 'almirene_submissions'
  const sub = (id, status, section = '', grade = 'Grade 7') => ({
    id, referenceNumber: id, status,
    enrollment: { campus: 'Carcar Campus', gradeLevel: grade, schoolYear: '2026-2027', section },
  })
  const setup = () => ({ names: ['Emerald', 'Jade'], capacity: 2, prefix: 'Grade 7' })
  const sectionOf = (id) => JSON.parse(localStorage.getItem(KEY)).find(s => s.id === id).enrollment.section
  beforeEach(() => localStorage.clear())

  it('seats an approved learner in the first section with room', () => {
    localStorage.setItem(KEY, JSON.stringify([sub('a', 'approved', 'Emerald'), sub('b', 'approved', 'Emerald'), sub('c', 'approved')]))
    expect(placeApprovedLearner('c', setup)).toEqual({ section: 'Jade', opened: true, placed: true })
    expect(sectionOf('c')).toBe('Jade')
  })
  it('runs once: a learner who already has a section keeps it', () => {
    localStorage.setItem(KEY, JSON.stringify([sub('c', 'approved', 'Jade')]))
    expect(placeApprovedLearner('c', setup)).toEqual({ section: 'Jade', opened: false, placed: false })
    expect(sectionOf('c')).toBe('Jade')
  })
  it('leaves a learner who is not approved alone', () => {
    localStorage.setItem(KEY, JSON.stringify([sub('c', 'pending')]))
    expect(placeApprovedLearner('c', setup).placed).toBe(false)
    expect(sectionOf('c')).toBe('')
  })
  it('rejected learners and other grades take no seat', () => {
    localStorage.setItem(KEY, JSON.stringify([
      sub('a', 'rejected', 'Emerald'), sub('b', 'rejected', 'Emerald'),
      sub('x', 'approved', 'Emerald', 'Grade 8'), sub('y', 'approved', 'Emerald', 'Grade 8'),
      sub('c', 'approved'),
    ]))
    expect(placeApprovedLearner('c', setup).section).toBe('Emerald')
  })
  it('does nothing when the page has no setup for the campus', () => {
    localStorage.setItem(KEY, JSON.stringify([sub('c', 'approved')]))
    expect(placeApprovedLearner('c', () => null).placed).toBe(false)
  })
})
