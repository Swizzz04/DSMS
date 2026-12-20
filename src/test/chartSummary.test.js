import { describe, it, expect } from 'vitest'
import { chartSummary } from '../utils/chartSummary'
describe('chartSummary', () => {
  it('one dataset: label: value pairs', () => {
    expect(chartSummary('Enrollment status', { labels: ['Approved', 'Pending'], datasets: [{ data: [12, 3] }] }))
      .toBe('Enrollment status. Approved: 12, Pending: 3.')
  })
  it('several datasets: one sentence each, numbers grouped', () => {
    expect(chartSummary('Revenue vs outstanding', { labels: ['Carcar', 'Talisay'], datasets: [{ label: 'Collected', data: [50000, 20000.5] }, { label: 'Outstanding', data: [1000, 0] }] }))
      .toBe('Revenue vs outstanding. Collected: Carcar 50,000, Talisay 20,000.5. Outstanding: Carcar 1,000, Talisay 0.')
  })
  it('no data', () => {
    expect(chartSummary('X', { labels: [], datasets: [] })).toBe('X. No data.')
    expect(chartSummary('X', undefined)).toBe('X. No data.')
  })
})
